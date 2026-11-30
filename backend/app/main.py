import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import admin, api_router, health
from app.core.config import settings
from app.core.logging import configure_logging, log_effective_config
from app.db.migrate import run_migrations
from app.db.seed import seed_if_missing
from app.db.session import SessionLocal
from app.services.sync.lock import SYNC_LOCK_TTL_SECONDS
from app.services.sync.runs import recover_stale_sync_state

configure_logging()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    seed_if_missing()
    run_migrations()

    startup_db = SessionLocal()
    try:
        recovered = recover_stale_sync_state(startup_db, SYNC_LOCK_TTL_SECONDS)
        if recovered["stale_runs"] or recovered["cleared_locks"]:
            logger.warning(
                "Recovered stale sync state on startup: %s stale runs, %s stale locks",
                recovered["stale_runs"],
                recovered["cleared_locks"],
            )
    finally:
        startup_db.close()

    logger.info("RocketGlobe Backend starting up...")
    logger.info("API Documentation available at: http://localhost:8000/docs")
    log_effective_config(logger)
    yield
    logger.info("RocketGlobe Backend shutting down...")


async def not_found_handler(request, exc):
    # Starlette's own "Not Found" means no such route; anything else is a
    # route's specific message ("Pad not found") and is passed through.
    detail = getattr(exc, "detail", None)
    message = detail if isinstance(detail, str) and detail != "Not Found" else "Endpoint not found"
    return JSONResponse(
        status_code=404,
        content={
            "status": "error",
            "message": message,
            "path": str(request.url),
            "available_endpoints": "/docs",
        },
    )


async def server_error_handler(request, exc):
    logger.error("Internal server error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"status": "error", "message": "Internal server error"},
    )


def create_app() -> FastAPI:
    app = FastAPI(
        title="RocketGlobe API",
        description="Backend API for global rocket launch visualization and tracking",
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:1420",
            "http://127.0.0.1:1420",
            # Packaged Windows Tauri v2 webview origin; without it the browser withholds every response.
            "http://tauri.localhost",
            "tauri://localhost",
            "http://localhost:5173",
            "http://localhost:3000",
            "http://127.0.0.1:5173",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(admin.router)
    app.include_router(api_router, prefix="/api")

    app.add_exception_handler(404, not_found_handler)
    app.add_exception_handler(500, server_error_handler)
    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.API_HOST,
        port=settings.API_PORT,
        reload=True,
        log_level="info",
    )
