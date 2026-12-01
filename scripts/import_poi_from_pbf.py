"""
Import POI depuis un fichier OSM .pbf local vers la table points_interet.

Usage :
    python scripts/import_poi_from_pbf.py \
        --pbf osrm-data/madagascar-latest.osm.pbf \
        [--bbox 47.30,-19.05,47.70,-18.70]  # Tana par défaut, vide = tout
"""
import argparse
import json
import math
import os
import sys
from collections import defaultdict

import osmium
import osmium.geom
import psycopg2
from psycopg2.extras import Json
from shapely import wkb as shp_wkb


DEDUP_DISTANCE_M = 50.0


DB_DSN = os.getenv(
    "DATABASE_URL",
    "host=localhost port=5432 dbname=tm_location user=postgres password=dev",
)

TANA_BBOX = (47.30, -19.05, 47.70, -18.70)  # (west, south, east, north)

CATEGORIES = {
    ("tourism", "hotel"): ("hebergement", "hotel"),
    ("tourism", "hostel"): ("hebergement", "hostel"),
    ("tourism", "guest_house"): ("hebergement", "guest_house"),
    ("tourism", "motel"): ("hebergement", "motel"),
    ("amenity", "fuel"): ("essence", "station"),
    ("amenity", "hospital"): ("sante", "hopital"),
    ("amenity", "clinic"): ("sante", "clinique"),
    ("amenity", "pharmacy"): ("sante", "pharmacie"),
    ("amenity", "bank"): ("finance", "banque"),
    ("amenity", "atm"): ("finance", "dab"),
    ("shop", "mall"): ("commerce", "centre_commercial"),
    ("shop", "supermarket"): ("commerce", "supermarche"),
    ("aeroway", "aerodrome"): ("transport", "aerodrome"),
    ("aeroway", "terminal"): ("transport", "terminal"),
    ("office", "government"): ("administration", "gouvernement"),
    ("amenity", "police"): ("administration", "police"),
    ("amenity", "fire_station"): ("administration", "pompiers"),
    ("amenity", "post_office"): ("administration", "poste"),
    ("tourism", "attraction"): ("tourisme", "attraction"),
    ("tourism", "museum"): ("tourisme", "musee"),
    ("tourism", "viewpoint"): ("tourisme", "point_vue"),
    ("amenity", "marketplace"): ("marche", "marche"),
    ("amenity", "place_of_worship"): ("culte", "lieu_de_culte"),
}

ADDR_KEYS = ("addr:housenumber", "addr:street", "addr:suburb", "addr:city")
KEEP_TAGS = (
    "phone", "contact:phone", "website", "contact:website",
    "opening_hours", "email", "contact:email",
    "wheelchair", "operator", "brand",
    "cuisine", "religion", "denomination",
    "stars", "rooms", "internet_access",
)


def match_category(tags):
    for key in ("tourism", "amenity", "shop", "aeroway", "office"):
        val = tags.get(key)
        if val and (key, val) in CATEGORIES:
            return CATEGORIES[(key, val)]
    return None


def build_address(tags):
    parts = [tags.get(k) for k in ADDR_KEYS]
    parts = [p for p in parts if p]
    return ", ".join(parts) if parts else None


def extract_tags(tags):
    out = {}
    for k in KEEP_TAGS:
        if k in tags:
            out[k] = tags[k]
    return out or None


def in_bbox(lon, lat, bbox):
    if bbox is None:
        return True
    w, s, e, n = bbox
    return w <= lon <= e and s <= lat <= n


def distance_m(p1, p2):
    lat_avg = (p1["lat"] + p2["lat"]) / 2.0
    dlat = (p1["lat"] - p2["lat"]) * 111320.0
    dlon = (p1["lon"] - p2["lon"]) * 111320.0 * math.cos(math.radians(lat_avg))
    return math.sqrt(dlat * dlat + dlon * dlon)


def deduplicate(candidates):
    """Groupe par (nom, categorie). Dans chaque groupe, garde le node en
    priorité puis tout point éloigné de >DEDUP_DISTANCE_M des points déjà
    gardés. Retourne (kept, removed_keys) où removed_keys est l'ensemble
    des (osm_id, osm_type) à désactiver."""
    groups = defaultdict(list)
    for c in candidates:
        groups[(c["nom"], c["categorie"])].append(c)

    kept = []
    removed_keys = set()
    for items in groups.values():
        if len(items) == 1:
            kept.append(items[0])
            continue
        items.sort(key=lambda p: (0 if p["osm_type"] == "node" else 1, p["osm_id"] or 0))
        picked = [items[0]]
        for cand in items[1:]:
            if min(distance_m(cand, kp) for kp in picked) > DEDUP_DISTANCE_M:
                picked.append(cand)
            else:
                removed_keys.add((cand["osm_id"], cand["osm_type"]))
        kept.extend(picked)
    return kept, removed_keys


