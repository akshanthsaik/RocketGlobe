from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest

from app.core.config import settings
from app.models import Launch, Pad, SyncRun, SyncState

T0 = datetime(2025, 1, 1, tzinfo=timezone.utc)


def test_launches_page_newest_first_with_a_stable_tiebreak(api, app_db):
    for ll2_id, days in [("a", 0), ("b", 1), ("c", 1)]:
        app_db.add(Launch(ll2_id=ll2_id, name=ll2_id, net=T0 + timedelta(days=days), status_abbrev="Success"))
    app_db.commit()

    first = api.get("/api/launches/?limit=2").json()
    rest = api.get("/api/launches/?limit=2&skip=2").json()

    assert [launch["ll2_id"] for launch in first + rest] == ["c", "b", "a"]
    assert first[0]["status_abbrev"] == "Success"


def test_detail_routes_return_404_for_unknown_ids(api):
    response = api.get("/api/pads/999")
    assert response.status_code == 404
    assert response.json()["message"] == "Pad not found"
    assert api.get("/no/such/route").json()["message"] == "Endpoint not found"


def test_health_reports_counts(api, app_db):
    app_db.add(Pad(ll2_id=1, name="Pad", latitude=0, longitude=0))
    app_db.commit()
    assert api.get("/health").json()["data"]["pads"] == 1


def test_sync_is_accepted_then_conflicts_while_running(api):
    # The real subprocess would hit live LL2 and spend its quota.
    with patch("app.api.routes.admin.spawn_sync_subprocess") as spawn:
        accepted = api.post("/admin/sync")
        conflict = api.post("/admin/sync")

    assert accepted.status_code == 202 and spawn.call_count == 1
    assert conflict.status_code == 409
    assert conflict.json()["run_id"] == accepted.json()["run_id"]

    status = api.get(f"/admin/sync-status?lightweight=true&run_id={accepted.json()['run_id']}").json()
    assert status["is_sync_running"] is True and status["data_counts"] is None
    assert status["last_synced_at"] is None


@pytest.mark.parametrize("outcome, reported", [("success", True), ("partial", True), ("failed", False)])
def test_last_synced_at_counts_only_runs_that_fetched_data(api, app_db, outcome, reported):
    finished = datetime(2026, 11, 30, 9, 30, tzinfo=timezone.utc)
    app_db.add(SyncRun(run_id="r", status=outcome, is_active=False, started_at=finished, finished_at=finished))
    app_db.commit()

    last = api.get("/admin/sync-status?lightweight=true").json()["last_synced_at"]

    assert (datetime.fromisoformat(last) == finished) if reported else last is None


def test_sync_conflicts_while_the_lock_is_held(api, app_db):
    app_db.add(SyncState(resource="sync_all", is_locked=True, lock_owner="x", locked_at=datetime.now(timezone.utc)))
    app_db.commit()
    with patch("app.api.routes.admin.spawn_sync_subprocess"):
        assert api.post("/admin/sync").status_code == 409


@pytest.mark.parametrize("token, sent, expected", [("", None, 200), ("s3cret", None, 401), ("s3cret", "s3cret", 200)])
def test_admin_token_is_enforced_when_set(api, monkeypatch, token, sent, expected):
    monkeypatch.setattr(settings, "ADMIN_TOKEN", token)
    headers = {"X-Admin-Token": sent} if sent else {}
    assert api.get("/admin/sync-status", headers=headers).status_code == expected


def test_admin_is_loopback_only(api, monkeypatch):
    monkeypatch.delenv("PYTEST_VERSION")
    assert api.get("/admin/sync-status").status_code == 403
