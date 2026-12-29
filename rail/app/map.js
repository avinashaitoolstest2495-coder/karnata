// The map itself: real terrain, three looks, tracks and stations.
import { net } from './data.js';

const NONE = { type: 'FeatureCollection', features: [] };
const FONT = ['Noto Sans Regular'], BOLD = ['Noto Sans Bold'];
const z = (...stops) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];
const lin = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
// Width in real metres once zoomed in, never thinner than `min` px.
const wide = (m, min) => ['interpolate', ['exponential', 2], ['zoom'], 13, min, 14, Math.max(min, m / 4.65), 22, m * 55];

export const LOOKS = {
  atlas: { en: 'Atlas', kn: 'ಅಟ್ಲಾಸ್', track: '#1c2733', casing: 'rgba(255,253,244,.75)', label: '#16202a', halo: 'rgba(255,253,244,.92)', road: '#fffdf6', build: '#e9e1cf', veil: 'rgba(236,238,234,.62)', border: '#8a3b12' },
  sat:   { en: 'Satellite', kn: 'ಉಪಗ್ರಹ', track: '#ffe08a', casing: 'rgba(10,16,20,.55)', label: '#ffffff', halo: 'rgba(8,14,18,.85)', road: 'rgba(255,255,255,.35)', build: '#cfcac0', veil: 'rgba(8,16,22,.5)', border: '#ffffff' },
  night: { en: 'Night', kn: 'ರಾತ್ರಿ', track: '#e8a33d', casing: 'rgba(232,163,61,.18)', label: '#dfe7ee', halo: 'rgba(8,14,22,.92)', road: '#24344a', build: '#22314a', veil: 'rgba(5,10,17,.6)', border: '#6f8bb0' },
};
const RAMP = {
  atlas: [-6000, '#2c5b7a', -3000, '#437c99', -1000, '#6ea6ba', -150, '#97c4cd', -1, '#b4d8d8', 0, '#bccd9d', 150, '#cbd6a8', 350, '#dcdbae', 600, '#e2d09c', 1000, '#d0b17d', 1800, '#b08c62', 3000, '#947a68', 4500, '#b7aea8', 5800, '#f7f6f3'],
  night: [-6000, '#050a12', -1000, '#08111d', -1, '#0b1826', 0, '#122131', 400, '#17293a', 1000, '#1e3244', 2500, '#2a4055', 5000, '#4c6379', 6500, '#7e93a6'],
};

export let map, look = 'atlas', trackMode = 'plain', tracksGeo = NONE, stationsGeo = NONE, routeGeo = NONE, india;

const TRACK_COLOR = {
  plain: () => LOOKS[look].track,
  electric: () => ['case', ['==', ['get', 'e'], 1], look === 'atlas' ? '#0b6fc2' : '#5cc4ff', look === 'atlas' ? '#c4451c' : '#ff9466'],
  busy: () => ['interpolate', ['linear'], ['get', 't'], 0, look === 'atlas' ? '#8b98a3' : '#5f7285', 30, '#3d9a8b', 150, '#e0a100', 500, '#e2521d', 1200, '#b3123f'],
};

