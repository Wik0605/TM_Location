# Guide de la base de données — TM_Location

> Dernière mise à jour : 2026-12-01 — reflet de l'état réel du code.

Base **PostgreSQL 16 + PostGIS 3.4** servie par le conteneur `tml-pg`
(cf. `docker-compose.yml`). Les modèles sont définis en **SQLModel**
(SQLAlchemy 2 + Pydantic unifiés) dans `app/models/`.

Identifiants : **UUID v7** généré côté app (`app.utils.ids.new_uuid7`),
assurant ordre temporel + unicité sans collision.

## Vue d'ensemble des tables

| Table | Modèle | Fichier | Rôle |
|-------|--------|---------|------|
| `voitures` | `Voiture` | `app/models/voiture.py` | Parc de véhicules |
| `voiture_images` | `VoitureImage` | `app/models/voiture.py` | Photos, ordre `position` |
| `types_location` | `TypeLocation` | `app/models/voiture.py` | Formules par voiture (nom + prix) |
| `locations` | `Location` | `app/models/reservation.py` | Réservations clients |
| `users` | `User` | `app/models/user.py` | Comptes OAuth Google / Facebook |
| `quartiers` | `Quartier` | `app/models/quartier.py` | Fokontany/communes (PostGIS MULTIPOLYGON) |
| `points_interet` | `PointInteret` | `app/models/point_interet.py` | POI OSM (PostGIS POINT) |
| `analytics_events` | `AnalyticsEvent` | `app/models/analytics.py` | Événements front (itinéraires, clics) |
| `alembic_version` | — | — | Suivi migrations |

## Schéma détaillé

### `voitures` — parc

```python
class Voiture:
    id: UUID                          # PK, UUID v7
    slug: str (140)                   # UNIQUE INDEX — URL SEO
    nom: str (100)
    description: Text
    consommation_carburant: float = 8.0
    places: int = 5
    zone_routiere: str (10)           # enum ZoneRoutiere : zone1/zone2/zone3 (défaut zone3), INDEX
    heure_dispo_debut: time | null
    heure_dispo_fin: time | null
    is_available: bool = True
    created_at, updated_at: datetime
```

`ZoneRoutiere` restreint les surfaces OSM routables (goudron / pavé /
tout-terrain). Détail : [journal 2026-11-13](../07-journaux/2026-11-13-zones-routieres-osrm.md).

### `types_location` — formules par voiture

```python
class TypeLocation:
    id: UUID
    voiture_id: UUID → voitures.id
    nom: str (100)                    # ex: "Journée", "1/2 journée", "Hebdo"
    prix: int                         # en Ariary, prix fixe
```

Modèle **volontairement minimal** : `prix` est un montant forfaitaire par
formule, pas un multiplicateur. Les propriétés `price_multiplier`,
`discount_percent`, `fuel_*` exposées sur le modèle renvoient des valeurs
neutres (compat historique avec anciens templates).

### `locations` — réservations

```python
class Location:
    id: UUID
    voiture_id: UUID → voitures.id
    type_location_id: UUID | null → types_location.id
    user_id: UUID | null → users.id   # si client OAuth connecté

    client_nom, client_telephone, client_email

    date_debut: datetime
    date_fin: datetime | null
    duree_minutes: int | null         # calculé backend

    prix_total: float
    statut: str = "confirmée"
    notes: text | null

    prix_carburant_estime: float | null
    itineraire_distance_km: float | null
    itineraire_depart, itineraire_arrivee: str
    depart_coords, arrivee_coords: str (50)    # "lat,lon"
    itineraire_etapes: text | null             # JSON waypoints
    itineraire_source: str (20) | null

    created_at, updated_at
```

Règles métier : `TypeLocation ↔ plage horaire` validées par
`app/client/reservations/service.py` (`valider_type_location`).

### `users` — OAuth

```python
class User:
    id: UUID
    google_id: str | null             # UNIQUE INDEX
    facebook_id: str | null           # UNIQUE INDEX
    email: str                        # UNIQUE
    name: str
    picture: str | null
    created_at
```

Pas de mot de passe stocké — identification exclusivement via OAuth.
L'admin a sa propre authentification session-only dans `app/admin/auth/`.

### `quartiers` — fokontany (PostGIS)