class POIHandler(osmium.SimpleHandler):
    def __init__(self, bbox):
        super().__init__()
        self.bbox = bbox
        self.wkbfab = osmium.geom.WKBFactory()
        self.candidates = []
        self.skipped_no_name = 0
        self.skipped_no_geom = 0
        self.skipped_bbox = 0

    def _process(self, obj, osm_type, lon, lat):
        tags = {t.k: t.v for t in obj.tags}
        match = match_category(tags)
        if not match:
            return
        nom = tags.get("name")
        if not nom:
            self.skipped_no_name += 1
            return
        if not in_bbox(lon, lat, self.bbox):
            self.skipped_bbox += 1
            return
        categorie, sous_cat = match
        self.candidates.append({
            "osm_id": obj.id,
            "osm_type": osm_type,
            "nom": nom,
            "categorie": categorie,
            "sous_categorie": sous_cat,
            "adresse": build_address(tags),
            "tags_json": extract_tags(tags),
            "lon": lon,
            "lat": lat,
        })

    def node(self, n):
        if not any(k in n.tags for k in ("tourism", "amenity", "shop", "aeroway", "office")):
            return
        try:
            self._process(n, "node", n.location.lon, n.location.lat)
        except osmium.InvalidLocationError:
            self.skipped_no_geom += 1

    def area(self, a):
        if not any(k in a.tags for k in ("tourism", "amenity", "shop", "aeroway", "office")):
            return
        try:
            wkb_hex = self.wkbfab.create_multipolygon(a)
            geom = shp_wkb.loads(bytes.fromhex(wkb_hex))
            c = geom.centroid
            osm_type = "way" if a.from_way() else "relation"
            self._process(a, osm_type, c.x, c.y)
        except Exception:
            self.skipped_no_geom += 1


def upsert_poi(cur, p):
    cur.execute(
        """
        INSERT INTO points_interet
            (osm_id, osm_type, nom, categorie, sous_categorie,
             adresse, tags, actif, geom)
        VALUES (%s, %s, %s, %s, %s, %s, %s, true,
                ST_SetSRID(ST_MakePoint(%s, %s), 4326))
        ON CONFLICT (osm_id, osm_type) DO UPDATE SET
            nom = EXCLUDED.nom,
            categorie = EXCLUDED.categorie,
            sous_categorie = EXCLUDED.sous_categorie,
            adresse = EXCLUDED.adresse,
            tags = EXCLUDED.tags,
            actif = true,
            geom = EXCLUDED.geom
        RETURNING (xmax = 0) AS inserted
        """,
        (p["osm_id"], p["osm_type"], p["nom"], p["categorie"], p["sous_categorie"],
         p["adresse"], Json(p["tags_json"]) if p["tags_json"] else None,
         p["lon"], p["lat"]),
    )
    row = cur.fetchone()
    return bool(row and row[0])


def deactivate_removed(cur, removed_keys):
    if not removed_keys:
        return 0
    cur.execute(
        """
        UPDATE points_interet SET actif = false
        WHERE (osm_id, osm_type) IN %s AND actif = true
        """,
        (tuple(removed_keys),),
    )
    return cur.rowcount


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pbf", required=True, help="Chemin du fichier .osm.pbf")
    parser.add_argument(
        "--bbox",
        default=",".join(str(x) for x in TANA_BBOX),
        help="w,s,e,n (laisser vide pour tout Madagascar)",
    )
    args = parser.parse_args()

    if not os.path.exists(args.pbf):
        print(f"Fichier introuvable : {args.pbf}", file=sys.stderr)
        sys.exit(1)

    if args.bbox.strip():
        try:
            bbox = tuple(float(x) for x in args.bbox.split(","))
            assert len(bbox) == 4
        except (ValueError, AssertionError):
            print("--bbox invalide (format: w,s,e,n)", file=sys.stderr)
            sys.exit(1)
    else:
        bbox = None

    print(f"PBF  : {args.pbf}")
    print(f"BBOX : {bbox or 'tout Madagascar'}")

    handler = POIHandler(bbox)

    print("Parcours du PBF...")
    handler.apply_file(args.pbf, locations=True)
    print(f"Candidats collectés : {len(handler.candidates)}")

    print(f"Déduplication (seuil {DEDUP_DISTANCE_M:.0f} m)...")
    kept, removed_keys = deduplicate(handler.candidates)
    print(f"Conservés : {len(kept)} | Doublons retirés : {len(removed_keys)}")

    conn = psycopg2.connect(DB_DSN)
    conn.autocommit = False
    cur = conn.cursor()

    inserted = 0
    updated = 0
    for p in kept:
        if upsert_poi(cur, p):
            inserted += 1
        else:
            updated += 1

    deactivated = deactivate_removed(cur, removed_keys)

    conn.commit()
    cur.close()
    conn.close()

    print("--- Résultat ---")
    print(f"Insérés          : {inserted}")
    print(f"Mis à jour       : {updated}")
    print(f"Désactivés (dup) : {deactivated}")
    print(f"Ignorés (nom)    : {handler.skipped_no_name}")
    print(f"Ignorés (geom)   : {handler.skipped_no_geom}")
    print(f"Ignorés (bbox)   : {handler.skipped_bbox}")


if __name__ == "__main__":
    main()
