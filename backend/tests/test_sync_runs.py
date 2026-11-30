from datetime import datetime, timedelta, timezone

import pytest

from app.models import SyncRun, SyncState
from app.services.sync.runs import (
    RATE_LIMIT_SANITY_CEILING_SECONDS,
    get_launch_rate_limit_cooldown_seconds,
    recover_stale_sync_state,
)

NOW = datetime.now(timezone.utc)


def add_run(db, run_id="run", **fields):
    defaults = dict(status="partial", is_active=False, stats={}, started_at=NOW, finished_at=NOW)
    db.add(SyncRun(run_id=run_id, **{**defaults, **fields}))
    db.commit()


@pytest.mark.parametrize(
    "stored_wait, low, high",
    [
        # The real LL2 wait is reported, not the client's fail-fast cap.
        (3131.0, 3125, 3131),
        # A garbage value is still capped, at a generous ceiling.
        (RATE_LIMIT_SANITY_CEILING_SECONDS * 10, 1, RATE_LIMIT_SANITY_CEILING_SECONDS),
    ],
)
def test_launch_cooldown_reports_the_stored_wait(db, stored_wait, low, high):
    add_run(db, stats={"_rate_limited": {"launches": stored_wait}})
    assert low <= get_launch_rate_limit_cooldown_seconds(db) <= high


def test_no_cooldown_once_the_window_has_passed(db):
    add_run(db, stats={"_rate_limited": {"launches": 60}}, finished_at=NOW - timedelta(minutes=5))
    assert get_launch_rate_limit_cooldown_seconds(db) is None


def test_recovery_fails_silent_runs_and_frees_a_dead_owners_lock(db):
    add_run(db, "silent", status="running", is_active=True, started_at=NOW - timedelta(hours=2), finished_at=None)
    db.query(SyncRun).filter_by(run_id="silent").update({"updated_at": NOW - timedelta(hours=2)})
    db.add(SyncState(resource="sync_all", is_locked=True, lock_owner="sync_all:pid:999999", locked_at=NOW))
    db.commit()

    recovered = recover_stale_sync_state(db, ttl_seconds=3600)

    assert recovered == {"stale_runs": 1, "cleared_locks": 1}
    assert db.query(SyncRun).filter_by(run_id="silent").one().status == "failed"
    assert db.query(SyncState).filter_by(resource="sync_all").one().is_locked is False


def test_recovery_leaves_a_live_run_alone(db):
    add_run(db, "live", status="running", is_active=True, finished_at=None)
    db.add(SyncState(resource="sync_all", is_locked=True, lock_owner="sync_all:pid:not-a-pid", locked_at=NOW))
    db.commit()

    assert recover_stale_sync_state(db, ttl_seconds=3600) == {"stale_runs": 0, "cleared_locks": 0}
