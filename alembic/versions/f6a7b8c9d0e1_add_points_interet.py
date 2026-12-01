"""add points_interet table

Revision ID: f6a7b8c9d0e1
Revises: 2db752798e31
Create Date: 2026-11-23

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from geoalchemy2 import Geometry


revision: str = "f6a7b8c9d0e1"
down_revision: Union[str, Sequence[str], None] = "2db752798e31"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "points_interet",
        sa.Column("id", sa.UUID(), nullable=False, server_default=sa.text("uuid_generate_v4()")),
        sa.Column("osm_id", sa.Integer(), nullable=True),
        sa.Column("osm_type", sa.Text(), nullable=False),
        sa.Column("nom", sa.Text(), nullable=False),
        sa.Column("categorie", sa.Text(), nullable=False),
        sa.Column("sous_categorie", sa.Text(), nullable=True),
        sa.Column("adresse", sa.Text(), nullable=True),
        sa.Column("tags", JSONB(), nullable=True),
        sa.Column("actif", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("geom", Geometry("POINT", srid=4326), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("osm_id", "osm_type", name="uq_points_interet_osm"),
    )
    op.create_index("ix_points_interet_categorie", "points_interet", ["categorie"])
    op.create_index(
        "ix_points_interet_geom",
        "points_interet",
        ["geom"],
        postgresql_using="gist",
    )


def downgrade() -> None:
    op.drop_index("ix_points_interet_geom", table_name="points_interet")
    op.drop_index("ix_points_interet_categorie", table_name="points_interet")
    op.drop_table("points_interet")
