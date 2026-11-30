import json

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from alembic import command
from app.core.config import settings
from app.db import migrate


@pytest.fixture
def fresh_db(tmp_path, monkeypatch):
    """Point settings and the migrator at an empty file of its own."""
    path = tmp_path / "app.db"
    path.touch()  # an existing file, so alembic/env.py does not copy the seed snapshot in
    url = f"sqlite:///{path.as_posix()}"
    engine = create_engine(url)
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    monkeypatch.setattr(migrate, "engine", engine)
    yield engine
    engine.dispose()


def alembic_config(url):
    config = Config()
    config.set_main_option("script_location", str(migrate._SCRIPT_LOCATION))
    config.set_main_option("sqlalchemy.url", url)
    return config


def test_an_empty_database_is_built_to_head(fresh_db):
    migrate.run_migrations()

    columns = {c["name"] for c in inspect(fresh_db).get_columns("launches")}
    assert {"status_id", "status_abbrev"} <= columns
    assert "raw_data" not in columns


def test_an_unversioned_database_is_stamped_upgraded_and_backfilled(fresh_db):
    # The pre-migration schema, as Base.metadata.create_all() used to leave it.
    command.upgrade(alembic_config(settings.DATABASE_URL), migrate._UNVERSIONED_BASELINE)
    payload = {"status": {"id": 3, "abbrev": "Success", "name": "Launch Successful"}}
    with fresh_db.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        connection.execute(
            text(
                "INSERT INTO launches (ll2_id, name, status, raw_data, created_at, updated_at) VALUES "
                "('a', 'A', 'Launch Successful', :raw, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP), "
                "('b', 'B', 'To Be Determined', NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            ),
            {"raw": json.dumps(payload)},
        )

    migrate.run_migrations()

    with fresh_db.connect() as connection:
        rows = connection.execute(text("SELECT ll2_id, status_id, status_abbrev FROM launches ORDER BY ll2_id")).all()
    assert rows == [("a", 3, "Success"), ("b", 2, "TBD")]
