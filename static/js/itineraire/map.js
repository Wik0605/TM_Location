import { state, events, makePickIcon } from './state.js';
import { reverseGeocode } from './pick.js';

export function initMap() {
    const map = L.map('map', {
        gestureHandling: true,
        gestureHandlingOptions: {
            text: {
                touch: 'Utilisez deux doigts pour déplacer la carte',
                scroll: 'Utilisez Ctrl + molette pour zoomer',
                scrollMac: 'Utilisez ⌘ + molette pour zoomer',
            },
            duration: 1000,
        },
        zoomControl: false,
        attributionControl: false,
        tap: true,
        tapTolerance: 15,
    }).setView([-18.9159, 47.5228], 16);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const LocateControl = L.Control.extend({
        options: { position: 'bottomright' },
        onAdd() {
            const btn = L.DomUtil.create('button', 'locate-btn');
            btn.title = 'Ma position';
            btn.innerHTML =
                '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.5A2.5 2.5 0 1 0 12 11.5 2.5 2.5 0 0 0 12 6.5z"/></svg>';
            L.DomEvent.on(btn, 'click', (e) => {
                L.DomEvent.stopPropagation(e);
                if (!window.isSecureContext) {
                    alert('La géolocalisation nécessite HTTPS. Ouvre l\'URL en https://');
                    return;
                }
                if (!navigator.geolocation) {
                    alert('Géolocalisation non supportée par votre navigateur');
                    return;
                }
                if (btn.classList.contains('is-loading')) return;
                btn.classList.add('is-loading');
                btn.disabled = true;
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        btn.classList.remove('is-loading');
                        btn.disabled = false;
                        const lat = pos.coords.latitude;
                        const lng = pos.coords.longitude;
                        map.setView([lat, lng], 16);
                        if (state.pickedCoords.start && state.pickedCoords.end) return;
                        const target = state.pickedCoords.start ? 'end' : 'start';
                        const color = target === 'start' ? '#22c55e' : '#ef4444';
                        if (state.pickMarkers[target]) map.removeLayer(state.pickMarkers[target]);
                        state.pickMarkers[target] = L.marker([lat, lng], { icon: makePickIcon(color) })
                            .bindTooltip(target === 'start' ? 'Départ' : 'Arrivée', {
                                permanent: true,
                                direction: 'top',
                                offset: [0, -14],
                            })
                            .addTo(map);
                        state.pickedCoords[target] = `${lng.toFixed(6)},${lat.toFixed(6)}`;
                        const badgeEl = document.getElementById(`${target}-badge`);
                        const badgeNameEl = document.getElementById(`${target}-badge-name`);
                        badgeNameEl.textContent = 'Localisation...';
                        badgeEl.style.display = 'flex';
                        reverseGeocode(lat, lng, badgeNameEl);
                        if (navigator.vibrate) navigator.vibrate(40);
                        events.emit('coordChange');
                    },
                    (err) => {
                        btn.classList.remove('is-loading');
                        btn.disabled = false;
                        const msg =
                            err.code === err.PERMISSION_DENIED
                                ? 'Autorisez la géolocalisation dans votre navigateur'
                                : err.code === err.POSITION_UNAVAILABLE
                                ? 'Position GPS indisponible'
                                : err.code === err.TIMEOUT
                                ? 'La localisation a pris trop de temps, réessayez'
                                : 'Impossible de récupérer votre position';
                        alert(msg);
                    },
                    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
                );
            });
            return btn;
        },
    });
    new LocateControl().addTo(map);

    const AttributionControl = L.Control.extend({
        options: { position: 'bottomleft' },
        onAdd() {
            const wrap = L.DomUtil.create('div', 'attr-wrap');
            const btn = L.DomUtil.create('button', 'attr-btn', wrap);
            btn.title = 'Crédits carte';
            btn.setAttribute('aria-label', 'Crédits carte');
            btn.innerHTML =
                '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 15h-2v-6h2zm0-8h-2V7h2z"/></svg>';
            const panel = L.DomUtil.create('div', 'attr-panel', wrap);
            panel.innerHTML =
                '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a>' +
                '<a href="https://openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a>';
            L.DomEvent.disableClickPropagation(wrap);
            L.DomEvent.disableScrollPropagation(wrap);
            L.DomEvent.on(btn, 'click', (e) => {
                L.DomEvent.stopPropagation(e);
                panel.classList.toggle('open');
            });
            map.on('click', () => panel.classList.remove('open'));
            return wrap;
        },
    });
    new AttributionControl().addTo(map);

    const pmtilesProtocol = new pmtiles.Protocol();
    maplibregl.addProtocol('pmtiles', pmtilesProtocol.tile);

    const tanamapStyle = {
        version: 8,
        sources: {
            omt: {
                type: 'vector',
                url: 'pmtiles://' + window.location.origin + '/tiles/madagascar.pmtiles',
            },
        },
        layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#f0f0f2' } },
            { id: 'landcover', type: 'fill', source: 'omt', 'source-layer': 'landcover',
              paint: { 'fill-color': '#e8e8ea', 'fill-opacity': 0.5 } },
            { id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse',
              paint: { 'fill-color': '#ececee' } },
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
            { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building',
              minzoom: 14,
              paint: { 'fill-color': '#d4c9ae', 'fill-outline-color': '#b5a98d' } },
        ],
    };

    const tanamap = L.maplibreGL({
        style: tanamapStyle,
        attribution:
            '&copy; <a href="https://openmaptiles.org/" target="_blank">OpenMapTiles</a> ' +
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>',
    });
    tanamap.addTo(map);

    const esri = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
            attribution: 'Tiles &copy; Esri',
            maxZoom: 19,
        },
    );

    const baseLayers = {
        'Tanamap (perso)': tanamap,
        'Satellite (Esri)': esri,
    };

    L.control.layers(baseLayers, null, {
        position: 'topright',
        collapsed: false,
    }).addTo(map);

    let quartiersLayer = null;

    async function chargerQuartiers() {
        if (map.getZoom() < 15) {
            if (quartiersLayer) { map.removeLayer(quartiersLayer); quartiersLayer = null; }
            return;
        }
        const b = map.getBounds();
        const url = `/api/quartiers?min_lon=${b.getWest()}&min_lat=${b.getSouth()}&max_lon=${b.getEast()}&max_lat=${b.getNorth()}`;
        try {
            const res = await fetch(url);
            const geojson = await res.json();
            if (quartiersLayer) map.removeLayer(quartiersLayer);
            quartiersLayer = L.geoJSON(geojson, {
                style: { color: '#4a4a4f', weight: 1, fillOpacity: 0, opacity: 0.45, dashArray: '4 3' },
                onEachFeature(feature, layer) {
                    layer.bindTooltip(feature.properties.nom_court, {
                        permanent: true,
                        direction: 'center',
                        className: 'quartier-label',
                    });
                },
            }).addTo(map);
        } catch (_) {}
    }

    map.on('moveend', chargerQuartiers);
    chargerQuartiers();

    let poiLayer = null;
    let poiAbort = null;

    const POI_CATEGORIES = [
        { key: 'hebergement', label: 'Hébergement', default: true },
        { key: 'sante', label: 'Santé', default: true },
        { key: 'essence', label: 'Essence', default: true },
        { key: 'finance', label: 'Finance', default: true },
        { key: 'commerce', label: 'Commerce', default: true },
        { key: 'transport', label: 'Transport', default: true },
        { key: 'tourisme', label: 'Tourisme', default: true },
        { key: 'administration', label: 'Administration', default: false },
        { key: 'marche', label: 'Marché', default: false },
        { key: 'culte', label: 'Lieux de culte', default: false },
    ];

    function loadPoiFilters() {
        try {
            const raw = localStorage.getItem('poi-filters');
            if (raw) return JSON.parse(raw);
        } catch (_) {}
        const def = {};
        POI_CATEGORIES.forEach((c) => { def[c.key] = c.default; });
        return def;
    }
    function savePoiFilters(state) {
        try { localStorage.setItem('poi-filters', JSON.stringify(state)); } catch (_) {}
    }
    let poiFilters = loadPoiFilters();
    function activeCategories() {
        return POI_CATEGORIES.filter((c) => poiFilters[c.key]).map((c) => c.key);
    }

    const POI_ICONS = {
        hebergement: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/></svg>',
        sante: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2a2 2 0 0 0-2 2v5H4a2 2 0 0 0-2 2v2c0 1.1.9 2 2 2h5v5c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2v-5h5a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-5V4a2 2 0 0 0-2-2z"/></svg>',
        essence: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="22" x2="15" y2="22"/><line x1="4" y1="9" x2="14" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/></svg>',
        finance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>',
        commerce: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
        transport: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>',
        administration: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/></svg>',
        tourisme: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
        marche: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>',
        culte: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 7 4 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9l4-2"/><path d="M14 22v-4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v4"/><path d="M18 22V5l-6-3-6 3v17"/><path d="M12 7v5"/><path d="M10 9h4"/></svg>',
    };

    function poiPopupHtml(p) {
        const parts = [`<strong>${p.nom}</strong>`];
        if (p.sous_categorie) {
            parts.push(`<em>${p.sous_categorie.replace(/_/g, ' ')}</em>`);
        }
        if (p.adresse) parts.push(`<div>${p.adresse}</div>`);
        const t = p.tags || {};
        const phone = t.phone || t['contact:phone'];
        const web = t.website || t['contact:website'];
        if (phone) parts.push(`<div>📞 <a href="tel:${phone}">${phone}</a></div>`);
        if (web) parts.push(`<div>🔗 <a href="${web}" target="_blank" rel="noopener">${web}</a></div>`);
        return `<div class="poi-popup">${parts.join('')}</div>`;
    }

    async function chargerPOI() {
        if (map.getZoom() < 17) {
            if (poiLayer) { map.removeLayer(poiLayer); poiLayer = null; }
            return;
        }
        const cats = activeCategories();
        if (cats.length === 0) {
            if (poiLayer) { map.removeLayer(poiLayer); poiLayer = null; }
            return;
        }
        const b = map.getBounds();
        const catParam = `&categories=${encodeURIComponent(cats.join(','))}`;
        const url = `/api/poi?min_lon=${b.getWest()}&min_lat=${b.getSouth()}&max_lon=${b.getEast()}&max_lat=${b.getNorth()}${catParam}`;
        if (poiAbort) poiAbort.abort();
        poiAbort = new AbortController();
        try {
            const res = await fetch(url, { signal: poiAbort.signal });
            const geojson = await res.json();
            if (poiLayer) map.removeLayer(poiLayer);
            poiLayer = L.geoJSON(geojson, {
                pointToLayer(feature, latlng) {
                    const cat = feature.properties.categorie;
                    const icon = POI_ICONS[cat] || '';
                    const html = `<span class="poi-icon">${icon}</span><span class="poi-name">${feature.properties.nom}</span>`;
                    return L.marker(latlng, {
                        icon: L.divIcon({
                            className: `poi-label poi-${cat}`,
                            html: html,
                            iconSize: null,
                            iconAnchor: [-4, 6],
                        }),
                    });
                },
                onEachFeature(feature, layer) {
                    layer.bindPopup(poiPopupHtml(feature.properties));
                },
            }).addTo(map);
        } catch (e) {
            if (e.name !== 'AbortError') {}
        }
    }

    map.on('moveend', chargerPOI);
    chargerPOI();

    const PoiFilterControl = L.Control.extend({
        options: { position: 'topright' },
        onAdd() {
            const wrap = L.DomUtil.create('div', 'poi-filter-wrap');
            const btn = L.DomUtil.create('button', 'poi-filter-btn', wrap);
            btn.title = 'Filtrer les lieux';
            btn.setAttribute('aria-label', 'Filtrer les lieux');
            btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>';
            const panel = L.DomUtil.create('div', 'poi-filter-panel', wrap);
            const title = L.DomUtil.create('div', 'poi-filter-title', panel);
            title.textContent = 'Lieux affichés';
            POI_CATEGORIES.forEach((c) => {
                const row = L.DomUtil.create('label', 'poi-filter-row', panel);
                const input = L.DomUtil.create('input', '', row);
                input.type = 'checkbox';
                input.checked = !!poiFilters[c.key];
                input.dataset.key = c.key;
                const txt = L.DomUtil.create('span', '', row);
                txt.textContent = c.label;
                L.DomEvent.on(input, 'change', () => {
                    poiFilters[c.key] = input.checked;
                    savePoiFilters(poiFilters);
                    chargerPOI();
                });
            });
            L.DomEvent.disableClickPropagation(wrap);
            L.DomEvent.disableScrollPropagation(wrap);
            L.DomEvent.on(btn, 'click', (e) => {
                L.DomEvent.stopPropagation(e);
                panel.classList.toggle('open');
            });
            map.on('click', () => panel.classList.remove('open'));
            return wrap;
        },
    });
    new PoiFilterControl().addTo(map);

    state.map = map;
    state.markersLayer = L.layerGroup().addTo(map);

    setupToggle3D(map);

    return map;
}

