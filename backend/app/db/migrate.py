import logging
from pathlib import Path

from alembic.config import Config
from sqlalchemy import inspect, text

from alembic import command
from app.core.config import settings
from app.db.session import engine

logger = logging.getLogger(__name__)

# backend/alembic in a checkout; bundled to the same place relative to the
# package inside the frozen exe (see run_backend.spec).
_SCRIPT_LOCATION = Path(__file__).resolve().parents[2] / "alembic"

# The schema Base.metadata.create_all() produced before migrations ran at
# startup. A database with tables but no alembic_version is stamped here.
_UNVERSIONED_BASELINE = "81d25a8fc31a"


def run_migrations() -> None:
    """Bring the database to the latest schema. Installed apps keep their
    database across updates, so this is the only way a schema change reaches
    them."""
    # Built in code, not from alembic.ini, whose logging config would replace
    # the app's own handlers.
    config = Config()
    config.set_main_option("script_location", str(_SCRIPT_LOCATION))
    config.set_main_option("sqlalchemy.url", settings.DATABASE_URL)

    tables = set(inspect(engine).get_table_names())
    if tables and "alembic_version" not in tables:
        logger.warning("Unversioned database; stamping it at %s", _UNVERSIONED_BASELINE)
        command.stamp(config, _UNVERSIONED_BASELINE)

    command.upgrade(config, "head")
    _reclaim_space()


def _reclaim_space() -> None:
    """SQLite keeps the pages a dropped column or table freed. Give them back
    once a migration has left more than a quarter of the file empty."""
    if engine.dialect.name != "sqlite":
        return
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
        free = connection.execute(text("PRAGMA freelist_count")).scalar() or 0
        total = connection.execute(text("PRAGMA page_count")).scalar() or 0
        if total and free / total > 0.25:
            logger.info("Reclaiming %s free pages of %s", free, total)
            connection.execute(text("VACUUM"))
            connection.execute(text("PRAGMA wal_checkpoint(TRUNCATE)"))
