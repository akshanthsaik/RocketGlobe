"""add launch status id and abbrev

Revision ID: a4c1e9d2b7f0
Revises: 81d25a8fc31a
Create Date: 2026-11-30

LL2's status display names ("Launch Successful") are not stable identifiers;
its status ids and abbreviations ("Success") are.
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "a4c1e9d2b7f0"
down_revision: Union[str, Sequence[str], None] = "81d25a8fc31a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# /config/launch_statuses/ as of LL2 2.3.0, keyed by display name, for rows
# whose stored payload has no status object.
_BY_NAME = {
    "Go for Launch": (1, "Go"),
    "To Be Determined": (2, "TBD"),
    "Launch Successful": (3, "Success"),
    "Launch Failure": (4, "Failure"),
    "On Hold": (5, "Hold"),
    "Launch in Flight": (6, "In Flight"),
    "Launch was a Partial Failure": (7, "Partial Failure"),
    "To Be Confirmed": (8, "TBC"),
    "Payload Deployed": (9, "Deployed"),
}


def upgrade() -> None:
    with op.batch_alter_table("launches") as batch:
        batch.add_column(sa.Column("status_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("status_abbrev", sa.String(length=50), nullable=True))
        batch.create_index("ix_launches_status_abbrev", ["status_abbrev"])

    op.execute(
        """
        UPDATE launches
        SET status_id = json_extract(raw_data, '$.status.id'),
            status_abbrev = json_extract(raw_data, '$.status.abbrev')
        WHERE raw_data IS NOT NULL
        """
    )
    launches = sa.table(
        "launches",
        sa.column("status", sa.String),
        sa.column("status_id", sa.Integer),
        sa.column("status_abbrev", sa.String),
    )
    for name, (status_id, abbrev) in _BY_NAME.items():
        op.execute(
            launches.update()
            .where(launches.c.status == name, launches.c.status_abbrev.is_(None))
            .values(status_id=status_id, status_abbrev=abbrev)
        )


def downgrade() -> None:
    with op.batch_alter_table("launches") as batch:
        batch.drop_index("ix_launches_status_abbrev")
        batch.drop_column("status_abbrev")
        batch.drop_column("status_id")
