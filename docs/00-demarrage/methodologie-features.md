# Méthodologie — Création d'une feature

> Check-list de cadrage à remplir **avant** de coder une nouvelle feature.
> Basée sur la méthodo perso (Pages) + enrichie des angles manquants
> (UX, tests, observabilité, rollback, dépendances externes).

Objectif : transformer une idée en implémentation sans mauvaise surprise
en prod, et garder une trace des choix pour la relecture future.

---

## Comment utiliser ce document

1. Copier la grille ci-dessous dans un nouveau fichier `docs/features/<nom-feature>.md` au moment de cadrer.
2. Remplir **toutes** les lignes (mettre `—` si vraiment non applicable, mais réfléchir avant).
3. Une fois la feature livrée, archiver le fichier rempli comme trace.

Les 8 phases sont ordonnées : chacune dépend de la précédente. Ne pas sauter.

---

## Grille v2 — 8 phases

### 1. Cadrage

| Item | Question à répondre |
|------|---------------------|
| Description | Qu'est-ce que la feature fait, en 1 phrase ? |
| User Role concerné | Admin, Client authentifié, Visiteur public ? |
| Problème résolu | Quel pain point utilisateur ou métier ? |
| Hors scope | Qu'est-ce que la feature **ne fait pas** ? |
| ERD / entités impactées | Quelles tables touchées ? (création / modif / lecture seule) |

### 2. Données

| Item | Question |
|------|----------|
| Variables / structure | Quels types, contraintes, valeurs par défaut ? |
| Modèle SQLModel | Fichier à créer/modifier dans `app/models/` |
| Migration Alembic | ADD / ALTER / INDEX nécessaire ? Reversible ? Backfill ? |
| Place dans l'architecture | Fichier(s) : `app/{client,admin}/<domaine>/{routes,service}.py` |

### 3. Logique

| Item | Question |
|------|----------|
| Type algorithmique | CRUD / workflow / calcul / batch / événementiel / routage externe ? |
| Modèle mathématique | Fonction f(x), logique booléenne, probabilité, statistique, graphe, optimisation ? |
| Dépendances externes | OSRM, Nominatim, Google OAuth, Mobile Money… ? Que faire si down ? |

### 4. Exposition (API)

| Item | Question |
|------|----------|
| Routes | Méthodes et chemins HTTP (`GET /api/...`, `POST /admin/...`) |
| Schémas Pydantic | Entrée (validation) + sortie (sérialisation) |
| Service appelé | Interne (`app/*/service.py`) ou externe (API tierce) ? |

### 5. UI

| Item | Question |
|------|----------|
| Templates Jinja2 | Nouveau fichier ou fragment HTMX dans un existant ? |
| Interactions | HTMX (`hx-post`, `hx-target`) ? Alpine.js ? JS vanilla ? |
| Mobile | Fluide < 375 px ? Boutons pouce-accessibles ? |
| États visuels | Loading, erreur, vide, succès ? |

### 6. Sécurité (3 niveaux)

| Niveau | Contenu |
|--------|---------|
| Niveau 1 — Infrastructure | Isolation réseau, CSP, HTTPS, séparation Postgres / OSRM |
| Niveau 2 — Dépendances & services tiers | JWT signé HMAC, OAuth via lib (Authlib), rate-limit (slowapi) |
| Niveau 3 — Code | CSRF sur POST, vérif propriétaire (`obj.user_id == current_user.id`), validation Pydantic stricte |
| Accréditation | Qui peut : `admin` / `users connectés` / `clients publics` ? |

### 7. Qualité

| Item | Question |
|------|----------|
| Tests | Scénario `curl` + clic UI manuel. Automatisé plus tard ? |
| Golden path | Cas nominal : étapes détaillées |
| Cas d'erreur | Validation KO, service externe down, concurrence |
| Observabilité | Quel `AnalyticsEvent` ? Quels logs côté backend ? |
| Performance | Risque N+1 ? Index nécessaire ? Cache utile ? |

### 8. Déploiement

