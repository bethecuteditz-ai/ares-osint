Cesium.Ion.defaultAccessToken = '';

const viewer = new Cesium.Viewer('cesiumContainer', {
  baseLayerPicker: false,
  geocoder: false,
  homeButton: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
  fullscreenButton: false,
  terrainProvider: new Cesium.EllipsoidTerrainProvider(),
  imageryProvider: false,
  showRenderLoopErrors: false,
});

viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    credit: 'Esri, Maxar, Earthstar Geographics',
    maximumLevel: 19,
  })
);

viewer.scene.skyAtmosphere.show = true;
viewer.scene.skyBox.show = true;
viewer.scene.sun.show = true;
viewer.scene.globe.enableLighting = true;
viewer.scene.backgroundColor = Cesium.Color.BLACK;
viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0a0a1a');
viewer.scene.globe.showGroundAtmosphere = true;

// ═══ PERFORMANCE DEFAULTS ═══
viewer.targetFrameRate = 30; // Caps render loop for CPU/GPU performance

const cores = navigator.hardwareConcurrency || 4;
viewer.resolutionScale = cores <= 4 ? 0.75 : 1.0;

viewer.shadows = false;
viewer.scene.postProcessStages.fxaa.enabled = false;
viewer.scene.postProcessStages.ambientOcclusion.enabled = false;
viewer.scene.postProcessStages.bloom.enabled = false;

let autoRotate = true;
viewer.scene.postRender.addEventListener(() => {
  if (autoRotate) viewer.scene.camera.rotate(Cesium.Cartesian3.UNIT_Z, -0.00008);
});
viewer.scene.canvas.addEventListener('mousedown', () => { autoRotate = false; });
viewer.scene.canvas.addEventListener('touchstart', () => { autoRotate = false; });

const _origFlyTo = viewer.camera.flyTo.bind(viewer.camera);
viewer.camera.flyTo = function (options) {
  autoRotate = false;
  if (!options.duration || options.duration <= 3) {
    try {
      const dist = Cesium.Cartesian3.distance(viewer.camera.positionWC, options.destination) / 1000;
      options.duration = Math.min(6, Math.max(2.2, dist / 3000));
    } catch {}
  }
  return _origFlyTo(options);
};

document.querySelectorAll('.layer-toggle').forEach((el) => {
  el.addEventListener('click', () => {
    el.classList.toggle('active');
    document.dispatchEvent(new CustomEvent('ares:layer-toggle', {
      detail: { layer: el.dataset.layer, active: el.classList.contains('active') },
    }));
  });
});

export { viewer };
```[cite: 5]

---

### 2. Code Splitting — `lazy-layers.js` & `boot.js`

#### `lazy-layers.js` (New File)
```javascript
export const LAZY_LAYERS = {
  flights:       { file: 'flights.js',              load: () => import('./flights.js') },
  satellites:    { file: 'satellites.js',           load: () => import('./satellites.js') },
  ships:         { file: 'ships.js',                load: () => import('./ships.js') },
  earthquakes:   { file: 'earthquakes.js',          load: () => import('./earthquakes.js') },
  fires:         { file: 'fires.js',                load: () => import('./fires.js') },
  conflicts:     { file: 'conflict-layer.js',       load: () => import('./conflict-layer.js') },
  weather:       { file: 'weather-layer.js',        load: () => import('./weather-layer.js') },
  wind:          { file: 'wind-layer.js',           load: () => import('./wind-layer.js') },
  airquality:    { file: 'airquality-layer.js',     load: () => import('./airquality-layer.js') },
  cctv:          { file: 'cctv-layer.js',           load: () => import('./cctv-layer.js') },
  cables:        { file: 'infrastructure-layer.js', load: () => import('./infrastructure-layer.js') },
  nuclear:       { file: 'infrastructure-layer.js', load: () => import('./infrastructure-layer.js') },
  airports:      { file: 'infrastructure-layer.js', load: () => import('./infrastructure-layer.js') },
  powerplants:   { file: 'infrastructure-layer.js', load: () => import('./infrastructure-layer.js') },
  gpsjam:        { file: 'infrastructure-layer.js', load: () => import('./infrastructure-layer.js') },
  disasters:     { file: 'infrastructure-layer.js', load: () => import('./infrastructure-layer.js') },
  spaceweather:  { file: 'infrastructure-layer.js', load: () => import('./infrastructure-layer.js') },
  'space-live':  { file: 'space-layer.js',          load: () => import('./space-layer.js') },
  'ocean-buoys': { file: 'ocean-layer.js',          load: () => import('./ocean-layer.js') },
  hurricanes:    { file: 'ocean-layer.js',          load: () => import('./ocean-layer.js') },
  crypto:        { file: 'crypto-intel.js',         load: () => import('./crypto-intel.js') },
  cities:        { file: 'population-layer.js',     load: () => import('./population-layer.js') },
};
```[cite: 5]

#### `boot.js` (Updated File)
```javascript
import { LAZY_LAYERS } from './lazy-layers.js';

const DEFAULT_ON_LAYERS = ['flights', 'satellites', 'ships', 'earthquakes', 'fires', 'conflicts'];
const STAGGER_MS = 180;
const loadedFiles = new Set();

