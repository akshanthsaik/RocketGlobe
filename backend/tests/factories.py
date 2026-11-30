"""LL2 2.3.0 payload builders, shaped like `mode=normal` responses."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

STATUSES = {
    "Go": (1, "Go for Launch"),
    "TBD": (2, "To Be Determined"),
    "Success": (3, "Launch Successful"),
    "Failure": (4, "Launch Failure"),
    "Partial Failure": (7, "Launch was a Partial Failure"),
    "TBC": (8, "To Be Confirmed"),
}

NOW = datetime.now(timezone.utc).replace(microsecond=0)


def iso(moment: datetime) -> str:
    return moment.isoformat().replace("+00:00", "Z")


def ago(**delta: float) -> str:
    return iso(NOW - timedelta(**delta))


def ll2_country(alpha_2: str = "US") -> dict:
    return {"id": 1, "name": alpha_2, "alpha_2_code": alpha_2, "alpha_3_code": alpha_2 + "A"}


def ll2_pad(pad_id: int = 1, *, name: Optional[str] = None, total_launch_count: int = 0, **extra: Any) -> dict:
    return {
        "id": pad_id,
        "name": name or f"Pad {pad_id}",
        "latitude": 28.5 + pad_id,
        "longitude": -80.6,
        "country": ll2_country("US"),
        "map_url": f"https://maps.test/{pad_id}",
        "total_launch_count": total_launch_count,
        **extra,
    }


def ll2_agency(agency_id: int = 1, **extra: Any) -> dict:
    return {
        "id": agency_id,
        "name": f"Agency {agency_id}",
        "abbrev": f"AG{agency_id}",
        "type": {"id": 1, "name": "Commercial"},
        "country": [ll2_country("US")],
        "description": "An agency.",
        "logo": {"image_url": f"https://logos.test/{agency_id}.png"},
        **extra,
    }


def ll2_rocket(rocket_id: int = 1, **extra: Any) -> dict:
    return {
        "id": rocket_id,
        "name": f"Rocket {rocket_id}",
        "full_name": f"Rocket {rocket_id} Block 5",
        "variant": "Block 5",
        "families": [{"id": 1, "name": "Family"}],
        "length": 70.0,
        "diameter": 3.7,
        "launch_mass": 549,
        "leo_capacity": 22800,
        "gto_capacity": 8300,
        "to_thrust": 7607,
        "reusable": True,
        "active": True,
        **extra,
    }


def ll2_launch(
    launch_id: str = "l1",
    *,
    last_updated: Optional[str] = None,
    net: Optional[str] = None,
    status: str = "Success",
    pad: Optional[dict] = None,
    rocket: Optional[dict] = None,
    provider: Optional[dict] = None,
    **extra: Any,
) -> dict:
    status_id, status_name = STATUSES[status]
    return {
        "id": launch_id,
        "name": f"Rocket | {launch_id}",
        "last_updated": last_updated or ago(hours=1),
        "net": net or ago(days=1),
        "window_start": None,
        "window_end": None,
        "status": {"id": status_id, "name": status_name, "abbrev": status},
        "pad": pad if pad is not None else ll2_pad(1),
        "rocket": {"id": 9, "configuration": rocket or {"id": 1, "name": "Rocket 1", "full_name": "Rocket 1 Block 5"}},
        "launch_service_provider": provider or {"id": 1, "name": "Agency 1", "abbrev": "AG1", "type": "Commercial"},
        "mission": {"name": "Mission", "description": "Deliver", "type": "Communications", "orbit": {"name": "LEO"}},
        "image": {"image_url": "https://img.test/x.png"},
        "webcast_live": False,
        **extra,
    }
