# Guide — Générer les tuiles satellite pour le fond 3D de Tana

Objectif : produire `tiles/tana-satellite.pmtiles` à partir de **Sentinel-2
L2A** (Copernicus, Union Européenne). Données 100 % libres, usage
commercial OK, 10 m/pixel, aucune inscription.

Zone couverte : Antananarivo + 50 km (bbox `[47.3, -19.2, 47.9, -18.6]`).
Taille attendue du résultat : ~150-300 Mo (gitignoré via `tiles/`).
Durée totale : ~1 h selon la connexion (téléchargement = étape longue).

Pourquoi Sentinel-2 et pas Planet NICFI : le programme NICFI a été fermé
par Planet le 1er avril 2025, les mosaïques ne sont plus distribuées.
Sentinel-2 offre 10 m/pixel au lieu de 4.7 m/pixel, c'est largement
suffisant car au zoom où le satellite deviendrait flou (17+), ce sont les
bâtiments 3D qui prennent le relais (voir `map3d.js`, opacité interpolée).

---

## 0. Prérequis à installer (une seule fois)

```bash
# Outils en ligne de commande
brew install pmtiles gdal

# Librairies Python dans ton venv
cd ~/TM_Location
source venv/bin/activate
pip install rasterio pystac-client requests tqdm numpy
```

Pourquoi ces outils :
- `rasterio` → lire/reprojeter/fusionner les GeoTIFF Sentinel-2.
- `pystac-client` → chercher les scènes Sentinel-2 via le catalogue STAC
  Element84 (index public, sans compte).
- `gdal` → secours pour `gdalwarp` si `rio warp` traîne.
- `pmtiles` → empaquetage final en un fichier servable en HTTP range.

Vérifie :
```bash
rio --version
pmtiles version
```

---

## 1. Créer un dossier de travail

```bash
mkdir -p ~/tm_satellite && cd ~/tm_satellite
```

---

## 2. Chercher la meilleure scène Sentinel-2 pour Tana

Sentinel-2 couvre Tana via la tuile MGRS `38KQV`. On veut la scène avec le
**moins de nuages**, en saison sèche (mai-octobre).

Créer `search_scene.py` dans `~/tm_satellite/` :

```python
from pystac_client import Client

catalog = Client.open("https://earth-search.aws.element84.com/v1")

search = catalog.search(
    collections=["sentinel-2-l2a"],
    bbox=[47.3, -19.2, 47.9, -18.6],
    datetime="2025-05-01/2025-10-31",
    query={"eo:cloud_cover": {"lt": 10}},
    limit=50,
)

items = sorted(
    search.items(),
    key=lambda it: it.properties["eo:cloud_cover"],
)[:5]

for item in items:
    print(
        item.id,
        "cloud=", item.properties["eo:cloud_cover"],
        "date=", item.properties["datetime"][:10],
    )
```

Note : le tri est fait côté client avec `sorted(...)` parce que le
catalogue Element84 refuse `sortby` sur `eo:cloud_cover`
(`query_shard_exception: No mapping found for [eo:cloud_cover]`).

Lancer :
```bash
python search_scene.py
```

Attendu : 1 à 5 résultats, le premier est le meilleur (moins nuageux).
Note son `id` complet, par ex. `S2A_38KQV_20250812_0_L2A`.

Si aucun résultat → augmenter `eo:cloud_cover` à 20 ou élargir les dates.

### Scène retenue (session 2026-12-10)

`S2B_38KQE_20250914_0_L2A` — 14/09/2025, 0 % nuages, tuile MGRS `38KQE`
(la tuile `38KQE` couvre la bbox, pas `38KQV` comme indiqué en intro).

---

## 3. Télécharger les bandes R, G, B de la scène

Pour une image « vraie couleur » lisible on utilise les bandes :
- **B04** = rouge
- **B03** = vert
- **B02** = bleu

Elles font ~70 Mo chacune. Créer `download_bands.py` :

```python
from pystac_client import Client
import requests
from tqdm import tqdm

SCENE_ID = "COLLE_ICI_LE_ID_DE_LA_SCENE"  # ex: S2A_38KQV_20250812_0_L2A

catalog = Client.open("https://earth-search.aws.element84.com/v1")
item = next(catalog.search(collections=["sentinel-2-l2a"], ids=[SCENE_ID]).items())

for band in ["red", "green", "blue"]:
    asset = item.assets[band]
    url = asset.href
    fname = f"{band}.tif"
    print(f"Téléchargement {band} depuis {url}")
    with requests.get(url, stream=True) as r:
        r.raise_for_status()
        total = int(r.headers.get("content-length", 0))
        with open(fname, "wb") as f, tqdm(total=total, unit="B", unit_scale=True) as pb:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
                pb.update(len(chunk))
```

Lancer :
```bash
python download_bands.py
ls -lh *.tif
```

Attendu : `red.tif`, `green.tif`, `blue.tif` (~70 Mo chacun).

