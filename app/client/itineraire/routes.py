from typing import Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, conlist
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from app.client.analytics import service as analytics_service
from app.client.itineraire import service as routing_service
from app.client.itineraire.external import reverse_geocode_nominatim
from app.client.itineraire.geocoding import search_places
from app.client.itineraire.service import RoutingError
from app.client.voitures import service as voitures_service
from app.database import get_db
from app.limiter import limiter


router = APIRouter(prefix="/api", tags=["itineraire-api"])


_REVERSE_GEOCODE_CACHE: dict[tuple[float, float], str] = {}
_REVERSE_GEOCODE_CACHE_MAX = 500
_FALLBACK_NAME = "Lieu sélectionné"


@router.get("/search")
@limiter.limit("60/minute")
async def search(
    request: Request,
    q: str = Query(..., min_length=2, max_length=200),
    lat: Optional[float] = Query(None, ge=-90, le=90),
    lon: Optional[float] = Query(None, ge=-180, le=180),
    limit: int = Query(15, ge=1, le=20),
    lang: str = Query("fr", max_length=5),
    db: AsyncSession = Depends(get_db),
):
    return await search_places(q=q, lat=lat, lon=lon, limit=limit, lang=lang, db=db)


@router.get("/reverse-geocode")
@limiter.limit("60/minute")
async def reverse_geocode(
    request: Request,
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    key = (round(lat, 5), round(lon, 5))
    cached = _REVERSE_GEOCODE_CACHE.get(key)
    if cached is not None:
        return {"name": cached, "cached": True}

    name = await reverse_geocode_nominatim(lat, lon) or _FALLBACK_NAME

    if len(_REVERSE_GEOCODE_CACHE) >= _REVERSE_GEOCODE_CACHE_MAX:
        _REVERSE_GEOCODE_CACHE.clear()
    _REVERSE_GEOCODE_CACHE[key] = name

    return {"name": name, "cached": False}


class WaypointsPayload(BaseModel):
    waypoints: conlist(
        conlist(float, min_length=2, max_length=2),
        min_length=2,
        max_length=routing_service.MAX_WAYPOINTS,
    ) = Field(..., description="Liste de [lat, lon]")


@router.post("/voitures/{voiture_id}/itineraire/calculer")
@limiter.limit("30/minute")
async def calculer_itineraire(
    request: Request,
    voiture_id: UUID,
    payload: WaypointsPayload,
    response: Response,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    if not routing_service.verifier_quota(request):
        raise HTTPException(status_code=429, detail="Quota journalier atteint.")

    voiture = await voitures_service.get_voiture_by_id(db, voiture_id)
    if voiture is None:
        raise HTTPException(status_code=404, detail="Voiture introuvable.")
    zone = voiture.zone_routiere or "zone3"

    waypoints = [(lat, lon) for lat, lon in payload.waypoints]

    try:
        result = await routing_service.calculer_itineraire(waypoints, zone=zone)
    except RoutingError as e:
        raise HTTPException(status_code=400, detail=str(e))

    token = routing_service.emettre_token(
        distance_km=result["distance_km"],
        waypoints=waypoints,
        voiture_id=voiture_id,
        source=result["source"],
        zone_routiere=result["zone_routiere"],
    )

    session_id = analytics_service.get_or_create_session_id(request, response)
    ctx = analytics_service.extraire_contexte(request)
    depart = waypoints[0]
    arrivee = waypoints[-1]
    background.add_task(
        analytics_service.enregistrer_devis,
        session_id,
        ctx["referer_host"],
        ctx["hour_local"],
        voiture_id,
        depart[0], depart[1],
        arrivee[0], arrivee[1],
        result["distance_km"],
    )

    return {
        "distance_km": round(result["distance_km"], 2),
        "polyline": result["polyline"],
        "source": result["source"],
        "zone_routiere": result["zone_routiere"],
        "snapped_waypoints": result.get("snapped_waypoints", []),
        "token": token,
        "quota_count": request.session.get("itinerary_count", 0),
    }


@router.get("/quartiers")
@limiter.limit("60/minute")
async def get_quartiers(
    request: Request,
    min_lon: float = Query(..., ge=-180, le=180),
    min_lat: float = Query(..., ge=-90, le=90),
    max_lon: float = Query(..., ge=-180, le=180),
    max_lat: float = Query(..., ge=-90, le=90),
    db: AsyncSession = Depends(get_db),
):
    sql = text("""
        SELECT
            osm_id::text AS id,
            nom,
            nom_court,
            type,
            ST_AsGeoJSON(geom)::json AS geometry
        FROM quartiers
        WHERE actif = true
          AND ST_Intersects(geom, ST_MakeEnvelope(:min_lon, :min_lat, :max_lon, :max_lat, 4326))
        LIMIT 200
    """)
    result = await db.execute(sql, {
        "min_lon": min_lon, "min_lat": min_lat,
        "max_lon": max_lon, "max_lat": max_lat,
    })
    rows = result.mappings().all()

    features = [
        {
            "type": "Feature",
            "geometry": row["geometry"],
            "properties": {
                "id": row["id"],
                "nom": row["nom"],
                "nom_court": row["nom_court"],
                "type": row["type"],
            },
        }
        for row in rows
    ]
    return {"type": "FeatureCollection", "features": features}


@router.get("/poi")
@limiter.limit("60/minute")
async def get_poi(
    request: Request,
    min_lon: float = Query(..., ge=-180, le=180),
    min_lat: float = Query(..., ge=-90, le=90),
    max_lon: float = Query(..., ge=-180, le=180),
    max_lat: float = Query(..., ge=-90, le=90),
    categories: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    params = {
        "min_lon": min_lon, "min_lat": min_lat,
        "max_lon": max_lon, "max_lat": max_lat,
    }
    cat_filter = ""
    if categories:
        cats = [c.strip() for c in categories.split(",") if c.strip()]
        if cats:
            cat_filter = "AND categorie = ANY(:cats)"
            params["cats"] = cats

    sql = text(f"""
        SELECT
            id::text AS id,
            nom,
            categorie,
            sous_categorie,
            adresse,
            tags,
            ST_AsGeoJSON(geom)::json AS geometry
        FROM points_interet
        WHERE actif = true
          AND ST_Intersects(geom, ST_MakeEnvelope(:min_lon, :min_lat, :max_lon, :max_lat, 4326))
          {cat_filter}
        LIMIT 300
    """)
    result = await db.execute(sql, params)
    rows = result.mappings().all()

    features = [
        {
            "type": "Feature",
            "geometry": row["geometry"],
            "properties": {
                "id": row["id"],
                "nom": row["nom"],
                "categorie": row["categorie"],
                "sous_categorie": row["sous_categorie"],
                "adresse": row["adresse"],
                "tags": row["tags"],
            },
        }
        for row in rows
    ]
    return {"type": "FeatureCollection", "features": features}
