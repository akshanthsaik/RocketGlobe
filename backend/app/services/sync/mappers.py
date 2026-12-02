"""LL2 item dict -> bulk insert/update mapping, one function per resource.

`refs` holds the per-page FK lookups (LL2 id -> local row id) the resource's ResourceSpec
prefetched; a mapper returns None for an item to skip. Agency country_code and the launch FK
ids are only set when resolvable, so an update keeps the stored value otherwise.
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
    """First webcast link. LL2 2.3.0 sends `vid_urls` as objects (detailed mode only)."""
    for candidate in item.get("vid_urls") or []:
        url = candidate.get("url") if isinstance(candidate, dict) else candidate
        if isinstance(url, str) and url:
            return url
    return None


def _name(value: Any) -> Any:
    """LL2 sends some fields as `{"name": ...}` objects and others as plain values."""
    return value.get("name") if isinstance(value, dict) else value


def map_agency(item: dict, refs: Refs) -> Optional[dict]:
    logo = item.get("logo")
    mapping = {
        "ll2_id": item.get("id"),
        "name": item.get("name", ""),
        "abbrev": item.get("abbrev"),
        "type": _name(item.get("type")),
        "description": item.get("description"),
        "administrator": item.get("administrator"),
        "founding_year": item.get("founding_year"),
        "is_active": not item.get("inactive", False),
        "logo_url": logo.get("image_url") if isinstance(logo, dict) else None,
    }
    country_code = extract_country_code(item.get("country", []))
    if country_code:
        mapping["country_code"] = country_code
    return mapping


def map_pad(item: dict, refs: Refs) -> Optional[dict]:
    try:
        latitude, longitude = float(item["latitude"]), float(item["longitude"])
    except (KeyError, TypeError, ValueError):
        logger.warning("Skipping pad '%s': no usable coordinates", item.get("name"))
        return None

    return {
        "ll2_id": item.get("id"),
        "name": item.get("name", ""),
        "latitude": latitude,
        "longitude": longitude,
        "country_code": extract_country_code(item.get("country")) or None,
        "map_url": item.get("map_url"),
        "total_launch_count": item.get("total_launch_count", 0),
    }


def map_rocket(item: dict, refs: Refs) -> Optional[dict]:
    families = item.get("families")
    manufacturer = item.get("manufacturer")
    return {
        "ll2_id": item.get("id"),
        "name": item.get("name", ""),
        "full_name": item.get("full_name"),
        "variant": item.get("variant"),
        "description": item.get("description"),
        "family": families[0].get("name", "") if isinstance(families, list) and families else None,
        "length": item.get("length"),
        "diameter": item.get("diameter"),
        "launch_mass": item.get("launch_mass"),
        "leo_capacity": item.get("leo_capacity"),
        "gto_capacity": item.get("gto_capacity"),
        "thrust": item.get("to_thrust"),
        "is_reusable": item.get("reusable", False),
        "is_active": item.get("active", True),
        "manufacturer_id": (
            refs["manufacturers"].get(manufacturer.get("id")) if isinstance(manufacturer, dict) else None
        ),
    }


def map_launch(item: dict, refs: Refs) -> Optional[dict]:
    image = item.get("image")
    if isinstance(image, dict):
        image = image.get("image_url") or image.get("url")
    mission = item.get("mission") if isinstance(item.get("mission"), dict) else {}
    status = item.get("status") if isinstance(item.get("status"), dict) else {}
    webcast_live = item.get("webcast_live")

    mapping = {
        "ll2_id": str(item.get("id")),
        "name": item.get("name", ""),
        "net": parse_ll2_date(item.get("net")),
        "window_start": parse_ll2_date(item.get("window_start")),
        "window_end": parse_ll2_date(item.get("window_end")),
        "status": status.get("name"),
        "status_id": status.get("id"),
        "status_abbrev": status.get("abbrev"),
        "image_url": image if isinstance(image, str) else None,
        "mission_name": mission.get("name"),
        "mission_description": mission.get("description"),
        "mission_type": _name(mission.get("type")),
        "orbit": _name(mission.get("orbit")),
        "webcast_live": None if webcast_live is None else bool(webcast_live),
        "video_url": extract_video_url(item),
    }

    for column, refs_key, ref in (
        ("pad_id", "pads", item.get("pad")),
        ("rocket_id", "rockets", (item.get("rocket") or {}).get("configuration")),
        ("agency_id", "agencies", item.get("launch_service_provider")),
    ):
        local_id = refs[refs_key].get(ref.get("id")) if isinstance(ref, dict) else None
        if local_id:
            mapping[column] = local_id

    return mapping
