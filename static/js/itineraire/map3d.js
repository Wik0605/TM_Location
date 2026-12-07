let map3d = null;
let protocolRegistered = false;

function buildStyle() {
    return {
        version: 8,
        sources: {
            omt: {
                type: 'vector',
                url: 'pmtiles://' + window.location.origin + '/tiles/madagascar.pmtiles',
            },
            dem: {
                type: 'raster-dem',
                url: 'pmtiles://' + window.location.origin + '/tiles/tana-dem.pmtiles',
                tileSize: 512,
                encoding: 'mapbox',
            },
        },
        layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#f0ebe1' } },
            { id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover',
              paint: { 'fill-color': '#e3e0d2', 'fill-opacity': 0.6 } },
            { id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse',
              paint: { 'fill-color': '#eae4d3' } },
            { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water',
              paint: { 'fill-color': '#9cc0dc' } },
            { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
              paint: { 'line-color': '#9cc0dc', 'line-width': 1 } },
            { id: 'road-casing', type: 'line', source: 'omt', 'source-layer': 'transportation',
              minzoom: 11,
              paint: {
                  'line-color': '#c9b89a',
                  'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 3, 18, 8],
              } },
            { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation',
              paint: {
                  'line-color': '#ffffff',
                  'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 15, 2, 18, 6],
              } },
            {
                id: 'building-3d',
                type: 'fill-extrusion',
                source: 'omt',
                'source-layer': 'building',
                minzoom: 14,
                paint: {
                    'fill-extrusion-color': [
                        'interpolate', ['linear'], ['zoom'],
                        14, '#d4c9ae',
                        17, '#c9b48a',
                    ],
                    'fill-extrusion-height': [
                        'coalesce',
                        ['get', 'render_height'],
                        ['*', ['coalesce', ['to-number', ['get', 'building:levels']], 2], 3],
                    ],
                    'fill-extrusion-base': [
                        'coalesce',
                        ['get', 'render_min_height'],
                        0,
                    ],
                    'fill-extrusion-opacity': 0.92,
                },
            },
        ],
    };
}

function registerPmtiles() {
    if (protocolRegistered) return;
    const protocol = new pmtiles.Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);
    protocolRegistered = true;
}

export function initMap3D({ lng, lat, zoom }) {
    registerPmtiles();
    const isMobile = window.innerWidth < 600;
    map3d = new maplibregl.Map({
        container: 'map-3d',
        style: buildStyle(),
        center: [lng, lat],
        zoom: Math.max(zoom, 15),
        pitch: isMobile ? 45 : 55,
        bearing: -17,
        maxPitch: 75,
        attributionControl: false,
    });
    map3d.addControl(
        new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }),
        'bottom-right',
    );
    map3d.addControl(
        new maplibregl.AttributionControl({
            compact: true,
            customAttribution:
                '&copy; <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ' +
                '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
        }),
        'bottom-left',
    );
    map3d.on('load', () => {
        map3d.setSky({
            'sky-color': '#a7cfe8',
            'horizon-color': '#f3e9d2',
            'sky-horizon-blend': 0.6,
        });
        const canTerrain = (navigator.hardwareConcurrency || 4) >= 4;
        if (canTerrain) {
            map3d.setTerrain({ source: 'dem', exaggeration: 1.3 });
        }
    });
    return map3d;
}

export function syncView3D({ lng, lat, zoom }) {
    if (!map3d) return;
    map3d.jumpTo({ center: [lng, lat], zoom: Math.max(zoom, 15) });
    map3d.resize();
}

export function getView3D() {
    if (!map3d) return null;
    const c = map3d.getCenter();
    return { lng: c.lng, lat: c.lat, zoom: map3d.getZoom() };
}
