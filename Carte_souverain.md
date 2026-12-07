Plan — Carte 3D de Tana, légale, open source, intégrée à TM_Location

 Stratégie de branche

 Tout le développement de cette carte se fait sur une nouvelle branche main2,
 créée à partir de main1 (branche courante). Objectif : isoler totalement la
 refonte cartographique du code en production sur main1, pouvoir revenir en
 arrière à tout moment, et merger seulement quand chaque étape est validée.

 Commandes (à exécuter à la sortie du plan mode) :
 git status
 git checkout -b main2
 git push -u origin main2

 Toutes les modifs listées ci-dessous se font sur main2 uniquement.
 main1 reste intact jusqu'au merge final.

 Contexte

 TM_Location utilise actuellement plusieurs fournisseurs de tuiles (OSM standard,
 Esri World Imagery, EOX Sentinel, MapTiler) dans static/js/itineraire/map.js.
 Problèmes :
 - Esri et OSM.org ne sont pas utilisables en commercial à fort trafic.
 - MapTiler demande un plan payant pour l'usage commercial.
 - Dépendance totale à des fournisseurs tiers → pas de souveraineté.

 L'utilisateur veut :
 1. Une carte à lui, légale pour usage commercial, sans autorisation administrative.
 2. Un rendu vue satellite + bâtiments 3D vus du ciel style jeu vidéo pour Tana.
 3. Le résultat open source, utilisable par les livreurs, chauffeurs et autres
 acteurs économiques malgaches.
 4. Pas de drone (usage commercial = autorisation ACM = ce qu'on veut éviter).

 Approche retenue : auto-hébergement de tuiles OSM + imagerie satellite libre,
 affichage via MapLibre GL JS avec extrusion 3D des bâtiments OSM et terrain
 3D depuis DEM. Intégré dans TM_Location. Étapes séparées pour livrer vite.

 ---
 Étape 1 — Remplacer Esri / MapTiler par des tuiles perso ✅ LIVRÉE (2026-12-06)

 Résultat livré : TM_Location affiche uniquement des tuiles sous contrôle
 direct (OpenMapTiles schema, pmtiles auto-hébergées), licence CC-BY commerciale OK.

 Écart par rapport au plan initial : au lieu de protomaps-leaflet (incompatible
 avec le schéma OpenMapTiles produit par Planetiler), on a utilisé MapLibre GL JS
 en couche Leaflet via le plugin maplibre-gl-leaflet. Avantages : zéro casse du
 code Leaflet existant (markers, POI, routage, géoloc), prépare le terrain pour
 l'étape 2 (3D) qui utilise aussi MapLibre.

 Fichiers livrés :
 - tiles/madagascar.pmtiles (292 Mo, 380 500 tuiles, zoom max 14) — gitignoré
 - app/main.py : mount /tiles + CSP élargie (worker-src 'self' blob:)
 - app/templates/client/voitures/itineraire/index.html : scripts vendorisés
 - static/js/itineraire/map.js : couche base L.maplibreGL + style OMT minimal inline
 - static/js/vendor/ : maplibre-gl.js, pmtiles.js, maplibre-gl-leaflet.js
 - static/css/vendor/maplibre-gl.css
 - .gitignore : tiles/, data/*.pbf

 Problèmes connus / à améliorer plus tard :
 - Style minimaliste sans labels (pas de glyphs/fonts hébergés)
 - Zoom max 14 → léger flou aux zooms 15-19 des POI
 - Reste protomaps-leaflet entry dans le plan initial, supprimé

 Stack

 - PostgreSQL + PostGIS — base de données géographique.
 - osm2pgsql — import OSM Madagascar.
 - Planetiler — génération tuiles vectorielles .pmtiles.
 - MapLibre GL JS — remplace l'usage actuel de Leaflet pour profiter du
 vectoriel et du 3D (Leaflet est conservable si on reste raster, mais bloque
 la 3D ; migration recommandée).
 - VPS + nginx — service des .pmtiles.

 Actions

 1. Télécharger les données Madagascar
   - Source : https://download.geofabrik.de/africa/madagascar-latest.osm.pbf
   - Taille ~200 Mo.
 2. Générer les tuiles vectorielles
   - planetiler --area=madagascar → produit madagascar.pmtiles.
   - Inclut : routes, bâtiments (avec hauteurs si présentes), POI, eau, relief.
 3. Héberger les tuiles
   - VPS modeste (2 vCPU, 4 Go RAM, 40 Go disque).
   - nginx sert .pmtiles en HTTP avec range-requests (natif pmtiles).
   - Sous-domaine : tiles.<ton-domaine>.mg.
 4. Migrer le front TM_Location vers MapLibre
   - Fichier à modifier : static/js/itineraire/map.js.
   - Remplacer L.map, L.tileLayer par maplibregl.Map, addSource/addLayer.
   - Garder les markers POI existants (API MapLibre équivalente).
   - Garder le routage OSRM/ORS inchangé (couches GeoJSON MapLibre).
 5. Retirer les fournisseurs non-libres
   - Supprimer les couches Esri World Imagery (non commerciale).
   - Garder OSM.org uniquement comme fallback dev local.

 Critique / fichiers

 - static/js/itineraire/map.js — refonte des couches base.
 - templates/itineraire.html — meta key MapTiler à retirer.
 - static/css/itineraire.css — ajustements si contrôles MapLibre différents.
 - .env — nouvelle var TILES_BASE_URL.

 Vérification

 - Charger /itineraire : la carte s'affiche depuis tiles.<domaine>.mg.
 - Devtools réseau : aucune requête vers tile.openstreetmap.org, esri.com,
 maptiler.com.
 - POI OSM, itinéraires, filtres catégories fonctionnent identiquement.

 ---
 Étape 2 — Terrain 3D + bâtiments extrudés (en cours)

 Objectif : premier rendu "jeu vidéo vu du ciel" avec les données OSM déjà
 dans les tuiles de l'étape 1.

 Décision d'architecture : la carte 2D reste pilotée par Leaflet (POI,
 quartiers, routage, filtres inchangés). La 3D est une instance MapLibre
 pure dans un conteneur séparé, activée par un bouton toggle. Évite la
 réécriture complète de l'existant Leaflet.

 Front livré (2026-12-06)

 Pourquoi : passer d'un rendu 2D plat à un rendu 3D navigable sans réécrire
 toute la logique Leaflet existante (POI, quartiers, routage, filtres). On a
 choisi un mode 3D séparé (bouton toggle + conteneur dédié) plutôt qu'une
 migration complète Leaflet → MapLibre : risque faible, rollback trivial,
 livraison immédiate.

 - Bouton flottant « 3D / 2D » dans la map-wrapper (tap target 44 px).
 - Conteneur #map-3d superposé, bascule via classe .view-3d sur .map-wrapper.
 - static/js/itineraire/map3d.js : instance MapLibre, pitch 55° desktop /
   45° mobile, bearing -17°, sky layer, NavigationControl.
 - Couche building-3d (fill-extrusion) : height = render_height ou
   building:levels * 3 (fallback 6 m), base = render_min_height, zoom min 14.
 - Lazy import de map3d.js au premier clic, synchro centre/zoom bidirectionnelle.
 - Code Leaflet 2D non touché : POI, quartiers, routage, filtres intacts.
 - Fix : suppression de glyphs: undefined dans le style (MapLibre valide
   strictement, undefined ≠ absent → erreur "glyphs: string expected").

 Terrain DEM livré (2026-12-07)

 Tana est maintenant surélevée en 3D (collines du Rova, Analakely, etc.)
 à partir d'un DEM Copernicus GLO-30 (libre, usage commercial OK).

 Pipeline exécuté localement (hors dépôt, dans ~/tm_dem) :
 1. aws s3 cp depuis s3://copernicus-dem-30m (région eu-central-1) → 4 .tif
    (~165 Mo total, bounds [47, -20, 49, -18]).
 2. rio merge → tana_dem.tif (161 Mo, EPSG:4326, résolution 30 m).
 3. rio rgbify -b -10000 -i 0.1 --min-z 8 --max-z 13 → tana_dem.mbtiles
    (664 Mo, bien plus que les 40-80 Mo estimés du guide).
 4. pmtiles convert → tiles/tana-dem.pmtiles (661 Mo, gitignoré via tiles/).

 Code modifié dans static/js/itineraire/map3d.js :
 - Source dem (raster-dem, encoding mapbox, tileSize 512).
 - setTerrain({ source: 'dem', exaggeration: 1.3 }) au load.
 - Garde-fou perf : désactivé si navigator.hardwareConcurrency < 4.

 Difficultés rencontrées :
 - aws s3 cp sans --region echoue (404 ou endpoint unreachable). Le bucket
   Copernicus est à Francfort : --region eu-central-1 obligatoire.
 - rio-rgbify emet des NotGeoreferencedWarning et Error in sys.excepthook
   (bug cosmétique Python 3.14), mais le traitement aboutit correctement.
 - Collages terminal : espaces parasites insérés dans "Copernicus" et après
   .tif". Passer en commande une-ligne sans backslash de continuation évite
   le problème.
 - Taille finale .pmtiles très au-dessus des estimations du guide (661 Mo
   vs 30-60 attendus) : zone montagneuse compresse mal. Acceptable, le
   fichier reste local / gitignoré.

Guide DEM préparé (2026-12-06) — fichier DEM_setup.md

 Pourquoi : actuellement le sol est plat en 3D, alors que Tana est bâtie sur
 des collines (Rova 1462 m, Analakely 1275 m). Sans modèle d'élévation,
 l'effet « jeu vidéo vu du ciel » est cassé. On ajoute un DEM (Copernicus
 GLO-30, libre et commercial OK) pour que MapLibre surélève le terrain selon
 les vraies altitudes.

 Pipeline documenté dans DEM_setup.md :
 1. Download 4 tuiles Copernicus (zone Tana) via awscli public, ~120 Mo.
 2. Fusion en un GeoTIFF unique (rio merge).
 3. Conversion Terrain-RGB en mbtiles (rio-rgbify, zoom 8-13).
 4. Empaquetage en pmtiles (pmtiles convert) → tiles/tana-dem.pmtiles.
 User exécute lui-même (apprentissage pipeline carto, installs système).

 Actions restantes

 1. Côté utilisateur : suivre DEM_setup.md jusqu'à obtenir
    tiles/tana-dem.pmtiles.
 2. Côté code (après DEM prêt) :
   - Ajouter source raster-dem dans map3d.js.
   - setTerrain({ source: 'dem', exaggeration: 1.3 }).
   - Garde-fou perf : désactiver si navigator.hardwareConcurrency < 4
     (cible 30 fps Android entrée de gamme).
 3. Regénérer madagascar.pmtiles avec maxzoom 15-16 sur Tana si flou gênant
   (zoom max actuel 14, hérité de l'étape 1).
 4. Lumière et ombres
   - MapLibre light property → ombres douces sur bâtiments.

 Vérification

 - Zoom 16 sur Analakely : bâtiments en volume, collines visibles, ombres.
 - Test mobile Android entrée de gamme : 30 fps minimum.

 ---
 Étape 3 — Fond imagerie satellite libre (2 semaines)

 Objectif : sous les bâtiments 3D, imagerie satellite réelle de Tana, libre
 et commerciale.

 Sources (toutes libres, commercial OK)

 - Sentinel-2 L2A (Copernicus) — 10 m/pixel, mise à jour 5 jours.
   - Accès : AWS Open Data, Sentinel Hub (gratuit en recherche), sentinelsat.
 - Maxar Open Data — 30 cm/pixel sur zones de catastrophes.
   - Mada : cyclones Batsirai 2022, Freddy 2023 → chance d'avoir Tana.
   - Vérifier sur https://www.maxar.com/open-data.
 - Planet NICFI — 4.7 m/pixel mensuel, CC-BY-SA.
   - Inscription gratuite tropiques, Mada inclus.

 Actions

 1. Télécharger scènes Sentinel-2 couvrant Antananarivo (tile 38KQV).
 2. Cloud mask + mosaïque meilleure saison (saison sèche : mai-octobre).
 3. Pansharpen si bande panchro dispo (Sentinel-2 n'en a pas → upscale via
 rio-pansharpen avec Planet NICFI comme guide).
 4. Générer tuiles raster .mbtiles via rio mbtiles ou gdal2tiles.py.
 5. MapLibre : couche raster sous la couche bâtiments 3D.
 6. Opacité 60-80 % pour que les bâtiments restent lisibles.

 Vérification

 - Zoom 15 sur Tana : fond satellite visible, bâtiments 3D superposés.
 - Attribution « © Copernicus / ESA » visible en bas de carte.

 ---
 Étape 4 — Style custom « identité Tana » (3-5 jours)

 Objectif : style cartographique unique, pas une copie d'OSM standard.

 Actions

 1. Maputnik (éditeur visuel MapLibre) pour itérer.
 2. Palette inspirée de Mada : latérite, rizières, ciel d'altitude.
 3. Typographie : police lisible mobile (Noto Sans).
 4. Icônes POI custom (hôtels, taxis-be, marchés, stations-service).
 5. Exporter style.json → versionné dans le repo.

 Vérification

 - Carte visuellement distincte de Google/Esri.
 - Lisible en plein soleil sur smartphone (contraste suffisant).

 ---
 Étape 5 — Monuments emblématiques en Blender (optionnel, continu)

 Objectif : wow effect sur les points touristiques majeurs.

 Actions

 1. Modéliser dans Blender : Rova, Palais d'Andafiavaratra, Gare Soarano,
 Hôtel de Ville, Cathédrale Andohalo.
 2. Export .glb (format standard glTF).
 3. Intégrer via threebox ou deck.gl Tile3DLayer dans MapLibre.
 4. Afficher uniquement au zoom > 16 (performance).

 Vérification

 - Zoom sur Rova : modèle 3D détaillé remplace l'extrusion simple.
 - Fallback : si modèle non chargé, extrusion OSM standard reste.

 ---
 Étape 6 — Rendu public et ouverture open source (1 semaine)

 Objectif : la carte devient utilisable par tous (livreurs, chauffeurs, autres
 devs malgaches).

 Actions

 1. Repo GitHub public tanamap : code serveur de tuiles + style + Dockerfile.
 2. Licence : MIT pour le code, ODbL héritée pour les données OSM,
 CC-BY-SA pour les contributions originales (photos, modèles).
 3. Documentation FR/EN : comment brancher tiles.<domaine>.mg dans une app.
 4. Page de présentation publique + attribution contributeurs.
 5. CORS ouvert sur l'endpoint tuiles pour que d'autres apps l'utilisent.

 Vérification

 - Un autre développeur peut copier 10 lignes de JS et afficher Tana 3D dans son
 app sans clé API.

 ---
 Fichiers critiques du projet actuel

 - static/js/itineraire/map.js — refonte Leaflet → MapLibre (étape 1).
 - templates/itineraire.html — meta tags providers, scripts.
 - static/css/itineraire.css — styles contrôles carte.
 - .env — vars TILES_BASE_URL, DEM_BASE_URL, SATELLITE_BASE_URL.
 - run.py — rien à modifier côté Flask.

 Fonctions / libs à réutiliser

 - Logique POI existante (static/js/itineraire/poi.js si présent) —
 réutilisable, API markers MapLibre équivalente à Leaflet.
 - Logique routage (OSRM/ORS) — inchangée, on remplace juste la couche d'affichage.
 - Panneau filtres catégories POI (Phase 3b déjà livrée, commit 51f76e8) —
 conservé tel quel.

 Ordre d'exécution recommandé

 ┌───────┬─────────┬───────────────────────────────┬───────────────────────────┐
 │ Étape │  Durée  │           Livrable            │         Débloque          │
 ├───────┼─────────┼───────────────────────────────┼───────────────────────────┤
 │ 1     │ 1 sem   │ Tuiles perso dans TM_Location │ Problème légal commercial │
 ├───────┼─────────┼───────────────────────────────┼───────────────────────────┤
 │ 2     │ 1 sem   │ 3D bâtiments + terrain        │ Première démo "jeu vidéo" │
 ├───────┼─────────┼───────────────────────────────┼───────────────────────────┤
 │ 3     │ 2 sem   │ Fond satellite libre          │ Rendu complet vue du ciel │
 ├───────┼─────────┼───────────────────────────────┼───────────────────────────┤
 │ 4     │ 3-5j    │ Style custom                  │ Identité visuelle         │
 ├───────┼─────────┼───────────────────────────────┼───────────────────────────┤
 │ 5     │ continu │ Monuments Blender             │ Wow effect touristique    │
 ├───────┼─────────┼───────────────────────────────┼───────────────────────────┤
 │ 6     │ 1 sem   │ Open source public            │ Impact communautaire      │
 └───────┴─────────┴───────────────────────────────┴───────────────────────────┘

 Total minimum pour objectif "Tana vue satellite + 3D jeu vidéo" : ~5 semaines.
 L'étape 1 seule règle déjà le problème légal et peut être livrée
 indépendamment.

 ---
 Fichiers critiques du projet actuel

 - static/js/itineraire/map.js — hôte Leaflet + couche MapLibre (étape 1).
 - static/js/itineraire/map3d.js — instance MapLibre 3D (étape 2).
 - app/templates/client/voitures/itineraire/_carte.html — conteneurs + toggle 3D.
 - static/css/itineraire.css — styles carte, #map-3d, bouton toggle.
 - app/main.py — mount /tiles, CSP.

 Fonctions / libs à réutiliser

 - Logique POI existante — markers Leaflet conservés en vue 2D.
 - Logique routage (OSRM/ORS) — inchangée en 2D ; réintégration en 3D plus tard.
 - Panneau filtres catégories POI (Phase 3b, commit 51f76e8) — conservé.

 Hors périmètre (reporté)

 - Drone (usage commercial = autorisation ACM).
 - Collecte Panoramax street-view (projet autonome long).
 - Unity / Cesium for Unity (app dédiée, pas compatible intégration web).
 - Photogrammétrie terrain (coûteux, pas requis pour le rendu visé).

╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌



