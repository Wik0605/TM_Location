# Session — Fonctionnalité Zones routières (Z1 / Z2 / Z3)

## Contexte

Ajout d'une classification « zone routière » pour chaque voiture, afin de restreindre les itinéraires selon le type de routes acceptées par le véhicule (goudron / pavé / tout-terrain). À Madagascar, de nombreuses voitures bas-de-caisse ne peuvent pas rouler sur latérite ou piste.

### Classification retenue

| Zone | Surfaces OSM | Description |
|------|--------------|-------------|
| Zone 1 | `asphalt`, `paved`, `concrete` | Goudron uniquement |
| Zone 2 | Z1 + `paving_stones`, `sett`, `cobblestone` | Goudron + pavé |
| Zone 3 | Toutes surfaces (sauf `mud`) | Tout-terrain |

---

## Étape 1 — Modèle, migration, admin

### Fichiers modifiés
- `app/models/voiture.py` — enum `ZoneRoutiere` + champ `zone_routiere` (défaut `zone3`, indexé) sur `VoitureBase` et `VoitureUpdate`
- `app/admin/voitures/forms.py` — champ `zone_routiere` dans `VoitureCreateForm` et `VoitureUpdateForm` + validation (`zone1`/`zone2`/`zone3`)
- `app/admin/voitures/routes.py` — `zone_routiere` passé dans `data` pour create et edit
- `app/templates/admin/voitures/partials/_voiture_card.html` — badge coloré dans l'en-tête + `<select>` dans l'édition
- `app/templates/admin/voitures/voitures.html` — `<select>` dans le formulaire de création

### Migration
- `alembic/versions/e5f6a7b8c9d0_add_zone_routiere_voiture.py` — ajoute la colonne + index

### Incohérence Alembic détectée et résolue
L'historique Alembic avait **2 branches parallèles** non fusionnées :
- Branche A : `b1c2d3e4f5a6 → d4e5f6a7b8c9 (heure_dispo)` — migration jamais trackée en DB mais schéma présent
- Branche B : `88563fdeac78 → 8b70a50dba4b (fix analytics FK cascade)` — seule tracée en `alembic_version`

**Procédure de résolution** :
1. `INSERT INTO alembic_version (version_num) VALUES ('d4e5f6a7b8c9')` — rattrape la trace manquante
2. `alembic merge heads` → crée `2db752798e31_merge_heads_zone_routiere.py`
3. Comme `upgrade head` refusait (overlap), application manuelle :
   - `ALTER TABLE voitures ADD COLUMN zone_routiere VARCHAR(10) NOT NULL DEFAULT 'zone3'`
   - `CREATE INDEX ix_voitures_zone_routiere ON voitures(zone_routiere)`
   - `DELETE FROM alembic_version WHERE version_num='d4e5f6a7b8c9'`
4. `alembic stamp 2db752798e31` → consolide en une seule head propre

Toutes les voitures existantes passent en `zone3` (comportement rétrocompatible).

---

## Étape 2 — Profils OSRM par zone

### Fichiers créés
- `osrm-data/profiles/car-zone1.lua` — wrap du `car.lua` standard, accepte `asphalt`/`paved`/`concrete` + autoroutes/primaires/secondaires sans tag surface
- `osrm-data/profiles/car-zone2.lua` — ajoute `paving_stones`/`sett`/`cobblestone` + tertiaires
- `osrm-data/profiles/car-zone3.lua` — bloque uniquement `surface=mud`
- `scripts/build_osrm_zones.sh` (exécutable) — pour chaque zone : `osrm-extract` → `osrm-partition` → `osrm-customize` via image Docker `osrm/osrm-backend:latest`

### Fichier modifié
- `docker-compose.yml` — 3 services `osrm-zone1/2/3` sur ports **5001 / 5002 / 5003**