const EN = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
let names = 'local', regions = [];
/** The name in the language of the state the place is in. */
const localName = () => ['case', ...regions.filter(f => f.properties.lang !== 'en').flatMap(f => [['within', f.geometry], ['coalesce', ['get', 'name:' + f.properties.lang], ['get', 'name:nonlatin'], '']]), ''];
const SCRIPT = 'Anek,"Nirmala UI","Noto Sans","Noto Sans Devanagari",sans-serif';
const STATES = { Karnataka: 'ಕರ್ನಾಟಕ', Maharashtra: 'महाराष्ट्र', Kerala: 'കേരളം', 'Tamil Nadu': 'தமிழ்நாடு', 'Andhra Pradesh': 'ఆంధ్ర ప్రదేశ్', Telangana: 'తెలంగాణ', Goa: 'गोंय', Gujarat: 'ગુજરાત', Punjab: 'ਪੰਜਾਬ', 'West Bengal': 'পশ্চিমবঙ্গ', Odisha: 'ଓଡ଼ିଶା', Assam: 'অসম', Tripura: 'ত্রিপুরা', Rajasthan: 'राजस्थान', 'Madhya Pradesh': 'मध्य प्रदेश', 'Uttar Pradesh': 'उत्तर प्रदेश', Bihar: 'बिहार', Jharkhand: 'झारखंड', Chhattisgarh: 'छत्तीसगढ़', Haryana: 'हरियाणा', Uttarakhand: 'उत्तराखंड', 'Himachal Pradesh': 'हिमाचल प्रदेश', Delhi: 'दिल्ली' };
/** Draws a label the first time the map asks for it: local name on top, English below. */
function label(id) {
  const [kind, mode, lk, a, b] = id.split('|'), L = LOOKS[lk]; let big, small = '';
  if (kind === 's') { const s = net.byCode.get(a); if (!s) return; big = mode === 'kn' ? s.kn || s.name : mode === 'local' ? (s.lang === 'en' ? '' : s.local) || s.name : s.name; if (big !== s.name) small = s.name; }
  else { big = mode === 'local' && (kind === 'r' && STATES[a] || b) || a; if (big !== a) small = a; }
  if (!big) big = ' ';
  const w = kind === 's' ? (net.byCode.get(a).week > 700 ? 14.5 : 13) : kind === 'r' ? 15 : 12.5, R = 2, c = document.createElement('canvas'), g = c.getContext('2d'), f1 = `${kind === 'p' ? 600 : 750} ${w * R}px ${SCRIPT}`, f2 = `600 ${w * .8 * R}px ${SCRIPT}`;
  g.font = f1; let W = g.measureText(big).width; g.font = f2; if (small) W = Math.max(W, g.measureText(small).width);
  c.width = Math.ceil(W + 8 * R); c.height = Math.ceil((w * 1.42 + (small ? w * 1.02 : 0) + 3) * R);
  g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = L.halo; g.fillStyle = L.label;
  const put = (t, f, y, lw) => { g.font = f; g.lineWidth = lw * R; g.strokeText(t, c.width / 2, y); g.fillText(t, c.width / 2, y); };
  put(big, f1, w * 1.15 * R, 3); if (small) put(small, f2, w * 2.2 * R, 2.6);
  if (!map.hasImage(id)) map.addImage(id, g.getImageData(0, 0, c.width, c.height), { pixelRatio: R });
}
export function setNames(n) { names = n; if (!map?.getLayer('stn-name')) return; for (const [id, k, rest] of [['stn-name', 's|', [['get', 'code']]], ['place', 'p|', [EN, '|', localName()]], ['state-name', 'r|', [EN, '|', localName()]]]) map.setLayoutProperty(id, 'icon-image', ['concat', k, names, '|', look, '|', ...rest]); }

