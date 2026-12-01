# 07 — Journaux de session

Historique chronologique des grosses sessions de dev. Chaque journal
décrit un sujet : problème de départ → ce qui a été fait → commits → ce
que tu as appris.

## Index chronologique

| Date | Fichier | Sujet | Ce que tu as appris |
|------|---------|-------|---------------------|
| 2026-08-26 | [2026-08-26-reservation.md](2026-08-26-reservation.md) | Module Réservation | `datetime` vs `date` dans Pydantic, règles métier `TypeLocation`, stocker les coords en DB, proxy backend pour contourner la CSP (Nominatim) |
| 2026-09-22 | [2026-09-22-slugs-seo.md](2026-09-22-slugs-seo.md) | Slugs URL & SEO | `python-slugify`, migration Alembic en 3 phases (NULL → backfill → NOT NULL), redirection 301 pour le PageRank, slug ≠ sécurité |
| 2026-10-22 | [2026-10-22-quartiers-postgis.md](2026-10-22-quartiers-postgis.md) | Quartiers fokontany | PostGIS, `osm2pgsql` + profil Lua, overlay Leaflet filtré par bbox, lacunes OSM du centre Tana |
| 2026-11-13 | [2026-11-13-zones-routieres-osrm.md](2026-11-13-zones-routieres-osrm.md) | Zones routières Z1/Z2/Z3 | Profils OSRM Lua par type de route, 3 conteneurs Docker (ports 5001/5002/5003), signalement UI « X m à pied », zone signée dans le JWT (anti-tampering) |

## Comment lire un journal

Chaque journal suit la même trame :
1. **Contexte / Problème de départ** — pourquoi on touche à ça
2. **Ce qu'on a fait** — numéroté par étape, avec fichiers modifiés
3. **Migrations DB** — révisions Alembic appliquées
4. **Discussion / À faire plus tard** — dettes et pistes

Le but : te permettre de retrouver pourquoi un choix a été fait, et de
réutiliser le même pattern dans une future session.
