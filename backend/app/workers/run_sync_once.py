"""One-shot LL2 sync for subprocess execution: `python -m app.workers.run_sync_once <run_id>`."""

import asyncio
import logging
import sys
from pathlib import Path

from app.core.logging import LOG_FORMAT
from app.db.session import SessionLocal
from app.services.sync.runner import sync_all
from app.services.sync.runs import fail_sync_run

logger = logging.getLogger(__name__)


def _configure_logging(run_id: str) -> None:
    """Always log to logs/sync-<run_id>.log; mirror to stderr if it is a TTY."""
    # cwd, not __file__: frozen, __file__ is in PyInstaller's temp dir, deleted on exit.
    log_dir = Path.cwd() / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    handlers: list[logging.Handler] = [logging.FileHandler(log_dir / f"sync-{run_id}.log", encoding="utf-8")]
    if sys.stderr.isatty():
        handlers.append(logging.StreamHandler(sys.stderr))
    logging.basicConfig(level=logging.INFO, format=LOG_FORMAT, handlers=handlers, force=True)


def main() -> int:
    run_id = sys.argv[1]
    _configure_logging(run_id)
    db = SessionLocal()
    try:
        logger.info("Subprocess sync starting (run_id=%s)", run_id)
        result = asyncio.run(sync_all(db, run_id))
        logger.info("Subprocess sync completed (run_id=%s): %s", run_id, result)
        return 0
    except Exception as error:
        logger.exception("Subprocess sync failed (run_id=%s)", run_id)
        db.rollback()
        fail_sync_run(db, run_id, f"{type(error).__name__}: {error}")
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
