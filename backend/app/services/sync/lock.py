from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.time import normalize_utc
from app.models import SyncState

SYNC_LOCK_TTL_SECONDS = 60 * 60


def acquire_sync_lock(db: Session, resource: str, owner: str, ttl_seconds: int = SYNC_LOCK_TTL_SECONDS) -> bool:
    """Take the lock row for `resource`, overriding it only once it is older than `ttl_seconds`."""
    now = datetime.now(timezone.utc)

    try:
        row = db.query(SyncState).filter(SyncState.resource == resource).with_for_update().first()
        if not row:
            row = SyncState(resource=resource, last_synced_at=None, is_locked=False)
            db.add(row)
            db.commit()
            db.refresh(row)

        if row.is_locked:
            locked_at = normalize_utc(row.locked_at)

            if locked_at is None:
                # Unknown lock age stays locked until stale-lock recovery clears it.
                return False

            if (now - locked_at) < timedelta(seconds=ttl_seconds):
                return False

        row.is_locked = True
        row.lock_owner = owner
        row.locked_at = now
        db.commit()
        return True

    except SQLAlchemyError:
        db.rollback()
        return False


def release_sync_lock(db: Session, resource: str, owner: str) -> bool:
    """Release the lock for `resource` only if `owner` holds it."""
    try:
        row = db.query(SyncState).filter(SyncState.resource == resource).first()
        if not row:
            return False
        if row.lock_owner != owner:
            return False
        row.is_locked = False
        row.lock_owner = None
        row.locked_at = None
        db.commit()
        return True
    except SQLAlchemyError:
        db.rollback()
        return False
