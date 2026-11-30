"""LL2 item dict -> bulk insert/update mapping, one function per resource.

Each mapper takes the item plus `refs` (the per-page FK lookups its ResourceSpec prefetched,
keyed by name, each mapping LL2 id -> local row id) and returns None when the item must be skipped.
Agency country_code and the launch FK ids are only set when resolvable, so an update keeps the
stored value otherwise.
"""

import logging
from datetime import datetime
from typing import Any, Optional

logger = logging.getLogger(__name__)

Refs = dict[str, dict[Any, int]]


def parse_ll2_date(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except Exception:
        return None


def extract_country_code(country_data) -> Optional[str]:
    """First country code in an LL2 country object or list (2.3.0 uses lists), alpha-2 preferred."""
    if isinstance(country_data, list):
        for entry in country_data:
            code = extract_country_code(entry)
            if code:
                return code
        return None

    if not isinstance(country_data, dict):
        return None

    return country_data.get("alpha_2_code") or country_data.get("alpha_3_code")


def extract_video_url(item: dict) -> Optional[str]:
    for key in ("vidURLs", "vid_urls", "vidURL", "video_url", "webcast_url", "webcast"):
        value = item.get(key)
        if isinstance(value, str) and value:
            return value
        if isinstance(value, list):
            for candidate in value:
                if isinstance(candidate, str) and candidate:
                    return candidate
    return None


def map_agency(item: dict, refs: Refs) -> Optional[dict]:
    mapping = {
        "ll2_id": item.get("id"),
        "name": item.get("name", ""),
        "abbrev": item.get("abbrev"),
        "description": item.get("description"),
        "administrator": item.get("administrator"),
        "founding_year": item.get("founding_year"),
        "is_active": not item.get("inactive", False),
        "logo_url": None,
    }

    agency_type = item.get("type")
    if isinstance(agency_type, dict):
        mapping["type"] = agency_type.get("name")
    else:
        mapping["type"] = agency_type

    country_code = extract_country_code(item.get("country", []))
    if country_code:
        mapping["country_code"] = country_code

    logo = item.get("logo")
    if logo and isinstance(logo, dict):
        mapping["logo_url"] = logo.get("image_url")

    return mapping


def map_pad(item: dict, refs: Refs) -> Optional[dict]:
    lat = item.get("latitude")
    lon = item.get("longitude")
    if lat is None or lon is None:
        logger.warning("Skipping pad '%s' - no coordinates", item.get("name"))
        return None

    try:
        lat_val = float(lat)
        lon_val = float(lon)
    except (ValueError, TypeError):
        logger.warning(
            "Invalid coordinates for pad '%s': %s,%s",
            item.get("name"),
            lat,
            lon,
        )
        return None

    mapping = {
        "ll2_id": item.get("id"),
        "name": item.get("name", ""),
        "latitude": lat_val,
        "longitude": lon_val,
        "country_code": None,
        "map_url": item.get("map_url"),
        "total_launch_count": item.get("total_launch_count", 0),
    }

    country_code = extract_country_code(item.get("country"))
    if country_code:
        mapping["country_code"] = country_code

    return mapping


def map_rocket(item: dict, refs: Refs) -> Optional[dict]:
    manufacturers = refs["manufacturers"]
    mapping = {
        "ll2_id": item.get("id"),
        "name": item.get("name", ""),
        "full_name": item.get("full_name"),
        "variant": item.get("variant"),
        "description": item.get("description"),
        "family": None,
        "length": item.get("length"),
        "diameter": item.get("diameter"),
        "launch_mass": item.get("launch_mass"),
        "leo_capacity": item.get("leo_capacity"),
        "gto_capacity": item.get("gto_capacity"),
        "thrust": item.get("to_thrust"),
        "is_reusable": item.get("reusable", False),
        "is_active": item.get("active", True),
        "manufacturer_id": None,
    }

    families = item.get("families", [])
    if families and isinstance(families, list) and len(families) > 0:
        mapping["family"] = families[0].get("name", "")

    manufacturer = item.get("manufacturer")
    if manufacturer and isinstance(manufacturer, dict):
        mid = manufacturer.get("id")
        if mid and manufacturers.get(mid):
            mapping["manufacturer_id"] = manufacturers.get(mid)

    return mapping


def map_launch(item: dict, refs: Refs) -> Optional[dict]:
    pads_map, rockets_map, agencies_map = refs["pads"], refs["rockets"], refs["agencies"]

    image_data = item.get("image")
    if isinstance(image_data, dict):
        image_url = image_data.get("image_url") or image_data.get("url")
    elif isinstance(image_data, str):
        image_url = image_data
    else:
        image_url = None

    mission = item.get("mission") if isinstance(item.get("mission"), dict) else {}
    mission_type = mission.get("type") if isinstance(mission, dict) else None
    if isinstance(mission_type, dict):
        mission_type = mission_type.get("name")

    orbit = mission.get("orbit") if isinstance(mission, dict) else None
    if isinstance(orbit, dict):
        orbit = orbit.get("name")

    status = item.get("status") if isinstance(item.get("status"), dict) else {}

    mapping = {
        "ll2_id": str(item.get("id")),
        "name": item.get("name", ""),
        "net": parse_ll2_date(item.get("net")),
        "window_start": parse_ll2_date(item.get("window_start")),
        "window_end": parse_ll2_date(item.get("window_end")),
        "status": status.get("name"),
        "status_id": status.get("id"),
        "status_abbrev": status.get("abbrev"),
        "image_url": image_url,
        "mission_name": mission.get("name") if isinstance(mission, dict) else None,
        "mission_description": mission.get("description") if isinstance(mission, dict) else None,
        "mission_type": mission_type,
        "orbit": orbit,
        "webcast_live": bool(item.get("webcast_live")) if item.get("webcast_live") is not None else None,
        "video_url": extract_video_url(item),
    }

    pad_data = item.get("pad")
    if isinstance(pad_data, dict) and pad_data.get("id") and pads_map.get(pad_data.get("id")):
        mapping["pad_id"] = pads_map.get(pad_data.get("id"))

    rocket_cfg = (item.get("rocket") or {}).get("configuration")
    if isinstance(rocket_cfg, dict) and rocket_cfg.get("id") and rockets_map.get(rocket_cfg.get("id")):
        mapping["rocket_id"] = rockets_map.get(rocket_cfg.get("id"))

    lsp = item.get("launch_service_provider")
    if isinstance(lsp, dict) and lsp.get("id") and agencies_map.get(lsp.get("id")):
        mapping["agency_id"] = agencies_map.get(lsp.get("id"))

    mapping["raw_data"] = item

    return mapping