```python
class Quartier:
    id: UUID
    osm_id: int | null (UNIQUE)
    nom: str                           # libellé complet
    nom_court: str                     # libellé court affiché
    type: str                          # "fokontany" | "commune"
    actif: bool = True
    geom: GEOMETRY(MULTIPOLYGON, 4326)
```

Import via `osm2pgsql -S scripts/import_quartiers.lua` à partir d'un
`.osm.pbf` Madagascar. 1 242 entrées à ce jour (625 fokontany + 617
communes). Détail : [journal 2026-10-22](../07-journaux/2026-10-22-quartiers-postgis.md).

### `points_interet` — POI OSM (PostGIS)

```python
class PointInteret:
    id: UUID
    osm_id: int | null
    osm_type: str                      # "node" | "way" | "relation"
    nom: str
    categorie: str (INDEX)             # "amenity.restaurant", "shop.supermarket", ...
    sous_categorie: str | null
    adresse: str | null
    tags: JSONB | null                 # tags OSM bruts
    actif: bool = True
    geom: GEOMETRY(POINT, 4326)
```

Alimente l'overlay POI de la carte, filtrable par catégorie côté UI
(panneau de filtres `static/js/itineraire/poi.js`).

### `analytics_events` — tracking

```python
class AnalyticsEvent:
    id: UUID
    event_type: str (40, INDEX)        # "itineraire_calcule", "reservation_cree", ...
    session_id: str (36, INDEX) | null

    depart_lat, depart_lon, arrivee_lat, arrivee_lon: float | null
    depart_nom, arrivee_nom: str | null
    distance_km: float | null

    voiture_id, type_location_id: UUID | null
    prix: float | null

    referer_host: str | null
    hour_local: int | null
    location_id: UUID | null → locations.id ON DELETE SET NULL

    created_at (INDEX)
```

## Relations

```
Voiture 1──* VoitureImage
Voiture 1──* TypeLocation ──* Location
Voiture 1──* Location
User 1──* Location  (optionnel)
Location 0..1──* AnalyticsEvent (ON DELETE SET NULL)
```

Les polygones `Quartier` et points `PointInteret` sont **indépendants**
des réservations — ils alimentent l'affichage carte uniquement.

## Migrations Alembic

Head courante : `a7b8c9d0e1f2` (ajout `points_interet`).

Chaîne principale (simplifiée) :

```
c3d4e5f6a7b8  enable_postgis
  → aef67dfd953f
    → b1c2d3e4f5a6  quartiers_add_uuid_pk
      → d4e5f6a7b8c9  add_heure_dispo_voiture
        → e5f6a7b8c9d0  add_zone_routiere_voiture  ─┐
88563fdeac78 (analytics branch)                      │ merge
  → 8b70a50dba4b                                     │
    → 2db752798e31  merge_heads_zone_routiere  ──────┘
      → f6a7b8c9d0e1  add_points_interet
        → a7b8c9d0e1f2  (HEAD)
```

Commandes :

```bash
alembic upgrade head              # appliquer toutes les migrations
alembic revision --autogenerate -m "description"
alembic downgrade -1              # revenir d'un cran
alembic history | head -20
alembic current
```

## Patterns d'accès courants

### Eager loading (éviter N+1)

```python
result = await session.execute(
    select(Voiture)
    .options(
        selectinload(Voiture.images),
        selectinload(Voiture.types_location),
    )
    .where(Voiture.is_available == True)
)
voitures = result.scalars().all()
```

### Requête spatiale (PostGIS)

```python
from sqlalchemy import func

# Quartiers dans une bbox
stmt = select(Quartier).where(
    func.ST_Intersects(
        Quartier.geom,
        func.ST_MakeEnvelope(min_lon, min_lat, max_lon, max_lat, 4326),
    )
).limit(200)
```

### Transaction + rollback

```python
async with AsyncSessionLocal() as session:
    try:
        session.add(obj)
        await session.commit()
    except Exception:
        await session.rollback()
        raise
```

## Points de vigilance

- **UUID v7, pas v4** : conserve l'ordre d'insertion pour les index B-tree.
- **Slug `Voiture.slug` figé à l'édition** : préserve les URLs indexées (voir `app/admin/voitures/routes.py`).
- **TypeLocation volontairement minimal** : si tu veux introduire un
  multiplicateur ou une consommation par formule, il faudra une migration
  et retirer les propriétés « compat » du modèle.
- **PostGIS obligatoire** : l'image Docker standard `postgres:*` ne
  convient pas, utiliser `postgis/postgis:16-3.4`.