function style() {
  const L = LOOKS[look], omt = 'omt', rail = (id, paint, extra = {}) => ({ id, type: 'line', source: 'tracks', layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint, ...extra });
  const abroad = ['!', ['within', india.geometry]];
  const layers = [
    { id: 'bg', type: 'background', paint: { 'background-color': look === 'atlas' ? lin(8, '#b4d8d8', 10, '#cfcfa6') : look === 'sat' ? '#0c2230' : '#0b1826' } },
    look === 'sat' ? { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-saturation': -.08 } }
      : { id: 'relief', type: 'color-relief', source: 'demshade', paint: { 'color-relief-color': ['interpolate', ['linear'], ['elevation'], ...RAMP[look]], 'color-relief-opacity': 1 } },
  ];
  if (look !== 'sat') layers.push(
    { id: 'wood', type: 'fill', source: omt, 'source-layer': 'landcover', minzoom: 8, filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': look === 'atlas' ? '#7fa06a' : '#17332f', 'fill-opacity': lin(8, 0, 10, .35) } },
    { id: 'urban', type: 'fill', source: omt, 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial']]], paint: { 'fill-color': look === 'atlas' ? '#efe6d6' : '#2b3c55', 'fill-opacity': lin(5, .35, 12, .7) } },
    { id: 'shade', type: 'hillshade', source: 'demshade', paint: { 'hillshade-exaggeration': lin(4, .55, 10, .4, 14, .2), 'hillshade-shadow-color': look === 'atlas' ? '#5b4a3a' : '#02060c', 'hillshade-highlight-color': look === 'atlas' ? '#fffbe9' : '#51687f', 'hillshade-illumination-direction': 315 } },
    { id: 'water', type: 'fill', source: omt, 'source-layer': 'water', filter: ['any', ['!=', ['get', 'class'], 'ocean'], ['>=', ['zoom'], 9]], paint: { 'fill-color': look === 'atlas' ? '#a5cfd6' : '#0b1826' } },
    { id: 'river', type: 'line', source: omt, 'source-layer': 'waterway', paint: { 'line-color': look === 'atlas' ? '#7fb6c4' : '#17344c', 'line-width': z(5, .5, 12, 2, 16, 6) } });
  // Atlas and night turn into real imagery close to the ground.
  if (look !== 'sat') layers.push({ id: 'photo', type: 'raster', source: 'sat', minzoom: 11, paint: { 'raster-opacity': lin(11.5, 0, 13, 1), ...(look === 'night' ? { 'raster-brightness-max': .34, 'raster-saturation': -.45, 'raster-hue-rotate': 14 } : { 'raster-brightness-min': .08, 'raster-saturation': -.05 }) } });
  layers.push(
    { id: 'road-minor', type: 'line', source: omt, 'source-layer': 'transportation', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary', 'minor', 'service']]], paint: { 'line-color': L.road, 'line-width': z(12, .4, 16, 3, 19, 10), 'line-opacity': lin(12, .7, 15, .22) } },
    { id: 'road', type: 'line', source: omt, 'source-layer': 'transportation', minzoom: 7, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]], paint: { 'line-color': L.road, 'line-width': z(7, .4, 12, 2, 16, 7, 19, 22), 'line-opacity': lin(12, .85, 15, .35) } },
    { id: 'states', type: 'line', source: omt, 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1], ['!=', ['get', 'disputed'], 1], ['within', india.geometry]], paint: { 'line-color': L.border, 'line-opacity': .45, 'line-width': lin(4, .6, 10, 1.4), 'line-dasharray': [4, 2] } },
    { id: 'veil', type: 'fill', source: 'veil', paint: { 'fill-color': L.veil, 'fill-antialias': false } },
    { id: 'coast', type: 'line', source: 'india', paint: { 'line-color': L.border, 'line-width': lin(3, 1, 8, 2.2), 'line-opacity': lin(3, .85, 9, .6, 12, .25) } },
    // From afar a line whose weight is its traffic; close up, ballast, sleepers and two rails.
    rail('track-casing', { 'line-color': L.casing, 'line-width': lin(4, 1.2, 8, 3.4, 13, 5), 'line-opacity': lin(4, 0, 6, .8) }, { maxzoom: 15 }),
    rail('track', { 'line-color': TRACK_COLOR[trackMode](), 'line-width': ['interpolate', ['linear'], ['zoom'], 4, ['interpolate', ['linear'], ['get', 't'], 0, .35, 150, .9, 800, 1.7], 8, ['interpolate', ['linear'], ['get', 't'], 0, .8, 150, 1.5, 800, 2.5], 14, 2.4], 'line-opacity': lin(14.4, 1, 15.2, 0) }, { maxzoom: 15.2 }),
    rail('ballast', { 'line-color': look === 'night' ? '#2d3642' : '#8d8276', 'line-width': wide(4.6, 1), 'line-opacity': lin(14.2, 0, 15, 1) }, { minzoom: 14.2 }),
    rail('sleepers', { 'line-color': look === 'night' ? '#4b5665' : '#d5cfc4', 'line-width': wide(2.6, .6), 'line-dasharray': [.12, .22], 'line-opacity': lin(15.6, 0, 16.4, 1) }, { minzoom: 15.6 }),
    rail('rails', { 'line-color': trackMode === 'plain' ? (look === 'night' ? '#b7c4d2' : '#4a3a30') : TRACK_COLOR[trackMode](), 'line-width': wide(.16, .5), 'line-gap-width': wide(1.6, .6), 'line-opacity': lin(14.4, 0, 15.2, 1) }, { minzoom: 14.4 }),
    { id: 'route-glow', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': lin(4, 7, 12, 13, 16, 18), 'line-opacity': ['*', ['get', 'o'], .28], 'line-blur': 4 } },
    { id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': lin(4, 2.4, 12, 4.5, 16, 3), 'line-opacity': ['get', 'o'] } },
    { id: 'stn', type: 'circle', source: 'stations', filter: ['step', ['zoom'], ['>=', ['get', 'n'], 2500], 5.5, ['>=', ['get', 'n'], 350], 7, ['>=', ['get', 'n'], 90], 8.5, ['>=', ['get', 'n'], 20], 9.5, true], paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2, 8, ['case', ['>=', ['get', 'n'], 350], 4, 2.4], 13, ['case', ['>=', ['get', 'n'], 350], 7, 5]],
      'circle-color': '#ffd21f', 'circle-stroke-color': '#16202a', 'circle-stroke-width': lin(4, 1, 13, 2), 'circle-pitch-alignment': 'map', 'circle-opacity': lin(15, 1, 16, 0), 'circle-stroke-opacity': lin(15, 1, 16, 0) } },
    { id: 'route-stn', type: 'circle', source: 'routeStops', maxzoom: 15.5, paint: { 'circle-radius': lin(4, 2.6, 9, 4.6, 14, 7), 'circle-color': '#ffffff', 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 2.4, 'circle-pitch-alignment': 'map' } },
    { id: 'building', type: 'fill-extrusion', source: omt, 'source-layer': 'building', minzoom: 13.5, paint: { 'fill-extrusion-color': L.build, 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, ['coalesce', ['get', 'render_height'], 6]], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .88 } },
    { id: 'place', type: 'symbol', source: omt, 'source-layer': 'place', minzoom: 9, filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb']]], layout: { 'icon-image': ['concat', 'p|', names, '|', look, '|', EN, '|', localName()], 'icon-padding': 6, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'icon-opacity': .82 } },
    { id: 'state-name', type: 'symbol', source: omt, 'source-layer': 'place', minzoom: 4.4, maxzoom: 7.5, filter: ['all', ['==', ['get', 'class'], 'state'], ['within', india.geometry], ['!', ['in', EN, ['literal', ['Azad Kashmir', 'Azad Jammu and Kashmir', 'Gilgit-Baltistan', 'Gilgit Baltistan']]]]], layout: { 'icon-image': ['concat', 'r|', names, '|', look, '|', EN, '|', localName()] }, paint: { 'icon-opacity': .62 } },
    { id: 'country', type: 'symbol', source: omt, 'source-layer': 'place', maxzoom: 7, filter: ['all', ['==', ['get', 'class'], 'country'], abroad], layout: { 'text-field': ['get', 'name:en'], 'text-font': FONT, 'text-size': 12 }, paint: { 'text-color': L.label, 'text-opacity': .45, 'text-halo-color': L.halo, 'text-halo-width': 1 } },
    { id: 'stn-name', type: 'symbol', source: 'stations', filter: ['step', ['zoom'], ['>=', ['get', 'n'], 2500], 5.5, ['>=', ['get', 'n'], 700], 7, ['>=', ['get', 'n'], 250], 8.5, ['>=', ['get', 'n'], 60], 10, true], layout: { 'icon-image': ['concat', 's|', names, '|', look, '|', ['get', 'code']], 'icon-anchor': 'top', 'icon-offset': [0, 6], 'icon-padding': 3, 'symbol-sort-key': ['-', 0, ['get', 'n']] } },
  );
  const dem = { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13, attribution: 'Terrain: Mapzen / AWS' };
  return {
    version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      dem, demshade: { ...dem },
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: 'Tracks and map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://openfreemap.org">OpenFreeMap</a>' },
      sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' },
      india: { type: 'geojson', data: india }, veil: { type: 'geojson', data: veil() },
      tracks: { type: 'geojson', data: tracksGeo, maxzoom: 15, tolerance: .3, buffer: 32 },
      stations: { type: 'geojson', data: stationsGeo }, route: { type: 'geojson', data: routeGeo }, routeStops: { type: 'geojson', data: stopsGeo },
    },
    terrain: { source: 'dem', exaggeration: 1.6 },
    sky: look === 'night' ? { 'sky-color': '#060b14', 'horizon-color': '#1b2c44', 'fog-color': '#0f1c2c', 'sky-horizon-blend': .6, 'horizon-fog-blend': .5, 'fog-ground-blend': .7 }
      : { 'sky-color': '#7fb3d9', 'horizon-color': '#f1e9d8', 'fog-color': '#e9e6dc', 'sky-horizon-blend': .7, 'horizon-fog-blend': .5, 'fog-ground-blend': .75 },
    light: { anchor: 'map', position: [1.3, 315, 40], intensity: .35 },
    layers,
  };
}
const veil = () => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[40, -15], [125, -15], [125, 58], [40, 58], [40, -15]], ...india.geometry.coordinates.map(p => p[0])] } });
let stopsGeo = NONE;