document.addEventListener('ares:layer-toggle', async (e) => {
  const { layer, active } = e.detail;
  if (!active) return;
  const entry = LAZY_LAYERS[layer];
  if (!entry || loadedFiles.has(entry.file)) return;
  loadedFiles.add(entry.file);
  try {
    await entry.load();
  } catch (err) {
    console.error(`Layer "${layer}" module load failed:`, err);
    loadedFiles.delete(entry.file);
    return;
  }
  document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer, active: true } }));
}, { capture: true });

function idle(fn) {
  if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 1500 });
  else setTimeout(fn, 300);
}

idle(() => {
  DEFAULT_ON_LAYERS.forEach((layer, i) => {
    setTimeout(() => {
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer, active: true } }));
    }, i * STAGGER_MS);
  });
});
```[cite: 5]

---

### 3. Navigation & Command Palette — `command-palette.js`
```javascript
const commands = [];
export function registerCommand(section, label, hint, run) {
  commands.push({ section, label, hint: hint || '', run });
}

registerCommand('nav', '🔎 Fly to place…', 'Type a city or country name', async () => {
  const q = prompt('Fly to:'); if (!q) return;
  try {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1`);
    const loc = (await res.json()).results?.[0];
    if (!loc) { alert('Location not found'); return; }
    const { viewer } = await import('./globe.js');
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(loc.longitude, loc.latitude, 400000) });
  } catch { alert('Geocoding failed'); }
});

function registerLayerCommands() {
  document.querySelectorAll('.layer-item[data-layer]').forEach(item => {
    const name = item.querySelector('.li-name')?.textContent?.trim() || item.dataset.layer;
    registerCommand('layers', `🗺 Toggle layer: ${name}`, item.classList.contains('active') ? 'currently ON' : 'currently OFF', () => item.click());
  });
}
registerLayerCommands();

const style = document.createElement('style');
style.textContent = `
  #ares-cmdk { position:fixed; inset:0; z-index:960; background:rgba(0,0,0,.6); display:none; align-items:flex-start; justify-content:center; padding-top:12vh; }
  #ares-cmdk.open { display:flex; }
  #ares-cmdk .box { width:min(560px,90vw); background:#0c0c10; border:1px solid #2a2a38; border-radius:10px; overflow:hidden; font-family:'JetBrains Mono',monospace; box-shadow:0 30px 80px rgba(0,0,0,.7); }
  #ares-cmdk input { width:100%; background:#111; border:none; border-bottom:1px solid #2a2a38; color:#e8e8f0; padding:14px 16px; font:14px inherit; outline:none; box-sizing:border-box; }
  #ares-cmdk .results { max-height:50vh; overflow-y:auto; }
  #ares-cmdk .row { padding:9px 16px; display:flex; justify-content:space-between; cursor:pointer; color:#c8c8d8; font-size:12px; }
  #ares-cmdk .row.sel { background:rgba(79,172,222,.15); color:#4facde; }
  #ares-cmdk .row .hint { color:#606070; font-size:10px; }
  #ares-cmdk .empty { padding:16px; color:#606070; font-size:11px; text-align:center; }
`;
document.head.appendChild(style);

const wrap = document.createElement('div');
wrap.id = 'ares-cmdk';
wrap.innerHTML = `<div class="box"><input id="cmdk-input" placeholder="Search commands… (layers, tools, navigation)" /><div class="results" id="cmdk-results"></div></div>`;
document.body.appendChild(wrap);

const input = document.getElementById('cmdk-input');
const resultsEl = document.getElementById('cmdk-results');
let filtered = [];
let selIdx = 0;

function fuzzyScore(query, text) {
  query = query.toLowerCase(); text = text.toLowerCase();
  if (!query) return 1;
  if (text.includes(query)) return 2;
  let qi = 0;
  for (let i = 0; i < text.length && qi < query.length; i++) if (text[i] === query[qi]) qi++;
  return qi === query.length ? 1 : 0;
}
function render() {
  const q = input.value.trim();
  filtered = commands.map(c => ({ c, score: fuzzyScore(q, c.label + ' ' + c.section) }))
    .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 30).map(x => x.c);
  selIdx = 0;
  resultsEl.innerHTML = filtered.length
    ? filtered.map((c, i) => `<div class="row${i===0?' sel':''}" data-i="${i}"><span>${c.label}</span><span class="hint">${c.hint}</span></div>`).join('')
    : '<div class="empty">No matching command</div>';
  resultsEl.querySelectorAll('.row').forEach(el => el.onclick = () => runSelected(+el.dataset.i));
}
function runSelected(i) { const cmd = filtered[i]; if (!cmd) return; close(); cmd.run(); }
function open() { wrap.classList.add('open'); input.value = ''; render(); setTimeout(() => input.focus(), 10); }
function close() { wrap.classList.remove('open'); }

input.addEventListener('input', render);
input.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); selIdx = Math.min(selIdx+1, filtered.length-1); updateSel(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); selIdx = Math.max(selIdx-1, 0); updateSel(); }
  else if (e.key === 'Enter') { e.preventDefault(); runSelected(selIdx); }
  else if (e.key === 'Escape') { close(); }
});
function updateSel() {
  resultsEl.querySelectorAll('.row').forEach((el, i) => el.classList.toggle('sel', i === selIdx));
  resultsEl.querySelector('.row.sel')?.scrollIntoView({ block: 'nearest' });
}
wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    wrap.classList.contains('open') ? close() : open();
  }
});
```[cite: 5]

---

### 4. Right-Click Context Menu — `context-menu.js`
```javascript
import { viewer } from './globe.js';

function toastCM(msg, ms = 3500) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:46px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:75vw;white-space:pre-line;text-align:center';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function pickingModeActive() {
  return !!document.querySelector('.tool-btn.active')
    || !!document.getElementById('ares-tools-drawer')?.classList.contains('open')
    || !!document.getElementById('ares-cmdk')?.classList.contains('open');
}

const menu = document.createElement('div');
menu.style.cssText = 'position:fixed;z-index:970;background:#0c0c10;border:1px solid #2a2a38;border-radius:8px;padding:4px;display:none;font:11px monospace;min-width:210px;box-shadow:0 12px 40px rgba(0,0,0,.6)';
document.body.appendChild(menu);
function hideMenu() { menu.style.display = 'none'; }
document.addEventListener('click', hideMenu);
document.addEventListener('keydown', e => { if (e.key === 'Escape') hideMenu(); });
function item(label, fn) {
  const el = document.createElement('div');
  el.textContent = label;
  el.style.cssText = 'padding:7px 12px;cursor:pointer;color:#c8c8d8;border-radius:5px';
  el.onmouseover = () => el.style.background = 'rgba(79,172,222,.15)';
  el.onmouseout  = () => el.style.background = '';
  el.onclick = () => { hideMenu(); fn(); };
  return el;
}

const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
handler.setInputAction(click => {
  if (pickingModeActive()) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) { hideMenu(); return; }
  const c = Cesium.Cartographic.fromCartesian(cart);
  const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);

  menu.innerHTML = '';
  menu.appendChild(item('📋 Copy coordinates', () => {
    const txt = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    navigator.clipboard?.writeText(txt).then(() => toastCM(`📋 ${txt}`), () => toastCM(txt));
  }));
  menu.appendChild(item('🎯 Fly closer here', () => {
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, 150000) });
  }));
  menu.appendChild(item("🧭 What's here?", async () => {
    toastCM('Looking up…', 2000);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=6`, { headers: { 'Accept-Language': 'en' } });
      const d = await res.json();
      toastCM(d.address?.country || d.display_name || 'Unknown location');
    } catch { toastCM('Lookup failed'); }
  }));
  menu.appendChild(item('📐 Arm distance measurement', () => {
    document.querySelector('[title^="Click two points for real distance"]')?.click();
    toastCM('Distance tool armed — click two points on the globe');
  }));
  menu.appendChild(item('◻ Arm area measurement', () => {
    document.querySelector('[title^="Left-click 3+ points"]')?.click();
    toastCM('Area tool armed — left-click 3+ points, right-click to finish');
  }));

  const rect = viewer.scene.canvas.getBoundingClientRect();
  menu.style.left = (rect.left + click.position.x) + 'px';
  menu.style.top  = (rect.top + click.position.y) + 'px';
  menu.style.display = 'block';
}, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
```[cite: 5]

---

### 5. Collapsible Side Drawers — `side-drawers.js`
```javascript
const STATE_KEY = 'ares_panel_state';
function loadState() { try { return JSON.parse(localStorage.getItem(STATE_KEY)) || {}; } catch { return {}; } }
function saveState(s) { localStorage.setItem(STATE_KEY, JSON.stringify(s)); }

