"""drop launch raw_data

Revision ID: b8e2f4a6c1d3
Revises: a4c1e9d2b7f0
Create Date: 2026-11-30

Every field the app reads is mapped into its own column; the stored payloads
were most of the database's size and nothing read them.
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "b8e2f4a6c1d3"
down_revision: Union[str, Sequence[str], None] = "a4c1e9d2b7f0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("launches") as batch:
        batch.drop_column("raw_data")


def downgrade() -> None:
    with op.batch_alter_table("launches") as batch:
        batch.add_column(sa.Column("raw_data", sa.JSON(), nullable=True))
