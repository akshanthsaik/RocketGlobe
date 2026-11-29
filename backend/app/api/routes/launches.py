from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Launch
from app.schemas import LaunchResponse

router = APIRouter()


@router.get("/", response_model=List[LaunchResponse])
async def get_launches(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, le=10000),
    db: Session = Depends(get_db),
):
    # `id` breaks ties between launches sharing a `net`; OFFSET/LIMIT paging
    # over a non-unique sort can repeat or skip rows across pages.
    query = db.query(Launch).order_by(Launch.net.desc(), Launch.id.desc())
    return query.offset(skip).limit(limit).all()


@router.get("/{launch_id}", response_model=LaunchResponse)
async def get_launch(launch_id: int, db: Session = Depends(get_db)):
    launch = db.query(Launch).filter(Launch.id == launch_id).first()
    if not launch:
        raise HTTPException(status_code=404, detail="Launch not found")
    return launch
