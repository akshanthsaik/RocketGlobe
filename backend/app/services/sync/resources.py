from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Iterable, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Agency, Launch, Pad, Rocket
from app.services.sync.mappers import Refs, map_agency, map_launch, map_pad, map_rocket


@dataclass(frozen=True)
class ResourceSpec:
    """Everything that differs between the LL2 resources a crawl pages through."""

    name: str
    endpoint: str
    model: type
    mapper: Callable[[dict, Refs], Optional[dict]]
    # Resolves (and for launches, upserts) the rows a page's items reference.
    prefetch: Optional[Callable[[Session, list[dict]], Refs]] = None
    # The LL2 filter and ordering for an incremental crawl, and the item key
    # holding the timestamp they act on. None where LL2 offers no such filter
    # (it silently ignores unknown ones), so every crawl of that resource is full.
    baseline_param: Optional[str] = None
    order_by: Optional[str] = None
    updated_key: Optional[str] = None
    # Extra params for an incremental crawl that has no baseline yet.
    cold_params: Optional[Callable[[], dict]] = None
    # Sent with every request for this resource.
    params: dict = field(default_factory=dict)
    # Gives this resource's requests the more tolerant LL2_LAUNCHES_* retry budget.
    tolerant_retries: bool = False


def ll2_id_map(db: Session, model, ll2_ids: Iterable) -> dict:
    ll2_ids = list(ll2_ids)
    if not ll2_ids:
        return {}
    rows = db.query(model).filter(model.ll2_id.in_(ll2_ids)).all()
    return {r.ll2_id: r.id for r in rows}


def upsert(db: Session, model, mappings: list[dict], update_existing: bool = True) -> int:
    """Bulk insert new rows and (optionally) update existing ones by `ll2_id`. Returns rows written."""
    existing = ll2_id_map(db, model, [m["ll2_id"] for m in mappings])
    inserts = [m for m in mappings if m["ll2_id"] not in existing]
    updates = [{**m, "id": existing[m["ll2_id"]]} for m in mappings if update_existing and m["ll2_id"] in existing]
    if inserts:
        db.bulk_insert_mappings(model, inserts)
    if updates:
        db.bulk_update_mappings(model, updates)
    return len(inserts) + len(updates)


def _prefetch_manufacturers(db: Session, results: list[dict]) -> Refs:
    manufacturer_ids = {
        m.get("id") for item in results if isinstance(m := item.get("manufacturer"), dict) and m.get("id")
    }
    return {"manufacturers": ll2_id_map(db, Agency, manufacturer_ids)}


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


def _upsert_launch_refs(db: Session, results: list[dict]) -> Refs:
    """
    Upsert what each launch embeds before resolving its foreign keys, so a
    launch is never left pointing at a pad the separate pads crawl missed.
    Pads arrive complete and are updated; rocket configs and agencies arrive
    as stubs, so they are only inserted when missing.
    """
    refs = {}
    for key, model, mapper, path, update_existing in (
        ("pads", Pad, map_pad, ("pad",), True),
        ("rockets", Rocket, map_rocket, ("rocket", "configuration"), False),
        ("agencies", Agency, map_agency, ("launch_service_provider",), False),
    ):
        items = _nested(results, *path)
        mappings = [m for item in items.values() if (m := mapper(item, {"manufacturers": {}})) is not None]
        upsert(db, model, mappings, update_existing)
        refs[key] = ll2_id_map(db, model, items)
    return refs


def _recent_launch_window() -> dict:
    # A first crawl only reaches back this far; the seed snapshot holds history.
    window_start = datetime.now(timezone.utc) - timedelta(days=settings.LL2_LAUNCHES_SYNC_WINDOW_DAYS)
    return {"net__gte": window_start.isoformat()}


AGENCIES = ResourceSpec(name="agencies", endpoint="agencies", model=Agency, mapper=map_agency)

PADS = ResourceSpec(name="pads", endpoint="pads", model=Pad, mapper=map_pad)

ROCKETS = ResourceSpec(
    name="rockets",
    endpoint="launcher_configurations",
    model=Rocket,
    mapper=map_rocket,
    prefetch=_prefetch_manufacturers,
)

LAUNCHES = ResourceSpec(
    name="launches",
    endpoint="launches",
    model=Launch,
    mapper=map_launch,
    prefetch=_upsert_launch_refs,
    baseline_param="last_updated__gte",
    order_by="last_updated",
    updated_key="last_updated",
    cold_params=_recent_launch_window,
    # Detailed mode is the only one carrying webcast links (`vid_urls`), and it
    # embeds full agency and rocket records; it costs the same one request.
    params={"mode": "detailed"},
    tolerant_retries=True,
)
