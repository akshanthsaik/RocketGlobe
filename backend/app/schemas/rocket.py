from typing import Optional

from pydantic import BaseModel, ConfigDict


class RocketBase(BaseModel):
    name: str
    family: Optional[str] = None
    variant: Optional[str] = None
    full_name: Optional[str] = None
    description: Optional[str] = None


class RocketResponse(RocketBase):
    id: int
    ll2_id: int
    manufacturer_id: Optional[int] = None
    is_active: bool

    model_config = ConfigDict(from_attributes=True)
