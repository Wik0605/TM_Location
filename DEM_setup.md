# Guide — Générer les tuiles DEM pour le terrain 3D de Tana

Objectif : produire `tiles/tana-dem.pmtiles` à partir de données libres
(Copernicus DEM GLO-30) pour activer le terrain 3D dans la carte MapLibre.

Zone couverte : Antananarivo + alentours (environ 200 × 200 km).
Taille attendue du résultat : ~30-60 Mo.
Durée totale : ~15 minutes dont 5 min de téléchargement.

---

## 0. Prérequis à installer (une seule fois)

```bash
# Outils en ligne de commande
brew install awscli pmtiles

# Librairie Python pour convertir GeoTIFF → Terrain-RGB
pip install rio-rgbify
```

Pourquoi ces trois outils :
- `awscli` → télécharger depuis le bucket public Copernicus sur AWS.
- `rio-rgbify` → encoder l'élévation dans les canaux RGB d'une image raster
  (format "Terrain-RGB" compris par MapLibre).
- `pmtiles` → empaqueter les tuiles dans un seul fichier servi en HTTP range.

Vérifie l'install :
```bash
aws --version
rio --version
pmtiles version
```

---

## 1. Créer un dossier de travail

```bash
mkdir -p ~/tm_dem && cd ~/tm_dem
```

On travaille hors du dépôt pour ne pas polluer le git.

---

## 2. Télécharger les tuiles DEM de la région de Tana

Copernicus découpe le monde en carrés de 1° × 1°. Tana est à (-18.9, 47.5) ;
on prend 4 carrés pour avoir une marge autour de la ville.

```bash
BUCKET="s3://copernicus-dem-30m"
for t in S19_00_E047 S20_00_E047 S19_00_E048 S20_00_E048; do
  aws s3 cp --no-sign-request \
    "$BUCKET/Copernicus_DSM_COG_10_${t}_00_DEM/Copernicus_DSM_COG_10_${t}_00_DEM.tif" .
done
ls -lh *.tif
```

Attendu : 4 fichiers `.tif` de ~30 Mo chacun.

Explication rapide :
- `S19` = latitude -19 à -18 (sud).
- `E047` = longitude 47 à 48 (est).
- `--no-sign-request` = bucket public, pas besoin de compte AWS.

---

## 3. Fusionner les 4 tuiles en un seul GeoTIFF

```bash
rio merge Copernicus_DSM_COG_10_*.tif tana_dem.tif
ls -lh tana_dem.tif
```

Résultat : un seul GeoTIFF couvrant toute la zone (~120 Mo).

---

## 4. Convertir en Terrain-RGB mbtiles

```bash
rio rgbify -b -10000 -i 0.1 --min-z 8 --max-z 13 tana_dem.tif tana_dem.mbtiles
```

Explication :
- `-b -10000` = altitude de base (permet de coder les profondeurs sous-marines).
- `-i 0.1` = précision 10 cm.
- `--min-z 8 --max-z 13` = niveaux de zoom générés. Au-delà de 13, MapLibre
  interpole lui-même ; ça suffit largement pour la 3D.

Durée : 3-5 minutes. Résultat attendu : ~40-80 Mo.

---

## 5. Convertir mbtiles → pmtiles et placer dans le projet

```bash
pmtiles convert tana_dem.mbtiles ~/TM_Location/tiles/tana-dem.pmtiles
ls -lh ~/TM_Location/tiles/tana-dem.pmtiles
```

Le format pmtiles permet à notre serveur FastAPI de servir toutes les tuiles
à partir d'un seul fichier (range requests HTTP). Pas besoin de dépaqueter.

---

## 6. Prévenir Claude

Une fois `tiles/tana-dem.pmtiles` présent, dis-moi « DEM prêt » et j'ajoute :
- la source `raster-dem` dans `static/js/itineraire/map3d.js`
- `setTerrain({ source: 'dem', exaggeration: 1.3 })`
- le garde-fou perf (désactivation si CPU faible)

---

## Nettoyage (optionnel, à la fin)

```bash
rm -rf ~/tm_dem
```

On garde uniquement `tiles/tana-dem.pmtiles` qui est déjà gitignoré (via
`tiles/` dans `.gitignore`).