function makeCollapsible(panelSelector, side) {
  const panel = document.querySelector(panelSelector);
  if (!panel) return;
  const state = loadState();
  let collapsed = !!state[side];

  const tab = document.createElement('button');
  tab.style.cssText = `position:fixed;top:50%;${side}:0;transform:translateY(-50%);z-index:120;
    width:16px;height:48px;background:rgba(6,6,8,0.9);border:1px solid #2a2a38;color:#606070;
    cursor:pointer;font-size:12px;border-radius:${side==='left'?'0 6px 6px 0':'6px 0 0 6px'};`;
  document.body.appendChild(tab);
  panel.style.transition = 'transform 0.2s ease';

  function apply() {
    panel.style.transform = collapsed
      ? (side === 'left' ? 'translateX(calc(-100% + 4px))' : 'translateX(calc(100% - 4px))')
      : 'translateX(0)';
    tab.textContent = collapsed ? (side === 'left' ? '›' : '‹') : (side === 'left' ? '‹' : '›');
    state[side] = collapsed;
    saveState(state);
  }
  tab.onclick = () => { collapsed = !collapsed; apply(); };
  apply();
}
makeCollapsible('#left-panel', 'left');
makeCollapsible('#right-panel', 'right');
```[cite: 5]

---

### 6. Central Entity Registry — `entity-registry.js`
```javascript
import { viewer } from './globe.js';

export function getAllTrackedEntities(prefix) {
  const out = viewer.entities.values.filter(e => typeof e.id === 'string' && e.id.startsWith(prefix));
  for (let i = 0; i < viewer.dataSources.length; i++) {
    const ds = viewer.dataSources.get(i);
    out.push(...ds.entities.values.filter(e => typeof e.id === 'string' && e.id.startsWith(prefix)));
  }
  return out;
}
```[cite: 5]

---

### 7. IndexedDB Persistence Layer — `idb-cache.js` & `cache-fetch.js`

#### `idb-cache.js` (New File)
```javascript
const DB_NAME = 'ares-cache';
const STORE = 'kv';
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function idbGet(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch { return undefined; }
}
export async function idbSet(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}
```[cite: 5]

#### `cache-fetch.js` (Updated File)
```javascript
import { idbGet, idbSet } from './idb-cache.js';

