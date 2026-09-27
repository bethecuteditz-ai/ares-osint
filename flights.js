import { viewer } from './globe.js';

const FLIGHTS_URL = 'https://api.adsb.lol/v2/flights';
const MIL_URL     = 'https://api.adsb.lol/v2/mil';
const POLL_MS     = 6000;
const TRAIL_MAX   = 60;
const EMERGENCY   = new Set(['7500','7600','7700']);

const flights   = new Map();   // icao → { entity, trail[], lastPos[], data }
let milIcaos    = new Set();
let enabled     = true;
let milOnly     = false;
let pollTimer   = null;
let pollCount   = 0;

// ── Airplane icon canvas (crisp, rotates with heading) ──────────────────────
const iconCache = new Map();

function makeAircraftIcon(opts = {}) {
  const {
    color    = '#4facde',
    size     = 32,
    glow     = false,
    pulse    = false,
    category = 'commercial',
  } = opts;

  const key = `${color}_${size}_${category}_${glow}`;
  if (iconCache.has(key)) return iconCache.get(key);

  const c   = document.createElement('canvas');
  c.width   = size;
  c.height  = size;
  const ctx = c.getContext('2d');
  const cx  = size / 2;
  const cy  = size / 2;
  const s   = size / 32; // scale factor

  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur  = 10 * s;
  }

  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle   = color;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth   = 0.8 * s;

  if (category === 'helicopter') {
    // Helicopter shape
    ctx.beginPath();
    ctx.ellipse(0, 1 * s, 5 * s, 3 * s, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-9 * s, 0); ctx.lineTo(9 * s, 0);
    ctx.lineWidth = 1.5 * s;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4 * s, 3 * s); ctx.lineTo(9 * s, 5 * s);
    ctx.lineWidth = 1 * s;
    ctx.stroke();
  } else {
    // Commercial / military airplane
    // Body
    ctx.beginPath();
    ctx.moveTo(0, -12 * s);
    ctx.bezierCurveTo(2 * s, -8 * s, 2.5 * s, -2 * s, 2.5 * s, 2 * s);
    ctx.lineTo(2.5 * s, 5 * s);
    ctx.bezierCurveTo(2 * s, 6 * s, -2 * s, 6 * s, -2.5 * s, 5 * s);
    ctx.lineTo(-2.5 * s, 2 * s);
    ctx.bezierCurveTo(-2.5 * s, -2 * s, -2 * s, -8 * s, 0, -12 * s);
    ctx.fill(); ctx.stroke();

    // Wings
    ctx.beginPath();
    ctx.moveTo(-2 * s, -2 * s);
    ctx.lineTo(-12 * s, 4 * s);
    ctx.lineTo(-10 * s, 5 * s);
    ctx.lineTo(-2 * s, 2 * s);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(2 * s, -2 * s);
    ctx.lineTo(12 * s, 4 * s);
    ctx.lineTo(10 * s, 5 * s);
    ctx.lineTo(2 * s, 2 * s);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Tail fins
    ctx.beginPath();
    ctx.moveTo(-1.5 * s, 4 * s);
    ctx.lineTo(-5 * s, 9 * s);
    ctx.lineTo(-3 * s, 9 * s);
    ctx.lineTo(-1.5 * s, 6 * s);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(1.5 * s, 4 * s);
    ctx.lineTo(5 * s, 9 * s);
    ctx.lineTo(3 * s, 9 * s);
    ctx.lineTo(1.5 * s, 6 * s);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Cockpit window glint
    ctx.beginPath();
    ctx.ellipse(0, -10 * s, 0.8 * s, 1.2 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
  }

  ctx.restore();

  // Emergency red flash ring
  if (pulse) {
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff3b3b';
    ctx.lineWidth   = 2;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
  }

  const url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}

// ── Category detection ───────────────────────────────────────────────────────
function detectCategory(f) {
  const hex  = (f.hex || '').toUpperCase();
  const type = (f.t || '').toLowerCase();
  const cs   = (f.flight || '').toLowerCase();

  if (milIcaos.has(hex))                           return 'military';
  if (EMERGENCY.has(f.squawk))                      return 'emergency';
  if (['h1','h2','h3','gyro'].some(t => type.includes(t))) return 'helicopter';
  if (type.startsWith('b7') || type.startsWith('a3')) return 'wide';
  return 'commercial';
}

function getColor(cat) {
  return {
    military:    '#ffb454',
    emergency:   '#ff3b3b',
    helicopter:  '#a78bfa',
    wide:        '#60a5fa',
    commercial:  '#4facde',
  }[cat] || '#4facde';
}

