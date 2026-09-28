import { viewer } from './globe.js';
import { addTool, registerSection } from './ares-tools.js';
import { sanitizeLabel, sanitizePolygon } from './sanitize.js';

// Ray-casting point-in-polygon on plain lat/lon degrees. Accurate for typical
// regional zones. Known limitation: not correct for polygons crossing the
// antimeridian (±180°) or wrapping a pole — fine for city/country/region-sized zones.
function pointInPolygon(lat, lon, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lon, yi = poly[i].lat;
    const xj = poly[j].lon, yj = poly[j].lat;
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function toastGF(msg, ms = 4000) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:46px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:75vw;white-space:pre-line;text-align:center';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

const GF_KEY = 'ares_geofences';
const geofences = [];
let monitorTimer = null;

function ensureMonitor() { if (!monitorTimer) monitorTimer = setInterval(scanGeofences, 5000); }

// Only runs while at least one geofence exists; self-stops when the last one is deleted.
function scanGeofences() {
  if (!geofences.length) { clearInterval(monitorTimer); monitorTimer = null; return; }
  const now = Cesium.JulianDate.now();
  const prefixes = ['flight-', 'vessel-', 'quake-'];
  for (const gf of geofences) {
    const insideNow = new Set();
    for (const e of viewer.entities.values) {
      const id = e.id;
      if (typeof id !== 'string' || !prefixes.some(p => id.startsWith(p))) continue;
      const pos = e.position?.getValue?.(now);
      if (!pos) continue;
      const c = Cesium.Cartographic.fromCartesian(pos);
      const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
      if (pointInPolygon(lat, lon, gf.points)) insideNow.add(id);
    }
    for (const id of insideNow) if (!gf.inside.has(id)) onBreach(gf, id, 'entered');
    for (const id of gf.inside) if (!insideNow.has(id)) onBreach(gf, id, 'exited');
    gf.inside = insideNow;
  }
}

function onBreach(gf, id, direction) {
  const label = id.replace(/^(flight|vessel|quake)-/, '');
  const isEnter = direction === 'entered';
  document.dispatchEvent(new CustomEvent('ares:alert', {
    detail: { text: `🚧 Geofence "${gf.name}": ${label} ${direction}`, emergency: isEnter }
  }));
  flashGeofence(gf, isEnter ? '#ff3b3b' : '#facc15');
}

// One-shot color flash with a timeout revert — no continuous per-frame animation cost.
function flashGeofence(gf, hex) {
  const flash = Cesium.Color.fromCssColorString(hex).withAlpha(0.5);
  gf.entity.polygon.material = new Cesium.ColorMaterialProperty(flash);
  gf.entity.polygon.outlineColor = flash.withAlpha(1);
  clearTimeout(gf._flashTimer);
  gf._flashTimer = setTimeout(() => {
    gf.entity.polygon.material = new Cesium.ColorMaterialProperty(gf.baseColor.withAlpha(0.15));
    gf.entity.polygon.outlineColor = gf.baseColor;
  }, 4000);
}

function createGeofenceEntity(gf) {
  const positions = gf.points.map(p => Cesium.Cartesian3.fromDegrees(p.lon, p.lat));
  gf.baseColor = Cesium.Color.fromCssColorString('#4facde');
  gf.entity = viewer.entities.add({
    id: 'geofence-' + gf.id,
    name: gf.name, // already sanitized before this is ever called
    polygon: { hierarchy: positions, material: gf.baseColor.withAlpha(0.15), outline: true, outlineColor: gf.baseColor, height: 0 },
    description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
      <div style="color:#4facde;font-size:14px;margin-bottom:6px;">🚧 Geofence: ${gf.name}</div>
      <div>Vertices: ${gf.points.length}</div>
    </div>`,
  });
}

function persist() {
  try { localStorage.setItem(GF_KEY, JSON.stringify(geofences.map(g => ({ id: g.id, name: g.name, points: g.points })))); } catch {}
}
function restore() {
  let saved = []; try { saved = JSON.parse(localStorage.getItem(GF_KEY)) || []; } catch {}
  for (const s of saved) {
    // Defensively re-validates anything pulled back out of localStorage — it could have
    // been hand-edited via devtools, corrupted, or (if ever synced) tampered with elsewhere.
    const points = sanitizePolygon(s.points);
    if (!points) { console.warn('Dropped a malformed saved geofence'); continue; }
    const gf = { id: s.id, name: sanitizeLabel(s.name, 60) || 'Unnamed zone', points, inside: new Set() };
    createGeofenceEntity(gf);
    geofences.push(gf);
  }
  if (geofences.length) ensureMonitor();
}
function idle(fn) { 'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 300); }
idle(restore); // cheap (just re-drawing entities the user already created), but kept off the critical path anyway

function deleteGeofence(id) {
  const idx = geofences.findIndex(g => g.id === id);
  if (idx === -1) return;
  viewer.entities.remove(geofences[idx].entity);
  clearTimeout(geofences[idx]._flashTimer);
  geofences.splice(idx, 1);
  persist();
  if (!geofences.length && monitorTimer) { clearInterval(monitorTimer); monitorTimer = null; }
}

// ═══ Drawing flow: left-click = add vertex, right-click = finish, Esc = cancel ═══
let drawMode = false, drawPts = [], previewEnt = null, ptEnts = [];
const drawHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

drawHandler.setInputAction(click => {
  if (!drawMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  drawPts.push({ lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) });
  ptEnts.push(viewer.entities.add({
    id: 'geofence-draft-pt-' + Date.now() + Math.random(),
    position: cart,
    point: { pixelSize: 8, color: Cesium.Color.CYAN, disableDepthTestDistance: Number.POSITIVE_INFINITY },
  }));
  updatePreview();
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

drawHandler.setInputAction(() => { if (drawMode) finishDrawing(); }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);

function updatePreview() {
  if (previewEnt) viewer.entities.remove(previewEnt);
  if (drawPts.length < 2) return;
  const positions = [...drawPts, drawPts[0]].map(p => Cesium.Cartesian3.fromDegrees(p.lon, p.lat));
  previewEnt = viewer.entities.add({ id: 'geofence-draft-line', polyline: { positions, width: 2, material: Cesium.Color.CYAN.withAlpha(0.7) } });
}

function cancelDrawing() {  window._aresDrawing = false;
  drawMode = false;
  ptEnts.forEach(e => viewer.entities.remove(e)); ptEnts = [];
  if (previewEnt) viewer.entities.remove(previewEnt); previewEnt = null;
  drawPts = [];
}

function finishDrawing() {
  if (drawPts.length < 3) { toastGF('Need at least 3 points — keep clicking, then right-click to finish'); return; }
  const name = prompt('Name this geofence:', `Zone ${geofences.length + 1}`);
  if (!name) { cancelDrawing(); return; }
  // Escaped/length-capped before it ever touches localStorage, entity descriptions, or the manage-list UI.
  const gf = { id: Date.now().toString(36), name: sanitizeLabel(name, 60) || 'Unnamed zone', points: drawPts.slice(), inside: new Set() };
  createGeofenceEntity(gf);
  geofences.push(gf);
  persist();
  ensureMonitor();
  cancelDrawing();
  toastGF(`🚧 "${gf.name}" created (${gf.points.length} vertices)`);
}

document.addEventListener('keydown', e => {
  if (drawMode && e.key === 'Escape') { cancelDrawing(); toastGF('Drawing cancelled'); }
});

function manageGeofences() {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:940;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center';
  const rows = geofences.length
    ? geofences.map(gf => `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid #222">
        <span>${gf.name} (${gf.points.length} pts)</span>
        <button class="tool-btn gf-del" data-id="${gf.id}" style="width:auto;padding:4px 10px">Delete</button>
      </div>`).join('')
    : '<div style="color:#606070">No geofences yet — use "Draw New Geofence".</div>';
  wrap.innerHTML = `<div style="background:#0c0c10;border:1px solid #2a2a38;border-radius:10px;padding:20px;font:12px monospace;color:#ddd;min-width:320px;max-width:90vw">
    <div style="color:#4facde;margin-bottom:10px">◆ GEOFENCES</div>
    ${rows}
    <div style="text-align:right;margin-top:12px"><button class="field-btn" id="gf-close">Close</button></div>
  </div>`;
  document.body.appendChild(wrap);
  wrap.querySelectorAll('.gf-del').forEach(b => b.onclick = () => { deleteGeofence(b.dataset.id); wrap.remove(); manageGeofences(); });
  document.getElementById('gf-close').onclick = () => wrap.remove();
}

registerSection('geofence', '🚧 Geofencing');
addTool('geofence', '✏️ Draw New Geofence', 'Left-click to place vertices, right-click to finish, Esc to cancel', () => {
  cancelDrawing();
  drawMode = true;
  window._aresDrawing = true;
  toastGF('Left-click to place vertices, right-click when done (Esc cancels)');
});
addTool('geofence', '📋 Manage Geofences', 'List and delete your geofences', manageGeofences);