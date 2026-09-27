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
    entity = viewer.entities.add({ id: `conflict-${id}`, position: Cesium.Cartesian3.fromDegrees(lon, lat, 0), ellipse: { semiMinorAxis: new Cesium.CallbackProperty(() => entity._currentRadius, false), semiMajorAxis: new Cesium.CallbackProperty(() => entity._currentRadius, false), material: color.withAlpha(0.35), outline: true, outlineColor: color, height: 0 }, description: buildDescription(feature) });
    entity._currentRadius = baseRadius; entity._baseRadius = baseRadius; entity._growing = true;
    entity._pulseHandle = setInterval(() => { entity._currentRadius += entity._growing ? entity._baseRadius * 0.02 : -entity._baseRadius * 0.02; if (entity._currentRadius >= entity._baseRadius * 1.3) entity._growing = false; if (entity._currentRadius <= entity._baseRadius) entity._growing = true; }, 60);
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
    for (const [id, entity] of conflictEntities.entries()) { if (!currentIds.has(id)) { if (entity._pulseHandle) clearInterval(entity._pulseHandle); viewer.entities.remove(entity); conflictEntities.delete(id); } }
    knownEventIds = currentIds;
  } catch (err) { console.error('GDELT poll failed:', err.message); }
}

function startConflictLayer() { layerEnabled = true; pollConflicts(); pollTimer = setInterval(pollConflicts, POLL_INTERVAL_MS); }
function stopConflictLayer() { layerEnabled = false; clearInterval(pollTimer); for (const [, entity] of conflictEntities.entries()) { if (entity._pulseHandle) clearInterval(entity._pulseHandle); viewer.entities.remove(entity); } conflictEntities.clear(); }

document.addEventListener('ares:layer-toggle', (e) => { if (e.detail.layer === 'conflicts') e.detail.active ? startConflictLayer() : stopConflictLayer(); });
startConflictLayer();
export { startConflictLayer, stopConflictLayer };