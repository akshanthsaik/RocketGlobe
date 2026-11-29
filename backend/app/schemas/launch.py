from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class LaunchBase(BaseModel):
    name: str
    status: Optional[str] = None
    status_id: Optional[int] = None
    status_abbrev: Optional[str] = None
    net: Optional[datetime] = None
    image_url: Optional[str] = None


class LaunchResponse(LaunchBase):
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

    model_config = ConfigDict(from_attributes=True)
