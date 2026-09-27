import { viewer } from './globe.js';

const USGS_FEED_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';
const POLL_INTERVAL_MS = 60000;
const RECENT_THRESHOLD_MS = 60 * 60 * 1000;
const quakeEntities = new Map();
let pollTimer = null, layerEnabled = true;

function magnitudeColor(mag) {
  if (mag < 3) return Cesium.Color.fromCssColorString('#4ade80');
  if (mag < 5) return Cesium.Color.fromCssColorString('#facc15');
  if (mag < 7) return Cesium.Color.fromCssColorString('#fb923c');
  return Cesium.Color.fromCssColorString('#ef4444');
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
  const isRecent = Date.now() - feature.properties.time < RECENT_THRESHOLD_MS;
  const baseRadius = Math.max(4, Math.pow(mag, 1.8)) * 1000;
  const color = magnitudeColor(mag);
  let entity = quakeEntities.get(id);
  if (!entity) {
    entity = viewer.entities.add({
      id: `quake-${id}`, position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
      ellipse: {
        semiMinorAxis: new Cesium.CallbackProperty(() => entity._currentRadius, false),
        semiMajorAxis: new Cesium.CallbackProperty(() => entity._currentRadius, false),
        material: color.withAlpha(0.45), outline: true, outlineColor: color, height: 0
      },
      description: buildDescription(feature),
    });
    entity._currentRadius = baseRadius; entity._baseRadius = baseRadius; entity._growing = true;
    quakeEntities.set(id, entity);
  } else { entity.description = buildDescription(feature); }
  if (isRecent && !entity._pulseHandle) {
    entity._pulseHandle = setInterval(() => {
      entity._currentRadius += entity._growing ? entity._baseRadius * 0.03 : -entity._baseRadius * 0.03;
      if (entity._currentRadius >= entity._baseRadius * 1.4) entity._growing = false;
      if (entity._currentRadius <= entity._baseRadius) entity._growing = true;
    }, 60);
  }
}

async function pollEarthquakes() {
  if (!layerEnabled) return;
  try {
    const res = await fetch(USGS_FEED_URL);
    if (!res.ok) return;
    const geojson = await res.json();
    const activeIds = new Set(geojson.features.map((f) => f.id));
    geojson.features.forEach(upsertQuakeEntity);
    for (const [id, entity] of quakeEntities.entries()) {
      if (!activeIds.has(id)) {
        if (entity._pulseHandle) clearInterval(entity._pulseHandle);
        viewer.entities.remove(entity);
        quakeEntities.delete(id);
      }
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
  for (const [, entity] of quakeEntities.entries()) {
    if (entity._pulseHandle) clearInterval(entity._pulseHandle);
    viewer.entities.remove(entity);
  }
  quakeEntities.clear();
}

document.addEventListener('ares:layer-toggle', (e) => {
  if (e.detail.layer === 'earthquakes') e.detail.active ? startEarthquakeLayer() : stopEarthquakeLayer();
});

// FIX: layer starts "on" in the sidebar, so it must auto-start (was missing)
startEarthquakeLayer();

export { startEarthquakeLayer, stopEarthquakeLayer };