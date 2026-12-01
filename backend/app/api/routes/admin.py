import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import require_admin_access
from app.core.config import settings
from app.core.time import normalize_utc
from app.db.session import SessionLocal, get_db
from app.models import Agency, Launch, Pad, Rocket, SyncState
from app.services.ll2 import LL2Client
from app.services.sync.lock import SYNC_LOCK_TTL_SECONDS
from app.services.sync.process import spawn_sync_subprocess
from app.services.sync.runs import (
    RATE_LIMIT_SANITY_CEILING_SECONDS,
    create_sync_run,
    get_active_sync_run,
    get_last_completed_sync_run,
    get_latest_sync_run,
    get_launch_rate_limit_cooldown_seconds,
    get_sync_run,
    recover_stale_sync_state,
    serialize_sync_run,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])


def _all_static_resources_recently_synced(db: Session) -> bool:
    static_resources = ("agencies", "pads", "rockets")
    rows = db.query(SyncState).filter(SyncState.resource.in_(static_resources)).all()
    by_resource = {row.resource: row for row in rows}

    now = datetime.now(timezone.utc)
    for resource in static_resources:
        row = by_resource.get(resource)
        if not row or not row.last_synced_at:
            return False

        last_sync = normalize_utc(row.last_synced_at)
        if not last_sync:
            return False

        age_seconds = (now - last_sync).total_seconds()
        if age_seconds >= settings.LL2_STATIC_RESOURCES_MIN_INTERVAL:
            return False

    return True


def _raise_admin_error(message: str, status_code: int = 500) -> None:
    raise HTTPException(status_code=status_code, detail=message)


def _conflict(run_id: Optional[str]) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={"status": "conflict", "message": "Sync already running", "run_id": run_id},
    )


@router.post("/sync", status_code=202)
def trigger_sync(_: None = Depends(require_admin_access)):
    """
    Manually trigger full data sync from Launch Library 2 API.

    This starts the sync job in the background and returns 202 Accepted.
    The actual sync uses the DB-level lock to prevent concurrent runs.
    """
    db_check = SessionLocal()
    try:
        recover_stale_sync_state(db_check, SYNC_LOCK_TTL_SECONDS)

        active_run = get_active_sync_run(db_check)
        if active_run:
            return _conflict(active_run.run_id)

        lock_row = db_check.query(SyncState).filter(SyncState.resource == "sync_all").first()
        if lock_row and lock_row.is_locked:
            latest_run = get_latest_sync_run(db_check)
            return _conflict(latest_run.run_id if latest_run else None)

        launch_cooldown = get_launch_rate_limit_cooldown_seconds(db_check)
        if launch_cooldown and _all_static_resources_recently_synced(db_check):
            return JSONResponse(
                status_code=429,
                content={
                    "status": "rate_limited",
                    "message": (f"LL2 launch sync is rate-limited. Try again in about {launch_cooldown} seconds."),
                    "resource": "launches",
                    "retry_after_seconds": launch_cooldown,
                },
            )

        run_id = uuid4().hex
        run = create_sync_run(db_check, run_id)
        if not run:
            raise HTTPException(status_code=500, detail="Failed to create sync run")
    finally:
        db_check.close()

    try:
        spawn_sync_subprocess(run_id)
    except OSError as exc:
        raise HTTPException(status_code=500, detail="Failed to start sync worker") from exc
    return JSONResponse(
        status_code=202,
        content={
            "status": "started",
            "message": "Background sync scheduled",
            "run_id": run_id,
        },
    )


@router.get("/sync-status")
def get_sync_status(
    run_id: Optional[str] = Query(default=None, description="Optional sync run id"),
    lightweight: bool = Query(
        default=False,
        description="If true, skips expensive data count queries for fast polling",
    ),
    _: None = Depends(require_admin_access),
    db: Session = Depends(get_db),
):
    try:
        recover_stale_sync_state(db, SYNC_LOCK_TTL_SECONDS)

        sync_state = db.query(SyncState).filter(SyncState.resource == "sync_all").first()

        data_counts = None
        last_updated = None
        if not lightweight:
            latest_launch = db.query(Launch).order_by(Launch.updated_at.desc()).first()
            latest_agency = db.query(Agency).order_by(Agency.updated_at.desc()).first()
            data_counts = {
                "launches": db.query(Launch).count(),
                "pads": db.query(Pad).count(),
                "agencies": db.query(Agency).count(),
                "rockets": db.query(Rocket).count(),
            }
            last_updated = {
                "launches": latest_launch.updated_at.isoformat() if latest_launch else None,
                "agencies": latest_agency.updated_at.isoformat() if latest_agency else None,
            }

        run = get_sync_run(db, run_id) if run_id else None
        if run is None:
            run = get_active_sync_run(db) or get_latest_sync_run(db)

        is_sync_running = bool(run and run.is_active and run.status in {"queued", "running"})
        last_completed = get_last_completed_sync_run(db)
        last_synced_at = normalize_utc(last_completed.finished_at).isoformat() if last_completed else None

        rate_limited_resources = {}
        retry_after_seconds = None
        if run and isinstance(run.stats, dict):
            raw = run.stats.get("_rate_limited")
            if isinstance(raw, dict):
                for resource_name, value in raw.items():
                    try:
                        seconds = int(float(value))
                    except (TypeError, ValueError):
                        continue
                    # A sanity ceiling only: the real LL2 wait can exceed the client's fail-fast cap.
                    seconds = min(seconds, RATE_LIMIT_SANITY_CEILING_SECONDS)
                    if seconds > 0:
                        rate_limited_resources[str(resource_name)] = seconds
            if rate_limited_resources:
                retry_after_seconds = max(rate_limited_resources.values())

        return {
            "status": "success",
            "is_sync_running": is_sync_running,
            "run": serialize_sync_run(run),
            "sync_lock": {
                "is_locked": sync_state.is_locked if sync_state else False,
                "lock_owner": sync_state.lock_owner if sync_state else None,
                "locked_at": (sync_state.locked_at.isoformat() if (sync_state and sync_state.locked_at) else None),
            },
            "data_counts": data_counts,
            "last_updated": last_updated,
            "rate_limited_resources": rate_limited_resources,
            "retry_after_seconds": retry_after_seconds,
            "last_synced_at": last_synced_at,
        }
    except Exception as e:
        logger.error("Failed to get sync status: %s", e)
        _raise_admin_error("Failed to fetch sync status")


@router.get("/api-throttle")
async def check_api_throttle(_: None = Depends(require_admin_access)):
    client = LL2Client()
    try:
        return {"status": "success", "throttle_info": await client.get_throttle()}
    except Exception as e:
        logger.error("Failed to check throttle: %s", e)
        _raise_admin_error("Failed to fetch API throttle info")
    finally:
        await client.close()