export async function cachedFetchText(url, ttlMs = 2 * 60 * 60 * 1000) {
  const key = 'aresCache:' + url;
  const idbHit = await idbGet(key);
  if (idbHit && Date.now() - idbHit.t < ttlMs) return idbHit.v;
  if (!idbHit) {
    try {
      const lsHit = JSON.parse(localStorage.getItem(key) || 'null');
      if (lsHit && Date.now() - lsHit.t < ttlMs) return lsHit.v;
    } catch {}
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  const text = await res.text();
  const entry = { t: Date.now(), v: text };
  await idbSet(key, entry);
  try { localStorage.setItem(key, JSON.stringify(entry)); } catch {}
  return text;
}
```[cite: 5]

---

### 8. Ships Layer with Point Clustering — `ships.js`
```javascript
import { viewer } from './globe.js';

const DT_LOC = 'https://meri.digitraffic.fi/api/ais/v1/locations';
const DT_VESSELS = 'https://meri.digitraffic.fi/api/ais/v1/vessels';
const AIS_KEY = 'ares_ais_key';
const POLL_MS = 60000;
const DARK_THRESHOLD_MS = 2 * 60 * 60 * 1000;
const STALE_MS = 6 * 60 * 60 * 1000;
const MAX_VESSELS = 4000;

const vesselStates = new Map();
const vesselMeta = new Map();
let pollTimer = null, layerEnabled = true, ws = null, metaLoaded = false;
let dataSource = null;

const SHIP_TYPES = {
  0: { label: 'Unknown', color: '#8888a0', icon: '🚢' },
  20: { label: 'WIG', color: '#a78bfa', icon: '🛥️' },
  30: { label: 'Fishing', color: '#4ade80', icon: '🎣' },
  31: { label: 'Towing', color: '#fb923c', icon: '🚢' },
  35: { label: 'Military', color: '#ff3b3b', icon: '🛡' },
  36: { label: 'Sailing', color: '#4ade80', icon: '⛵' },
  37: { label: 'Pleasure', color: '#4ade80', icon: '🛥️' },
  40: { label: 'High-speed', color: '#3ecfff', icon: '🚤' },
  50: { label: 'Pilot', color: '#facc15', icon: '🚢' },
  51: { label: 'SAR', color: '#ff3b3b', icon: '🆘' },
  52: { label: 'Tug', color: '#fb923c', icon: '🚢' },
  55: { label: 'Law Enforcement', color: '#ff3b3b', icon: '🚨' },
  60: { label: 'Passenger', color: '#3ecfff', icon: '🛳️' },
  70: { label: 'Cargo', color: '#ffb454', icon: '📦' },
  80: { label: 'Tanker', color: '#a855f7', icon: '🛢️' },
  90: { label: 'Other', color: '#8888a0', icon: '🚢' },
};
function getShipType(code) {
  if (!code) return SHIP_TYPES[0];
  return SHIP_TYPES[code] || SHIP_TYPES[Math.floor(code / 10) * 10] || SHIP_TYPES[0];
}

function buildDesc(v) {
  const type = getShipType(v.shipType);
  return `<div style="font-family:'JetBrains Mono',monospace;font-size:13px;line-height:1.8;">
    <div style="color:${v.darkFlagged ? '#ff3b3b' : '#3ecfff'};font-size:15px;margin-bottom:8px;">
      ${type.icon} ${v.name || 'UNNAMED VESSEL'}${v.darkFlagged ? ' ⚠ AIS DARK' : ''}
    </div>
    <div><b>MMSI:</b> ${v.mmsi}</div>
    <div><b>Type:</b> ${type.label}</div>
    <div><b>Heading:</b> ${v.heading != null ? Math.round(v.heading) + '°' : '—'}</div>
    <div><b>Speed:</b> ${v.speed != null ? Number(v.speed).toFixed(1) + ' kn' : '—'}</div>
    <div><b>Destination:</b> ${v.destination || '—'}</div>
    <div><b>Last seen:</b> ${new Date(v.lastSeen).toLocaleTimeString()}</div>
    ${v.darkFlagged ? `<div style="color:#ff3b3b;">⚠ Silent for ${Math.round((Date.now() - v.lastSeen) / 3600000)}h</div>` : ''}
  </div>`;
}

function paint(v) {
  if (!v.entity) return;
  const col = v.darkFlagged ? '#ff3b3b' : getShipType(v.shipType).color;
  v.entity.point.color = Cesium.Color.fromCssColorString(col);
  v.entity.point.pixelSize = v.darkFlagged ? 9 : 6;
}

function ensureDataSource() {
  if (dataSource) return dataSource;
  dataSource = new Cesium.CustomDataSource('vessels');
  viewer.dataSources.add(dataSource);

  dataSource.clustering.enabled = true;
  dataSource.clustering.pixelRange = 55;
  dataSource.clustering.minimumClusterSize = 8;
  dataSource.clustering.clusterEvent.addEventListener((clusteredEntities, cluster) => {
    cluster.point.show = false;
    cluster.label.show = true;
    cluster.label.text = String(clusteredEntities.length);
    cluster.label.font = 'bold 12px monospace';
    cluster.label.fillColor = Cesium.Color.WHITE;
    cluster.label.showBackground = true;
    cluster.label.backgroundColor = Cesium.Color.fromCssColorString('#3ecfff').withAlpha(0.85);
    cluster.label.backgroundPadding = new Cesium.Cartesian2(8, 5);
    cluster.billboard.show = false;
  });
  return dataSource;
}

function upsertVessel(mmsi, d) {
  if (!mmsi || d.lat == null || d.lon == null || isNaN(d.lat) || isNaN(d.lon)) return;
  let v = vesselStates.get(mmsi);
  if (!v && vesselStates.size >= MAX_VESSELS) return;
  const meta = vesselMeta.get(mmsi) || {};
  const isNew = !v;
  if (isNew) v = { mmsi, entity: null, darkFlagged: false };
  v.name = d.name || meta.name || v.name || null;
  v.shipType = meta.shipType ?? v.shipType;
  v.destination = meta.destination || v.destination;
  v.heading = d.heading ?? v.heading;
  v.speed = d.speed ?? v.speed;
  v.lastSeen = Date.now();
  const pos = Cesium.Cartesian3.fromDegrees(d.lon, d.lat, 0);
  if (isNew) {
    v.entity = ensureDataSource().entities.add({
      id: `vessel-${mmsi}`,
      position: pos,
      point: {
        pixelSize: 6, color: Cesium.Color.WHITE, outlineColor: Cesium.Color.WHITE.withAlpha(0.4), outlineWidth: 1,
        scaleByDistance: new Cesium.NearFarScalar(1e3, 2.5, 1e7, 0.5),
      },
      description: new Cesium.CallbackProperty(() => buildDesc(v), false),
    });
    paint(v);
    vesselStates.set(mmsi, v);
  } else {
    v.entity.position = pos;
    if (v.darkFlagged) { v.darkFlagged = false; paint(v); }
  }
}

async function loadMeta() {
  try {
    const res = await fetch(DT_VESSELS);
    if (!res.ok) return;
    for (const m of await res.json()) {
      vesselMeta.set(String(m.mmsi), { name: m.name, shipType: m.shipType, destination: m.destination });
    }
    for (const v of vesselStates.values()) {
      const m = vesselMeta.get(v.mmsi);
      if (m) { v.name = v.name || m.name; v.shipType = m.shipType ?? v.shipType; v.destination = m.destination || v.destination; paint(v); }
    }
  } catch (e) { console.warn('Vessel metadata failed:', e.message); }
}

function sweepDark() {
  const t = Date.now();
  let alerts = 0;
  for (const [mmsi, v] of vesselStates) {
    const silent = t - v.lastSeen;
    if (silent > STALE_MS) { dataSource?.entities.remove(v.entity); vesselStates.delete(mmsi); continue; }
    if (silent > DARK_THRESHOLD_MS && !v.darkFlagged) {
      v.darkFlagged = true; paint(v);
      if (alerts++ < 3) document.dispatchEvent(new CustomEvent('ares:alert', { detail: { text: `Vessel AIS-silent: ${v.name || v.mmsi}`, emergency: false } }));
    }
  }
}

async function pollShips() {
  if (!layerEnabled) return;
  try {
    if (!metaLoaded) { metaLoaded = true; loadMeta(); }
    const res = await fetch(DT_LOC);
    if (!res.ok) throw new Error('Digitraffic ' + res.status);
    const data = await res.json();
    for (const f of data.features || []) {
      const p = f.properties || {};
      const [lon, lat] = f.geometry?.coordinates || [];
      upsertVessel(String(f.mmsi ?? p.mmsi), { lat, lon, heading: p.heading < 360 ? p.heading : p.cog, speed: p.sog });
    }
    sweepDark();
  } catch (err) { console.error('Ship poll error:', err); }
}

function connectAis() {
  const key = localStorage.getItem(AIS_KEY);
  if (!key || ws) return;
  ws = new WebSocket('wss://stream.aisstream.io/v0/stream');
  ws.onopen = () => ws.send(JSON.stringify({ APIKey: key, BoundingBoxes: [[[-90, -180], [90, 180]]], FilterMessageTypes: ['PositionReport'] }));
  ws.onmessage = async ev => {
    try {
      const m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text());
      if (m.MessageType !== 'PositionReport') return;
      const md = m.MetaData, pr = m.Message.PositionReport;
      upsertVessel(String(md.MMSI), { name: md.ShipName?.trim(), lat: md.latitude, lon: md.longitude, heading: pr.TrueHeading < 360 ? pr.TrueHeading : pr.Cog, speed: pr.Sog });
    } catch {}
  };
  ws.onerror = () => console.warn('AISStream connection error');
  ws.onclose = () => { ws = null; if (layerEnabled) setTimeout(connectAis, 5000); };
}

