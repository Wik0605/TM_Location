# Index de la documentation — TM_Location

Point d'entrée unique vers toute la doc du projet.
Dernière mise à jour : 2026-12-01

La doc est organisée en 8 dossiers numérotés dans `docs/`. Les numéros
indiquent un ordre de lecture conseillé mais ne sont pas obligatoires.

---

## 📂 00 — Démarrage & vue d'ensemble
> Installer, comprendre l'architecture, suivre le workflow de dev.

- [docs/00-demarrage/setup.md](docs/00-demarrage/setup.md) — Installation et configuration locale
- [docs/00-demarrage/architecture.md](docs/00-demarrage/architecture.md) — Architecture applicative
- [docs/00-demarrage/workflow.md](docs/00-demarrage/workflow.md) — Workflow dev (feature → test → déploiement)
- [docs/00-demarrage/methodologie-features.md](docs/00-demarrage/methodologie-features.md) — Check-list de cadrage avant de coder une feature

## 📂 01 — Apprentissage *(pédagogique)*
> Comprendre le web, HTTP, le génie logiciel.

- [docs/01-apprentissage/README.md](docs/01-apprentissage/README.md) — **Parcours conseillé**
- [docs/01-apprentissage/pedagogie.md](docs/01-apprentissage/pedagogie.md)
- [docs/01-apprentissage/http-fondamentaux.md](docs/01-apprentissage/http-fondamentaux.md)
- [docs/01-apprentissage/web-analogies.md](docs/01-apprentissage/web-analogies.md)
- [docs/01-apprentissage/theorie-genie-logiciel.md](docs/01-apprentissage/theorie-genie-logiciel.md)

## 📂 02 — Base de données
> SQLite, migration vers PostgreSQL + PostGIS + UUID v7.

- [docs/02-base-donnees/database.md](docs/02-base-donnees/database.md) — Structure et conventions DB
- [docs/02-base-donnees/migration-sqlite-postgres-postgis.md](docs/02-base-donnees/migration-sqlite-postgres-postgis.md)
- [docs/02-base-donnees/migration-postgres-uuid-theorie.md](docs/02-base-donnees/migration-postgres-uuid-theorie.md)

## 📂 03 — Carte & Itinéraire
> Leaflet, OSRM, OSM, fokontany, POI, moteur de recherche d'adresses.

- [docs/03-carte-itineraire/README.md](docs/03-carte-itineraire/README.md) — **Ordre de lecture conseillé**
- [docs/03-carte-itineraire/carte-reference.md](docs/03-carte-itineraire/carte-reference.md) — Doc de référence
- [docs/03-carte-itineraire/itineraire.md](docs/03-carte-itineraire/itineraire.md) — Calculateur d'itinéraire
- [docs/03-carte-itineraire/carte-analyse.md](docs/03-carte-itineraire/carte-analyse.md)
- [docs/03-carte-itineraire/carte-migration-backend.md](docs/03-carte-itineraire/carte-migration-backend.md)
- [docs/03-carte-itineraire/carte-auto-hebergement.md](docs/03-carte-itineraire/carte-auto-hebergement.md)
- [docs/03-carte-itineraire/poi-osm.md](docs/03-carte-itineraire/poi-osm.md)
- [docs/03-carte-itineraire/quartiers-plan.md](docs/03-carte-itineraire/quartiers-plan.md)
- [docs/03-carte-itineraire/import-fokontany-osm.md](docs/03-carte-itineraire/import-fokontany-osm.md)
- [docs/03-carte-itineraire/recherche-migration.md](docs/03-carte-itineraire/recherche-migration.md)

## 📂 04 — Performance & Design
> Optimisations frontend, fluidité mobile, refonte UI/UX.

- [docs/04-performance-design/frontend.md](docs/04-performance-design/frontend.md)
- [docs/04-performance-design/perf-mobile.md](docs/04-performance-design/perf-mobile.md)
- [docs/04-performance-design/update-design-2026-07-08.md](docs/04-performance-design/update-design-2026-07-08.md)

## 📂 05 — Sécurité
> État des vulnérabilités, correctifs appliqués, procédure de tests.

- [docs/05-securite/securite.md](docs/05-securite/securite.md) — État + vulnérabilités
- [docs/05-securite/securite-journal-fixes.md](docs/05-securite/securite-journal-fixes.md) — Journal des correctifs
- [docs/05-securite/tests-securite.md](docs/05-securite/tests-securite.md) — Tests manuels

## 📂 06 — Stratégie
> Vision produit, évolution architecturale.

- [docs/06-strategie/roi-marketplace.md](docs/06-strategie/roi-marketplace.md) — Plan marketplace multi-rôles
- [docs/06-strategie/migration-architecture.md](docs/06-strategie/migration-architecture.md) — Monolithe modulaire

## 📂 07 — Journaux de session
> Historique chronologique : problème → solution → leçons apprises.

- [docs/07-journaux/README.md](docs/07-journaux/README.md) — **Index chronologique**
- [docs/07-journaux/2026-08-26-reservation.md](docs/07-journaux/2026-08-26-reservation.md)
- [docs/07-journaux/2026-09-22-slugs-seo.md](docs/07-journaux/2026-09-22-slugs-seo.md)
- [docs/07-journaux/2026-10-22-quartiers-postgis.md](docs/07-journaux/2026-10-22-quartiers-postgis.md)
- [docs/07-journaux/2026-11-13-zones-routieres-osrm.md](docs/07-journaux/2026-11-13-zones-routieres-osrm.md)

---

## Fichiers hors `docs/`
- [README.md](README.md) — Présentation générale du projet
- [.claude/rules/regle.md](.claude/rules/regle.md) — Règles comportement assistant
- [.claude/agents/senior-dev-mentor.md](.claude/agents/senior-dev-mentor.md) — Config agent mentor

## Comment contribuer à la doc
- Nommage : **kebab-case minuscule** (`mon-sujet.md`)
- Les journaux de session : `YYYY-MM-DD-sujet-court.md` dans `07-journaux/`
- Toujours mettre à jour cet `INDEX.md` et le `README.md` du dossier concerné après ajout d'un fichier
