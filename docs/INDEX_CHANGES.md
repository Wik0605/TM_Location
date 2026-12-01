# Changelog de la documentation

> Trace des grosses passes de mise à jour. Pour l'historique fin, voir `git log docs/`.

## 2026-12-01 — Alignement complet doc ↔ code

Après audit, la doc décrivait encore l'architecture monolithique
« `routers/` + `services/` à plat » et une base SQLite, alors que le code
avait migré vers domaines modulaires + PostgreSQL + PostGIS. Passe de
mise à jour complète :

- **Réécrit** :
  - `docs/00-demarrage/architecture.md` — nouvelle arborescence réelle (`app/{client,admin}/`), stack (PostgreSQL + PostGIS + OSRM × 3), tableau des features vivantes, flux itinéraire par zone.
  - `docs/00-demarrage/setup.md` — Docker (Postgres + OSRM), Alembic head `a7b8c9d0e1f2`, préprocessing OSRM, import fokontany.
  - `docs/02-base-donnees/database.md` — schéma réel SQLModel, tables `Voiture`/`TypeLocation` (minimal)/`Location`/`User`/`Quartier`/`PointInteret`/`AnalyticsEvent`, chaîne Alembic, patterns PostGIS.
- **En-tête de statut ajouté** :
  - `docs/06-strategie/migration-architecture.md` — note « ~95 % terminée ».
- **Chemins corrigés** (sed batch) dans :
  - `docs/03-carte-itineraire/*.md`
  - `docs/04-performance-design/{frontend,perf-mobile,update-design-2026-07-08}.md`
  - `docs/05-securite/{securite,securite-journal-fixes}.md`
  - `docs/00-demarrage/workflow.md`
  - Mapping principal : `app/routers/*.py` → `app/{client,admin}/*/routes.py`, `app/services/*.py` → `app/{client,admin}/*/service.py`, `app/schemas.py` → `app/schemas/`, `data/*.db` + SQLite → Postgres, `static/js/itineraire.js` → `static/js/itineraire/`.

Non touchés (hors scope) : `docs/01-apprentissage/*` (contenu pédagogique
indépendant du code), `docs/07-journaux/*` (archives figées),
`docs/06-strategie/roi-marketplace.md` (vision stratégique).

## 2026-12-01 (plus tôt) — Réorganisation structurelle

- Création des 8 dossiers thématiques `docs/00-demarrage/` → `docs/07-journaux/`.
- Déplacement de 30 fichiers `.md` avec `git mv` (historique préservé).
- Scission du journal `journal_2026-08-26.md` en deux fichiers (Réservation + Slugs/SEO).
- Normalisation kebab-case des noms.
- 3 README pédagogiques créés (apprentissage, carte-itineraire, journaux).
- `INDEX.md` (racine) créé puis mis à jour.