function setupToggle3D(map) {
    const btn = document.getElementById('toggle-3d');
    const wrapper = document.querySelector('.map-wrapper');
    if (!btn || !wrapper) return;

    let mod = null;
    let active = false;

    btn.addEventListener('click', async () => {
        if (!active) {
            const c = map.getCenter();
            const zoom = map.getZoom();
            if (!mod) {
                mod = await import('./map3d.js');
                wrapper.classList.add('view-3d');
                mod.initMap3D({ lng: c.lng, lat: c.lat, zoom });
            } else {
                wrapper.classList.add('view-3d');
                mod.syncView3D({ lng: c.lng, lat: c.lat, zoom });
            }
            btn.querySelector('.toggle-3d-label').textContent = '2D';
            btn.setAttribute('aria-label', 'Basculer vue 2D');
            btn.title = 'Vue 2D';
            active = true;
        } else {
            const v = mod && mod.getView3D();
            wrapper.classList.remove('view-3d');
            if (v) map.setView([v.lat, v.lng], Math.round(v.zoom));
            btn.querySelector('.toggle-3d-label').textContent = '3D';
            btn.setAttribute('aria-label', 'Basculer vue 3D');
            btn.title = 'Vue 3D';
            active = false;
            map.invalidateSize();
        }
    });
}
