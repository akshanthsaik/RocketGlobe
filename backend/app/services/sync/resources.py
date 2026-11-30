import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Iterable, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Agency, Launch, Pad, Rocket
from app.services.sync.mappers import Refs, map_agency, map_launch, map_pad, map_rocket

logger = logging.getLogger(__name__)

RestoreBudget = Callable[[], None]


def _no_refs(db: Session, results: list[dict]) -> Refs:
    return {}


def _no_params() -> dict:
    return {}


def _is_not_none(item_id: Any) -> bool:
    return item_id is not None


@dataclass(frozen=True)
class ResourceSpec:
    """Everything that differs between the LL2 resources a crawl pages through."""

    name: str
    # Looked up by name on the client so duck-typed test clients work.
    fetch_method: str
    model: type
    mapper: Callable[[dict, Refs], Optional[dict]]
    prefetch: Callable[[Session, list[dict]], Refs] = _no_refs
    has_id: Callable[[Any], bool] = _is_not_none
    # The LL2 filter and ordering for an incremental crawl, and the item key
    # holding the timestamp they act on. None where LL2 offers no such filter
    # (it silently ignores unknown ones), so every crawl of that resource is full.
    baseline_param: Optional[str] = None
    order_by: Optional[str] = None
    updated_key: Optional[str] = None
    # Extra params for an incremental crawl that has no baseline yet.
    cold_params: Callable[[], dict] = _no_params
    # Sent with every request for this resource.
    params: dict = field(default_factory=dict)
    # Temporarily retunes the client; returns the function that restores it.
    widen_budget: Optional[Callable[[Any], RestoreBudget]] = None


def _ll2_id_map(db: Session, model, ll2_ids: Iterable) -> dict:
    ll2_ids = list(ll2_ids)
    if not ll2_ids:
        return {}
    rows = db.query(model).filter(model.ll2_id.in_(ll2_ids)).all()
    return {r.ll2_id: r.id for r in rows}


def _prefetch_manufacturers(db: Session, results: list[dict]) -> Refs:
    manufacturer_ids = {
        m.get("id") for item in results if isinstance(m := item.get("manufacturer"), dict) and m.get("id")
    }
    return {"manufacturers": _ll2_id_map(db, Agency, manufacturer_ids)}


def _nested(items: list[dict], *path: str) -> dict[Any, dict]:
    """Distinct nested objects found at `path` in each item, keyed by their id."""
    found = {}
    for item in items:
        value: Any = item
        for key in path:
            value = value.get(key) if isinstance(value, dict) else None
        if isinstance(value, dict) and value.get("id"):
            found[value["id"]] = value
    return found


def _upsert_refs(db: Session, model, items: Iterable[dict], mapper, update_existing: bool) -> None:
    items = list(items)
    if not items:
        return
    existing = _ll2_id_map(db, model, [item["id"] for item in items])
    inserts, updates = [], []
    for item in items:
        mapping = mapper(item, {"manufacturers": {}})
        if mapping is None:
            continue
        if item["id"] not in existing:
            inserts.append(mapping)
        elif update_existing:
            updates.append({**mapping, "id": existing[item["id"]]})
    if inserts:
        db.bulk_insert_mappings(model, inserts)
    if updates:
        db.bulk_update_mappings(model, updates)
    db.flush()


def _upsert_launch_refs(db: Session, results: list[dict]) -> Refs:
    """
    Upsert what each launch embeds before resolving its foreign keys, so a
    launch is never left pointing at a pad the separate pads crawl missed.
    Pads arrive complete and are updated; rocket configs and agencies arrive
    as stubs, so they are only inserted when missing.
    """
    pads = _nested(results, "pad")
    configs = _nested(results, "rocket", "configuration")
    agencies = _nested(results, "launch_service_provider")

    _upsert_refs(db, Pad, pads.values(), map_pad, update_existing=True)
    _upsert_refs(db, Rocket, configs.values(), map_rocket, update_existing=False)
    _upsert_refs(db, Agency, agencies.values(), map_agency, update_existing=False)

    return {
        "pads": _ll2_id_map(db, Pad, pads),
        "rockets": _ll2_id_map(db, Rocket, configs),
        "agencies": _ll2_id_map(db, Agency, agencies),
    }


def _recent_launch_window() -> dict:
    # A first crawl only reaches back this far; the seed snapshot holds history.
    window_start = datetime.now(timezone.utc) - timedelta(days=settings.LL2_LAUNCHES_SYNC_WINDOW_DAYS)
    return {"net__gte": window_start.isoformat()}


def _widen_launch_budget(client) -> RestoreBudget:
    """Launches are the heaviest resource, so give their requests a more tolerant retry budget."""
    original = (
        client.min_request_interval,
        client.base_min_request_interval,
        client.max_retries,
        client.max_wait_seconds,
        client.max_request_duration,
    )

    client.base_min_request_interval = max(client.base_min_request_interval, settings.LL2_LAUNCHES_MIN_REQUEST_INTERVAL)
    client.min_request_interval = max(client.min_request_interval, settings.LL2_LAUNCHES_MIN_REQUEST_INTERVAL)
    client.max_retries = max(client.max_retries, settings.LL2_LAUNCHES_MAX_RETRIES)
    client.max_wait_seconds = max(client.max_wait_seconds, settings.LL2_LAUNCHES_MAX_WAIT_SECONDS)
    client.max_request_duration = max(client.max_request_duration, settings.LL2_LAUNCHES_MAX_REQUEST_DURATION)

    def restore() -> None:
        (
            client.min_request_interval,
            client.base_min_request_interval,
            client.max_retries,
            client.max_wait_seconds,
            client.max_request_duration,
        ) = original

    return restore


AGENCIES = ResourceSpec(name="agencies", fetch_method="get_agencies", model=Agency, mapper=map_agency)

PADS = ResourceSpec(name="pads", fetch_method="get_pads", model=Pad, mapper=map_pad)

ROCKETS = ResourceSpec(
    name="rockets",
    fetch_method="get_rockets",
    model=Rocket,
    mapper=map_rocket,
    prefetch=_prefetch_manufacturers,
)

LAUNCHES = ResourceSpec(
    name="launches",
    fetch_method="get_launches",
    model=Launch,
    mapper=map_launch,
    prefetch=_upsert_launch_refs,
    has_id=bool,
    baseline_param="last_updated__gte",
    order_by="last_updated",
    updated_key="last_updated",
    cold_params=_recent_launch_window,
    # Detailed mode is the only one carrying webcast links (`vid_urls`), and it
    # embeds full agency and rocket records; it costs the same one request.
    params={"mode": "detailed"},
    widen_budget=_widen_launch_budget,
)
