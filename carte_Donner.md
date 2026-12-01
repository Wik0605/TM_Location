# Carte — Données POI (OpenStreetMap)

Documentation de l'intégration des Points d'Intérêt (POI) OSM dans la carte TM_Location.

Date de la mise en place : 2026-11-23
Dernière mise à jour : 2026-12-01
Statut : Phases 1, 2, 3a et 3b terminées — Phase 4 en attente
Dernières modifs :
- Phase 3b : panneau de filtres par catégorie (localStorage)
- Suppression de CARTO (plus de watermark "API Keys required")
- Icônes SVG Lucide (blanches) ajoutées devant les noms de POI
- Déduplication appliquée : 15 doublons techniques désactivés
- Zoom d'affichage POI stabilisé à 17

---

## Contexte

Objectif : enrichir la carte de l'itinéraire avec des POI (hôtels, stations essence, hôpitaux, banques, etc.) issus d'OpenStreetMap, afin d'offrir à l'utilisateur plus de repères visuels sans dépendre d'une API payante (Google Maps).

Solution retenue : **Approche C — base locale + fallback Overpass**
- Import depuis le PBF Madagascar vers PostgreSQL / PostGIS
- Fallback Overpass pour les mises à jour ponctuelles (prévu Phase 4, pas encore fait)

Source des données : `osrm-data/madagascar-latest.osm.pbf` (déjà présent pour OSRM)

---

## Outils et dépendances utilisés

### Outils système (Homebrew)

| Outil | Rôle |
|---|---|
| `osmium` (osmium-tool) | Exploration / extraction du PBF (bbox Tana, comptage POI par catégorie) |
| `osm2pgsql` | Installé mais non utilisé finalement (remplacé par pyosmium) |

### Dépendances Python ajoutées

| Package | Rôle |
|---|---|
| `osmium` (pyosmium 4.3.2) | Parcours du PBF en Python, extraction nodes/ways/relations |

Installation :
```bash
source venv/bin/activate
pip install osmium
```

### Dépendances Python déjà présentes utilisées

| Package | Rôle dans ce chantier |
|---|---|
| `psycopg2-binary` | Connexion PostgreSQL + upsert des POI |
| `shapely` | Calcul du centroïde pour les ways/relations (bâtiments polygonaux) |
| `sqlmodel` + `geoalchemy2` | Modèle `PointInteret` avec géométrie PostGIS |
| `alembic` | Migrations de la table |
| `fastapi` + `sqlalchemy` async | Endpoint `/api/poi` |

### Infrastructure

| Composant | Rôle |
|---|---|
| **PostgreSQL + PostGIS** | Stockage des POI avec géométrie spatiale |
| **Leaflet.js** | Affichage des marqueurs sur la carte |

---

## Phase 1 — Modèle + migration

### Fichiers créés

| Fichier | Rôle |
|---|---|
| `app/models/point_interet.py` | Modèle SQLModel `PointInteret` |
| `alembic/versions/f6a7b8c9d0e1_add_points_interet.py` | Création de la table |
| `alembic/versions/a7b8c9d0e1f2_poi_osm_id_bigint.py` | `osm_id INTEGER` → `BIGINT` (correction overflow) |

### Schéma de la table `points_interet`

| Colonne | Type | Rôle |
|---|---|---|
| `id` | UUID | Clé primaire (UUID v4) |
| `osm_id` | BIGINT | ID OSM original (nullable) |
| `osm_type` | TEXT | `node`, `way` ou `relation` |
| `nom` | TEXT | Nom du POI (depuis `name=` OSM) |
| `categorie` | TEXT | Famille interne (hebergement, sante, essence…) |
| `sous_categorie` | TEXT | Détail OSM (hotel, guest_house, pharmacie…) |
| `adresse` | TEXT | Reconstruite depuis les tags `addr:*` |
| `tags` | JSONB | Tags utiles préservés (phone, website, stars, …) |
| `actif` | BOOLEAN | Flag pour désactiver manuellement un POI |
| `geom` | Geometry(POINT, 4326) | Coordonnées (centroïde pour les polygones) |

### Index

