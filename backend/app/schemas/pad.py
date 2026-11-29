from typing import Optional

from pydantic import BaseModel, ConfigDict


class PadBase(BaseModel):
    name: str
    latitude: float
    longitude: float
    country_code: Optional[str] = None
    map_url: Optional[str] = None
    total_launch_count: int


class PadResponse(PadBase):
    id: int
    ll2_id: int

    model_config = ConfigDict(from_attributes=True)
