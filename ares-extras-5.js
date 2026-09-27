import { viewer } from './globe.js';
import { resetShader } from './shaders.js';

function toast5(msg, ms = 3000) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:250px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:70vw';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function makeDock(style) {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;z-index:60;display:flex;flex-wrap:wrap;gap:4px;width:260px;${style}`;
  document.body.appendChild(el);
  return (label, title, fn) => {
    const b = document.createElement('button');
    b.className = 'top-btn';
    b.textContent = label; b.title = title;
    b.style.background = 'rgba(6,6,8,0.9)';
    b.onclick = () => fn(b);
    el.appendChild(b);
    return b;
  };
}
const dockTop    = makeDock('left:50%;transform:translateX(-50%);top:96px;justify-content:center');
const dockBottom = makeDock('left:50%;transform:translateX(-50%);bottom:46px;justify-content:center');
const dockLeft   = makeDock('left:230px;top:50%;transform:translateY(-50%);flex-direction:column');
const dockRight  = makeDock('right:316px;top:50%;transform:translateY(-50%);flex-direction:column');

async function reverseGeocode(lat, lon) {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=6`, { headers: { 'Accept-Language': 'en' } });
    const d = await res.json();
    return d.address?.country || d.display_name || 'Unknown location';
  } catch { return 'Lookup failed (Nominatim unreachable)'; }
}

// ═══ TOP DOCK: recovery + display ═══
dockTop('♻ Reset Render', 'Recover if a shader crash freezes the globe', () => {
  try { viewer.useDefaultRenderLoop = true; resetShader(); } catch {}
  toast5('♻ Render loop restarted, shader reset to Normal');
});
dockTop('⛶ Fullscreen', 'Toggle browser fullscreen', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
});
dockTop('📋 Copy Coords', 'Copy current camera coordinates', () => {
  const c = viewer.camera.positionCartographic;
  const txt = `${Cesium.Math.toDegrees(c.latitude).toFixed(4)}, ${Cesium.Math.toDegrees(c.longitude).toFixed(4)}`;
  navigator.clipboard?.writeText(txt).then(() => toast5(`📋 Copied: ${txt}`), () => toast5(txt));
});
let gridLayer = null;
dockTop('▦ Grid', 'Toggle a lat/lon tile grid overlay', b => {
  if (gridLayer) { viewer.imageryLayers.remove(gridLayer, true); gridLayer = null; b.classList.remove('active'); return; }
  gridLayer = viewer.imageryLayers.addImageryProvider(new Cesium.GridImageryProvider());
  b.classList.add('active');
});
dockTop('🏠 Home', 'Reset to the default whole-Earth view', () => viewer.camera.flyHome(2));

// ═══ LEFT DOCK ═══
let orbitOn = false;
viewer.scene.postRender.addEventListener(() => {
  if (orbitOn) viewer.scene.camera.rotate(Cesium.Cartesian3.UNIT_Z, -0.0004);
});
dockLeft('🎬 Cinematic Orbit', 'Slow continuous orbit around the current view', b => {
  orbitOn = !orbitOn; b.classList.toggle('active', orbitOn);
});
let geoMode = false;
const geoHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
geoHandler.setInputAction(async click => {
  if (!geoMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  toast5('Looking up location…');
  const name = await reverseGeocode(Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
  toast5(`📍 ${name}`, 5000);
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
dockLeft('📍 What\'s Here?', 'Click the globe to look up the place name (Nominatim)', b => {
  geoMode = !geoMode; b.classList.toggle('active', geoMode);
  if (geoMode) toast5('Click anywhere on the globe');
});
dockLeft('📐 Unit Convert', 'Convert a distance between km, mi and nm', () => {
  const km = parseFloat(prompt('Enter a distance in kilometers:'));
  if (isNaN(km)) return;
  alert(`${km} km = ${(km / 1.60934).toFixed(2)} mi = ${(km / 1.852).toFixed(2)} nm`);
});
dockLeft('🌅 Sun Times', 'Approximate sunrise/sunset for the current view', () => {
  const c = viewer.camera.positionCartographic;
  const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
  const now = new Date();
  const rad = Math.PI / 180;
  const dayOfYear = Math.floor((now - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86400000);
  const decl = 23.44 * rad * Math.sin(rad * (360 / 365) * (dayOfYear - 81)) / rad; // approx, degrees
  const declRad = decl * rad, latRad = lat * rad;
  const cosH = -Math.tan(latRad) * Math.tan(declRad);
  if (cosH > 1) { alert('Polar night at this latitude today (approx).'); return; }
  if (cosH < -1) { alert('Midnight sun at this latitude today (approx).'); return; }
  const hourAngle = Math.acos(cosH) / rad;
  const solarNoonUTC = 12 - lon / 15;
  const sunrise = solarNoonUTC - hourAngle / 15, sunset = solarNoonUTC + hourAngle / 15;
  const fmt = h => { h = ((h % 24) + 24) % 24; const hh = Math.floor(h), mm = Math.round((h - hh) * 60); return `${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')} UTC`; };
  alert(`Approximate for today at this location:\nSunrise: ${fmt(sunrise)}\nSunset: ${fmt(sunset)}`);
});
dockLeft('🛰 Locate ISS', 'Fly to the ISS using the already-tracked real orbital data', () => {
  const iss = [...viewer.entities.values].find(e => e._satRecord?.isISS)
    || (() => { for (let i = 0; i < viewer.scene.primitives.length; i++) { const p = viewer.scene.primitives.get(i); if (p instanceof Cesium.PointPrimitiveCollection) for (let j = 0; j < p.length; j++) if (p.get(j)._satRecord?.isISS) return p.get(j); } return null; })();
  if (!iss) { toast5('Enable the Satellites layer first'); return; }
  const pos = iss.position?.getValue ? iss.position.getValue(Cesium.JulianDate.now()) : iss.position;
  if (pos) viewer.camera.flyTo({ destination: pos, duration: 2 });
  else toast5('ISS position not available right now');
});

