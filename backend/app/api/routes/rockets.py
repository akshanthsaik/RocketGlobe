from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Rocket
from app.schemas import RocketResponse

router = APIRouter()


@router.get("/", response_model=List[RocketResponse])
async def get_rockets(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, le=1000),
    db: Session = Depends(get_db),
):
    # Ordered by primary key so OFFSET/LIMIT paging is stable.
    return db.query(Rocket).order_by(Rocket.id).offset(skip).limit(limit).all()


@router.get("/{rocket_id}", response_model=RocketResponse)
async def get_rocket(rocket_id: int, db: Session = Depends(get_db)):
    rocket = db.query(Rocket).filter(Rocket.id == rocket_id).first()
    if not rocket:
        raise HTTPException(status_code=404, detail="Rocket not found")
    return rocket
