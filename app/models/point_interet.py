from typing import Optional
from uuid import UUID
from sqlalchemy import Column, Text, Boolean, BigInteger
from sqlalchemy.dialects.postgresql import JSONB
from geoalchemy2 import Geometry
from sqlmodel import SQLModel, Field

from app.utils.ids import new_uuid7


class PointInteret(SQLModel, table=True):
    __tablename__ = "points_interet"

    id: Optional[UUID] = Field(default_factory=new_uuid7, primary_key=True)
    osm_id: Optional[int] = Field(default=None, sa_column=Column(BigInteger))
    osm_type: str = Field(sa_column=Column(Text, nullable=False))
    nom: str = Field(sa_column=Column(Text, nullable=False))
    categorie: str = Field(sa_column=Column(Text, nullable=False, index=True))
    sous_categorie: Optional[str] = Field(default=None, sa_column=Column(Text))
    adresse: Optional[str] = Field(default=None, sa_column=Column(Text))
    tags: Optional[dict] = Field(default=None, sa_column=Column(JSONB))
    actif: bool = Field(default=True, sa_column=Column(Boolean, nullable=False))
    geom: Optional[str] = Field(default=None, sa_column=Column(Geometry("POINT", srid=4326)))
