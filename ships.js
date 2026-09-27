import { viewer } from './globe.js';

// Free, no-key AIS feed. NOTE: covers Finland / Baltic waters only.
const DT_LOC = 'https://meri.digitraffic.fi/api/ais/v1/locations';
const DT_VESSELS = 'https://meri.digitraffic.fi/api/ais/v1/vessels';
const AIS_KEY = 'ares_ais_key'; // optional aisstream.io key → global coverage
const POLL_MS = 60000;
const DARK_THRESHOLD_MS = 2 * 60 * 60 * 1000;
const STALE_MS = 6 * 60 * 60 * 1000;
const MAX_VESSELS = 4000;

const vesselStates = new Map();
const vesselMeta = new Map();
let pollTimer = null, layerEnabled = true, ws = null, metaLoaded = false;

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
    v.entity = viewer.entities.add({
      id: `vessel-${mmsi}`,
      position: pos,
      point: {
        pixelSize: 6, color: Cesium.Color.WHITE, outlineColor: Cesium.Color.WHITE.withAlpha(0.4), outlineWidth: 1,
        scaleByDistance: new Cesium.NearFarScalar(1e3, 2.5, 1e7, 0.5),
      },
      description: new Cesium.CallbackProperty(() => buildDesc(v), false), // built only when viewed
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
    if (silent > STALE_MS) { viewer.entities.remove(v.entity); vesselStates.delete(mmsi); continue; }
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

// Optional global feed: run  localStorage.setItem('ares_ais_key','YOUR_KEY')  then reload. Untested from browsers.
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
  clearInterval(pollTimer);
  pollShips();
  pollTimer = setInterval(pollShips, POLL_MS);
  connectAis();
}
function stopShipLayer() {
  layerEnabled = false;
  clearInterval(pollTimer);
  ws?.close(); ws = null;
  for (const v of vesselStates.values()) if (v.entity) viewer.entities.remove(v.entity);
  vesselStates.clear();
}

document.addEventListener('ares:layer-toggle', e => {
  if (e.detail.layer === 'ships') e.detail.active ? startShipLayer() : stopShipLayer();
});

startShipLayer();
export { startShipLayer, stopShipLayer };