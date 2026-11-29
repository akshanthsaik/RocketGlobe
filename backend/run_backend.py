import sys

if __name__ == "__main__":
    # Frozen, this exe is sys.executable and there is no python.exe to run `-m app.workers.run_sync_once`,
    # so spawn_sync_subprocess re-invokes it as `run_backend.exe --sync-once <run_id>`.
    if len(sys.argv) >= 3 and sys.argv[1] == "--sync-once":
        from app.workers.run_sync_once import main as sync_once_main

        sys.argv = [sys.argv[0], sys.argv[2]]
        raise SystemExit(sync_once_main())

    import uvicorn

    from app.core.config import settings
    from app.main import app

    uvicorn.run(
        app,
        host=settings.API_HOST,
        port=settings.API_PORT,
        log_level="info",
        log_config=None,
    )
