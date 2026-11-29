from sqlalchemy import Column, Float, Integer, Text

from app.db.base import Base, TimestampMixin


class Pad(Base, TimestampMixin):
    __tablename__ = "pads"

    id = Column(Integer, primary_key=True, index=True)
    ll2_id = Column(Integer, unique=True, index=True)
    name = Column(Text, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    country_code = Column(Text, index=True)
    map_url = Column(Text)
    total_launch_count = Column(Integer, default=0)