function startShipLayer() {
  layerEnabled = true;
  ensureDataSource();
  clearInterval(pollTimer);
  pollShips();
  pollTimer = setInterval(pollShips, POLL_MS);
  connectAis();
}

function stopShipLayer() {
  layerEnabled = false;
  clearInterval(pollTimer);
  ws?.close(); ws = null;
  if (dataSource) { viewer.dataSources.remove(dataSource, true); dataSource = null; }
  vesselStates.clear();
  vesselMeta.clear();
  metaLoaded = false;
}

document.addEventListener('ares:layer-toggle', e => {
  if (e.detail.layer === 'ships') e.detail.active ? startShipLayer() : stopShipLayer();
});

export { startShipLayer, stopShipLayer };
```[cite: 5]

---

### 9. Earthquake Layer (Timer Cleanup) — `earthquakes.js`
```javascript
import { viewer } from './globe.js';

const USGS_FEED_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';
const POLL_INTERVAL_MS = 60000;
const RECENT_THRESHOLD_MS = 60 * 60 * 1000;
const quakeEntities = new Map();
let pollTimer = null, layerEnabled = true;

function getMinMagnitude() {
  const v = parseFloat(localStorage.getItem('ares_min_quake_mag'));
  return Number.isFinite(v) ? v : 2.5;
}

