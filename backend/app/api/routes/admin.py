import logging
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import require_admin_access
from app.core.time import normalize_utc
from app.db.session import get_db
from app.services.sync.process import spawn_sync_subprocess
from app.services.sync.runner import STATIC_RESOURCES
from app.services.sync.runs import (
    RUNNING_STATUSES,
    create_sync_run,
    fail_sync_run,
    get_active_sync_run,
    get_last_completed_sync_run,
    get_latest_sync_run,
    get_launch_rate_limit_cooldown_seconds,
    get_sync_run,
    rate_limit_waits,
    recover_stale_sync_state,
    serialize_sync_run,
)
from app.services.sync.state import LOCK_RESOURCE, get_state, is_fresh

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin_access)])


def _conflict(run_id: Optional[str]) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={"status": "conflict", "message": "Sync already running", "run_id": run_id},
    )


@router.post("/sync", status_code=202)
def trigger_sync(db: Session = Depends(get_db)):
    """Start an LL2 sync in a subprocess; poll `/admin/sync-status` with the returned `run_id`."""
    recover_stale_sync_state(db)

    active_run = get_active_sync_run(db)
    if active_run:
        return _conflict(active_run.run_id)

    lock = get_state(db, LOCK_RESOURCE)
    if lock and lock.is_locked:
        latest_run = get_latest_sync_run(db)
        return _conflict(latest_run.run_id if latest_run else None)

    launch_cooldown = get_launch_rate_limit_cooldown_seconds(db)
    if launch_cooldown and all(is_fresh(db, resource) for resource in STATIC_RESOURCES):
        return JSONResponse(
            status_code=429,
            content={
                "status": "rate_limited",
                "message": f"LL2 launch sync is rate-limited. Try again in about {launch_cooldown} seconds.",
                "resource": "launches",
                "retry_after_seconds": launch_cooldown,
            },
        )

    run_id = uuid4().hex
    create_sync_run(db, run_id)
    try:
        spawn_sync_subprocess(run_id)
    except OSError as exc:
        logger.error("Failed to spawn sync subprocess (run_id=%s): %s", run_id, exc)
        fail_sync_run(db, run_id, f"spawn_failed:{type(exc).__name__}:{exc}")
        raise HTTPException(status_code=500, detail="Failed to start sync worker") from exc
    return {"status": "started", "message": "Background sync scheduled", "run_id": run_id}


@router.get("/sync-status")
def get_sync_status(
    run_id: Optional[str] = Query(default=None, description="Optional sync run id"),
    db: Session = Depends(get_db),
):
    recover_stale_sync_state(db)

    run = (get_sync_run(db, run_id) if run_id else None) or get_active_sync_run(db) or get_latest_sync_run(db)
    last_completed = get_last_completed_sync_run(db)
    rate_limited_resources = rate_limit_waits(run)

    return {
        "status": "success",
        "is_sync_running": bool(run and run.is_active and run.status in RUNNING_STATUSES),
        "run": serialize_sync_run(run),
        "rate_limited_resources": rate_limited_resources,
        "retry_after_seconds": max(rate_limited_resources.values(), default=None),
        "last_synced_at": normalize_utc(last_completed.finished_at).isoformat() if last_completed else None,
    }
