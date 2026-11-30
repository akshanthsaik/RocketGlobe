import logging
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional
from urllib.parse import parse_qs, urlparse

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.time import normalize_utc
from app.services.ll2 import LL2Client
from app.services.sync.mappers import parse_ll2_date
from app.services.sync.resources import AGENCIES, LAUNCHES, PADS, ROCKETS, ResourceSpec
from app.services.sync.runs import update_sync_run
from app.services.sync.state import get_last_sync, set_last_sync

logger = logging.getLogger(__name__)

OnPage = Callable[[str, Optional[int]], None]


def _get_next_offset(
    data: dict,
    current_offset: int,
    fallback_step: int,
    received_count: int,
) -> Optional[int]:
    """Offset of the next page from LL2's `next` link, else by counting; None when done."""
    next_url = data.get("next")
    if isinstance(next_url, str) and next_url:
        try:
            query = parse_qs(urlparse(next_url).query)
            raw_offset = query.get("offset")
            if raw_offset:
                next_offset = int(raw_offset[0])
                return next_offset if next_offset > current_offset else None
        except Exception:
            pass

    if received_count <= 0:
        return None

    step = received_count or fallback_step
    next_offset = current_offset + step

    total = data.get("count")
    if isinstance(total, int) and next_offset >= total:
        return None

    return next_offset


def _touch_sync_run(
    db: Session,
    run_id: Optional[str],
    *,
    current_resource: Optional[str] = None,
    message: Optional[str] = None,
    progress_done: Optional[int] = None,
    progress_total: Optional[int] = None,
    stats: Optional[dict] = None,
) -> None:
    """Update only the given fields of the run; a no-op without a run_id."""
    if not run_id:
        return

    payload = {
        key: value
        for key, value in {
            "current_resource": current_resource,
            "message": message,
            "progress_done": progress_done,
            "progress_total": progress_total,
            "stats": stats,
        }.items()
        if value is not None
    }
    if payload:
        update_sync_run(db, run_id, **payload)


def _should_skip_static_resource(db: Session, resource_name: str) -> bool:
    if resource_name == "launches":
        return False

    last_sync = normalize_utc(get_last_sync(db, resource_name))
    if last_sync is None:
        return False

    age = datetime.now(timezone.utc) - last_sync
    return age < timedelta(seconds=settings.LL2_STATIC_RESOURCES_MIN_INTERVAL)


def _resolve_incremental_baseline(db: Session, resource_name: str, model_cls) -> Optional[datetime]:
    """The stored bookmark, else a lookback window if rows exist without one, else None (cold crawl)."""
    last_sync = normalize_utc(get_last_sync(db, resource_name))
    if last_sync:
        return last_sync

    if db.query(model_cls.id).limit(1).first() is None:
        return None

    # Launches are high-volume: a tight window keeps recovery inside the quota.
    lookback_hours = min(settings.LL2_EXISTING_DATA_LOOKBACK_HOURS, 6)
    fallback = datetime.now(timezone.utc) - timedelta(hours=lookback_hours)
    logger.info(
        "No sync_state baseline for %s but local data exists; using %s (%sh lookback)",
        resource_name,
        fallback.isoformat(),
        lookback_hours,
    )
    return fallback


def _upsert_page(spec: ResourceSpec, db: Session, results: list[dict]) -> int:
    """Insert or update one page of items and commit it. Returns rows written."""
    ids = [item.get("id") for item in results if spec.has_id(item.get("id"))]
    existing = {}
    if ids:
        rows = db.query(spec.model).filter(spec.model.ll2_id.in_(ids)).all()
        existing = {r.ll2_id: r.id for r in rows}

    refs = spec.prefetch(db, results)

    inserts, updates = [], []
    for item in results:
        item_id = item.get("id")
        if not spec.has_id(item_id):
            continue
        mapping = spec.mapper(item, refs)
        if mapping is None:
            continue
        if item_id in existing:
            updates.append({**mapping, "id": existing[item_id]})
        else:
            inserts.append(mapping)

    if inserts:
        db.bulk_insert_mappings(spec.model, inserts)
    if updates:
        db.bulk_update_mappings(spec.model, updates)
    db.commit()
    return len(inserts) + len(updates)


def _page_max_timestamp(spec: ResourceSpec, results: list[dict]) -> Optional[datetime]:
    stamps = [parse_ll2_date(item.get(spec.updated_key)) for item in results] if spec.updated_key else []
    stamps = [stamp for stamp in stamps if stamp]
    return max(stamps) if stamps else None


async def _crawl_incremental(spec: ResourceSpec, client: LL2Client, db: Session, run_id: Optional[str]) -> int:
    """
    Page through rows changed since the bookmark, oldest change first, and
    advance the bookmark after every committed page. A run stopped at any point
    (rate limit, spent budget, crash) resumes from the last committed page.
    """
    limit = settings.LL2_SYNC_PAGE_LIMIT
    baseline = _resolve_incremental_baseline(db, spec.name, spec.model)
    fixed = {"limit": limit, "ordering": spec.order_by, **spec.params}
    if baseline is None:
        fixed.update(spec.cold_params())
    fetch = getattr(client, spec.fetch_method)

    count = 0
    offset = 0
    while True:
        _touch_sync_run(db, run_id, current_resource=spec.name, message=f"Syncing {spec.name} changed since {baseline}")

        params = {**fixed, "offset": offset}
        if baseline:
            params[spec.baseline_param] = baseline.isoformat()
        data = await fetch(params=params)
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
    start_offset: int,
    on_page: Optional[OnPage],
) -> int:
    """Read every row by offset; `start_offset`/`on_page` let the seed tool resume from a checkpoint."""
    limit = settings.LL2_SYNC_PAGE_LIMIT
    fetch = getattr(client, spec.fetch_method)

    count = 0
    offset = start_offset
    newest: Optional[datetime] = None
    while True:
        _touch_sync_run(db, run_id, current_resource=spec.name, message=f"Syncing {spec.name} page at offset {offset}")

        data = await fetch(params={"limit": limit, "offset": offset, **spec.params})
        results = data.get("results", [])
        if not results:
            break

        count += _upsert_page(spec, db, results)
        page_max = _page_max_timestamp(spec, results)
        if page_max and (newest is None or page_max > newest):
            newest = page_max

        next_offset = _get_next_offset(data, offset, limit, len(results))
        if on_page:
            on_page(spec.name, next_offset)
        if next_offset is None:
            break
        offset = next_offset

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
    """Sync one LL2 resource: incrementally where LL2 supports it, else in full."""
    restore_budget = spec.widen_budget(client) if spec.widen_budget else None
    try:
        if spec.baseline_param and not full_crawl and not start_offset:
            return await _crawl_incremental(spec, client, db, run_id)
        return await _crawl_full(spec, client, db, run_id, start_offset, on_page)
    finally:
        if restore_budget:
            restore_budget()


async def sync_agencies(client, db, run_id=None, start_offset=0, on_page=None) -> int:
    return await crawl(AGENCIES, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page)


async def sync_pads(client, db, run_id=None, start_offset=0, on_page=None) -> int:
    return await crawl(PADS, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page)


async def sync_rockets(client, db, run_id=None, start_offset=0, on_page=None) -> int:
    return await crawl(ROCKETS, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page)


async def sync_launches(client, db, run_id=None, start_offset=0, on_page=None, full_crawl=False) -> int:
    """`full_crawl=True` (the seed snapshot builder) reads the whole history by offset."""
    return await crawl(
        LAUNCHES, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page, full_crawl=full_crawl
    )
