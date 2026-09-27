import { viewer } from './globe.js';

// ═══ shared helpers ═══
function toast2(msg, ms = 3000) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:130px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:70vw';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
const bar2 = document.createElement('div');
bar2.style.cssText = 'position:fixed;left:230px;bottom:130px;z-index:60;display:flex;flex-direction:row;flex-wrap:wrap;gap:4px;width:250px;align-content:flex-end';document.body.appendChild(bar2);
function addBtn2(label, title, fn) {
  const b = document.createElement('button');
  b.className = 'top-btn';
  b.textContent = label; b.title = title;
  b.style.background = 'rgba(6,6,8,0.9)';
  b.onclick = () => fn(b);
  bar2.appendChild(b);
  return b;
}

// ═══ 1. LIVE RAIN RADAR (RainViewer, free, no key) ═══
let rainLayer = null;
async function toggleRain(btn) {
  if (rainLayer) { viewer.imageryLayers.remove(rainLayer, true); rainLayer = null; btn.classList.remove('active'); return; }
  try {
    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
    const data = await res.json();
    const frame = data.radar?.past?.slice(-1)[0];
    if (!frame) { toast2('Radar data unavailable right now'); return; }
    const url = `https://tilecache.rainviewer.com${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
    rainLayer = viewer.imageryLayers.addImageryProvider(
      new Cesium.UrlTemplateImageryProvider({ url, credit: 'RainViewer' })
    );
    rainLayer.alpha = 0.55;
    btn.classList.add('active');
    toast2('🌦 Live rain radar on');
  } catch { toast2('Failed to load radar'); }
}
addBtn2('🌦 Radar', 'Live global rain radar overlay', toggleRain);

// ═══ 2. SUN TRACKER (subsolar point) ═══
function subsolarPoint(date) {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((date - start) / 86400000);
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const B = (2 * Math.PI / 365) * (dayOfYear - 81);
  const eqTime = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const decl = 23.44 * Math.sin(rad * (360 / 365) * (dayOfYear - 81));
  let lon = -(utcHours - 12 + eqTime / 60) * 15;
  lon = ((lon + 180) % 360 + 360) % 360 - 180;
  return { lat: decl, lon };
}
let sunEntity = null, sunOn = false, sunTimer = null;
function toggleSun(btn) {
  sunOn = !sunOn;
  btn.classList.toggle('active', sunOn);
  if (!sunOn) { clearInterval(sunTimer); if (sunEntity) viewer.entities.remove(sunEntity); sunEntity = null; return; }
  const update = () => {
    const { lat, lon } = subsolarPoint(new Date());
    const pos = Cesium.Cartesian3.fromDegrees(lon, lat, 0);
    if (!sunEntity) {
      sunEntity = viewer.entities.add({
        id: 'sun-subsolar', name: 'Subsolar point',
        position: pos,
        point: { pixelSize: 16, color: Cesium.Color.YELLOW, outlineColor: Cesium.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        description: 'The point on Earth directly under the sun right now (zenith).',
      });
    } else sunEntity.position = pos;
  };
  update();
  sunTimer = setInterval(update, 60000);
  toast2('☀️ Sun tracker on');
}
addBtn2('☀️ Sun', 'Track the point on Earth directly under the sun', toggleSun);

// ═══ 3. COMPASS HUD ═══
const compass = document.createElement('div');
compass.style.cssText = 'position:fixed;top:96px;right:316px;z-index:60;background:rgba(6,6,8,.9);border:1px solid #222;border-radius:8px;padding:6px 10px;font:10px monospace;color:#ddd';
document.body.appendChild(compass);
function updateCompass() {
  let h = Cesium.Math.toDegrees(viewer.camera.heading);
  h = ((h % 360) + 360) % 360;
  const p = Cesium.Math.toDegrees(viewer.camera.pitch).toFixed(0);
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const dir = dirs[Math.round(h / 45) % 8];
  compass.textContent = `🧭 ${dir} ${h.toFixed(0)}° · pitch ${p}°`;
}
viewer.camera.changed.addEventListener(updateCompass);
updateCompass();

// ═══ 4 & 5. WORLD CLOCK STRIP + LIVE ALERT TICKER ═══
const stripWrap = document.createElement('div');
stripWrap.style.cssText = 'position:fixed;left:220px;right:300px;bottom:36px;z-index:98;display:flex;flex-direction:column';
document.body.appendChild(stripWrap);

const CLOCK_CITIES = [
  ['NYC', 'America/New_York'], ['London', 'Europe/London'], ['Lahore', 'Asia/Karachi'],
  ['Dubai', 'Asia/Dubai'], ['Delhi', 'Asia/Kolkata'], ['Tokyo', 'Asia/Tokyo'],
  ['Sydney', 'Australia/Sydney'], ['LA', 'America/Los_Angeles'],
];
const clockBar = document.createElement('div');
clockBar.style.cssText = 'height:0;overflow:hidden;transition:height .2s;background:rgba(6,6,8,.95);border-top:1px solid #1e1e28;display:flex;align-items:center;gap:14px;padding:0 14px;font:10px monospace;color:#aab';
stripWrap.appendChild(clockBar);
function renderClocks() {
  clockBar.innerHTML = CLOCK_CITIES.map(([name, tz]) => {
    const t = new Date().toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
    return `<span><b style="color:#4facde">${name}</b> ${t}</span>`;
  }).join('');
}
setInterval(renderClocks, 15000);
renderClocks();
let clockOpen = false;
addBtn2('🕒 Clocks', 'World clock strip', b => {
  clockOpen = !clockOpen;
  clockBar.style.height = clockOpen ? '26px' : '0';
  b.classList.toggle('active', clockOpen);
});

const tickerItems = [];
document.addEventListener('ares:alert', e => {
  tickerItems.unshift(e.detail.text);
  if (tickerItems.length > 20) tickerItems.length = 20;
  renderTicker();
});
const tickerBar = document.createElement('div');
tickerBar.style.cssText = 'height:0;overflow:hidden;transition:height .2s;background:#000;border-top:1px solid #1e1e28';
stripWrap.appendChild(tickerBar);
let tickerOpen = false, tickerInner = null;
function renderTicker() {
  if (!tickerInner) return;
  tickerInner.textContent = tickerItems.length
    ? tickerItems.join('     •     ')
    : 'No alerts yet — this fills as quake, fire, and conflict events come in';
}
addBtn2('📰 Ticker', 'Scrolling alert ticker', b => {
  tickerOpen = !tickerOpen;
  b.classList.toggle('active', tickerOpen);
  if (tickerOpen && !tickerInner) {
    tickerBar.innerHTML = '<div id="ares-ticker-inner" style="white-space:nowrap;color:#facc15;font:11px monospace;padding:5px 0;animation:aresTickerScroll 30s linear infinite"></div>';
    tickerInner = document.getElementById('ares-ticker-inner');
    renderTicker();
    const style = document.createElement('style');
    style.textContent = '@keyframes aresTickerScroll { from{transform:translateX(100%)} to{transform:translateX(-100%)} }';
    document.head.appendChild(style);
  }
  tickerBar.style.height = tickerOpen ? '24px' : '0';
});

// ═══ 6. MOTION TRAILS (ships & flights) ═══
const TRAIL_MAX = 12;
const trailData = new Map();
let trailsOn = false, trailTimer = null;
function sampleTrails() {
  for (const e of viewer.entities.values) {
    if (!(e.id?.startsWith?.('vessel-') || e.id?.startsWith?.('flight-'))) continue;
    const pos = e.position?.getValue?.(Cesium.JulianDate.now());
    if (!pos) continue;
    let t = trailData.get(e.id);
    if (!t) { t = { positions: [], entity: null }; trailData.set(e.id, t); }
    t.positions.push(pos);
    if (t.positions.length > TRAIL_MAX) t.positions.shift();
    if (t.positions.length >= 2 && !t.entity) {
      const color = e.id.startsWith('vessel-') ? Cesium.Color.CYAN.withAlpha(0.35) : Cesium.Color.ORANGE.withAlpha(0.35);
      t.entity = viewer.entities.add({
        id: 'trail-' + e.id,
        polyline: { positions: new Cesium.CallbackProperty(() => t.positions, false), width: 1.5, material: color },
      });
    }
  }
}
function toggleTrails(btn) {
  trailsOn = !trailsOn;
  btn.classList.toggle('active', trailsOn);
  if (trailsOn) { trailTimer = setInterval(sampleTrails, 5000); sampleTrails(); toast2('🛰 Trails on — may cost some FPS with many objects'); }
  else {
    clearInterval(trailTimer);
    for (const t of trailData.values()) if (t.entity) viewer.entities.remove(t.entity);
    trailData.clear();
  }
}
addBtn2('🛰 Trails', 'Fading motion trails for ships & flights', toggleTrails);

// ═══ 7. ALERT SOUND ═══
let soundOn = localStorage.getItem('ares_sound') !== 'off';
function beep(freq = 880, dur = 0.12) {
  if (!soundOn) return;
  try {
    const ctx = beep._ctx || (beep._ctx = new (window.AudioContext || window.webkitAudioContext)());
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = freq; osc.type = 'sine';
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + dur);
  } catch {}
}
document.addEventListener('ares:alert', e => beep(e.detail.emergency ? 440 : 880, e.detail.emergency ? 0.25 : 0.12));
const soundBtn = addBtn2(soundOn ? '🔊 Sound' : '🔇 Muted', 'Toggle alert sound', b => {
  soundOn = !soundOn;
  localStorage.setItem('ares_sound', soundOn ? 'on' : 'off');
  b.textContent = soundOn ? '🔊 Sound' : '🔇 Muted';
});

// ═══ 8. RANGE RINGS ═══
let ringMode = false, ringEnts = [];
const RING_KM = [250, 500, 1000];
function clearRings() { ringEnts.forEach(e => viewer.entities.remove(e)); ringEnts = []; }
const ringHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
ringHandler.setInputAction(click => {
  if (!ringMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  clearRings();
  const carto = Cesium.Cartographic.fromCartesian(cart);
  const lon = Cesium.Math.toDegrees(carto.longitude), lat = Cesium.Math.toDegrees(carto.latitude);
  ringEnts.push(viewer.entities.add({ id: 'ring-center-' + Math.random(), position: cart, point: { pixelSize: 8, color: Cesium.Color.RED } }));
  RING_KM.forEach((km, i) => {
    ringEnts.push(viewer.entities.add({
      id: 'ring-' + km + '-' + Math.random(), position: cart,
      ellipse: { semiMajorAxis: km * 1000, semiMinorAxis: km * 1000, material: Cesium.Color.RED.withAlpha(0.08 + i * 0.02), outline: true, outlineColor: Cesium.Color.RED.withAlpha(0.6), height: 0 },
    }));
    ringEnts.push(viewer.entities.add({
      id: 'ring-lbl-' + km + '-' + Math.random(),
      position: Cesium.Cartesian3.fromDegrees(lon, lat + km / 111, 0),
      label: { text: `${km} km`, font: '11px monospace', fillColor: Cesium.Color.RED, showBackground: true, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    }));
  });
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
addBtn2('🎯 Rings', 'Click a point for 250/500/1000km range rings', b => {
  ringMode = !ringMode;
  b.classList.toggle('active', ringMode);
  if (!ringMode) clearRings(); else toast2('Click anywhere on the globe');
});

// ═══ 9. EXPORT VISIBLE DATA AS GEOJSON ═══
function exportGeoJSON() {
  const features = [];
  for (const e of viewer.entities.values) {
    const id = String(e.id);
    if (id.startsWith('measure-') || id.startsWith('ring-') || id.startsWith('trail-')) continue;
    const pos = e.position?.getValue?.(Cesium.JulianDate.now());
    if (!pos) continue;
    const c = Cesium.Cartographic.fromCartesian(pos);
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Cesium.Math.toDegrees(c.longitude), Cesium.Math.toDegrees(c.latitude)] },
      properties: { id: e.id, name: e.name || null },
    });
  }
  const blob = new Blob([JSON.stringify({ type: 'FeatureCollection', features }, null, 2)], { type: 'application/geo+json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ares-export-${Date.now()}.geojson`;
  a.click();
  toast2(`💾 Exported ${features.length} points`);
}
addBtn2('💾 Export', 'Download visible objects as GeoJSON', exportGeoJSON);

// ═══ 10. CUSTOM PINS (Ctrl+click to drop a note) ═══
const PINS_KEY = 'ares_pins';
const loadPins = () => { try { return JSON.parse(localStorage.getItem(PINS_KEY)) || []; } catch { return []; } };
const savePins = list => localStorage.setItem(PINS_KEY, JSON.stringify(list));
let pinEnts = [];
function renderPins() {
  pinEnts.forEach(e => viewer.entities.remove(e));
  pinEnts = [];
  for (const p of loadPins()) {
    pinEnts.push(viewer.entities.add({
      id: 'pin-' + p.id, name: p.text,
      position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, 0),
      point: { pixelSize: 10, color: Cesium.Color.LIME, outlineColor: Cesium.Color.BLACK, outlineWidth: 1 },
      description: p.text,
    }));
  }
}
viewer.scene.canvas.addEventListener('click', e => {
  if (!e.ctrlKey) return;
  const rect = viewer.scene.canvas.getBoundingClientRect();
  const screenPos = new Cesium.Cartesian2(e.clientX - rect.left, e.clientY - rect.top);
  const cart = viewer.camera.pickEllipsoid(screenPos, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  const text = prompt('Pin note:');
  if (!text) return;
  const pins = loadPins();
  pins.push({ id: Date.now(), lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude), text });
  savePins(pins);
  renderPins();
  toast2('📌 Pin dropped');
});
renderPins();