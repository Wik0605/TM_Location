# Architecture — TM_Location

> Dernière mise à jour : 2026-12-01 — reflet de l'état réel du code.

Application de location de voitures à Madagascar. Monolithe FastAPI
modulaire, PostgreSQL + PostGIS, OSRM auto-hébergé pour l'itinéraire,
Leaflet côté carte, HTMX + Alpine.js côté interactivité.

## Arborescence réelle

```
TM_Location/
├── app/
│   ├── main.py                    # FastAPI, middlewares (CSP, GZip, Session, CORS)
│   ├── config.py                  # Settings pydantic (env vars)
│   ├── database.py                # Engine async + init_db
│   ├── csrf.py                    # Jeton CSRF
│   ├── limiter.py                 # slowapi
│   ├── templating.py              # Jinja2 env
│   │
│   ├── models/                    # SQLModel (tables)
│   │   ├── base.py                # utcnow, Base
│   │   ├── voiture.py             # Voiture, VoitureImage, TypeLocation + enum ZoneRoutiere
│   │   ├── reservation.py         # Location
│   │   ├── user.py                # User (OAuth Google/Facebook)
│   │   ├── quartier.py            # Quartier (MULTIPOLYGON PostGIS)
│   │   ├── point_interet.py       # PointInteret (POINT PostGIS)
│   │   ├── analytics.py           # AnalyticsEvent
│   │   └── itineraire.py          # Schémas token JWT itinéraire
│   │
│   ├── schemas/                   # DTO Pydantic
│   │
│   ├── client/                    # Routes + services côté public
│   │   ├── pages/routes.py        # /, /voitures, /contact, sitemap…
│   │   ├── voitures/              # catalogue, détail voiture
│   │   ├── reservations/          # tunnel réservation
│   │   ├── itineraire/            # /api/itineraire/*, /api/quartiers, /api/poi
│   │   ├── auth/routes.py         # OAuth Google + Facebook
│   │   └── analytics/routes.py    # /api/analytics/events
│   │
│   ├── admin/                     # Back-office (session admin)
│   │   ├── auth/routes.py         # /admin/login
│   │   ├── voitures/              # CRUD voitures + types_location
│   │   ├── reservations/          # Gestion locations
│   │   └── stats/routes.py        # Dashboard analytics
│   │
│   ├── shared/                    # Dépendances croisées (deps, exceptions)
│   ├── utils/                     # ids (UUID v7), slug, etc.
│   └── templates/                 # Jinja2 (base.html, client/, admin/)
│
├── static/
│   ├── js/
│   │   ├── itineraire/            # main.js, state.js, map.js, pick.js, routing.js, snap.js, poi.js
│   │   ├── voitures/
│   │   └── sw.js (PWA)
│   └── css/
│
├── alembic/versions/              # Migrations Postgres
├── osrm-data/
│   ├── profiles/                  # car-zone1.lua, car-zone2.lua, car-zone3.lua
│   └── zone{1,2,3}/               # Graphes OSRM préprocessés
├── scripts/                       # import_quartiers.lua, build_osrm_zones.sh
├── docker-compose.yml             # Postgres + 3 OSRM
└── docs/                          # Cette documentation
```

## Stack technique

| Couche | Choix | Rôle |
|--------|-------|------|
| Serveur | FastAPI + Uvicorn (async) | API + rendu HTML |
| ORM | **SQLModel** (SQLAlchemy 2 + Pydantic) | Modèles unifiés DB/DTO |
| BDD | **PostgreSQL 16 + PostGIS 3.4** | Données relationnelles + géométries |
| Migrations | Alembic | Versioning du schéma |
| Routage | **OSRM auto-hébergé** × 3 (Docker) | Itinéraires par zone routière |
| Carte | Leaflet 1.9 | Affichage, markers, polyline, overlays |
| UI | HTMX + Alpine.js + Tailwind CSS | Interactions + styles |
| PWA | Service Worker (`sw.js`) | Installation + cache offline partiel |
| Sécu | CSP + CSRF + slowapi + Session signée | Durcissement en couches |

## Montage des routeurs (`app/main.py`)