export async function createMap(startLook, startNames) {
  look = startLook; names = startNames;
  const [a, b] = await Promise.all(['india', 'lang'].map(n => fetch(`data/${n}.json`).then(r => r.json()))); india = a; regions = b.features;
  map = new maplibregl.Map({ container: 'map', style: style(), center: [82, 22], zoom: 4, maxPitch: 78, minZoom: 2.6, maxZoom: 17.5, maxBounds: [[35, -12], [130, 52]], attributionControl: false, canvasContextAttributes: { antialias: true }, fadeDuration: 150 });
  map.on('styleimagemissing', e => label(e.id));
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), 'bottom-right');
  await new Promise(r => map.once('style.load', r));
  return map;
}
export function addTracks() {
  tracksGeo = { type: 'FeatureCollection', features: net.edges.map(e => {
    const c = new Array(e.xy.length / 2);
    for (let i = 0; i < c.length; i++) c[i] = [e.xy[i * 2], e.xy[i * 2 + 1]];
    return { type: 'Feature', properties: { t: e.traffic, e: e.elec }, geometry: { type: 'LineString', coordinates: c } };
  }) };
  stationsGeo = { type: 'FeatureCollection', features: net.stations.map(s => ({ type: 'Feature', properties: { id: s.id, code: s.code, name: s.name, n: s.week }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } })) };
  map.getSource('tracks').setData(tracksGeo); map.getSource('stations').setData(stationsGeo);
}
export function setLook(l, after) {
  look = l;
  map.setTerrain(null); // the old terrain must not be read while the new style loads
  map.setStyle(style(), { diff: false });
  map.once('style.load', after);
}
export function setTrackMode(m) {
  trackMode = m;
  map.setPaintProperty('track', 'line-color', TRACK_COLOR[m]());
  map.setPaintProperty('rails', 'line-color', m === 'plain' ? (look === 'night' ? '#b7c4d2' : '#4a3a30') : TRACK_COLOR[m]());
}
export function setRoute(lines, stops) {
  routeGeo = { type: 'FeatureCollection', features: lines }; stopsGeo = { type: 'FeatureCollection', features: stops };
  map.getSource('route')?.setData(routeGeo); map.getSource('routeStops')?.setData(stopsGeo);
}
