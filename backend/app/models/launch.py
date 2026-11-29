from sqlalchemy import JSON, Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.base import Base, TimestampMixin


class Launch(Base, TimestampMixin):
    __tablename__ = "launches"

    id = Column(Integer, primary_key=True, index=True)
    ll2_id = Column(String(100), unique=True, index=True)  # UUID from LL2
    name = Column(String(500), nullable=False, index=True)
    image_url = Column(Text)
    status = Column(String(50), index=True)  # LL2 display name, e.g. "Launch Successful"
    status_id = Column(Integer)  # LL2 /config/launch_statuses/ id
    status_abbrev = Column(String(50), index=True)  # e.g. "Success", "TBD"
    net = Column(DateTime, index=True)  # No Earlier Than (launch time)
    window_end = Column(DateTime)
    window_start = Column(DateTime)

    mission_name = Column(String(500))
    mission_description = Column(Text)
    mission_type = Column(String(100), index=True)
    orbit = Column(String(100), index=True)  # LEO, GTO, SSO, etc.

    webcast_live = Column(Boolean, default=False)
    video_url = Column(String(500))

    pad_id = Column(Integer, ForeignKey("pads.id"), index=True)
    rocket_id = Column(Integer, ForeignKey("rockets.id"), index=True)
    agency_id = Column(Integer, ForeignKey("agencies.id"), index=True)

    pad = relationship("Pad", backref="launches")
    rocket = relationship("Rocket", backref="launches")
    agency = relationship("Agency", backref="launches")

    raw_data = Column(JSON)
