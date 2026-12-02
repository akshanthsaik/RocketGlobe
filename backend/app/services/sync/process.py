import logging
import subprocess
import sys

from app.core.config import settings

logger = logging.getLogger(__name__)


def spawn_sync_subprocess(run_id: str) -> None:
    """Run the LL2 sync in a separate process so it cannot destabilize uvicorn's event loop.

    The child inherits the cwd, which lib.rs sets to the backend dir; frozen, __file__ would
    point into PyInstaller's temp dir instead.
    """
    if getattr(sys, "frozen", False):
        # A onefile exe can't run `-m module`; run_backend.py dispatches on --sync-once instead.
        cmd = [sys.executable, "--sync-once", run_id]
    else:
        cmd = [sys.executable, "-m", "app.workers.run_sync_once", run_id]

    if sys.platform == "win32":
        # New process group isolates Ctrl+C; CREATE_NO_WINDOW avoids a console flash
        # (DETACHED_PROCESS would allocate a visible console for python.exe).
        detach = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW}
    else:
        detach = {"start_new_session": True}

    subprocess.Popen(
        cmd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=None if settings.SYNC_SUBPROCESS_INHERIT_STDERR else subprocess.DEVNULL,
        **detach,
    )
    logger.info("Background sync subprocess spawned (run_id=%s)", run_id)