// ── Build popup HTML ─────────────────────────────────────────────────────────
function buildPopup(f, cat) {
  const color  = getColor(cat);
  const emInfo = { '7500':'HIJACK ⚠','7600':'COMMS LOSS ⚠','7700':'GENERAL EMERGENCY ⚠' };
  const altFt  = f.alt_baro != null ? `${Math.round(f.alt_baro).toLocaleString()} ft` : '—';
  const altM   = f.alt_baro != null ? `${Math.round(f.alt_baro * 0.3048)} m`          : '—';
  const spd    = f.gs       != null ? `${Math.round(f.gs)} kts`                       : '—';
  const vr     = f.baro_rate != null
    ? `${f.baro_rate > 0 ? '▲' : '▼'} ${Math.abs(f.baro_rate).toFixed(0)} ft/min`    : '—';

  return `
    <div style="font-family:'JetBrains Mono',monospace;font-size:12px;line-height:1.7;min-width:240px;">
      <div style="color:${color};font-size:15px;font-weight:600;margin-bottom:8px;display:flex;align-items:center;gap:8px;">
        <span>✈ ${f.flight?.trim() || f.hex?.toUpperCase() || 'UNKNOWN'}</span>
        ${cat === 'military'  ? '<span style="background:rgba(255,180,84,0.15);border:1px solid #ffb454;padding:1px 6px;border-radius:3px;font-size:9px;color:#ffb454;">MILITARY</span>' : ''}
        ${cat === 'emergency' ? '<span style="background:rgba(255,59,59,0.15);border:1px solid #ff3b3b;padding:1px 6px;border-radius:3px;font-size:9px;color:#ff3b3b;">EMERGENCY</span>' : ''}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
        <div><span style="color:#606070;">ICAO24</span><br>${f.hex?.toUpperCase() || '—'}</div>
        <div><span style="color:#606070;">Type</span><br>${f.t || '—'}</div>
        <div><span style="color:#606070;">Altitude</span><br>${altFt} <span style="color:#606070;">(${altM})</span></div>
        <div><span style="color:#606070;">Speed</span><br>${spd}</div>
        <div><span style="color:#606070;">Heading</span><br>${f.track != null ? Math.round(f.track) + '°' : '—'}</div>
        <div><span style="color:#606070;">V/S</span><br>${vr}</div>
        <div><span style="color:#606070;">Squawk</span><br><span style="color:${EMERGENCY.has(f.squawk)?'#ff3b3b':'inherit'}">${f.squawk || '—'} ${emInfo[f.squawk]||''}</span></div>
        <div><span style="color:#606070;">Reg.</span><br>${f.r || '—'}</div>
      </div>
      ${f.flight ? `
      <div style="margin-top:10px;display:flex;gap:6px;">
        <a href="https://flightaware.com/live/flight/${f.flight.trim()}" target="_blank"
           style="flex:1;text-align:center;background:rgba(79,172,222,0.1);border:1px solid #4facde;color:#4facde;padding:5px;border-radius:5px;text-decoration:none;font-size:10px;">
          FlightAware →
        </a>
        <a href="https://www.flightradar24.com/${f.flight.trim()}" target="_blank"
           style="flex:1;text-align:center;background:rgba(79,172,222,0.1);border:1px solid #4facde;color:#4facde;padding:5px;border-radius:5px;text-decoration:none;font-size:10px;">
          FR24 →
        </a>
      </div>` : ''}
    </div>`;
}

// ── Upsert one aircraft ──────────────────────────────────────────────────────
function upsertFlight(f) {
  const id  = f.hex;
  if (!id || f.lat == null || f.lon == null) return;

  const cat       = detectCategory(f);
  if (milOnly && cat !== 'military') return;

  const color     = getColor(cat);
  const isEmg     = cat === 'emergency';
  const altM      = (f.alt_baro || 0) * 0.3048;
  const headingRad = Cesium.Math.toRadians(-(f.track || 0));

  const pos = Cesium.Cartesian3.fromDegrees(f.lon, f.lat, Math.max(0, altM));

  let rec = flights.get(id);

  if (!rec) {
    // ── New aircraft ──
    const entity = viewer.entities.add({
      id: `flight-${id}`,
      position: pos,
      billboard: {
        image:               makeAircraftIcon({ color, size: isEmg ? 36 : 28, glow: isEmg, category: cat }),
        rotation:            headingRad,
        alignedAxis:         Cesium.Cartesian3.UNIT_Z,
        scaleByDistance:     new Cesium.NearFarScalar(5e3, 1.6, 8e6, 0.3),
        translucencyByDistance: new Cesium.NearFarScalar(3e6, 1, 8e6, 0),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        heightReference:     Cesium.HeightReference.NONE,
      },
      polyline: {
        positions:  new Cesium.CallbackProperty(() => flights.get(id)?.trail || [], false),
        width:      1.5,
        material:   new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.15, color: Cesium.Color.fromCssColorString(color).withAlpha(0.55) }),
        clampToGround: false,
      },
      description: buildPopup(f, cat),
    });

    rec = { entity, trail: [pos], data: f };
    flights.set(id, rec);
  } else {
    // ── Update existing ──
    rec.entity.position  = pos;
    rec.entity.description = buildPopup(f, cat);

    // Rotate icon to match heading
    rec.entity.billboard.rotation = headingRad;

    // If category changed (e.g. emergency squawk appeared mid-flight)
    const newIcon = makeAircraftIcon({ color, size: isEmg ? 36 : 28, glow: isEmg, category: cat });
    rec.entity.billboard.image = newIcon;

    // Trail
    rec.trail.push(pos);
    if (rec.trail.length > TRAIL_MAX) rec.trail.shift();

    rec.data = f;
  }

  // Emergency pulse — add a pulsing circle entity
  if (isEmg && !rec.pulseEntity) {
    rec.pulseEntity = viewer.entities.add({
      id:       `flight-pulse-${id}`,
      position: pos,
      ellipse: {
        semiMajorAxis: new Cesium.CallbackProperty(() => {
          if (!rec._ps) rec._ps = 0;
          rec._ps = (rec._ps + 3000) % 80000;
          return rec._ps;
        }, false),
        semiMinorAxis: new Cesium.CallbackProperty(() => rec._ps || 0, false),
        material: Cesium.Color.fromCssColorString('#ff3b3b').withAlpha(0.25),
        height: Math.max(0, altM),
      },
    });
  }
  if (rec.pulseEntity) rec.pulseEntity.position = pos;
}

