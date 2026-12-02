import logging
from contextlib import contextmanager, nullcontext
from datetime import datetime, timedelta, timezone
from functools import partial
from typing import Callable, Iterator, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.services.ll2 import LL2Client
from app.services.sync.mappers import parse_ll2_date
from app.services.sync.resources import AGENCIES, LAUNCHES, PADS, ROCKETS, ResourceSpec, upsert
from app.services.sync.runs import update_sync_run
from app.services.sync.state import get_last_sync, set_last_sync

logger = logging.getLogger(__name__)

OnPage = Callable[[str, Optional[int]], None]


@contextmanager
def _tolerant_retries(client: LL2Client) -> Iterator[None]:
    """Raise the client's retry budget to at least the LL2_LAUNCHES_* values, restoring it afterwards."""
    floors = {
        "min_request_interval": settings.LL2_LAUNCHES_MIN_REQUEST_INTERVAL,
        "base_min_request_interval": settings.LL2_LAUNCHES_MIN_REQUEST_INTERVAL,
        "max_retries": settings.LL2_LAUNCHES_MAX_RETRIES,
        "max_wait_seconds": settings.LL2_LAUNCHES_MAX_WAIT_SECONDS,
        "max_request_duration": settings.LL2_LAUNCHES_MAX_REQUEST_DURATION,
    }
    original = {name: getattr(client, name) for name in floors}
    for name, floor in floors.items():
        setattr(client, name, max(original[name], floor))
    try:
        yield
    finally:
        for name, value in original.items():
            setattr(client, name, value)


def _resolve_incremental_baseline(db: Session, spec: ResourceSpec) -> Optional[datetime]:
    """The stored bookmark, else a lookback window if rows exist without one, else None (cold crawl)."""
    last_sync = get_last_sync(db, spec.name)
    if last_sync:
        return last_sync

    if db.query(spec.model.id).limit(1).first() is None:
        return None

    # Launches are high-volume: a tight window keeps recovery inside the quota.
    lookback_hours = min(settings.LL2_EXISTING_DATA_LOOKBACK_HOURS, 6)
    fallback = datetime.now(timezone.utc) - timedelta(hours=lookback_hours)
    logger.info(
        "No bookmark for %s but local data exists; using %s (%sh lookback)", spec.name, fallback, lookback_hours
    )
    return fallback


def _upsert_page(spec: ResourceSpec, db: Session, results: list[dict]) -> int:
    """Insert or update one page of items and commit it. Returns rows written."""
    items = [item for item in results if item.get("id")]
    refs = spec.prefetch(db, items) if spec.prefetch else {}
    count = upsert(db, spec.model, [m for item in items if (m := spec.mapper(item, refs)) is not None])
    db.commit()
    return count


def _page_max_timestamp(spec: ResourceSpec, results: list[dict]) -> Optional[datetime]:
    if not spec.updated_key:
        return None
    stamps = [stamp for item in results if (stamp := parse_ll2_date(item.get(spec.updated_key)))]
    return max(stamps, default=None)


async def _crawl_incremental(spec: ResourceSpec, client: LL2Client, db: Session, run_id: Optional[str]) -> int:
    """
    Page through rows changed since the bookmark, oldest change first, and
    advance the bookmark after every committed page. A run stopped at any point
    (rate limit, spent budget, crash) resumes from the last committed page.
    """
    baseline = _resolve_incremental_baseline(db, spec)
    fixed = {"limit": settings.LL2_SYNC_PAGE_LIMIT, "ordering": spec.order_by, **spec.params}
    if baseline is None and spec.cold_params:
        fixed.update(spec.cold_params())

    count = 0
    offset = 0
    while True:
        update_sync_run(db, run_id, current_resource=spec.name, message=f"Syncing {spec.name} changed since {baseline}")

        params = {**fixed, "offset": offset}
        if baseline:
            params[spec.baseline_param] = baseline.isoformat()
        data = await client.get_page(spec.endpoint, params)
        results = data.get("results", [])
        if not results:
            break

        count += _upsert_page(spec, db, results)

        page_max = _page_max_timestamp(spec, results)
        if page_max and (baseline is None or page_max > baseline):
            set_last_sync(db, spec.name, page_max)
            # The filter is inclusive, so rows at exactly `page_max` come back
            # once more on the next page; upserting them again is harmless.
            baseline, offset = page_max, 0
        else:
            # A whole page at one timestamp: step past it by offset instead.
            offset += len(results)

        if not data.get("next"):
            break

    logger.info("Synced %s %s (incremental)", count, spec.name)
    return count


async def _crawl_full(
    spec: ResourceSpec,
    client: LL2Client,
    db: Session,
    run_id: Optional[str],
    offset: int,
    on_page: Optional[OnPage],
) -> int:
    """Read every row by offset; `offset`/`on_page` let the seed tool resume from a checkpoint."""
    count = 0
    newest: Optional[datetime] = None
    while True:
        update_sync_run(db, run_id, current_resource=spec.name, message=f"Syncing {spec.name} page at offset {offset}")

        params = {"limit": settings.LL2_SYNC_PAGE_LIMIT, "offset": offset, **spec.params}
        data = await client.get_page(spec.endpoint, params)
        results = data.get("results", [])
        if not results:
            break

        count += _upsert_page(spec, db, results)
        page_max = _page_max_timestamp(spec, results)
        if page_max and (newest is None or page_max > newest):
            newest = page_max

        offset += len(results)
        next_offset = offset if data.get("next") else None
        if on_page:
            on_page(spec.name, next_offset)
        if next_offset is None:
            break

    # Resources without timestamps bookmark the time of the crawl instead.
    set_last_sync(db, spec.name, newest or datetime.now(timezone.utc))
    logger.info("Synced %s %s (full)", count, spec.name)
    return count


async def crawl(
    spec: ResourceSpec,
    client: LL2Client,
    db: Session,
    run_id: Optional[str] = None,
    start_offset: int = 0,
    on_page: Optional[OnPage] = None,
    full_crawl: bool = False,
) -> int:
    """Sync one LL2 resource: incrementally where LL2 supports it, else in full.

    `full_crawl=True` (the seed snapshot builder) reads even launches' whole history by offset."""
    with _tolerant_retries(client) if spec.tolerant_retries else nullcontext():
        if spec.baseline_param and not full_crawl and not start_offset:
            return await _crawl_incremental(spec, client, db, run_id)
        return await _crawl_full(spec, client, db, run_id, start_offset, on_page)


# The entry points tools/build_seed_snapshot.py imports.
sync_agencies = partial(crawl, AGENCIES)
sync_pads = partial(crawl, PADS)
sync_rockets = partial(crawl, ROCKETS)
sync_launches = partial(crawl, LAUNCHES)