### Opérations shell exécutées
- `./scripts/build_osrm_zones.sh` → préprocesse les 3 graphes dans `osrm-data/zone{1,2,3}/`
- `docker compose up -d osrm-zone1 osrm-zone2 osrm-zone3`
- Suppression de l'ancien conteneur `osrm-madagascar` devenu redondant avec `tml-osrm-zone3`

### Validation
Test OSRM `curl` sur les 3 ports avec le même itinéraire (centre Antananarivo → Ivato) :
- Zone 2 : snap 247 m / 418 m, distance 12.4 km
- Zone 3 : snap 7 m / 268 m, distance 13.5 km

Comportement attendu : zone 3 trouve une route proche mais plus longue (inclut les pistes), zone 2 force à rejoindre une route pavée plus éloignée.

---

## Étape 3 — Backend : routage dynamique selon la zone

### Fichiers modifiés
- `app/client/itineraire/external.py`
  - Mapping `OSRM_PORTS = {"zone1": 5001, "zone2": 5002, "zone3": 5003}`
  - `appeler_osrm(waypoints, client, zone)` route vers le bon port
  - Extraction des `snapped_waypoints` depuis la réponse OSRM : `lat`, `lon`, `walk_m`, `name`

- `app/client/itineraire/service.py`
  - `calculer_itineraire(waypoints, zone)` — normalise la zone et la propage
  - `_fallback_haversine(waypoints, zone)` — enrichi avec `snapped_waypoints` et `zone_routiere`
  - `emettre_token(..., zone_routiere)` — inclut la zone dans le JWT signé

- `app/client/itineraire/routes.py`
  - Charge la voiture via `voitures_service.get_voiture_by_id`
  - Lit `voiture.zone_routiere`, la passe au service
  - Renvoie `zone_routiere` et `snapped_waypoints` dans le JSON de réponse

- `app/client/reservations/service.py`
  - Vérifie que `token.zone_routiere == voiture.zone_routiere` avant d'accepter le devis (anti-tampering)
  - Tolère les anciens tokens sans zone (rétrocompat)

---

## Étape 4 — UI client

### Fichiers modifiés
- `app/templates/client/voitures/voitures.html` — badge Z1/Z2/Z3 en bas-gauche de chaque carte (emerald / sky / amber)
- `app/templates/client/voitures/voiture_detail.html` — bandeau explicatif coloré au-dessus des tarifs
- `app/templates/client/voitures/itineraire/_carte.html` — attribut `data-zone-routiere` sur `#map`
- `app/templates/client/voitures/itineraire/_formulaire.html` — mini-bandeau zone en étape 1 + conteneur `#snap-warnings`

- `static/js/itineraire/routing.js`
  - Seuil `SNAP_WARN_THRESHOLD_M = 50`
  - Quand `walk_m >= 50 m` : marker gris au point demandé + ligne pointillée vers le point snappé + marker coloré sur la route
  - Fonction `renderSnapWarnings()` : encart jaune sous l'étape 1 listant chaque segment concerné (« Départ : ~247 m à pied jusqu'à la route accessible »)

---

## Architecture finale

```
Client (template étape 1) ──► bandeau zone + warnings snap
        │
        ▼
Frontend JS (routing.js) ──POST──► /api/voitures/{id}/itineraire/calculer
                                            │
                                            ├─ Charge voiture (BD)
                                            ├─ Lit zone_routiere
                                            │
                                            ▼
                                   appeler_osrm(zone)
                                            │
                        ┌───────────────────┼───────────────────┐
                        ▼                   ▼                   ▼
                  tml-osrm-zone1      tml-osrm-zone2      tml-osrm-zone3
                  (port 5001)         (port 5002)         (port 5003)
                  profil Lua Z1       profil Lua Z2       profil Lua Z3
                        │                   │                   │
                        └───────────────────┼───────────────────┘
                                            ▼
                        Retour : distance_km + polyline + snapped_waypoints
                                            │
                        JWT signé (voiture_id + zone_routiere + distance)
                                            │
                                            ▼
                        Réservation : vérif token.zone == voiture.zone
```

---