- Index unique composite sur `(osm_id, osm_type)` — évite les doublons à l'import
- Index B-tree sur `categorie` — filtrage rapide par type
- Index spatial GiST sur `geom` — requêtes `ST_Intersects` rapides

---

## Phase 2 — Script d'import depuis le PBF

### Fichier créé

`scripts/import_poi_from_pbf.py`

### Catégories importées

| categorie interne | Tags OSM mappés |
|---|---|
| `hebergement` | `tourism=hotel/hostel/guest_house/motel` |
| `essence` | `amenity=fuel` |
| `sante` | `amenity=hospital/clinic/pharmacy` |
| `finance` | `amenity=bank/atm` |
| `commerce` | `shop=mall/supermarket` |
| `transport` | `aeroway=aerodrome/terminal` |
| `administration` | `office=government`, `amenity=police/fire_station/post_office` |
| `tourisme` | `tourism=attraction/museum/viewpoint` |
| `marche` | `amenity=marketplace` |
| `culte` | `amenity=place_of_worship` |

### Lancement

```bash
source venv/bin/activate
python scripts/import_poi_from_pbf.py --pbf osrm-data/madagascar-latest.osm.pbf
```

Par défaut, le script restreint la zone à la bbox de Tana : `(47.30, -19.05, 47.70, -18.70)`.
Pour tout Madagascar : ajouter `--bbox ""`.

### Comportement

- Idempotent : relancer = mise à jour via `ON CONFLICT (osm_id, osm_type)`
- Pour les **nodes** : coordonnées directes
- Pour les **ways/relations** (bâtiments polygonaux) : centroïde calculé via `shapely`
- Un POI sans `name=` est ignoré (inexploitable sans libellé)
- **Déduplication intégrée** : les POI de même `(nom, categorie)` distants de moins de **50 m** sont fusionnés (le `node` est prioritaire sur le `way`/`relation`). Les doublons déjà en base sont désactivés (`actif = false`), pas supprimés. Les vraies agences distinctes (ex. BNI × 8) sont conservées car éloignées.

### Résultats du premier import (zone Tana)

| Statut | Nombre |
|---|---|
| Insérés | **1 679** |
| Mis à jour | 0 |
| Ignorés (pas de nom) | 2 665 |
| Ignorés (hors bbox) | 5 068 |

### Répartition par catégorie

| Catégorie | Nombre |
|---|---|
| Culte | 427 |
| Administration | 313 |
| Santé | 290 |
| Hébergement | 248 |
| Finance | 135 |
| Essence | 101 |
| Commerce | 67 |
| Marché | 56 |
| Tourisme | 39 |
| Transport | 3 |
| **Total** | **1 679** |

---

## Phase 3a — API + affichage carte (sans filtres)

### Fichiers modifiés

| Fichier | Modification |
|---|---|
| `app/client/itineraire/routes.py` | Ajout endpoint `GET /api/poi` |
| `static/js/itineraire/map.js` | Chargement + marqueurs emoji + popup sur `moveend` |
| `static/css/itineraire.css` | Styles `.poi-marker` (rond blanc) + `.poi-popup` |

### Endpoint `/api/poi`

```
GET /api/poi?min_lon=&min_lat=&max_lon=&max_lat=[&categories=hebergement,sante]
```

- Retourne un GeoJSON `FeatureCollection` de `Point`
- Chaque feature : `id`, `nom`, `categorie`, `sous_categorie`, `adresse`, `tags`
- Rate limit : `60/minute`
- `LIMIT 300` dans la requête SQL pour éviter de surcharger la carte

### Comportement côté carte

