import logging
import os
import sys
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.time import normalize_utc
from app.models import SyncRun
from app.services.sync.state import LOCK_RESOURCE, SYNC_LOCK_TTL_SECONDS, get_state

logger = logging.getLogger(__name__)

RUNNING_STATUSES = ("queued", "running")

# Guards a stored `_rate_limited` wait against garbage only. The real LL2 wait can exceed the
# client's fail-fast cap (which bounds one request's retries) and must reach callers uncapped.
RATE_LIMIT_SANITY_CEILING_SECONDS = 24 * 60 * 60


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _owner_pid(owner: Optional[str]) -> Optional[int]:
    """Pid from a `"<label>:pid:<pid>"` lock_owner; any other format means "pid unknown", not "dead"."""
    try:
        return int(owner.rsplit(":pid:", 1)[1]) if owner and ":pid:" in owner else None
    except ValueError:
        return None


def _is_pid_alive(pid: int) -> bool:
    if sys.platform != "win32":
        try:
            os.kill(pid, 0)
        except OSError:
            return False
        return True

    # os.kill(pid, 0) on Windows can fail for a live worker (permissions, job
    # states) and wrongly trip stale-lock recovery, so ask OpenProcess instead.
    import ctypes

    kernel32 = ctypes.windll.kernel32
    handle = kernel32.OpenProcess(0x1000, 0, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if handle:
        kernel32.CloseHandle(handle)
        return True
    return kernel32.GetLastError() == 5  # ERROR_ACCESS_DENIED: it exists, we just can't open it


def serialize_sync_run(run: Optional[SyncRun]) -> Optional[dict[str, Any]]:
    if not run:
        return None

    def iso(value: Optional[datetime]) -> Optional[str]:
        return value.isoformat() if value else None

    return {
        "run_id": run.run_id,
        "status": run.status,
        "is_active": bool(run.is_active),
        "current_resource": run.current_resource,
        "progress_done": run.progress_done,
        "progress_total": run.progress_total,
        "stats": run.stats or {},
        "message": run.message,
        "error": run.error,
        "started_at": iso(run.started_at),
        "updated_at": iso(run.updated_at),
        "finished_at": iso(run.finished_at),
    }


def rate_limit_waits(run: Optional[SyncRun]) -> dict[str, int]:
    """The positive LL2 waits a run recorded under `stats._rate_limited`, by resource."""
    raw = (run.stats or {}).get("_rate_limited") if run else None
    waits = {}
    for resource, value in (raw if isinstance(raw, dict) else {}).items():
        try:
            seconds = min(int(float(value)), RATE_LIMIT_SANITY_CEILING_SECONDS)
        except (TypeError, ValueError):
            continue
        if seconds > 0:
            waits[str(resource)] = seconds
    return waits


def get_sync_run(db: Session, run_id: str) -> Optional[SyncRun]:
    return db.query(SyncRun).filter(SyncRun.run_id == run_id).first()


def get_latest_sync_run(db: Session) -> Optional[SyncRun]:
    return db.query(SyncRun).order_by(SyncRun.started_at.desc()).first()


def get_last_completed_sync_run(db: Session) -> Optional[SyncRun]:
    """The newest run that fetched data. Failed and blocked runs fetched nothing."""
    return (
        db.query(SyncRun)
        .filter(SyncRun.status.in_(("success", "partial")), SyncRun.finished_at.isnot(None))
        .order_by(SyncRun.finished_at.desc())
        .first()
    )


def get_active_sync_run(db: Session) -> Optional[SyncRun]:
    return (
        db.query(SyncRun)
        .filter(SyncRun.is_active.is_(True), SyncRun.status.in_(RUNNING_STATUSES))
        .order_by(SyncRun.started_at.desc())
        .first()
    )


def create_sync_run(db: Session, run_id: str) -> None:
    db.add(SyncRun(run_id=run_id, stats={}, message="Sync queued"))
    db.commit()


def update_sync_run(db: Session, run_id: Optional[str], **updates: Any) -> None:
    """Set fields on a run; a no-op without a run_id (the seed tool crawls without one).

    A failed write is rolled back and dropped, so progress bookkeeping never aborts a sync."""
    if not run_id:
        return
    try:
        run = get_sync_run(db, run_id)
        if run:
            for key, value in updates.items():
                setattr(run, key, value)
            db.commit()
    except SQLAlchemyError:
        db.rollback()


def finish_sync_run(
    db: Session,
    run_id: Optional[str],
    status: str,
    message: str,
    error: Optional[str] = None,
    stats: Optional[dict] = None,
) -> None:
    updates = {"stats": stats} if stats is not None else {}
    update_sync_run(
        db, run_id, status=status, message=message, error=error, is_active=False, finished_at=_utcnow(), **updates
    )


def fail_sync_run(db: Session, run_id: str, error: str) -> None:
    finish_sync_run(db, run_id, "failed", "Sync failed", error=error)


def recover_stale_sync_state(db: Session, ttl_seconds: int = SYNC_LOCK_TTL_SECONDS) -> dict[str, int]:
    """Fail runs whose heartbeat stopped or whose lock owner died, and free a stale lock."""
    now = _utcnow()
    stale_before = now - timedelta(seconds=ttl_seconds)
    lock = get_state(db, LOCK_RESOURCE)
    owner_pid = _owner_pid(lock.lock_owner) if lock else None
    owner_dead = bool(owner_pid) and not _is_pid_alive(owner_pid)

    stale_runs = 0
    active_runs = 0
    runs = db.query(SyncRun).filter(SyncRun.is_active.is_(True), SyncRun.status.in_(RUNNING_STATUSES)).all()
    for run in runs:
        heartbeat = normalize_utc(run.updated_at or run.started_at)
        if heartbeat >= stale_before and not owner_dead:
            active_runs += 1
            continue
        if heartbeat < stale_before:
            run.message = "Sync marked stale after inactivity"
            run.error = "Sync run was inactive past stale timeout window"
        else:
            run.message = "Sync owner process is no longer alive"
            run.error = f"Lock owner pid {owner_pid} not found"
        run.status, run.is_active, run.finished_at = "failed", False, now
        stale_runs += 1

    cleared_locks = 0
    if lock and lock.is_locked:
        locked_at = normalize_utc(lock.locked_at)
        if owner_dead:
            lock_is_stale = True
        elif locked_at is None:
            # Unknown lock age only survives while a run is still heartbeating.
            lock_is_stale = active_runs == 0
        else:
            lock_is_stale = locked_at <= stale_before
        if lock_is_stale:
            lock.is_locked, lock.lock_owner, lock.locked_at = False, None, None
            cleared_locks = 1

    if stale_runs or cleared_locks:
        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            return {"stale_runs": 0, "cleared_locks": 0}
    return {"stale_runs": stale_runs, "cleared_locks": cleared_locks}


def get_launch_rate_limit_cooldown_seconds(db: Session) -> Optional[int]:
    """Seconds remaining on the most recent LL2 launches rate-limit window, if any."""
    now = _utcnow()
    for run in db.query(SyncRun).order_by(SyncRun.started_at.desc()).limit(10).all():
        wait = rate_limit_waits(run).get("launches")
        if not wait:
            continue
        baseline = normalize_utc(run.finished_at or run.updated_at or run.started_at)
        remaining = int(round(wait - (now - baseline).total_seconds()))
        if remaining > 0:
            return remaining
    return None
