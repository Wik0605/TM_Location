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
            satellite: {
                type: 'raster',
                tiles: [
                    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                ],
                tileSize: 256,
                maxzoom: 19,
                attribution: 'Tiles &copy; Esri',
            },
        },
        layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#f0f0f2' } },
            { id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover',
              paint: { 'fill-color': '#e8e8ea', 'fill-opacity': 0.5 } },
            { id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse',
              paint: { 'fill-color': '#ececee' } },
            {
                id: 'satellite',
                type: 'raster',
                source: 'satellite',
                layout: { visibility: 'none' },
                paint: {
                    'raster-opacity': 1,
                },
            },
            { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water',
              paint: { 'fill-color': '#aecad9' } },
            { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway',
              paint: { 'line-color': '#aecad9', 'line-width': 1 } },
            { id: 'road-casing', type: 'line', source: 'omt', 'source-layer': 'transportation',
              minzoom: 11,
              paint: {
                  'line-color': [
                      'match', ['get', 'surface'],
                      ['paved', 'asphalt', 'concrete', 'paving_stones', 'sett', 'cobblestone'], '#1e40af',
                      ['unpaved', 'compacted', 'gravel', 'ground', 'earth', 'dirt', 'mud', 'sand'], '#c2410c',
                      '#9ca3af',
                  ],
                  'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 3, 18, 8],
              } },
            { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation',
              paint: {
                  'line-color': '#ffffff',
                  'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.2, 15, 1.6, 18, 5],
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

class SatelliteToggleControl {
    onAdd(map) {
        this._map = map;
        this._container = document.createElement('div');
        this._container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        this._button = document.createElement('button');
        this._button.type = 'button';
        this._button.title = 'Afficher le satellite';
        this._button.setAttribute('aria-label', 'Afficher le satellite');
        this._button.innerHTML =
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
            'stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
            'stroke-linejoin="round"><circle cx="12" cy="12" r="3"/>' +
            '<path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
        this._button.style.cssText =
            'display:flex;align-items:center;justify-content:center;' +
            'width:29px;height:29px;cursor:pointer;color:#333;';
        this._active = false;
        this._button.addEventListener('click', () => this._toggle());
        this._container.appendChild(this._button);
        return this._container;
    }
    _toggle() {
        this._active = !this._active;
        const vis = this._active ? 'visible' : 'none';
        this._map.setLayoutProperty('satellite', 'visibility', vis);
        this._button.style.color = this._active ? '#ff6600' : '#333';
        this._button.title = this._active
            ? 'Masquer le satellite'
            : 'Afficher le satellite';
    }
    onRemove() {
        this._container.parentNode.removeChild(this._container);
        this._map = null;
    }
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
                '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> ' +
                '&copy; <a href="https://sentinel.esa.int/" target="_blank" rel="noopener">Copernicus / ESA Sentinel-2</a>',
        }),
        'bottom-left',
    );
    map3d.addControl(new SatelliteToggleControl(), 'top-left');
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
