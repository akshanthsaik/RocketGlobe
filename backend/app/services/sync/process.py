import logging
import os
import subprocess
import sys
from pathlib import Path

from app.core.config import settings
from app.db.session import SessionLocal
from app.services.sync.runs import fail_sync_run

logger = logging.getLogger(__name__)


def spawn_sync_subprocess(run_id: str) -> None:
    """Run the LL2 sync in a separate process so it cannot destabilize uvicorn's event loop.

    On spawn failure the run is marked failed and the OSError is re-raised.
    """
    # cwd, not __file__: frozen, __file__ is inside PyInstaller's temp dir; lib.rs sets cwd to the backend dir.
    backend_dir = Path.cwd()
    if getattr(sys, "frozen", False):
        # A onefile exe can't run `-m module`; run_backend.py dispatches on --sync-once instead.
        cmd = [sys.executable, "--sync-once", run_id]
    else:
        cmd = [sys.executable, "-m", "app.workers.run_sync_once", run_id]
    popen_kwargs: dict = {
        "args": cmd,
        "cwd": str(backend_dir),
        "env": os.environ.copy(),
        "stdin": subprocess.DEVNULL,
        "stdout": subprocess.DEVNULL,
    }
    if settings.SYNC_SUBPROCESS_INHERIT_STDERR:
        popen_kwargs["stderr"] = None
    else:
        popen_kwargs["stderr"] = subprocess.DEVNULL
    if sys.platform == "win32":
        # New process group isolates Ctrl+C; CREATE_NO_WINDOW avoids a console flash
        # (DETACHED_PROCESS would allocate a visible console for python.exe).
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP
        if hasattr(subprocess, "CREATE_NO_WINDOW"):
            creationflags |= subprocess.CREATE_NO_WINDOW
        popen_kwargs["creationflags"] = creationflags
    else:
        popen_kwargs["start_new_session"] = True
        popen_kwargs["close_fds"] = True

    try:
        subprocess.Popen(**popen_kwargs)
    except OSError as exc:
        logger.error("Failed to spawn sync subprocess (run_id=%s): %s", run_id, exc)
        db = SessionLocal()
        try:
            fail_sync_run(db, run_id, f"spawn_failed:{type(exc).__name__}:{exc}")
        finally:
            db.close()
        raise

    logger.info("Background sync subprocess spawned (run_id=%s)", run_id)