- **Zoom minimum** : 17 (en dessous, aucun POI chargé) — au-delà du zoom des quartiers (15) pour éviter la surcharge visuelle
- **Déclenchement** : à chaque `moveend` (comme les quartiers)
- **Requêtes annulables** : `AbortController` annule la requête précédente si on bouge vite
- **Représentation** : `L.divIcon` avec HTML interne composé d'une **icône SVG Lucide** (blanche, 14px) suivie du **nom du lieu** en texte
  - Icônes : traits fins, style Lucide (open source), embarquées en inline SVG dans le JS (pas de lib externe)
  - Style texte : blanc, italique, 0.65rem, text-shadow noir (lisible sur satellite)
  - Icônes blanches avec `drop-shadow` noir pour la visibilité sur fond satellite
  - Différencié visuellement des noms de quartiers (centrés dans le polygone, pas d'icône)
- **Popup au clic** : nom, sous-catégorie, adresse, téléphone (lien `tel:`), site web (lien externe)

### Correspondance catégorie → icône Lucide

| Catégorie | Icône (concept) |
|---|---|
| hebergement | lit (bed) |
| sante | croix médicale |
| essence | pompe à carburant |
| finance | édifice bancaire (landmark) |
| commerce | sac de shopping |
| transport | avion |
| administration | bâtiment administratif |
| tourisme | appareil photo |
| marche | caddie |
| culte | église |

### Hiérarchie visuelle sur la carte

| Élément | Zoom d'apparition | Style |
|---|---|---|
| Nom de quartier | ≥ 15 | Blanc, gras, 0.65rem, centré sur le polygone |
| Nom de POI + icône | ≥ 17 | Icône SVG blanche 14px + nom blanc italique 0.65rem |

---

## Fond de carte — choix et historique

### Configuration actuelle

Un seul fournisseur de tuiles :

| Couche | Source | Rôle |
|---|---|---|
| Satellite | **ESRI World Imagery** (`server.arcgisonline.com`) | Fond de carte (imagerie Maxar + Earthstar + USGS) |

Labels textuels affichés par-dessus = **nos propres données OSM** (table `quartiers` + table `points_interet`).

### Pourquoi CARTO a été retiré

Avant : une 2ème couche CARTO (`voyager_only_labels`) était superposée pour afficher les noms de rues venant d'OSM.

CARTO a changé sa politique et affiche désormais le watermark **"API KEYS REQUIRED"** sur les tuiles au-delà d'un certain volume ou zoom. Trois options avaient été envisagées :
- A — Retirer CARTO
- B — S'inscrire pour une clé API CARTO
- C — Changer de provider (MapTiler, Stadia Maps, etc.)

**Option A retenue** : zéro dépendance externe, maîtrise complète des labels via nos données OSM locales.

### Conséquences de la suppression de CARTO

**Gains :**
- Plus de watermark
- 1 serveur de tuiles à charger au lieu de 2 → carte plus rapide
- Pas de risque de blocage si le trafic augmente
- Zéro dépendance sur une politique tierce

**Pertes :**
- Les **noms de rues** ne sont plus affichés automatiquement sur la carte
- Les POI secondaires non importés dans `points_interet` ne sont plus visibles
- Les toponymes naturels (collines, rivières) ne sont plus affichés

**Impact utilisateur :**
L'utilisateur peut encore choisir un lieu via :
- Le champ de recherche (Photon + base `quartiers`)
- Un clic direct sur la carte (reverse geocoding)
- Les POI visibles (hôtels, hôpitaux… à zoom ≥ 17)

### Si le manque de noms de rues devient gênant

Deux pistes pour plus tard :
1. **Importer les noms de rues** depuis le PBF Madagascar vers une nouvelle table `rues` (même approche que POI). Zéro dépendance, mais travail d'intégration.
2. **Stadia Maps** : 200 000 vues/mois gratuites, pas de CB demandée, API key simple à obtenir.

---

## Phase 3b — Panneau de filtres

### Fichiers modifiés

| Fichier | Modification |
|---|---|
| `static/js/itineraire/map.js` | Liste `POI_CATEGORIES`, état `poiFilters`, `localStorage`, contrôle Leaflet `PoiFilterControl` |
| `static/css/itineraire.css` | Styles `.poi-filter-btn`, `.poi-filter-panel`, `.poi-filter-row` |

### Comportement

- **Bouton** flottant en haut-droite de la carte (icône entonnoir Lucide, 32×32px, fond blanc)
- **Clic** → panneau pliable (positionné à gauche du bouton) avec 10 cases à cocher
- **Changement de case** → POI rechargés instantanément en appelant `/api/poi?categories=hebergement,sante,...`
- **État mémorisé** en `localStorage` sous la clé `poi-filters` (JSON `{hebergement: true, sante: true, ...}`)
- **Clic ailleurs** sur la carte → ferme automatiquement le panneau
- **Aucune catégorie active** → le layer POI est retiré de la carte (évite requête inutile)

### Valeurs par défaut

| Activé par défaut | Désactivé par défaut |
|---|---|
| Hébergement | Administration |
| Santé | Marché |
| Essence | Lieux de culte |
| Finance | |
| Commerce | |
| Transport | |
| Tourisme | |

Les catégories désactivées par défaut sont celles qui génèrent le plus de bruit visuel (culte : 427 POI, administration : 313, marché : 56 souvent redondants avec commerces).

---

## Phase 4 — Fallback Overpass (en attente)

Pour les cas où un POI recherché par l'utilisateur n'est pas dans la base locale, interroger Overpass en direct pour cette zone + catégorie, et optionnellement l'ajouter à la base.

---

## Maintenance

### Mettre à jour les POI depuis un nouveau PBF

OpenStreetMap évolue en permanence. Pour récupérer les nouveaux POI ajoutés par la communauté OSM (nouveaux hôtels, pharmacies, etc.) :

**Étape 1 — Télécharger le PBF Madagascar à jour**

Geofabrik publie un extrait Madagascar **mis à jour quotidiennement** :
```bash
curl -o osrm-data/madagascar-latest.osm.pbf \
     https://download.geofabrik.de/africa/madagascar-latest.osm.pbf
```

Le téléchargement prend ~30 secondes (fichier ~100 Mo).

**Étape 2 — Relancer le script d'import**

```bash
source venv/bin/activate
python scripts/import_poi_from_pbf.py --pbf osrm-data/madagascar-latest.osm.pbf
```

**Ce qui se passe :**
- Les POI existants sont **mis à jour** (nouveau nom, nouvelle adresse, nouveaux tags)
- Les nouveaux POI sont **ajoutés**
- Les doublons `(nom, categorie)` à moins de 50 m sont **fusionnés** automatiquement
- Les POI supprimés d'OSM restent en base (ils ne seront pas nettoyés automatiquement — voir ci-dessous)
- Aucun risque de doublon ni de perte de données

Durée totale : **2 à 5 minutes** selon ta machine.

**Fréquence recommandée** : une fois par mois suffit. Plus souvent n'apporte rien (les PME malgaches sont saisies lentement dans OSM).

### Automatiser la mise à jour (optionnel)

Pour lancer la mise à jour automatiquement, par exemple **chaque 1er du mois à 3h du matin**, ajoute un cron :

```bash
crontab -e
```

Puis colle cette ligne :
```
0 3 1 * * cd /Users/rakotomalala/TM_Location && ./venv/bin/python scripts/import_poi_from_pbf.py --pbf osrm-data/madagascar-latest.osm.pbf >> /tmp/poi_import.log 2>&1
```

(à adapter si le script est déployé sur serveur)

### Supprimer un POI manuellement

Si un POI apparaît à tort sur la carte (fermé, erroné) :

```sql
UPDATE points_interet SET actif = false WHERE id = '...';
```

Le flag `actif` permet de masquer un POI sans le supprimer définitivement. Il sera réactivé au prochain import si tu ne modifies rien d'autre.

Pour le masquer **de façon permanente**, change plutôt le nom pour qu'il ne match pas :
```sql
UPDATE points_interet SET actif = false, nom = nom || ' [MASQUÉ]' WHERE id = '...';
```

### Supprimer un POI manuellement

```sql
UPDATE points_interet SET actif = false WHERE id = '...';
```

Le flag `actif` permet de masquer un POI sans le supprimer définitivement.

### Inspecter la base

```bash
source venv/bin/activate
python -c "
import psycopg2
conn = psycopg2.connect('host=localhost port=5432 dbname=tm_location user=postgres password=dev')
cur = conn.cursor()
cur.execute('SELECT categorie, COUNT(*) FROM points_interet GROUP BY categorie ORDER BY 2 DESC')
for cat, nb in cur.fetchall():
    print(f'{cat:20s} {nb:>5d}')
conn.close()
"
```

---

## Licence des données

Les données importées sont issues d'OpenStreetMap, sous licence **ODbL**.
L'attribution `© OpenStreetMap contributors` est déjà présente dans la carte (`static/js/itineraire/map.js`).