// ── Remove stale ─────────────────────────────────────────────────────────────
function removeStale(activeIds) {
  for (const [id, rec] of flights) {
    if (!activeIds.has(id)) {
      viewer.entities.remove(rec.entity);
      if (rec.pulseEntity) viewer.entities.remove(rec.pulseEntity);
      flights.delete(id);
    }
  }
}

// ── Poll ──────────────────────────────────────────────────────────────────────
async function poll() {
  if (!enabled) return;
  try {
    // Fetch flights + military list in parallel
    const [allRes, milRes] = await Promise.allSettled([fetch(FLIGHTS_URL), fetch(MIL_URL)]);

    if (milRes.status === 'fulfilled' && milRes.value.ok) {
      const md = await milRes.value.json();
      milIcaos = new Set((md.ac || []).map(a => (a.hex || '').toUpperCase()));
    }

    if (allRes.status !== 'fulfilled' || !allRes.value.ok) return;
    const d  = await allRes.value.json();
    const ac = d.ac || [];

    const activeIds = new Set(ac.map(f => f.hex).filter(Boolean));
    ac.forEach(upsertFlight);
    removeStale(activeIds);

    pollCount++;

    // Update live stats
    const el = document.getElementById('pill-flights');
    if (el) el.textContent = activeIds.size.toLocaleString();
    const el2 = document.getElementById('lc-flights');
    if (el2) el2.textContent = activeIds.size.toLocaleString();
    const el3 = document.getElementById('s-flights');
    if (el3) el3.textContent = activeIds.size.toLocaleString();

    // Dispatch update event so AI assistant can see current state
    document.dispatchEvent(new CustomEvent('ares:flights-updated', {
      detail: { count: activeIds.size, emergency: ac.filter(f => EMERGENCY.has(f.squawk)) }
    }));

    // Alert on emergencies
    const emg = ac.filter(f => EMERGENCY.has(f.squawk));
    emg.forEach(f => {
      const key = `emg-${f.hex}-${f.squawk}`;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        const msgs = { '7500':'HIJACK SQUAWK', '7600':'COMMS LOSS', '7700':'EMERGENCY' };
        if (window.pushAlert) window.pushAlert(`✈ ${msgs[f.squawk]}: ${f.flight?.trim() || f.hex} squawking ${f.squawk}`, true);
        document.dispatchEvent(new CustomEvent('ares:emergency', { detail: f }));
      }
    });

  } catch (err) { console.warn('Flight poll:', err.message); }
}

// ── Entity click → AI context ────────────────────────────────────────────────
viewer.selectedEntityChanged.addEventListener(entity => {
  if (!entity?.id?.startsWith('flight-')) return;
  const id  = entity.id.replace('flight-', '');
  const rec = flights.get(id);
  if (!rec) return;
  const f   = rec.data;
  const cat = detectCategory(f);
  document.dispatchEvent(new CustomEvent('ares:entity-selected', {
    detail: {
      type: 'flight',
      description: `Aircraft ${f.flight?.trim() || f.hex} — Type: ${f.t || 'unknown'}, Altitude: ${f.alt_baro ? Math.round(f.alt_baro).toLocaleString() : '—'} ft, Speed: ${f.gs ? Math.round(f.gs) : '—'} kts, Heading: ${f.track ? Math.round(f.track) : '—'}°, Squawk: ${f.squawk || '—'}, Category: ${cat}`,
      data: f,
    }
  }));
});

// ── Start / stop ──────────────────────────────────────────────────────────────
function startFlightLayer() {
  enabled = true;
  poll();
  pollTimer = setInterval(poll, POLL_MS);
}

function stopFlightLayer() {
  enabled = false;
  clearInterval(pollTimer);
  for (const rec of flights.values()) {
    viewer.entities.remove(rec.entity);
    if (rec.pulseEntity) viewer.entities.remove(rec.pulseEntity);
  }
  flights.clear();
}

document.addEventListener('ares:layer-toggle', e => {
  if (e.detail.layer === 'flights')  e.detail.active ? startFlightLayer()  : stopFlightLayer();
  if (e.detail.layer === 'military') { milOnly = e.detail.active; }
});

// Start on load
startFlightLayer();

// Expose for external access (AI assistant)
window._ares_flights = flights;
export { startFlightLayer, stopFlightLayer, flights };