---

## 4. Composer l'image RGB + ajuster le contraste

Sentinel-2 L2A fournit des valeurs de réflectance (0-10000). Il faut :
1. Fusionner R, G, B en une seule image à 3 canaux.
2. Étirer le contraste (sinon l'image est très sombre).
3. Recadrer sur la zone Tana (pour alléger le fichier).

Créer `compose_rgb.py` :

```python
import rasterio
from rasterio.windows import from_bounds
from rasterio.warp import transform_bounds
import numpy as np

BBOX_4326 = (47.3, -19.2, 47.9, -18.6)

def read_window(path):
    with rasterio.open(path) as src:
        bbox = transform_bounds("EPSG:4326", src.crs, *BBOX_4326)
        win = from_bounds(*bbox, transform=src.transform)
        data = src.read(1, window=win)
        tr = src.window_transform(win)
        return data, tr, src.crs

r, tr, crs = read_window("red.tif")
g, _, _ = read_window("green.tif")
b, _, _ = read_window("blue.tif")

# Étirement contraste : percentiles 2-98 → 0-255
def stretch(band):
    p2, p98 = np.percentile(band[band > 0], (2, 98))
    out = np.clip((band - p2) * 255 / (p98 - p2), 0, 255).astype(np.uint8)
    return out

rgb = np.stack([stretch(r), stretch(g), stretch(b)])

with rasterio.open(
    "tana_rgb.tif", "w",
    driver="GTiff", height=rgb.shape[1], width=rgb.shape[2],
    count=3, dtype="uint8", crs=crs, transform=tr,
    compress="deflate", tiled=True,
) as dst:
    dst.write(rgb)

print("tana_rgb.tif généré")
```

Lancer :
```bash
python compose_rgb.py
ls -lh tana_rgb.tif
```

Résultat : ~15-30 Mo, image RGB 8-bit prête à tuiler.

---

## 5. Reprojeter en Web Mercator (EPSG:3857)

MapLibre attend des tuiles en EPSG:3857 :

```bash
rio warp tana_rgb.tif tana_rgb_3857.tif --dst-crs EPSG:3857
```

Durée : 1-2 min.

---

## 6. Générer les tuiles raster en mbtiles

```bash
rio mbtiles tana_rgb_3857.tif tana_sat.mbtiles \
  --zoom-levels 10..16 \
  --format WEBP \
  --tile-size 256
```

Explication :
- `--zoom-levels 10..16` : du niveau régional au niveau rue. On s'arrête à
  16 parce que les bâtiments 3D prennent le relais au zoom 17 dans
  `map3d.js` (opacité satellite → 0 au zoom 17).
- `--format WEBP` : 2-3× plus léger que PNG à qualité équivalente.
- `--tile-size 256` : standard web.

Durée : 5-15 min. Résultat attendu : ~100-200 Mo.

---

## 7. Convertir mbtiles → pmtiles et placer dans le projet

```bash
pmtiles convert tana_sat.mbtiles ~/TM_Location/tiles/tana-satellite.pmtiles
ls -lh ~/TM_Location/tiles/tana-satellite.pmtiles
pmtiles show ~/TM_Location/tiles/tana-satellite.pmtiles
```

Vérifier dans `pmtiles show` :
- `bounds` ≈ [47.3, -19.2, 47.9, -18.6]
- `min_zoom` = 10, `max_zoom` = 16

---

## 8. Prévenir Claude

Dis-moi « satellite prêt » et je modifie `static/js/itineraire/map3d.js`
pour :
- ajouter la source `satellite` (type raster) ;
- insérer la couche satellite sous `building-3d` ;
- gérer l'opacité interpolée par zoom (visible en vue large, s'efface au
  zoom 16 pour laisser place aux bâtiments 3D) ;
- ajouter l'attribution « © Copernicus / ESA Sentinel-2 ».

---

## Nettoyage (optionnel, à la fin)

```bash
rm -rf ~/tm_satellite
```

On garde uniquement `tiles/tana-satellite.pmtiles`, déjà ignoré par git via
`tiles/` dans `.gitignore`.

---

## Problèmes connus / pièges

- **Zéro nuage introuvable** : réessayer avec `eo:cloud_cover < 20`, ou
  prendre une scène de juillet/août (plus sec).
- **Image très sombre** : baisser le percentile bas de `stretch()` à 1 au
  lieu de 2 pour plus d'éclaircissement.
- **Teintes vertes dominantes** : normal, Mada est très végétalisée. Pour
  rééquilibrer, multiplier `g` par 0.9 dans `compose_rgb.py`.
- **Reprojection lente** : si `rio warp` traîne, utiliser
  `gdalwarp -t_srs EPSG:3857 -multi -wo NUM_THREADS=ALL_CPUS tana_rgb.tif tana_rgb_3857.tif`.
- **Taille finale > 300 Mo** : baisser `--zoom-levels` à `10..15`.