## Reste à faire (itérations ultérieures)

- **Multiplicateur carburant par zone** (Z1 ×1.0, Z2 ×1.1, Z3 ×1.4) — reporté à plus tard
- Reprocessing OSRM à chaque mise à jour du `.osm.pbf` Madagascar (prévoir dans la doc déploiement)
- Tests end-to-end sur mobile (badge + bandeau + markers snap lisibles sur petit écran)

---

## Session de l'après-midi — Corrections UX et finalisation

### Bug 1 — Encart d'avertissement jamais visible

Le conteneur `#snap-warnings` était placé dans l'étape 1 du formulaire, or le calcul du devis se déclenche en étape 3 (quand tous les champs sont remplis). À ce moment-là, l'étape 1 est masquée → le client ne voyait jamais l'avertissement « X m à pied ».

**Fix** : déplacement du conteneur `#snap-warnings` dans `_resultats.html`, juste sous le total du devis. Visible en même temps que le prix.

### Bug 2 — Marker « Arrivée » flottant hors de la route

Captures d'écran utilisateur montrent : marker rouge « Arrivée » posé à l'endroit cliqué par l'utilisateur, mais la route bleue s'arrêtait ailleurs (point snappé). Visuellement cassé.

**Cause** : la logique affichait le marker coloré au point cliqué quand `walk_m < seuil`, pas au point snappé → le marker n'était jamais sur la route quand il y avait un décalage.

**Fix** : le marker coloré est **toujours** placé au point snappé (= là où la voiture s'arrête). Si décalage ≥ 10 m avec le point cliqué, ajout d'un marker gris au lieu demandé + pointillé entre les deux.

### Bug 3 — Double marker « Arrivée »

Après le fix précédent, 2 markers rouges apparaissaient : le snap-marker (mon code) + le `pickMarker` de Leaflet (défini dans `map.js`/`pick.js` quand l'utilisateur clique pour piquer un point).

**Fix** : dans `drawRoute()`, suppression des `state.pickMarkers.start/end` du map avant de dessiner les markers de la route. Les pickMarkers sont recréés automatiquement si le client re-pique un point.

### Ajout — Étiquette flottante façon Google Maps

Pastille blanche arrondie au milieu du pointillé avec picto 🚶 et distance de marche, format :
- `🚶 247 m à pied`
- `🚶 1,2 km à pied` (format km au-delà de 1000 m)

### Ajustement final — Pointillé blanc avec halo noir

Demande utilisateur : pointillé plus visible, en blanc. Technique Google Maps appliquée :
- Trait noir plein (weight 6, opacity 0.55) en dessous — fait office de halo
- Trait blanc pointillé par-dessus (weight 3.5, dashArray 8,8)

Résultat : lisible sur tous les fonds de carte (route, bâtiment, satellite).

### Correction `.gitignore`

Incohérence détectée au moment du commit : tout `osrm-data/` était gitignoré, y compris les nouveaux profils Lua (`car-zone1/2/3.lua`) qui sont du **code source** (pas des données générées).

**Fix** : pattern `osrm-data/*` + exception `!osrm-data/profiles/`. Les gros binaires (`.osm.pbf`, `.osrm.*`) restent ignorés, les profils Lua sont versionnés.

### Discussion business

Évaluation de la valeur commerciale de la fonctionnalité (dossier dans conversation, non consigné ici). Synthèse :
- **Valeur réelle mais indirecte** : résout un problème terrain documenté, protège le propriétaire, différenciant local vs concurrents (Easycar, Teva, 4x4 Madagascar)
- **Métriques à surveiller à 2-3 mois** : répartition des zones déclarées par les propriétaires, taux d'abandon après affichage du « X m à pied », clics sur les bandeaux explicatifs

### Commit + push

Commit `87bf533` sur `main1` : *feat(zones): filtre voiture par type de route (Zone 1/2/3)*

24 fichiers, +678 / -27 lignes. Push effectué sur `origin/main1`.
