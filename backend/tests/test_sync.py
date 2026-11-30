import asyncio
from datetime import datetime, timezone

import pytest
from factories import ago, ll2_agency, ll2_launch, ll2_pad, ll2_rocket
from helpers import QueryCounter

from app.core.time import normalize_utc
from app.models import Agency, Launch, Pad, Rocket, SyncRun, SyncState
from app.services.ll2 import LL2RateLimitError
from app.services.sync.crawl import sync_agencies, sync_launches
from app.services.sync.lock import acquire_sync_lock
from app.services.sync.mappers import parse_ll2_date
from app.services.sync.runner import sync_all
from app.services.sync.runs import create_sync_run


def crawl(ll2, db, sync_fn=sync_launches):
    async def go():
        client = ll2.client()
        try:
            return await sync_fn(client, db)
        finally:
            await client.close()

    return asyncio.run(go())


def bookmark(db, resource="launches"):
    row = db.query(SyncState).filter_by(resource=resource).first()
    return normalize_utc(row.last_synced_at) if row else None


def launches(count, prefix="l"):
    """Launches updated one minute apart, oldest first, as LL2 returns them."""
    return [ll2_launch(f"{prefix}{i}", last_updated=ago(hours=48, minutes=-i)) for i in range(count)]


def stamp(launch):
    return parse_ll2_date(launch["last_updated"])


# --- launches ---------------------------------------------------------------


def test_cold_crawl_is_windowed_and_stores_launches_with_references(ll2, db):
    launch = ll2_launch("a", pad=ll2_pad(7, name="New Pad"), status="Go")
    ll2.queue("launches", [launch])

    assert crawl(ll2, db) == 1

    request = ll2.requests_to("launches")[0]
    assert request["ordering"] == "last_updated" and "net__gte" in request
    assert request["mode"] == "detailed"  # the only mode carrying webcast links
    assert "last_updated__gte" not in request

    stored = db.query(Launch).one()
    pad = db.query(Pad).filter_by(ll2_id=7).one()
    assert (stored.status_abbrev, stored.status_id, stored.pad_id) == ("Go", 1, pad.id)
    assert stored.rocket_id is not None and stored.agency_id is not None
    assert bookmark(db) == stamp(launch)


def test_stopped_crawl_resumes_from_its_last_committed_page(ll2, db):
    rows = launches(150)
    ll2.queue("launches", rows[:100])
    ll2.queue("launches", rows[100:])
    ll2.quota = 1

    with pytest.raises(LL2RateLimitError):
        crawl(ll2, db)
    assert db.query(Launch).count() == 100
    assert bookmark(db) == stamp(rows[99])

    ll2.quota, ll2.requests = 15, []
    crawl(ll2, db)

    assert db.query(Launch).count() == 150
    assert parse_ll2_date(ll2.requests_to("launches")[0]["last_updated__gte"]) == stamp(rows[99])


def test_a_full_page_at_one_timestamp_is_stepped_past_by_offset(ll2, db):
    same = ago(hours=3)
    ties = [ll2_launch(f"t{i}", last_updated=same) for i in range(150)]
    ll2.queue("launches", ties[:100], more=True)
    ll2.queue("launches", ties[:100], more=True)  # the inclusive filter returns them again
    ll2.queue("launches", ties[100:], more=False)

    crawl(ll2, db)

    offsets = [params["offset"] for params in ll2.requests_to("launches")]
    assert offsets == ["0", "0", "100"]
    assert db.query(Launch).count() == 150


def test_stub_references_never_overwrite_richer_rows(ll2, db):
    db.add(Agency(ll2_id=1, name="Agency 1", country_code="US", logo_url="https://logo"))
    db.add(Rocket(ll2_id=1, name="Rocket 1", length=70.0, leo_capacity=22800))
    db.add(Pad(ll2_id=1, name="Pad 1", latitude=1, longitude=1, total_launch_count=3))
    db.commit()
    ll2.queue("launches", [ll2_launch("a", pad=ll2_pad(1, total_launch_count=4))])

    crawl(ll2, db)

    agency, rocket, pad = db.query(Agency).one(), db.query(Rocket).one(), db.query(Pad).one()
    assert (agency.country_code, agency.logo_url) == ("US", "https://logo")
    assert (rocket.length, rocket.leo_capacity) == (70.0, 22800)
    assert pad.total_launch_count == 4


def test_a_page_costs_a_bounded_number_of_statements(ll2, db):
    ll2.queue("launches", launches(100))
    with QueryCounter(db.bind) as statements:
        crawl(ll2, db)
    assert statements.count <= 25, statements.count


# --- static resources -------------------------------------------------------


def test_static_resources_are_read_in_full_without_ignored_filters(ll2, db):
    agencies = [ll2_agency(i) for i in range(1, 251)]
    for start in (0, 100, 200):
        ll2.queue("agencies", agencies[start : start + 100])

    crawl(ll2, db, sync_agencies)

    requests = ll2.requests_to("agencies")
    assert len(requests) == 3
    assert not any(key.endswith("__gte") for params in requests for key in params)
    assert db.query(Agency).count() == 250
    assert bookmark(db, "agencies") is not None


# --- whole runs -------------------------------------------------------------


def full_run(db):
    create_sync_run(db, "run")
    asyncio.run(sync_all(db, run_id="run"))
    return db.query(SyncRun).filter_by(run_id="run").one()


def test_spent_quota_sends_nothing_and_reports_the_wait(ll2, db):
    ll2.used, ll2.retry_after = 15, 1200

    run = full_run(db)

    assert ll2.requests == []
    assert run.status == "partial"
    assert run.stats["_rate_limited"] == {"launches": 1200}


def test_launches_go_first_then_due_static_resources(ll2, db):
    ll2.queue("launches", [ll2_launch("a")])
    ll2.queue("agencies", [ll2_agency(5)])
    ll2.queue("pads", [ll2_pad(5)])
    ll2.queue("launcher_configurations", [ll2_rocket(5)])

    run = full_run(db)

    assert [r.endpoint for r in ll2.requests] == ["launches", "agencies", "pads", "launcher_configurations"]
    assert run.status == "success"
    assert [run.stats[k] for k in ("launches", "agencies", "pads", "rockets")] == [1, 1, 1, 1]


def test_static_refresh_waits_for_its_interval_and_for_quota(ll2, db):
    db.add(SyncState(resource="agencies", last_synced_at=datetime.now(timezone.utc)))
    db.commit()
    ll2.queue("launches", [ll2_launch("a")])
    ll2.quota = 2  # a budget of 1: the launch page spends all of it

    run = full_run(db)

    assert [r.endpoint for r in ll2.requests] == ["launches"]
    assert run.status == "partial"
    assert run.stats["_skipped"] == ["agencies", "pads:budget", "rockets:budget"]


def test_a_rate_limit_stops_the_run_and_keeps_the_bookmark(ll2, db):
    ll2.throttle_status = 500  # unreadable: the run falls back on LL2's own 429s
    rows = launches(150)
    ll2.queue("launches", rows[:100])
    ll2.queue("launches", rows[100:])
    ll2.quota = 1

    run = full_run(db)

    assert {r.endpoint for r in ll2.requests} == {"launches"}
    assert run.status == "partial" and run.stats["_rate_limited"] == {"launches": 3600}
    assert bookmark(db) == stamp(rows[99])


def test_a_held_lock_blocks_the_run(ll2, db):
    acquire_sync_lock(db, "sync_all", "someone-else:pid:1")

    assert full_run(db).status == "blocked"
    assert ll2.requests == []
