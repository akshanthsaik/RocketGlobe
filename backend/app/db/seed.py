import logging
import shutil
from pathlib import Path

from app.core.config import settings

logger = logging.getLogger(__name__)

# cwd-relative, not __file__: in the frozen exe __file__ points into PyInstaller's temp extraction dir.
_SEED_DB_PATH = Path("seed_data/rocketglobe_seed.db")


def seed_if_missing() -> None:
    """Copy the bundled offline snapshot into place when the SQLite file does not exist yet.

    A fresh install gets real data without a first live sync (LL2's anonymous tier is ~15
    requests/hour). An existing database file is never touched.
    """
    if not settings.DATABASE_URL.startswith("sqlite:///"):
        return
    db_path = Path(settings.DATABASE_URL.removeprefix("sqlite:///"))
    if db_path.exists() or not _SEED_DB_PATH.exists():
        return
    db_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(_SEED_DB_PATH, db_path)
    logger.info("Seeded %s from offline snapshot %s", db_path, _SEED_DB_PATH)