function magnitudeColor(mag) {
  if (mag < 3) return Cesium.Color.fromCssColorString('#4ade80');
  if (mag < 5) return Cesium.Color.fromCssColorString('#facc15');
  if (mag < 7) return Cesium.Color.fromCssColorString('#fb923c');
  return Cesium.Color.fromCssColorString('#ef4444');
}

function pulsingRadius(baseRadius, periodMs = 2000) {
  return new Cesium.CallbackProperty(() => {
    const phase = (performance.now() % periodMs) / periodMs;
    const wave = 0.5 - 0.5 * Math.cos(phase * 2 * Math.PI);
    return baseRadius * (1 + wave * 0.4);
  }, false);
}

function buildDescription(feature) {
  const props = feature.properties;
  const [lon, lat, depth] = feature.geometry.coordinates;
  return `<div style="font-family:'JetBrains Mono',monospace;font-size:13px;line-height:1.6;">
    <div style="color:${magnitudeColor(props.mag).toCssColorString()};font-size:16px;margin-bottom:6px;">M ${props.mag?.toFixed(1) ?? '—'}</div>
    <div>Location: ${props.place || 'Unknown'}</div><div>Depth: ${depth?.toFixed(1) ?? '—'} km</div>
    <div>Time: ${new Date(props.time).toLocaleString()}</div><div>Coordinates: ${lat.toFixed(3)}, ${lon.toFixed(3)}</div>
  </div>`;
}

function upsertQuakeEntity(feature) {
  const id = feature.id;
  const [lon, lat] = feature.geometry.coordinates;
  const mag = feature.properties.mag ?? 0;
  const age = Date.now() - feature.properties.time;
  const isRecent = age < RECENT_THRESHOLD_MS;
  const baseRadius = Math.max(4, Math.pow(mag, 1.8)) * 1000;
  const color = magnitudeColor(mag);
  let entity = quakeEntities.get(id);
  if (!entity) {
    entity = viewer.entities.add({
      id: `quake-${id}`, position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
      ellipse: {
        semiMinorAxis: isRecent ? pulsingRadius(baseRadius) : baseRadius,
        semiMajorAxis: isRecent ? pulsingRadius(baseRadius) : baseRadius,
        material: color.withAlpha(0.45), outline: true, outlineColor: color, height: 0
      },
      description: buildDescription(feature),
    });
    quakeEntities.set(id, entity);
    if (mag >= 5 && age < 3 * 3600e3) {
      document.dispatchEvent(new CustomEvent('ares:alert', {
        detail: { text: `🌋 M${mag.toFixed(1)} — ${feature.properties.place}`, emergency: mag >= 6.5 }
      }));
    }
  } else { entity.description = buildDescription(feature); }
}

async function pollEarthquakes() {
  if (!layerEnabled) return;
  try {
    const res = await fetch(USGS_FEED_URL);
    if (!res.ok) return;
    const geojson = await res.json();
    const minMag = getMinMagnitude();
    const relevant = geojson.features.filter(f => (f.properties.mag ?? 0) >= minMag);
    const activeIds = new Set(relevant.map((f) => f.id));
    relevant.forEach(upsertQuakeEntity);
    for (const [id, entity] of quakeEntities.entries()) {
      if (!activeIds.has(id)) { viewer.entities.remove(entity); quakeEntities.delete(id); }
    }
  } catch (err) { console.error('Earthquake poll error:', err); }
}

function startEarthquakeLayer() {
  layerEnabled = true;
  clearInterval(pollTimer);
  pollEarthquakes();
  pollTimer = setInterval(pollEarthquakes, POLL_INTERVAL_MS);
}
function stopEarthquakeLayer() {
  layerEnabled = false; clearInterval(pollTimer);
  for (const [, entity] of quakeEntities.entries()) viewer.entities.remove(entity);
  quakeEntities.clear();
}

document.addEventListener('ares:layer-toggle', (e) => {
  if (e.detail.layer === 'earthquakes') e.detail.active ? startEarthquakeLayer() : stopEarthquakeLayer();
});

export { startEarthquakeLayer, stopEarthquakeLayer };
```[cite: 5]

---

### 10. Conflict Activity Layer — `conflict-layer.js`
```javascript
import { viewer } from './globe.js';
import { getKey } from './ares-config.js';

