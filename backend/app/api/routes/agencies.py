from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Agency
from app.schemas import AgencyResponse

router = APIRouter()


@router.get("/", response_model=List[AgencyResponse])
async def get_agencies(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, le=1000),
    db: Session = Depends(get_db),
):
    # Ordered by primary key so OFFSET/LIMIT paging is stable.
    return db.query(Agency).order_by(Agency.id).offset(skip).limit(limit).all()


@router.get("/{agency_id}", response_model=AgencyResponse)
async def get_agency(agency_id: int, db: Session = Depends(get_db)):
    agency = db.query(Agency).filter(Agency.id == agency_id).first()
    if not agency:
        raise HTTPException(status_code=404, detail="Agency not found")
    return agency