// ═══ RIGHT DOCK ═══
dockRight('🎲 Surprise Me', 'Fly to a random location on Earth', async () => {
  const lat = (Math.random() * 140 - 70), lon = Math.random() * 360 - 180;
  viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, 600000), duration: 2 });
  const name = await reverseGeocode(lat, lon);
  toast5(`🎲 ${name}`, 5000);
});
dockRight('🔋 Perf Mode', 'Only render frames on change — saves GPU, may make pulsing markers look static between updates', b => {
  const on = !viewer.scene.requestRenderMode;
  viewer.scene.requestRenderMode = on;
  viewer.scene.maximumRenderTimeChange = on ? Infinity : 0;
  b.classList.toggle('active', on);
  toast5(on ? '🔋 Perf mode on' : '🔋 Perf mode off');
});
let netDot = null;
dockRight('📶 Net Status', 'Show a small online/offline indicator', b => {
  if (netDot) { netDot.remove(); netDot = null; b.classList.remove('active'); return; }
  netDot = document.createElement('div');
  netDot.style.cssText = 'position:fixed;right:10px;bottom:46px;z-index:900;padding:4px 10px;border-radius:12px;font:10px monospace;color:#fff';
  document.body.appendChild(netDot);
  const paint = () => { netDot.textContent = navigator.onLine ? '● ONLINE' : '● OFFLINE'; netDot.style.background = navigator.onLine ? '#1a7a3a' : '#7a1a1a'; };
  paint();
  window.addEventListener('online', paint); window.addEventListener('offline', paint);
  b.classList.add('active');
});
dockRight('📏 Pin Distance', 'Great-circle distance between your two most recent pins', () => {
  let pins = []; try { pins = JSON.parse(localStorage.getItem('ares_pins')) || []; } catch {}
  if (pins.length < 2) { toast5('Ctrl+click the globe to drop at least 2 pins first'); return; }
  const [a, b] = pins.slice(-2);
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat/2)**2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon/2)**2;
  const km = R * 2 * Math.asin(Math.sqrt(h));
  toast5(`📏 ${a.text} ↔ ${b.text}: ${km.toFixed(0)} km`, 6000);
});
dockRight('🌍 Country Fact', 'AI one-liner about whatever the camera is currently over', async () => {
  const c = viewer.camera.positionCartographic;
  const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
  toast5('Looking up…');
  const place = await reverseGeocode(lat, lon);
  const fact = await window.callAI(`One interesting factual sentence about ${place}. No preamble.`);
  toast5(`🌍 ${place}: ${fact}`, 8000);
});

// ═══ BOTTOM DOCK ═══
let lastConflictCount = null;
dockBottom('📈 Conflict Trend', 'Compare current conflict-event count to the last check', () => {
  const n = [...viewer.entities.values].filter(e => e.id?.startsWith?.('conflict-')).length;
  if (lastConflictCount === null) { lastConflictCount = n; toast5(`📈 Baseline set: ${n} conflict events`); return; }
  const arrow = n > lastConflictCount ? '↑ rising' : n < lastConflictCount ? '↓ falling' : '→ steady';
  toast5(`📈 Conflicts ${arrow} (${lastConflictCount} → ${n})`);
  lastConflictCount = n;
});
dockBottom('🖨 Print Report', 'Open a printable summary in a new window', () => {
  const briefing = document.getElementById('world-briefing')?.textContent || '';
  const w = window.open('', '_blank');
  w.document.write(`<html><head><title>ARES Report</title></head><body style="font-family:monospace;padding:24px">
    <h2>ARES Intelligence Report</h2><p>${new Date().toString()}</p><hr>
    <h3>World Briefing</h3><p>${briefing.replace(/</g,'&lt;')}</p></body></html>`);
  w.document.close();
  w.print();
});
const THEMES = { Blue: '#4facde', Purple: '#a78bfa', Green: '#4ade80', Amber: '#d4924a' };
let themeIdx = 0;
dockBottom('🎨 Theme', 'Cycle the accent color', () => {
  themeIdx = (themeIdx + 1) % Object.keys(THEMES).length;
  const [name, color] = Object.entries(THEMES)[themeIdx];
  document.documentElement.style.setProperty('--blue', color);
  toast5(`🎨 Accent: ${name}`);
});
dockBottom('📊 FPS', 'Show Cesium\'s frames-per-second counter', b => {
  viewer.scene.debugShowFramesPerSecond = !viewer.scene.debugShowFramesPerSecond;
  b.classList.toggle('active', viewer.scene.debugShowFramesPerSecond);
});
dockBottom('🗑 Reset Extras', 'Clear all pins, saved views, and journal notes', () => {
  if (!confirm('This clears saved pins, camera views, and analyst notes from this browser. Continue?')) return;
  ['ares_pins', 'ares_views', 'ares_journal'].forEach(k => localStorage.removeItem(k));
  toast5('🗑 Cleared. Reload the page to see the change everywhere.');
});