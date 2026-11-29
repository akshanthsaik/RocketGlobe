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

    payload = {}
    if current_resource is not None:
        payload["current_resource"] = current_resource
    if message is not None:
        payload["message"] = message
    if progress_done is not None:
        payload["progress_done"] = progress_done
    if progress_total is not None:
        payload["progress_total"] = progress_total
    if stats is not None:
        payload["stats"] = stats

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


def _resolve_incremental_baseline(
    db: Session,
    resource_name: str,
    model_cls,
) -> Optional[datetime]:
    """The stored bookmark, else a lookback window if rows exist without one, else None (full crawl)."""
    last_sync = normalize_utc(get_last_sync(db, resource_name))
    if last_sync:
        return last_sync

    has_local_data = db.query(model_cls.id).limit(1).first() is not None
    if not has_local_data:
        return None

    lookback_hours = settings.LL2_EXISTING_DATA_LOOKBACK_HOURS
    if resource_name == "launches":
        # High-volume: a tighter window keeps incremental recovery under LL2 rate limits.
        lookback_hours = min(lookback_hours, 6)

    fallback = datetime.now(timezone.utc) - timedelta(hours=lookback_hours)
    logger.info(
        "No sync_state baseline for %s but local data exists; using fallback updated__gte=%s (%sh lookback)",
        resource_name,
        fallback.isoformat(),
        lookback_hours,
    )
    return fallback


def _first_truthy(item: dict, keys: tuple[str, ...]):
    """Same as `item.get(k1) or item.get(k2) or ...`."""
    value = None
    for key in keys:
        value = item.get(key)
        if value:
            break
    return value


async def crawl(
    spec: ResourceSpec,
    client: LL2Client,
    db: Session,
    run_id: Optional[str] = None,
    start_offset: int = 0,
    on_page: Optional[OnPage] = None,
    full_crawl: bool = False,
) -> int:
    """Page through one LL2 resource, bulk-upserting changed rows, then advance its bookmark.

    `start_offset`/`on_page` let a caller (the seed-snapshot tool) resume from a checkpoint.
    """
    logger.info("Syncing %s (incremental)...", spec.name)
    count = 0
    offset = start_offset
    limit = settings.LL2_SYNC_PAGE_LIMIT

    restore_budget = spec.widen_budget(client) if spec.widen_budget else None

    # A resumed crawl has partial rows but no bookmark yet; the lookback fallback would truncate it.
    last_sync = None if start_offset else _resolve_incremental_baseline(db, spec.name, spec.model)
    extra_params = spec.extra_params(full_crawl)
    fetch = getattr(client, spec.fetch_method)

    max_seen_ts = None

    try:
        while True:
            _touch_sync_run(
                db,
                run_id,
                current_resource=spec.name,
                message=f"Syncing {spec.name} page at offset {offset}",
            )

            params = {"limit": limit, "offset": offset, **extra_params}
            if last_sync:
                params[spec.baseline_param] = last_sync.isoformat()

            data = await fetch(params=params)
            results = data.get("results", [])
            if not results:
                break

            ids = [item.get("id") for item in results if spec.has_id(item.get("id"))]
            existing = {}
            if ids:
                rows = db.query(spec.model).filter(spec.model.ll2_id.in_(ids)).all()
                existing = {r.ll2_id: r for r in rows}

            refs = spec.prefetch(db, results)

            insert_mappings = []
            update_mappings = []

            for item in results:
                item_id = item.get("id")
                if not spec.has_id(item_id):
                    continue

                updated_ts = parse_ll2_date(_first_truthy(item, spec.updated_keys))
                if updated_ts:
                    if max_seen_ts is None or updated_ts > max_seen_ts:
                        max_seen_ts = updated_ts
                    if last_sync and updated_ts <= last_sync:
                        continue

                mapping = spec.mapper(item, refs)
                if mapping is None:
                    continue

                if item_id in existing:
                    mapping["id"] = existing[item_id].id
                    update_mappings.append(mapping)
                else:
                    insert_mappings.append(mapping)

                count += 1

            if insert_mappings:
                db.bulk_insert_mappings(spec.model, insert_mappings)
            if update_mappings:
                db.bulk_update_mappings(spec.model, update_mappings)

            db.commit()

            next_offset = _get_next_offset(data, offset, limit, len(results))
            if on_page:
                on_page(spec.name, next_offset)
            if next_offset is None:
                break
            offset = next_offset

        # With no timestamps seen, bookmark "now" (timezone-aware, to avoid naive/aware mixing).
        set_last_sync(db, spec.name, max_seen_ts or datetime.now(timezone.utc))

        logger.info("Synced %s %s (incremental)", count, spec.name)
        return count
    finally:
        if restore_budget:
            restore_budget()


async def sync_agencies(
    client: LL2Client,
    db: Session,
    run_id: Optional[str] = None,
    start_offset: int = 0,
    on_page: Optional[OnPage] = None,
) -> int:
    return await crawl(AGENCIES, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page)


async def sync_pads(
    client: LL2Client,
    db: Session,
    run_id: Optional[str] = None,
    start_offset: int = 0,
    on_page: Optional[OnPage] = None,
) -> int:
    return await crawl(PADS, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page)


async def sync_rockets(
    client: LL2Client,
    db: Session,
    run_id: Optional[str] = None,
    start_offset: int = 0,
    on_page: Optional[OnPage] = None,
) -> int:
    return await crawl(ROCKETS, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page)


async def sync_launches(
    client: LL2Client,
    db: Session,
    run_id: Optional[str] = None,
    start_offset: int = 0,
    on_page: Optional[OnPage] = None,
    full_crawl: bool = False,
) -> int:
    """Live syncs are bounded to a recent NET window; `full_crawl=True` lifts that for the seed snapshot."""
    return await crawl(
        LAUNCHES, client, db, run_id=run_id, start_offset=start_offset, on_page=on_page, full_crawl=full_crawl
    )
