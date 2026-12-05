from typing import Optional
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.point_interet import PointInteret


PAGE_SIZE = 50


def _point_geom(lon: float, lat: float):
    return func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)


async def list_poi(
    db: AsyncSession,
    search: Optional[str] = None,
    categorie: Optional[str] = None,
    actif: Optional[bool] = None,
    page: int = 1,
) -> tuple[list[PointInteret], int]:
    stmt = select(PointInteret)
    count_stmt = select(func.count()).select_from(PointInteret)

    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(PointInteret.nom.ilike(pattern))
        count_stmt = count_stmt.where(PointInteret.nom.ilike(pattern))
    if categorie:
        stmt = stmt.where(PointInteret.categorie == categorie)
        count_stmt = count_stmt.where(PointInteret.categorie == categorie)
    if actif is not None:
        stmt = stmt.where(PointInteret.actif == actif)
        count_stmt = count_stmt.where(PointInteret.actif == actif)

    offset = max(0, (page - 1) * PAGE_SIZE)
    stmt = stmt.order_by(PointInteret.nom).offset(offset).limit(PAGE_SIZE)

    rows = (await db.execute(stmt)).scalars().all()
    total = (await db.execute(count_stmt)).scalar_one()
    return rows, total


async def list_categories(db: AsyncSession) -> list[str]:
    stmt = select(PointInteret.categorie).distinct().order_by(PointInteret.categorie)
    return [r for r in (await db.execute(stmt)).scalars().all() if r]


async def get_poi_by_id(db: AsyncSession, poi_id: UUID) -> Optional[PointInteret]:
    stmt = select(PointInteret).where(PointInteret.id == poi_id)
    return (await db.execute(stmt)).scalar_one_or_none()


async def create_poi(db: AsyncSession, data: dict) -> PointInteret:
    poi = PointInteret(
        osm_type="custom",
        nom=data["nom"],
        categorie=data["categorie"],
        sous_categorie=data.get("sous_categorie"),
        adresse=data.get("adresse"),
        actif=True,
        geom=_point_geom(data["lon"], data["lat"]),
    )
    db.add(poi)
    await db.commit()
    await db.refresh(poi)
    return poi


async def update_poi(
    db: AsyncSession, poi_id: UUID, data: dict
) -> Optional[PointInteret]:
    poi = await get_poi_by_id(db, poi_id)
    if not poi:
        return None

    for key in ("nom", "categorie", "sous_categorie", "adresse"):
        value = data.get(key)
        if value is not None:
            setattr(poi, key, value)

    lat = data.get("lat")
    lon = data.get("lon")
    if lat is not None and lon is not None:
        poi.geom = _point_geom(lon, lat)

    await db.commit()
    await db.refresh(poi)
    return poi


async def toggle_actif(db: AsyncSession, poi_id: UUID) -> Optional[PointInteret]:
    poi = await get_poi_by_id(db, poi_id)
    if not poi:
        return None
    poi.actif = not poi.actif
    await db.commit()
    await db.refresh(poi)
    return poi


async def delete_poi_custom(db: AsyncSession, poi_id: UUID) -> bool:
    poi = await get_poi_by_id(db, poi_id)
    if not poi or poi.osm_type != "custom":
        return False
    await db.delete(poi)
    await db.commit()
    return True


async def get_coords(db: AsyncSession, poi_id: UUID) -> Optional[tuple[float, float]]:
    stmt = select(
        func.ST_Y(PointInteret.geom),
        func.ST_X(PointInteret.geom),
    ).where(PointInteret.id == poi_id)
    row = (await db.execute(stmt)).one_or_none()
    if not row:
        return None
    return float(row[0]), float(row[1])
