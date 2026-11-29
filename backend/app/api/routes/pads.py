from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Pad
from app.schemas import PadResponse

router = APIRouter()


@router.get("/", response_model=List[PadResponse])
async def get_pads(
    skip: int = Query(0, ge=0),
    limit: int = Query(1000, le=1000),
    db: Session = Depends(get_db),
):
    # Ordered by primary key so OFFSET/LIMIT paging is stable.
    return db.query(Pad).order_by(Pad.id).offset(skip).limit(limit).all()


@router.get("/{pad_id}", response_model=PadResponse)
async def get_pad(pad_id: int, db: Session = Depends(get_db)):
    pad = db.query(Pad).filter(Pad.id == pad_id).first()
    if not pad:
        raise HTTPException(status_code=404, detail="Pad not found")
    return pad
