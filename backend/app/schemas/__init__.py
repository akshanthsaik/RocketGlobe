from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class _Row(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class AgencyResponse(_Row):
    name: str
    abbrev: Optional[str] = None
    type: Optional[str] = None
    country_code: Optional[str] = None
    founding_year: Optional[int] = None
    administrator: Optional[str] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None
    id: int
    ll2_id: int
    is_active: bool


class PadResponse(_Row):
    name: str
    latitude: float
    longitude: float
    country_code: Optional[str] = None
    map_url: Optional[str] = None
    total_launch_count: int
    id: int
    ll2_id: int


class RocketResponse(_Row):
    name: str
    family: Optional[str] = None
    variant: Optional[str] = None
    full_name: Optional[str] = None
    description: Optional[str] = None
    id: int
    ll2_id: int
    manufacturer_id: Optional[int] = None
    is_active: bool


class LaunchResponse(_Row):
    name: str
    status: Optional[str] = None
    status_id: Optional[int] = None
    status_abbrev: Optional[str] = None
    net: Optional[datetime] = None
    image_url: Optional[str] = None
    id: int
    ll2_id: str
    pad_id: Optional[int] = None
    rocket_id: Optional[int] = None
    agency_id: Optional[int] = None
    window_start: Optional[datetime] = None
    window_end: Optional[datetime] = None
    mission_name: Optional[str] = None
    mission_description: Optional[str] = None
    mission_type: Optional[str] = None
    orbit: Optional[str] = None
    webcast_live: Optional[bool] = None
    video_url: Optional[str] = None
