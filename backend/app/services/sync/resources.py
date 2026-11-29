import logging
from dataclasses import dataclass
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


def _no_extra_params(full_crawl: bool) -> dict:
    return {}


def _is_not_none(item_id: Any) -> bool:
    return item_id is not None


@dataclass(frozen=True)
class ResourceSpec:
    """Everything that differs between the four LL2 resources a crawl pages through."""

    name: str
    # Looked up by name on the client so the tests' duck-typed clients work.
    fetch_method: str
    model: type
    # Item keys holding its last-modified timestamp, first truthy one wins.
    updated_keys: tuple[str, ...]
    # Request filter carrying the incremental baseline.
    baseline_param: str
    mapper: Callable[[dict, Refs], Optional[dict]]
    prefetch: Callable[[Session, list[dict]], Refs] = _no_refs
    has_id: Callable[[Any], bool] = _is_not_none
    # Fixed request params for the whole crawl; receives `full_crawl`.
    extra_params: Callable[[bool], dict] = _no_extra_params
    # Temporarily retunes the client; returns the function that restores it.
    widen_budget: Optional[Callable[[Any], RestoreBudget]] = None


def _ll2_id_map(db: Session, model, ll2_ids: Iterable) -> dict:
    ll2_ids = list(ll2_ids)
    if not ll2_ids:
        return {}
    rows = db.query(model).filter(model.ll2_id.in_(ll2_ids)).all()
    return {r.ll2_id: r.id for r in rows}


def _prefetch_manufacturers(db: Session, results: list[dict]) -> Refs:
    manufacturer_ids = set()
    for item in results:
        m = item.get("manufacturer")
        if isinstance(m, dict) and m.get("id"):
            manufacturer_ids.add(m.get("id"))
    return {"manufacturers": _ll2_id_map(db, Agency, manufacturer_ids)}


def _prefetch_launch_refs(db: Session, results: list[dict]) -> Refs:
    pad_ids = set()
    rocket_cfg_ids = set()
    agency_ids = set()

    for item in results:
        pad = item.get("pad")
        if isinstance(pad, dict) and pad.get("id"):
            pad_ids.add(pad.get("id"))

        rocket_data = item.get("rocket") or {}
        cfg = rocket_data.get("configuration") if isinstance(rocket_data, dict) else None
        if isinstance(cfg, dict) and cfg.get("id"):
            rocket_cfg_ids.add(cfg.get("id"))

        lsp = item.get("launch_service_provider")
        if isinstance(lsp, dict) and lsp.get("id"):
            agency_ids.add(lsp.get("id"))

    return {
        "pads": _ll2_id_map(db, Pad, pad_ids),
        "rockets": _ll2_id_map(db, Rocket, rocket_cfg_ids),
        "agencies": _ll2_id_map(db, Agency, agency_ids),
    }


def _launch_window_params(full_crawl: bool) -> dict:
    # The seed snapshot builder passes full_crawl to get the whole history instead of a NET window.
    if full_crawl:
        return {}
    window_start = datetime.now(timezone.utc) - timedelta(days=settings.LL2_LAUNCHES_SYNC_WINDOW_DAYS)
    return {"net__gte": window_start.isoformat()}


def _widen_launch_budget(client) -> RestoreBudget:
    """Launches are the heaviest resource, so give their requests a more tolerant retry budget."""
    original_min_interval = client.min_request_interval
    original_base_min_interval = client.base_min_request_interval
    original_max_retries = client.max_retries
    original_max_wait_seconds = client.max_wait_seconds
    original_max_request_duration = client.max_request_duration

    client.base_min_request_interval = max(
        client.base_min_request_interval,
        settings.LL2_LAUNCHES_MIN_REQUEST_INTERVAL,
    )
    client.min_request_interval = max(
        client.min_request_interval,
        settings.LL2_LAUNCHES_MIN_REQUEST_INTERVAL,
    )
    client.max_retries = max(client.max_retries, settings.LL2_LAUNCHES_MAX_RETRIES)
    client.max_wait_seconds = max(client.max_wait_seconds, settings.LL2_LAUNCHES_MAX_WAIT_SECONDS)
    client.max_request_duration = max(client.max_request_duration, settings.LL2_LAUNCHES_MAX_REQUEST_DURATION)

    logger.info(
        "Launches sync request budget: min_interval=%.2fs retries=%s max_wait=%ss max_duration=%ss",
        client.min_request_interval,
        client.max_retries,
        client.max_wait_seconds,
        client.max_request_duration,
    )

    def restore() -> None:
        client.min_request_interval = original_min_interval
        client.base_min_request_interval = original_base_min_interval
        client.max_retries = original_max_retries
        client.max_wait_seconds = original_max_wait_seconds
        client.max_request_duration = original_max_request_duration

    return restore


AGENCIES = ResourceSpec(
    name="agencies",
    fetch_method="get_agencies",
    model=Agency,
    updated_keys=("updated", "modified"),
    baseline_param="updated__gte",
    mapper=map_agency,
)

PADS = ResourceSpec(
    name="pads",
    fetch_method="get_pads",
    model=Pad,
    updated_keys=("updated", "modified"),
    baseline_param="updated__gte",
    mapper=map_pad,
)

ROCKETS = ResourceSpec(
    name="rockets",
    fetch_method="get_rockets",
    model=Rocket,
    updated_keys=("updated", "modified"),
    baseline_param="updated__gte",
    mapper=map_rocket,
    prefetch=_prefetch_manufacturers,
)

# LL2 2.3.0 names the launch timestamp `last_updated` and ignores an `updated__gte` filter on launches.
LAUNCHES = ResourceSpec(
    name="launches",
    fetch_method="get_launches",
    model=Launch,
    updated_keys=("last_updated", "updated", "modified"),
    baseline_param="last_updated__gte",
    mapper=map_launch,
    prefetch=_prefetch_launch_refs,
    has_id=bool,
    extra_params=_launch_window_params,
    widen_budget=_widen_launch_budget,
)
