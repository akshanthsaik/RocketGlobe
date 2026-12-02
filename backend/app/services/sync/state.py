from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.time import normalize_utc
from app.models import SyncState

LOCK_RESOURCE = "sync_all"
SYNC_LOCK_TTL_SECONDS = 60 * 60


def get_state(db: Session, resource: str) -> Optional[SyncState]:
    return db.query(SyncState).filter(SyncState.resource == resource).first()


def get_last_sync(db: Session, resource: str) -> Optional[datetime]:
    row = get_state(db, resource)
    return normalize_utc(row.last_synced_at) if row else None


def set_last_sync(db: Session, resource: str, ts: datetime) -> None:
    row = get_state(db, resource) or SyncState(resource=resource)
    row.last_synced_at = ts
    db.add(row)
    db.commit()


def is_fresh(db: Session, resource: str) -> bool:
    """Whether a static resource was fully read within LL2_STATIC_RESOURCES_MIN_INTERVAL."""
    last_sync = get_last_sync(db, resource)
    interval = timedelta(seconds=settings.LL2_STATIC_RESOURCES_MIN_INTERVAL)
    return last_sync is not None and datetime.now(timezone.utc) - last_sync < interval


def acquire_sync_lock(db: Session, owner: str) -> bool:
    """Take the sync lock, overriding a holder only once its lock is older than the TTL."""
    now = datetime.now(timezone.utc)
    try:
        row = get_state(db, LOCK_RESOURCE) or SyncState(resource=LOCK_RESOURCE, is_locked=False)
        if row.is_locked:
            locked_at = normalize_utc(row.locked_at)
            # Unknown lock age stays locked until stale-lock recovery clears it.
            if locked_at is None or now - locked_at < timedelta(seconds=SYNC_LOCK_TTL_SECONDS):
                return False
        row.is_locked, row.lock_owner, row.locked_at = True, owner, now
        db.add(row)
        db.commit()
        return True
    except SQLAlchemyError:
        db.rollback()
        return False


def release_sync_lock(db: Session, owner: str) -> None:
    try:
        row = get_state(db, LOCK_RESOURCE)
        if row and row.lock_owner == owner:
            row.is_locked, row.lock_owner, row.locked_at = False, None, None
            db.commit()
    except SQLAlchemyError:
        db.rollback()