const GDELT_GEO_URL = 'https://api.gdeltproject.org/api/v2/geo/geo?query=(war%20OR%20airstrike%20OR%20clash%20OR%20military%20OR%20conflict%20OR%20insurgent)&format=geojson&mode=pointdata&timespan=24h';
const POLL_INTERVAL_MS = 5 * 60 * 1000;
const MAX_RETRIES = 3;
const conflictEntities = new Map();
let pollTimer = null, layerEnabled = true, knownEventIds = new Set();

function supabaseUrl() { return getKey('supabase_url'); }
function supabaseAnon() { return getKey('supabase_anon'); }

function severityFromCount(count) {
  if (count >= 20) return { level: 'red', color: '#ff3b3b' };
  if (count >= 8) return { level: 'orange', color: '#fb923c' };
  return { level: 'yellow', color: '#facc15' };
}

function pulsingRadius(baseRadius, periodMs = 2000) {
  return new Cesium.CallbackProperty(() => {
    const phase = (performance.now() % periodMs) / periodMs;
    const wave = 0.5 - 0.5 * Math.cos(phase * 2 * Math.PI);
    return baseRadius * (1 + wave * 0.3);
  }, false);
}

function buildDescription(feature) {
  const props = feature.properties;
  const count = props.count || 1;
  return `<div style="font-family:'JetBrains Mono',monospace;font-size:13px;line-height:1.6;">
    <div style="color:#ff9d3b;font-size:15px;margin-bottom:6px;">Conflict Activity</div>
    <div>Location: ${props.name || 'Unknown'}</div><div>Article mentions: ${count}</div>
    <div style="margin-top:8px;"><a href="${props.url || '#'}" target="_blank" rel="noopener" style="color:#3ecfff;">View source →</a></div>
  </div>`;
}

let cachedParticleTexture = null;
function generateParticleTexture() {
  if (cachedParticleTexture) return cachedParticleTexture;
  const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(16,16,0,16,16,16);
  g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(0.4,'rgba(255,157,59,0.8)'); g.addColorStop(1,'rgba(255,59,59,0)');
  ctx.fillStyle = g; ctx.fillRect(0,0,32,32);
  cachedParticleTexture = canvas; return canvas;
}

function spawnExplosionBurst(lon, lat) {
  const position = Cesium.Cartesian3.fromDegrees(lon, lat, 5000);
  const ps = viewer.scene.primitives.add(new Cesium.ParticleSystem({ image: generateParticleTexture(), startColor: Cesium.Color.fromCssColorString('#ff9d3b').withAlpha(0.9), endColor: Cesium.Color.fromCssColorString('#ff3b3b').withAlpha(0.0), startScale: 1.0, endScale: 4.0, minimumParticleLife: 0.6, maximumParticleLife: 1.2, minimumSpeed: 8000, maximumSpeed: 20000, imageSize: new Cesium.Cartesian2(24,24), emissionRate: 0, bursts: [new Cesium.ParticleBurst({ time: 0.0, minimum: 20, maximum: 35 })], lifetime: 1.3, emitter: new Cesium.SphereEmitter(1.0), modelMatrix: Cesium.Transforms.eastNorthUpToFixedFrame(position), emitterModelMatrix: Cesium.Matrix4.IDENTITY }));
  setTimeout(() => { if (viewer.scene.primitives.contains(ps)) viewer.scene.primitives.remove(ps); }, 1500);
}

function upsertConflictEntity(feature, isNew) {
  const id = feature.properties.name + '-' + (feature.geometry.coordinates || []).join(',');
  const [lon, lat] = feature.geometry.coordinates;
  if (lon == null || lat == null) return;
  const count = feature.properties.count || 1;
  const { color: colorHex } = severityFromCount(count);
  const color = Cesium.Color.fromCssColorString(colorHex);
  const baseRadius = Math.min(300000, Math.max(30000, count * 8000));
  let entity = conflictEntities.get(id);
  if (!entity) {
    entity = viewer.entities.add({
      id: `conflict-${id}`, position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
      ellipse: {
        semiMinorAxis: pulsingRadius(baseRadius),
        semiMajorAxis: pulsingRadius(baseRadius),
        material: color.withAlpha(0.35), outline: true, outlineColor: color, height: 0
      },
      description: buildDescription(feature),
    });
    conflictEntities.set(id, entity);
    if (isNew) { spawnExplosionBurst(lon, lat); logConflictEvent(feature, lon, lat, count); }
  } else { entity.description = buildDescription(feature); }
}

