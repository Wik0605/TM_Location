# Installation & configuration — TM_Location

> Dernière mise à jour : 2026-12-01 — reflet de l'état réel du code.

Objectif : faire tourner l'app en local, avec PostgreSQL + PostGIS et
les 3 serveurs OSRM par zone routière.

## Prérequis

- **Python 3.11+**
- **Docker** (pour Postgres + OSRM)
- **osm2pgsql** (import des quartiers/POI) — `brew install osm2pgsql`
- Connexion internet (tuiles Leaflet, Photon pour la recherche d'adresse)

## Étapes

### 1. Cloner & environnement virtuel

```bash
git clone <url-du-repo>
cd TM_Location
python -m venv venv
source venv/bin/activate          # macOS/Linux
pip install -r requirements.txt
```

### 2. Démarrer Postgres + OSRM

```bash
docker compose up -d
# Lance : tml-pg (5432), tml-osrm-zone1/2/3 (5001/5002/5003)
```

PostGIS est embarqué dans l'image. Les graphes OSRM sont montés depuis
`osrm-data/zone{1,2,3}/` — doivent avoir été préprocessés au moins une
fois (voir § 5).

### 3. Variables d'environnement (`.env`)

```env
ENVIRONMENT=development
DATABASE_URL=postgresql+asyncpg://postgres:dev@localhost:5432/tm_location
SECRET_KEY=change-moi-genere-32-octets-min

# OAuth (optionnel pour tester le reste de l'app)
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
FACEBOOK_CLIENT_ID=...
FACEBOOK_CLIENT_SECRET=...

# Admin local
ADMIN_USERNAME=admin
ADMIN_PASSWORD_HASH=...           # bcrypt hash

# CORS prod
ALLOWED_ORIGINS=https://tm-location.mg
```

### 4. Migrations Alembic

```bash
alembic upgrade head
```

Head attendue : `a7b8c9d0e1f2`.

### 5. Préprocessing OSRM (si `osrm-data/zone*/` est vide)

```bash
# Télécharger le fichier OSM Madagascar depuis Geofabrik
curl -o madagascar-latest.osm.pbf \
     https://download.geofabrik.de/africa/madagascar-latest.osm.pbf

# Lancer le script fourni (extract → partition → customize × 3 zones)
./scripts/build_osrm_zones.sh madagascar-latest.osm.pbf

# Redémarrer les services OSRM
docker compose restart osrm-zone1 osrm-zone2 osrm-zone3
```

### 6. Import des quartiers fokontany (optionnel)

```bash
osm2pgsql -d postgresql://postgres:dev@localhost:5432/tm_location \
  --slim -O flex -S scripts/import_quartiers.lua \
  madagascar-latest.osm.pbf
```

### 7. Lancer l'app

```bash
uvicorn app.main:app --reload
# ou
python run.py
```

- Appli : <http://localhost:8000>
- Docs API : <http://localhost:8000/docs>
- Admin : <http://localhost:8000/admin/login>

## Dépendances principales

| Package | Rôle |
|---------|------|
| fastapi | Framework web |
| uvicorn | Serveur ASGI |
| sqlmodel | ORM (SQLAlchemy 2 + Pydantic) |
| asyncpg | Driver Postgres async |
| geoalchemy2 | Types PostGIS |
| alembic | Migrations |
| authlib | OAuth Google/Facebook |
| slowapi | Rate limit |
| python-slugify | Slugs URL |
| jinja2 | Templates |
| itsdangerous | Signature session/CSRF |

Front via CDN : Leaflet 1.9, HTMX 1.9, Alpine.js 3, Tailwind CSS.

## Workflow de dev

Voir [workflow.md](workflow.md) pour le process feature → test → push.

## Dépannage

### `connection refused` Postgres

```bash
docker ps | grep tml-pg          # vérifier conteneur up
docker logs tml-pg --tail 30
```

### `relation "voitures" does not exist`

Les migrations n'ont pas tourné.

```bash
alembic current
alembic upgrade head
```

### OSRM renvoie 404 sur un itinéraire

Le graphe `osrm-data/zone{X}/` est manquant ou corrompu — relancer
`./scripts/build_osrm_zones.sh`.

### Port 8000 occupé

```bash
lsof -i :8000
kill -9 <PID>
# ou
uvicorn app.main:app --port 8001 --reload
```

### Erreur `extension "postgis" is not available`

Tu utilises probablement l'image `postgres:*` standard. Utilise
`postgis/postgis:16-3.4` comme défini dans `docker-compose.yml`.

## Production

Voir mémoire projet pour le déploiement Coolify. Checklist minimale :

- [ ] `ENVIRONMENT=production` dans `.env`
- [ ] `SECRET_KEY` générée (32+ octets)
- [ ] `ALLOWED_ORIGINS` renseigné (domaines autorisés CORS)
- [ ] HTTPS devant uvicorn (reverse proxy)
- [ ] Sauvegardes Postgres automatisées
- [ ] Monitoring (logs, métriques, OSRM uptime)
