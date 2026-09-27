import { viewer } from './globe.js';
import { getKey } from './ares-config.js';

const AISSTREAM_WS_URL = 'wss://stream.aisstream.io/v0/stream';
const RENDER_FLUSH_INTERVAL_MS = 1000;
const DARK_VESSEL_THRESHOLD_MS = 2 * 60 * 60 * 1000;
const SILENCE_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const WORKER_URL = 'https://ares-worker.your-subdomain.workers.dev';

const vesselStates = new Map();
const messageBuffer = [];
let ws = null, reconnectDelay = 1000, layerEnabled = true, flushTimer = null, sweepTimer = null;

function connect() {
  const apiKey = getKey('aisstream');
  if (!apiKey) { console.warn('AISStream key not set — open ⚙ settings'); return; }
  ws = new WebSocket(AISSTREAM_WS_URL);
  ws.onopen = () => {
    reconnectDelay = 1000;
    ws.send(JSON.stringify({ APIKey: apiKey, BoundingBoxes: [[[-90,-180],[90,180]]], FilterMessageTypes: ['PositionReport','ShipStaticData'] }));
  };
  ws.onmessage = (event) => { try { messageBuffer.push(JSON.parse(event.data)); } catch {} };
  ws.onclose = () => { setTimeout(connect, reconnectDelay); reconnectDelay = Math.min(reconnectDelay * 2, 30000); };
}

function buildDescription(vessel) {
  return `<div style="font-family:'JetBrains Mono',monospace;font-size:13px;line-height:1.6;">
    <div style="color:#3ecfff;font-size:15px;margin-bottom:6px;">${vessel.name || 'UNNAMED VESSEL'}</div>
    <div>MMSI: ${vessel.mmsi}</div>
    <div>Heading: ${vessel.heading != null ? Math.round(vessel.heading) + '°' : '—'}</div>
    <div>Speed: ${vessel.speed != null ? vessel.speed.toFixed(1) + ' kn' : '—'}</div>
    <div>Last seen: ${new Date(vessel.lastSeen).toLocaleTimeString()}</div>
    <div>${vessel.darkFlagged ? '<span style="color:#ff3b3b">⚠ AIS-SILENT — DARK</span>' : 'Status: Transmitting'}</div>
  </div>`;
}

function upsertVesselEntity(mmsi, data) {
  const existing = vesselStates.get(mmsi) || {};
  const merged = { mmsi, name: data.name ?? existing.name ?? null, lat: data.lat ?? existing.lat, lon: data.lon ?? existing.lon, heading: data.heading ?? existing.heading, speed: data.speed ?? existing.speed, lastSeen: Date.now(), darkFlagged: false, entity: existing.entity };
  if (merged.lat == null || merged.lon == null) { vesselStates.set(mmsi, merged); return; }
  const position = Cesium.Cartesian3.fromDegrees(merged.lon, merged.lat, 0);
  if (!merged.entity) {
    merged.entity = viewer.entities.add({ id: `vessel-${mmsi}`, position, point: { pixelSize: 6, color: Cesium.Color.fromCssColorString('#3ecfff'), outlineColor: Cesium.Color.WHITE.withAlpha(0.5), outlineWidth: 1 }, description: buildDescription(merged) });
  } else { merged.entity.position = position; merged.entity.description = buildDescription(merged); }
  vesselStates.set(mmsi, merged);
}

function flushBuffer() {
  if (!layerEnabled || messageBuffer.length === 0) return;
  const toProcess = messageBuffer.splice(0, messageBuffer.length);
  for (const msg of toProcess) {
    const mmsi = msg.MetaData?.MMSI?.toString();
    if (!mmsi) continue;
    if (msg.MessageType === 'PositionReport') {
      const r = msg.Message.PositionReport;
      upsertVesselEntity(mmsi, { lat: r.Latitude, lon: r.Longitude, heading: r.TrueHeading !== 511 ? r.TrueHeading : null, speed: r.Sog });
    } else if (msg.MessageType === 'ShipStaticData') {
      upsertVesselEntity(mmsi, { name: msg.Message.ShipStaticData.ShipName?.trim() });
    }
  }
}

function sweepForDarkVessels() {
  const now = Date.now();
  for (const [, vessel] of vesselStates.entries()) {
    if (!vessel.entity) continue;
    const silentFor = now - vessel.lastSeen;
    if (silentFor > DARK_VESSEL_THRESHOLD_MS && !vessel.darkFlagged) {
      vessel.darkFlagged = true;
      vessel.entity.point.color = Cesium.Color.fromCssColorString('#ff3b3b');
      vessel.entity.point.pixelSize = 8;
      vessel.entity.description = buildDescription(vessel);
      fetch(`${WORKER_URL}/api/dark-vessel-event`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mmsi: vessel.mmsi, name: vessel.name, last_lat: vessel.lat, last_lon: vessel.lon, gap_start: new Date(vessel.lastSeen).toISOString(), gap_duration_ms: silentFor }) }).catch(console.error);
    }
  }
}

function startShipLayer() { layerEnabled = true; if (!ws || ws.readyState === WebSocket.CLOSED) connect(); flushTimer = setInterval(flushBuffer, RENDER_FLUSH_INTERVAL_MS); sweepTimer = setInterval(sweepForDarkVessels, SILENCE_SWEEP_INTERVAL_MS); }
function stopShipLayer() { layerEnabled = false; clearInterval(flushTimer); clearInterval(sweepTimer); if (ws) ws.close(); for (const v of vesselStates.values()) { if (v.entity) viewer.entities.remove(v.entity); } vesselStates.clear(); messageBuffer.length = 0; }

document.addEventListener('ares:layer-toggle', (e) => { if (e.detail.layer === 'ships') e.detail.active ? startShipLayer() : stopShipLayer(); });
document.addEventListener('ares:settings-updated', () => { if (layerEnabled && (!ws || ws.readyState === WebSocket.CLOSED)) connect(); });

export { startShipLayer, stopShipLayer };