| Item | Question |
|------|----------|
| État / cycle de vie | Diagramme d'états si l'entité change de statut (ex : `Location.statut`) |
| Rollback | Comment revenir en arrière ? Feature flag ? Migration reversible ? |
| Fallback | Dégradé gracieux si une dépendance externe tombe ? |
| Communication | Changelog utilisateur ? Comm interne ? |

---

## Exemple rempli : feature « Zones routières Z1/Z2/Z3 »

Illustration complète, toutes phases confondues. Sert de référence.

| Phase | Item | Contenu |
|-------|------|---------|
| **Cadrage** | Description | Restreindre les itinéraires selon le type de surface accepté par la voiture |
| | User Role | Admin (config zone par voiture), Client (consultation) |
| | Problème résolu | Voitures bas-de-caisse ne peuvent pas rouler sur piste latéritique |
| | Hors scope | Multiplicateur carburant par zone (reporté) |
| | ERD | `Voiture` gagne une colonne `zone_routiere` |
| **Données** | Variables | Enum `ZoneRoutiere` : `zone1` / `zone2` / `zone3`, défaut `zone3` |
| | Modèle SQLModel | `app/models/voiture.py` — enum + colonne indexée |
| | Migration | `e5f6a7b8c9d0` ADD COLUMN + INDEX, reversible |
| | Place | `app/client/itineraire/`, `app/admin/voitures/` |
| **Logique** | Type algorithmique | Routage externe (OSRM) + validation |
| | Modèle mathématique | Graphe pondéré par type de surface (profils Lua filtrant les arêtes) |
| | Dépendances externes | OSRM × 3 (ports 5001/5002/5003), fallback Haversine si tous KO |
| **Exposition** | Routes | `POST /api/voitures/{id}/itineraire/calculer` |
| | Schémas | `ItineraireRequest` en entrée, token JWT signé en sortie |
| | Service | Interne : `app/client/itineraire/service.py:calculer_itineraire(zone)` |
| **UI** | Templates | `client/voitures/itineraire/_formulaire.html` (bandeau zone), `_resultats.html` (snap warnings) |
| | Interactions | JS vanilla (`static/js/itineraire/routing.js`) |
| | Mobile | Badge Z1/Z2/Z3 compact sur carte voiture, bandeau pleine largeur sur détail |
| | États | Loading pendant appel OSRM, pointillé blanc halo noir pour snap ≥ 10 m |
| **Sécurité** | Niveau 1 | 3 conteneurs OSRM isolés, ports internes Docker |
| | Niveau 2 | JWT signé HMAC — empêche le client de modifier la zone utilisée |
| | Niveau 3 | Vérif `token.zone_routiere == voiture.zone_routiere` avant acceptation du devis |
| | Accréditation | Lecture publique (calcul), admin seul pour config zone par voiture |
| **Qualité** | Tests | `curl` sur chaque port (5001/5002/5003) + clic UI manuel Antananarivo → Ivato |
| | Golden path | Formulaire étape 1 → calcul OSRM → affichage distance + prix + markers snappés |
| | Cas d'erreur | Zone absente du token (ancien JWT) → tolérance rétrocompat ; OSRM down → fallback Haversine |
| | Observabilité | `AnalyticsEvent` type `itineraire_calcule` avec `distance_km`, `voiture_id` |
| | Performance | Préprocessing OSRM 1× par zone, requête ~100 ms en local |
| **Déploiement** | Cycle de vie | — (feature stateless) |
| | Rollback | Fallback Haversine auto, colonne `zone_routiere` reversible |
| | Fallback | Si les 3 OSRM KO → calcul à vol d'oiseau + bandeau « distance approximative » |
| | Communication | Journal 2026-11-13, badge visuel sur cartes voiture |

---

## Règles d'usage

1. **Pas de code avant d'avoir rempli la grille.** Même pour un petit changement — ça prend 10 min.
2. **Si une case paraît inutile, écrire pourquoi.** Forcer la réflexion, pas sauter.
3. **Archiver le fichier rempli** une fois la feature livrée (`docs/features/<nom>.md`). Ça devient ta trace historique.
4. **Relire la grille au moment du commit** pour vérifier qu'aucune promesse n'a été oubliée (tests, observabilité, rollback).