async function logConflictEvent(feature, lon, lat, count) {
  const url = supabaseUrl(); const anon = supabaseAnon();
  if (!url || !anon) return;
  try {
    await fetch(`${url}/functions/v1/log-conflict-event`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anon}` }, body: JSON.stringify({ event_type: 'conflict_event', source: 'gdelt', lat, lon, occurred_at: new Date().toISOString(), severity: severityFromCount(count).level === 'red' ? 5 : severityFromCount(count).level === 'orange' ? 3 : 1, metadata: { location_name: feature.properties.name, article_count: count } }) });
  } catch (err) { console.error('Failed to log conflict event:', err); }
}

async function fetchWithRetry(url, attempt = 1) {
  try { const res = await fetch(url); if (!res.ok) throw new Error(`GDELT ${res.status}`); return await res.json(); }
  catch (err) { if (attempt < MAX_RETRIES) { await new Promise((r) => setTimeout(r, attempt * 2000)); return fetchWithRetry(url, attempt + 1); } throw err; }
}

async function pollConflicts() {
  if (!layerEnabled) return;
  try {
    const geojson = await fetchWithRetry(GDELT_GEO_URL);
    const features = geojson.features || [];
    const currentIds = new Set();
    for (const feature of features) {
      const id = feature.properties.name + '-' + (feature.geometry.coordinates || []).join(',');
      currentIds.add(id);
      upsertConflictEntity(feature, !knownEventIds.has(id));
    }
    for (const [id, entity] of conflictEntities.entries()) { if (!currentIds.has(id)) { viewer.entities.remove(entity); conflictEntities.delete(id); } }
    knownEventIds = currentIds;
  } catch (err) { console.error('GDELT poll failed:', err.message); }
}

function startConflictLayer() { layerEnabled = true; clearInterval(pollTimer); pollConflicts(); pollTimer = setInterval(pollConflicts, POLL_INTERVAL_MS); }
function stopConflictLayer() { layerEnabled = false; clearInterval(pollTimer); for (const [, entity] of conflictEntities.entries()) viewer.entities.remove(entity); conflictEntities.clear(); }

document.addEventListener('ares:layer-toggle', (e) => { if (e.detail.layer === 'conflicts') e.detail.active ? startConflictLayer() : stopConflictLayer(); });
export { startConflictLayer, stopConflictLayer };
```[cite: 5]

---

### 11. Specific Code Patches

#### Patch for `ares-tools.js`
```javascript
// At top of file, add import:
import { registerCommand } from './command-palette.js';
import { getAllTrackedEntities } from './entity-registry.js';

// Replace the addTool function definition:
function addTool(section, label, title, fn) {
  const b = document.createElement('button');
  b.className = 'tool-btn'; b.textContent = label; b.title = title;
  b.onclick = () => fn(b);
  sectionBodies[section].appendChild(b);
  registerCommand(section, label, title, () => fn(b));
  return b;
}

// Replace the Find Flight/Vessel tool block:
addTool('nav', '🔍 Find Flight/Vessel', 'Search already-loaded flights/vessels by callsign, name, or MMSI', () => {
  const q = prompt('Callsign, vessel name, or partial ID:'); if (!q) return;
  const ql = q.trim().toLowerCase();
  const candidates = [...getAllTrackedEntities('flight-'), ...getAllTrackedEntities('vessel-')];
  const match = candidates.find(e => {
    if (e.id.toLowerCase().includes(ql)) return true;
    const d = e.description?.getValue ? e.description.getValue(Cesium.JulianDate.now()) : e.description;
    return typeof d === 'string' && d.toLowerCase().includes(ql);
  });
  if (!match) { toast(`No loaded match for "${q}"`); return; }
  viewer.selectedEntity = match;
  viewer.flyTo(match, { duration: 2 }).catch(() => {});
});
```[cite: 5]

#### Patch for `ui.js`
```javascript
// Add import at the top:
import { getAllTrackedEntities } from './entity-registry.js';

// Replace updateStats function:
function updateStats() {
  const flights = getAllTrackedEntities('flight-').length;
  const vessels = getAllTrackedEntities('vessel-').length;
  const quakes = getAllTrackedEntities('quake-').length;
  const conflicts = getAllTrackedEntities('conflict-').length;
}

// Replace runSearch loop logic:
for (const entity of [...getAllTrackedEntities('flight-'), ...getAllTrackedEntities('vessel-')]) {
  if (!entity.description) continue;
  const isFlight = entity.id.startsWith('flight-');
  const desc = entity.description.getValue ? entity.description.getValue(Cesium.JulianDate.now()) : entity.description;
  const text = desc?.replace(/<[^>]*>/g, ' ') || '';
  if (!text.toLowerCase().includes(query.toLowerCase())) continue;
  items.push({
    icon: isFlight ? '✈' : '🚢',
    title: entity.id.replace(isFlight ? 'flight-' : 'vessel-', ''),
    sub: isFlight ? 'Active flight' : 'Tracked vessel',
    badge: 'LIVE', action: () => { viewer.selectedEntity = entity; toggleSearch(); }
  });
}
```[cite: 5]

#### Patch for `geofence.js`
```javascript
// Add import at top:
import { getAllTrackedEntities } from './entity-registry.js';

// Replace scanGeofences function:
function scanGeofences() {
  if (!geofences.length) { clearInterval(monitorTimer); monitorTimer = null; return; }
  const now = Cesium.JulianDate.now();
  const tracked = [...getAllTrackedEntities('flight-'), ...getAllTrackedEntities('vessel-'), ...getAllTrackedEntities('quake-')];
  for (const gf of geofences) {
    const insideNow = new Set();
    for (const e of tracked) {
      const pos = e.position?.getValue?.(now);
      if (!pos) continue;
      const c = Cesium.Cartographic.fromCartesian(pos);
      const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
      if (pointInPolygon(lat, lon, gf.points)) insideNow.add(e.id);
    }
    for (const id of insideNow) if (!gf.inside.has(id)) onBreach(gf, id, 'entered');
    for (const id of gf.inside) if (!insideNow.has(id)) onBreach(gf, id, 'exited');
    gf.inside = insideNow;
  }
}
```[cite: 5]