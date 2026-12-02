from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Agency, Launch, Pad, Rocket
from app.schemas import AgencyResponse, LaunchResponse, PadResponse, RocketResponse

router = APIRouter()


def _collection(name: str, model, schema: type[BaseModel], order_by: tuple, default_limit: int, max_limit: int):
    @router.get(f"/{name}/", response_model=list[schema], tags=[name], name=f"list_{name}")
    def list_rows(
        skip: int = Query(0, ge=0),
        limit: int = Query(default_limit, le=max_limit),
        db: Session = Depends(get_db),
    ):
        return db.query(model).order_by(*order_by).offset(skip).limit(limit).all()


# A unique order keeps OFFSET/LIMIT paging stable: `id` breaks ties between launches sharing a `net`.
_collection("launches", Launch, LaunchResponse, (Launch.net.desc(), Launch.id.desc()), 100, 10000)
_collection("pads", Pad, PadResponse, (Pad.id,), 1000, 1000)
_collection("agencies", Agency, AgencyResponse, (Agency.id,), 100, 1000)
_collection("rockets", Rocket, RocketResponse, (Rocket.id,), 100, 1000)
