import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Agency, Launch, Pad, Rocket

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get("/", tags=["root"])
async def root():
    return {
        "name": "RocketGlobe API",
        "status": "running",
        "version": "1.0.0",
        "documentation": "/docs",
        "endpoints": {
            "launches": "/api/launches",
            "pads": "/api/pads",
            "agencies": "/api/agencies",
            "rockets": "/api/rockets",
            "sync": "/admin/sync",
            "health": "/health",
        },
    }


@router.get("/health", tags=["health"])
async def health(db: Session = Depends(get_db)):
    try:
        return {
            "status": "healthy",
            "database": "connected",
            "data": {
                "launches": db.query(Launch).count(),
                "pads": db.query(Pad).count(),
                "agencies": db.query(Agency).count(),
                "rockets": db.query(Rocket).count(),
            },
        }
    except Exception as e:
        logger.error("Health check failed: %s", e)
        raise HTTPException(status_code=503, detail="Database connection failed")