```python
app.include_router(web_router)              # client/pages
app.include_router(client_voitures_router)  # client/voitures
app.include_router(client_reservations_router)
app.include_router(admin_auth_router)
app.include_router(admin_cars_router)
app.include_router(admin_rentals_router)
app.include_router(auth_router)             # OAuth Google/Facebook
app.include_router(itineraire_api_router)   # /api/itineraire, /api/quartiers, /api/poi
app.include_router(analytics_api_router)
app.include_router(admin_stats_router)
```

## Features vivantes — points d'entrée

| Feature | Fichier(s) clé | Journal associé |
|---------|----------------|-----------------|
| Catalogue + détail voiture | `app/client/voitures/routes.py`, templates `client/voitures/` | — |
| Tunnel réservation 3 étapes | `app/client/reservations/service.py` (`creer_reservation`) | 2026-08-26 |
| Calcul itinéraire (OSRM) | `app/client/itineraire/service.py` (`calculer_itineraire`) | 2026-11-13 |
| **Zones routières Z1/Z2/Z3** | `app/models/voiture.py` (`ZoneRoutiere`), `app/client/itineraire/external.py` (routage port 5001/5002/5003), profils `osrm-data/profiles/*.lua` | 2026-11-13 |
| Reverse geocode (proxy CSP) | `app/client/itineraire/routes.py` (`GET /api/reverse-geocode`) | 2026-08-26 |
| **POI OSM** (markers + filtres) | `app/client/itineraire/routes.py` (`GET /api/poi`), `static/js/itineraire/poi.js` | — |
| **Quartiers fokontany** (PostGIS) | `app/client/itineraire/routes.py` (`GET /api/quartiers`), `app/models/quartier.py` | 2026-10-22 |
| Slugs SEO + 301 | `app/utils/slug.py`, `app/client/voitures/routes.py` | 2026-09-22 |
| **OAuth Google/Facebook** | `app/client/auth/routes.py`, `app/models/user.py` | — |
| Admin | `app/admin/{auth,voitures,reservations,stats}/routes.py` | — |
| Analytics | `app/client/analytics/routes.py`, `app/models/analytics.py` | — |
| PWA | `static/sw.js`, route `/sw.js` dans `main.py` | — |

## Flux : calcul d'itinéraire avec zone routière

```
Client (template étape 1) ──► bandeau zone + warnings snap
        │
        ▼ POST /api/voitures/{id}/itineraire/calculer
app/client/itineraire/routes.py
        │
        ├─ Charge voiture, lit voiture.zone_routiere
        ▼
app/client/itineraire/service.py — calculer_itineraire(waypoints, zone)
        │
        ▼ external.appeler_osrm(zone)
        │
        ├─► tml-osrm-zone1 (5001)  profil car-zone1.lua  (goudron)
        ├─► tml-osrm-zone2 (5002)  profil car-zone2.lua  (+ pavé)
        └─► tml-osrm-zone3 (5003)  profil car-zone3.lua  (tout-terrain)
        │
        ▼ distance_km + polyline + snapped_waypoints
JWT signé (voiture_id + zone_routiere + distance)
        │
        ▼ confirmation réservation → vérif token.zone == voiture.zone
```

Détail complet : [docs/07-journaux/2026-11-13-zones-routieres-osrm.md](../07-journaux/2026-11-13-zones-routieres-osrm.md).

## Sécurité de base (voir `05-securite/`)

- **CSP** stricte dans `app/main.py` (`connect-src 'self' photon.komoot.io`)
- **CSRF** token sur les POST (`app/csrf.py`)
- **slowapi** sur `/admin/login` et autres endpoints sensibles
- **Session signée** (Starlette), `https_only` en prod
- **Reverse geocode proxifié** → Nominatim ne sort pas vers le navigateur
- **CORS** restreint en prod (`settings.cors_origins`)

## Scalabilité actuelle

- Un seul pod FastAPI, Postgres mono-instance, 3 OSRM (1 par zone).
- Les 3 OSRM se partagent le même `.osm.pbf` Madagascar préprocessé 3× avec des profils Lua différents.
- Pas de cache Redis pour l'instant (les réponses OSRM sont assez rapides en local).

## Hors scope / à venir

- Mobile Money (Mvola, Orange, Airtel) pour les réservations → voir mémoire projet.
- Marketplace multi-propriétaires → voir `docs/06-strategie/roi-marketplace.md`.
- Déploiement Coolify → voir mémoire projet.
- Migration PostgreSQL + UUID v7 : **en cours** → voir `docs/02-base-donnees/migration-postgres-uuid-theorie.md`.
