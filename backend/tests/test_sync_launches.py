import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.models.agency import Agency
from app.models.launch import Launch
from app.models.pad import Pad
from app.models.rockets import Rocket
from app.models.sync_state import SyncState
from app.utils.query_counter import QueryCounter
from app.utils.time import normalize_utc
from app.workers.sync_worker import sync_launches


class MockClient:
    def __init__(self, pages):
        self.pages = pages
        self.calls = 0
        self.params_seen = []
        # sync_launches temporarily widens these rate-limit budgets on whatever
        # client it's given, then restores them - a real LL2Client always has them.
        self.min_request_interval = 0.0
        self.base_min_request_interval = 0.0
        self.max_retries = 1
        self.max_wait_seconds = 1
        self.max_request_duration = 1

    async def get_launches(self, params=None, limit=None, offset=None):
        self.params_seen.append(dict(params or {}))
        if self.calls < len(self.pages):
            page = self.pages[self.calls]
        else:
            page = {"results": [], "count": 0}
        self.calls += 1
        return page


@pytest.fixture
def in_memory_db():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    # Create only tables we need
    Agency.__table__.create(bind=engine, checkfirst=True)
    Pad.__table__.create(bind=engine, checkfirst=True)
    Rocket.__table__.create(bind=engine, checkfirst=True)
    Launch.__table__.create(bind=engine, checkfirst=True)
    SyncState.__table__.create(bind=engine, checkfirst=True)
    Session = sessionmaker(bind=engine)
    session = Session()
    try:
        yield session
    finally:
        session.close()


def make_pages(n, prefix, updated_ts):
    page = {"results": [], "count": n}
    for i in range(1, n + 1):
        page["results"].append(
            {
                "id": f"{prefix}-{i}",
                "name": f"{prefix} {i}",
                "net": updated_ts,
                "pad": {"id": i},
                "rocket": {"configuration": {"id": i}},
                "launch_service_provider": {"id": i},
                "updated": updated_ts,
            }
        )
    return [page]


def make_pages_last_updated(n, prefix, net_ts, last_updated_ts):
    page = {"results": [], "count": n}
    for i in range(1, n + 1):
        page["results"].append(
            {
                "id": f"{prefix}-{i}",
                "name": f"{prefix} {i}",
                "net": net_ts,
                # LL2 2.3.0's real field name - `updated`/`modified` do not exist.
                "last_updated": last_updated_ts,
            }
        )
    return [page]


def test_launches_sync_bounds_request_to_recent_window(in_memory_db):
    """A cold crawl must be bounded by NET, not the whole ~8k-row collection."""
    db = in_memory_db
    now = datetime.now(timezone.utc)

    client = MockClient(make_pages_last_updated(1, "Launch", now.isoformat(), now.isoformat()))
    asyncio.run(sync_launches(client, db))

    assert client.params_seen, "sync_launches never issued a request"
    first = client.params_seen[0]
    assert "net__gte" in first, "launches crawl is not bounded by NET"
    # No prior baseline -> no updated filter, but still bounded by NET.
    assert "last_updated__gte" not in first
    assert "updated__gte" not in first


def test_launches_full_crawl_is_not_windowed(in_memory_db):
    """The seed-snapshot builder needs the whole collection, so it opts out."""
    db = in_memory_db
    now = datetime.now(timezone.utc)

    client = MockClient(make_pages_last_updated(1, "Launch", now.isoformat(), now.isoformat()))
    asyncio.run(sync_launches(client, db, full_crawl=True))

    first = client.params_seen[0]
    assert "net__gte" not in first


def test_launches_sync_uses_last_updated_baseline(in_memory_db):
    """The request filter must use LL2's real `last_updated` field name."""
    db = in_memory_db
    baseline = datetime.now(timezone.utc) - timedelta(days=1)
    db.add(SyncState(resource="launches", last_synced_at=baseline))
    db.commit()

    now = datetime.now(timezone.utc)
    client = MockClient(make_pages_last_updated(1, "Launch", now.isoformat(), now.isoformat()))
    asyncio.run(sync_launches(client, db))

    first = client.params_seen[0]
    assert first.get("last_updated__gte") == baseline.isoformat()
    assert "updated__gte" not in first

    # The baseline must advance to the newest `last_updated` we saw, otherwise
    # every run re-requests the same records.
    stored = db.query(SyncState).filter(SyncState.resource == "launches").first()
    assert stored is not None
    assert normalize_utc(stored.last_synced_at) == now


def test_launches_query_count(in_memory_db):
    db = in_memory_db
    now = datetime.now(timezone.utc).isoformat()

    pages = make_pages(200, "Launch", now)
    client = MockClient(pages)

    # Ensure there are matching referenced objects pre-inserted to avoid extra lookups
    for i in range(1, 201):
        db.add(Agency(ll2_id=i, name=f"A{i}"))
        db.add(Pad(ll2_id=i, name=f"P{i}", latitude=1.0, longitude=1.0))
        db.add(Rocket(ll2_id=i, name=f"R{i}"))
    db.commit()

    engine = db.bind
    with QueryCounter(engine) as qc:
        asyncio.run(sync_launches(client, db))

    # Expect a small, bounded number of statements (prefetches + upsert + state update)
    assert qc.count <= 20, f"Too many SQL statements: {qc.count}"
