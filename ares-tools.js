import { viewer } from './globe.js';
import { resetShader } from './shaders.js';
import { escapeHtml } from './sanitize.js';

// ═══ SHARED HELPERS ═══
function toast(msg, ms = 4500) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:46px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:75vw;white-space:pre-line;text-align:center';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function pickPoint(promptMsg) {
  return new Promise(resolve => {
    toast(promptMsg || 'Click a point on the globe…', 3000);
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction(click => {
      const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
      handler.destroy();
      if (!cart) { resolve(null); return; }
      const c = Cesium.Cartographic.fromCartesian(cart);
      resolve({ lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) });
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  });
}
async function reverseGeo(lat, lon) {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=6`, { headers: { 'Accept-Language': 'en' } });
    const d = await res.json();
    return { name: d.address?.country || d.display_name || null, code: d.address?.country_code?.toUpperCase() || null };
  } catch { return { name: null, code: null }; }
}
async function fetchCountry(name) {
  const res = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fullText=true`);
  if (!res.ok) throw new Error('Country not found');
  const d = await res.json();
  return Array.isArray(d) ? d[0] : d;
}
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

// ═══ DRAWER SCAFFOLD ═══
const style = document.createElement('style');
style.textContent = `
  #ares-tools-drawer {
    position:fixed; top:44px; right:-360px; bottom:36px; width:340px; z-index:250;
    background:rgba(6,6,8,0.97); border-left:1px solid #2a2a38; backdrop-filter:blur(20px);
    transition:right 0.25s ease; overflow-y:auto; font-family:'JetBrains Mono',monospace;
  }
  #ares-tools-drawer.open { right:0; }
  #ares-tools-drawer .atd-head {
    position:sticky; top:0; background:rgba(6,6,8,0.98); padding:12px 14px; border-bottom:1px solid #2a2a38;
    display:flex; justify-content:space-between; align-items:center; z-index:2;
  }
  #ares-tools-drawer .atd-head b { color:#4facde; font-size:13px; letter-spacing:1px; }
  #ares-tools-drawer .atd-close { background:none; border:none; color:#606070; cursor:pointer; font-size:16px; }
  #ares-tools-drawer details { border-bottom:1px solid #1e1e28; }
  #ares-tools-drawer summary {
    padding:10px 14px; cursor:pointer; color:#d4924a; font-size:11px; letter-spacing:0.5px;
    list-style:none; display:flex; justify-content:space-between;
  }
  #ares-tools-drawer summary::-webkit-details-marker { display:none; }
  #ares-tools-drawer summary::after { content:'+'; color:#606070; }
  #ares-tools-drawer details[open] summary::after { content:'−'; }
  #ares-tools-drawer .atd-body { padding:2px 10px 10px; display:flex; flex-direction:column; gap:4px; }
  #ares-tools-drawer button.tool-btn {
    background:rgba(255,255,255,0.03); border:1px solid #1e1e28; color:#c8c8d8; text-align:left;
    padding:7px 10px; border-radius:5px; font-size:10.5px; cursor:pointer; font-family:inherit;
    transition:all 0.12s;
  }
  #ares-tools-drawer button.tool-btn:hover { border-color:#4facde; color:#4facde; background:rgba(79,172,222,0.08); }
  #ares-tools-drawer button.tool-btn.active { border-color:#d4924a; color:#d4924a; }
  #ares-live-status { padding:10px 14px; font-size:10px; color:#aab; line-height:1.7; }
`;
document.head.appendChild(style);

const drawer = document.createElement('div');
drawer.id = 'ares-tools-drawer';
drawer.innerHTML = `
  <div class="atd-head"><b>◆ ARES TOOLS</b><button class="atd-close" id="atd-close">✕</button></div>
  <div id="ares-live-status"></div>
`;
document.body.appendChild(drawer);
document.getElementById('atd-close').onclick = () => drawer.classList.remove('open');

const SECTIONS = [
  ['nav', '🗺 Navigation'], ['env', '🌍 Environment'], ['country', '🌐 Country Data'],
  ['monitor', '🚨 Monitoring'], ['nearby', '📡 Nearby (needs layer on)'],
  ['tools', '🛠 Tools & Export'], ['media', '📺 Media'],
];
const sectionBodies = {};
for (const [id, label] of SECTIONS) {
  const det = document.createElement('details');
  det.innerHTML = `<summary>${label}</summary><div class="atd-body" id="sec-${id}"></div>`;
  drawer.appendChild(det);
  sectionBodies[id] = document.getElementById(`sec-${id}`);
}
function addTool(section, label, title, fn) {
  const b = document.createElement('button');
  b.className = 'tool-btn'; b.textContent = label; b.title = title;
  b.onclick = () => fn(b);
  sectionBodies[section].appendChild(b);
  return b;
}
function registerSection(id, label) {
  if (sectionBodies[id]) return sectionBodies[id];
  const det = document.createElement('details');
  det.innerHTML = `<summary>${label}</summary><div class="atd-body" id="sec-${id}"></div>`;
  drawer.appendChild(det);
  sectionBodies[id] = document.getElementById(`sec-${id}`);
  return sectionBodies[id];
}
export { addTool, registerSection };

function toggleDrawer() { drawer.classList.toggle('open'); }
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === '?') toggleDrawer();
});
function injectToolsButton() {
  const actions = document.querySelector('.top-actions');
  if (!actions || document.getElementById('ares-tools-btn')) return;
  const btn = document.createElement('button');
  btn.id = 'ares-tools-btn'; btn.className = 'top-btn';
  btn.textContent = '🛠 Tools'; btn.title = 'All tools & reference (press ?)';
  btn.onclick = toggleDrawer;
  actions.appendChild(btn);
}
injectToolsButton();

// ═══ PERSISTENT HUD (small, non-intrusive — not buttons) ═══
const compass = document.createElement('div');
compass.style.cssText = 'position:fixed;top:96px;right:316px;z-index:60;background:rgba(6,6,8,.9);border:1px solid #222;border-radius:8px;padding:5px 9px;font:10px monospace;color:#ddd';
document.body.appendChild(compass);
function updateCompass() {
  let h = Cesium.Math.toDegrees(viewer.camera.heading);
  h = ((h % 360) + 360) % 360;
  const dirs = ['N','NE','E','SE','S','SW','W','NW'];
  compass.textContent = `🧭 ${dirs[Math.round(h/45)%8]} ${h.toFixed(0)}°`;
}
viewer.camera.changed.addEventListener(updateCompass);
updateCompass();

const banner = document.createElement('div');
banner.style.cssText = 'position:fixed;top:44px;left:0;right:0;z-index:980;background:#7a1010;color:#fff;font:13px monospace;font-weight:700;text-align:center;padding:10px;display:none;letter-spacing:1px';
document.body.appendChild(banner);
window._showEmergencyBanner = function(text) {
  banner.textContent = `⚠ EMERGENCY — ${text}`;
  banner.style.display = 'block';
  clearTimeout(banner._t);
  banner._t = setTimeout(() => { banner.style.display = 'none'; }, 12000);
};
let soundOn = localStorage.getItem('ares_sound') !== 'off';
function beep(freq, dur) {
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
document.addEventListener('ares:alert', e => {
  beep(e.detail.emergency ? 440 : 880, e.detail.emergency ? 0.25 : 0.12);
  if (e.detail.emergency) window._showEmergencyBanner(e.detail.text);
});

// ═══════════════════════════════ NAVIGATION ═══════════════════════════════
addTool('nav', '🏠 Home View', 'Reset to the default whole-Earth view', () => viewer.camera.flyHome(2));
addTool('nav', '📋 Copy Coordinates', 'Copy current camera lat/lon', () => {
  const c = viewer.camera.positionCartographic;
  const txt = `${Cesium.Math.toDegrees(c.latitude).toFixed(4)}, ${Cesium.Math.toDegrees(c.longitude).toFixed(4)}`;
  navigator.clipboard?.writeText(txt).then(() => toast(`📋 ${txt}`), () => toast(txt));
});
addTool('nav', "📍 What's Here?", 'Click the globe to look up the place name', async () => {
  const pt = await pickPoint();
  if (!pt) return;
  const { name } = await reverseGeo(pt.lat, pt.lon);
  toast(name ? `📍 ${name}` : 'Lookup failed');
});
addTool('nav', '🎲 Random Location', 'Fly somewhere random and name it', async () => {
  const lat = Math.random() * 140 - 70, lon = Math.random() * 360 - 180;
  viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, 600000) });
  const { name } = await reverseGeo(lat, lon);
  toast(`🎲 ${name || 'Unknown location'}`);
});
addTool('nav', '🔍 Find Flight/Vessel', 'Search already-loaded flights/vessels by callsign, name, or MMSI', () => {
  const q = prompt('Callsign, vessel name, or partial ID:'); if (!q) return;
  const ql = q.trim().toLowerCase();
  const match = viewer.entities.values.find(e => {
    if (!(e.id?.startsWith?.('flight-') || e.id?.startsWith?.('vessel-'))) return false;
    if (e.id.toLowerCase().includes(ql)) return true;
    const d = e.description?.getValue ? e.description.getValue(Cesium.JulianDate.now()) : e.description;
    return typeof d === 'string' && d.toLowerCase().includes(ql);
  });
  if (!match) { toast(`No loaded match for "${q}"`); return; }
  viewer.selectedEntity = match;
  viewer.flyTo(match, { duration: 2 }).catch(() => {});
});
let routeFirst = null, routeEnt = null;
const routeHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
let routeMode = false;
routeHandler.setInputAction(click => {
  if (!routeMode) return;
  const picked = viewer.scene.pick(click.position);
  if (!Cesium.defined(picked) || !picked.id?.id?.startsWith?.('airport-')) { toast('Click directly on an airport dot'); return; }
  const ent = picked.id;
  if (!routeFirst) { routeFirst = ent; toast('First airport set — click the destination'); return; }
  const p1 = routeFirst.position.getValue(Cesium.JulianDate.now());
  const p2 = ent.position.getValue(Cesium.JulianDate.now());
  const km = Cesium.Cartesian3.distance(p1, p2) / 1000;
  if (routeEnt) viewer.entities.remove(routeEnt);
  routeEnt = viewer.entities.add({
    id: 'route-line-' + Date.now(),
    polyline: { positions: [p1, p2], width: 2, material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.2, color: Cesium.Color.LIME }), arcType: Cesium.ArcType.GEODESIC },
  });
  toast(`${km.toFixed(0)} km (${(km/1.852).toFixed(0)} nm) · ~${(km/900).toFixed(1)}h flight time`);
  routeFirst = null;
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
addTool('nav', '✈ Airport Route', 'Enable Airports layer, then click two airport dots', b => {
  routeMode = !routeMode; routeFirst = null; b.classList.toggle('active', routeMode);
  if (routeMode) toast('Click two airport dots');
});
let dbFirst = null, dbMode = false;
const dbHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
dbHandler.setInputAction(click => {
  if (!dbMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  const pt = { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) };
  if (!dbFirst) { dbFirst = pt; toast('First point set — click the second'); return; }
  const km = haversine(dbFirst.lat, dbFirst.lon, pt.lat, pt.lon);
  const toRad = d => d * Math.PI / 180;
  const dLon = toRad(pt.lon - dbFirst.lon);
  const y = Math.sin(dLon) * Math.cos(toRad(pt.lat));
  const x = Math.cos(toRad(dbFirst.lat)) * Math.sin(toRad(pt.lat)) - Math.sin(toRad(dbFirst.lat)) * Math.cos(toRad(pt.lat)) * Math.cos(dLon);
  const bearing = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  toast(`${km.toFixed(0)} km, bearing ${bearing.toFixed(0)}°`);
  dbFirst = null;
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
addTool('nav', '📐 Distance & Bearing', 'Click two points for real distance and compass bearing', b => {
  dbMode = !dbMode; dbFirst = null; b.classList.toggle('active', dbMode);
  if (dbMode) toast('Click the first point');
});
let followOn = false;
viewer.selectedEntityChanged.addEventListener(e => { if (followOn && e) viewer.trackedEntity = e; });
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 't' || e.key === 'T') {
    followOn = !followOn;
    viewer.trackedEntity = followOn && viewer.selectedEntity ? viewer.selectedEntity : undefined;
    toast(followOn ? '🎯 Follow on' : '🎯 Follow off');
  }
});
addTool('nav', '🎯 Follow (T)', 'Select an object, then press T to lock the camera onto it', () => {
  followOn = !followOn;
  viewer.trackedEntity = followOn && viewer.selectedEntity ? viewer.selectedEntity : undefined;
  toast(followOn ? (viewer.selectedEntity ? '🎯 Following' : '🎯 Follow armed — select an object') : '🎯 Follow off');
});

// ═══════════════════════════════ ENVIRONMENT ═══════════════════════════════
addTool('env', '🌬 Air Quality', 'Real PM2.5/AQI at a clicked point (Open-Meteo)', async () => {
  const pt = await pickPoint(); if (!pt) return;
  try {
    const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${pt.lat}&longitude=${pt.lon}&current=pm2_5,pm10,us_aqi`);
    const c = (await res.json()).current;
    const level = c.us_aqi <= 50 ? 'Good' : c.us_aqi <= 100 ? 'Moderate' : c.us_aqi <= 150 ? 'Unhealthy (sensitive)' : 'Unhealthy';
    toast(`US AQI ${c.us_aqi} (${level})\nPM2.5 ${c.pm2_5} · PM10 ${c.pm10} µg/m³`);
  } catch { toast('Air quality lookup failed'); }
});
addTool('env', '⛰ Elevation', 'Real ground elevation at a clicked point', async () => {
  const pt = await pickPoint(); if (!pt) return;
  try {
    const res = await fetch(`https://api.open-elevation.com/api/v1/lookup?locations=${pt.lat},${pt.lon}`);
    const m = (await res.json()).results?.[0]?.elevation;
    toast(m == null ? 'No data here' : `${m} m (${(m*3.281).toFixed(0)} ft)`);
  } catch { toast('Elevation lookup failed (can be slow)'); }
});
addTool('env', '☀️ UV Index', "Real today's peak UV at a clicked point", async () => {
  const pt = await pickPoint(); if (!pt) return;
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pt.lat}&longitude=${pt.lon}&daily=uv_index_max&timezone=auto&forecast_days=1`);
    const uv = (await res.json()).daily?.uv_index_max?.[0];
    toast(`Peak UV: ${uv} (${uv<3?'Low':uv<6?'Moderate':uv<8?'High':uv<11?'Very High':'Extreme'})`);
  } catch { toast('UV lookup failed'); }
});
addTool('env', '🌡 Feels Like / Wind Chill', 'Real live temperature, wind chill, and heat index at a clicked point', async () => {
  const pt = await pickPoint(); if (!pt) return;
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pt.lat}&longitude=${pt.lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m`);
    const c = (await res.json()).current;
    let extra = '';
    if (c.temperature_2m <= 10 && c.wind_speed_10m > 4.8) {
      const wc = 13.12 + 0.6215*c.temperature_2m - 11.37*Math.pow(c.wind_speed_10m,0.16) + 0.3965*c.temperature_2m*Math.pow(c.wind_speed_10m,0.16);
      extra = `\nWind chill: ${wc.toFixed(1)}°C`;
    } else if (c.temperature_2m >= 27) {
      const hi = -8.78 + 1.61*c.temperature_2m + 2.34*c.relative_humidity_2m - 0.146*c.temperature_2m*c.relative_humidity_2m;
      extra = `\nHeat index: ${hi.toFixed(1)}°C`;
    }
    toast(`${c.temperature_2m}°C, feels like ${c.apparent_temperature}°C\n${c.wind_speed_10m} km/h wind${extra}`);
  } catch { toast('Weather lookup failed'); }
});
let rainLayer = null;
addTool('env', '🌦 Rain Radar Layer', 'Toggle live global rain radar imagery (RainViewer)', async b => {
  if (rainLayer) { viewer.imageryLayers.remove(rainLayer, true); rainLayer = null; b.classList.remove('active'); return; }
  try {
    const data = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();
    const frame = data.radar?.past?.slice(-1)[0];
    if (!frame) { toast('Radar data unavailable'); return; }
    rainLayer = viewer.imageryLayers.addImageryProvider(new Cesium.UrlTemplateImageryProvider({
      url: `https://tilecache.rainviewer.com${frame.path}/256/{z}/{x}/{y}/2/1_1.png`, credit: 'RainViewer',
    }));
    rainLayer.alpha = 0.55; b.classList.add('active');
  } catch { toast('Radar failed to load'); }
});
addTool('env', '🌙 Moon Phase', "Today's real moon phase", () => {
  const synodic = 29.53058867, known = Date.UTC(2000,0,6,18,14);
  const phase = (((Date.now()-known)/86400000) % synodic + synodic) % synodic;
  const pct = phase/synodic;
  const names = ['🌑 New','🌒 Waxing Crescent','🌓 First Quarter','🌔 Waxing Gibbous','🌕 Full','🌖 Waning Gibbous','🌗 Last Quarter','🌘 Waning Crescent'];
  toast(`${names[Math.round(pct*8)%8]} — ${(pct*100).toFixed(0)}% through cycle`);
});
addTool('env', '🌗 Next Solstice/Equinox', 'Days until the next seasonal marker (approximate)', () => {
  const y = new Date().getFullYear();
  const events = [['March Equinox', Date.UTC(y,2,20)], ['June Solstice', Date.UTC(y,5,21)], ['September Equinox', Date.UTC(y,8,22)], ['December Solstice', Date.UTC(y,11,21)]];
  const now = Date.now();
  let next = events.find(([,t]) => t > now) || ['March Equinox', Date.UTC(y+1,2,20)];
  toast(`${next[0]} in ~${Math.ceil((next[1]-now)/86400000)} days`);
});

// ═══════════════════════════════ COUNTRY DATA ═══════════════════════════════
addTool('country', '⚖ Compare Countries', 'Real population/GDP/area for two countries', async () => {
  const a = prompt('First country:'); if (!a) return;
  const b = prompt('Second country:'); if (!b) return;
  toast('Fetching…', 2000);
  try {
    const [ca, cb] = await Promise.all([fetchCountry(a), fetchCountry(b)]);
    const gdp = async cc => fetch(`https://api.worldbank.org/v2/country/${cc}/indicator/NY.GDP.MKTP.CD?format=json&per_page=1`).then(r=>r.json()).then(d=>d[1]?.[0]?.value).catch(()=>null);
    const [ga, gb] = await Promise.all([gdp(ca.cca2), gdp(cb.cca2)]);
    const fmt = n => n==null?'—':n>=1e12?`$${(n/1e12).toFixed(1)}T`:`$${(n/1e9).toFixed(0)}B`;
    alert(`${ca.name.common} vs ${cb.name.common}\nPop: ${(ca.population/1e6).toFixed(1)}M vs ${(cb.population/1e6).toFixed(1)}M\nGDP: ${fmt(ga)} vs ${fmt(gb)}\nArea: ${ca.area?.toLocaleString()} vs ${cb.area?.toLocaleString()} km²`);
  } catch (e) { toast('Lookup failed: ' + e.message); }
});
addTool('country', '🗺 Border Countries', 'Real land-border neighbors of any country', async () => {
  const name = prompt('Country name:'); if (!name) return;
  try {
    const c = await fetchCountry(name);
    if (!c.borders?.length) { alert(`${c.name.common} has no land borders.`); return; }
    const n = await (await fetch(`https://restcountries.com/v3.1/alpha?codes=${c.borders.join(',')}`)).json();
    alert(`${c.name.common} borders:\n` + n.map(x => `• ${x.name.common}`).join('\n'));
  } catch { toast('Lookup failed'); }
});
addTool('country', '👥 Population Density', 'Real population ÷ area', async () => {
  const name = prompt('Country name:'); if (!name) return;
  try {
    const c = await fetchCountry(name);
    toast(`${c.name.common}: ${(c.population/c.area).toFixed(1)} people/km²`);
  } catch { toast('Country not found'); }
});
addTool('country', '🗣 Languages Here', 'Real official languages under the current camera view', async () => {
  const c = viewer.camera.positionCartographic;
  const { name } = await reverseGeo(Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
  if (!name) { toast('Could not identify a country here'); return; }
  try {
    const country = await fetchCountry(name);
    toast(`${country.name.common}: ${Object.values(country.languages||{}).join(', ') || 'no data'}`);
  } catch { toast(`Found "${name}" but no matching country record`); }
});
addTool('country', '🎉 Holidays Here', 'Real public holidays for the country under the camera', async () => {
  const c = viewer.camera.positionCartographic;
  const { name, code } = await reverseGeo(Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
  if (!code) { toast('Could not identify a country here'); return; }
  try {
    const res = await fetch(`https://date.nager.at/api/v3/publicholidays/${new Date().getFullYear()}/${code}`);
    if (!res.ok) { toast(`No holiday data for ${name}`); return; }
    const upcoming = (await res.json()).filter(h => new Date(h.date) >= new Date()).slice(0, 5);
    alert(`${name} — next holidays:\n` + (upcoming.length ? upcoming.map(h=>`${h.date} — ${h.localName}`).join('\n') : 'None remaining this year.'));
  } catch { toast('Holiday lookup failed'); }
});
addTool('country', '💱 Currency Converter', 'Real live ECB exchange rates', async () => {
  const amt = prompt('Amount:', '100'); if (!amt) return;
  const from = prompt('From (e.g. USD):', 'USD'); if (!from) return;
  const to = prompt('To (e.g. EUR):', 'EUR'); if (!to) return;
  try {
    const d = await (await fetch(`https://api.frankfurter.app/latest?amount=${amt}&from=${from.toUpperCase()}&to=${to.toUpperCase()}`)).json();
    const val = d.rates?.[to.toUpperCase()];
    toast(val == null ? 'Unknown currency code' : `${amt} ${from.toUpperCase()} = ${val.toFixed(2)} ${to.toUpperCase()} (${d.date})`);
  } catch { toast('Conversion failed'); }
});
addTool('country', '🏦 Markets Open?', 'Real trading hours for NYSE/LSE/TSE (holidays not factored in)', () => {
  const markets = [{n:'NYSE',tz:'America/New_York',o:9.5,c:16},{n:'LSE',tz:'Europe/London',o:8,c:16.5},{n:'Tokyo TSE',tz:'Asia/Tokyo',o:9,c:15}];
  const lines = markets.map(m => {
    const local = new Date(new Date().toLocaleString('en-US',{timeZone:m.tz}));
    const hf = local.getHours()+local.getMinutes()/60, wd = local.getDay()>=1 && local.getDay()<=5;
    const open = wd && hf>=m.o && hf<m.c;
    return `${m.n}: ${open?'🟢 OPEN':'🔴 CLOSED'} (${local.toTimeString().slice(0,5)})`;
  });
  alert(lines.join('\n') + '\n(Holidays not accounted for)');
});

// ═══════════════════════════════ MONITORING ═══════════════════════════════
const SQUAWK_CODES = { '7500':'HIJACK', '7600':'RADIO FAILURE', '7700':'GENERAL EMERGENCY' };
const seenSquawks = new Set();
let squawkTimer = null;
addTool('monitor', '🚨 Squawk Watch', 'Auto-detect 7500/7600/7700 emergency codes', b => {
  if (squawkTimer) { clearInterval(squawkTimer); squawkTimer = null; b.classList.remove('active'); return; }
  b.classList.add('active');
  squawkTimer = setInterval(() => {
    for (const e of viewer.entities.values) {
      if (!e.id?.startsWith?.('flight-')) continue;
      const raw = e.description?.getValue ? e.description.getValue(Cesium.JulianDate.now()) : e.description;
      const m = typeof raw === 'string' && raw.match(/Squawk[:\s]*([0-9]{4})/i);
      if (m && SQUAWK_CODES[m[1]] && !seenSquawks.has(e.id+m[1])) {
        seenSquawks.add(e.id+m[1]);
        document.dispatchEvent(new CustomEvent('ares:alert', { detail: { text: `SQUAWK ${m[1]} (${SQUAWK_CODES[m[1]]}) — ${e.id.replace('flight-','')}`, emergency: true } }));
        viewer.flyTo(e, { duration: 2 }).catch(() => {});
      }
    }
  }, 8000);
  toast('Watching for emergency squawk codes');
});
const loiterHistory = new Map();
let loiterTimer = null;
addTool('monitor', '⚓ Loiter Watch', 'Flag vessels barely moving for hours', b => {
  if (loiterTimer) { clearInterval(loiterTimer); loiterTimer = null; loiterHistory.clear(); b.classList.remove('active'); return; }
  b.classList.add('active');
  loiterTimer = setInterval(() => {
    for (const e of viewer.entities.values) {
      if (!e.id?.startsWith?.('vessel-')) continue;
      const pos = e.position?.getValue?.(Cesium.JulianDate.now()); if (!pos) continue;
      const c = Cesium.Cartographic.fromCartesian(pos);
      const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
      let h = loiterHistory.get(e.id); if (!h) { h = []; loiterHistory.set(e.id, h); }
      h.push({ lat, lon }); if (h.length > 6) h.shift();
      if (h.length === 6) {
        const spread = Math.max(...h.map(p => haversine(h[0].lat, h[0].lon, p.lat, p.lon)));
        if (spread < 3 && !e._loiterFlagged) {
          e._loiterFlagged = true;
          document.dispatchEvent(new CustomEvent('ares:alert', { detail: { text: `Vessel loitering: ${e.id.replace('vessel-','')}`, emergency: false } }));
        } else if (spread >= 3) e._loiterFlagged = false;
      }
    }
  }, 5 * 60000);
  toast('Watching for loitering vessels (checks every 5 min)');
});
const clusterSeen = new Set();
let clusterTimer = null;
addTool('monitor', '🧬 Cluster Watch', 'Detect geographic clustering of quakes/conflicts', b => {
  if (clusterTimer) { clearInterval(clusterTimer); clusterTimer = null; b.classList.remove('active'); return; }
  b.classList.add('active');
  const scan = () => {
    const pts = viewer.entities.values.filter(e => e.id?.startsWith?.('quake-') || e.id?.startsWith?.('conflict-'))
      .map(e => { const p = e.position?.getValue?.(Cesium.JulianDate.now()); if (!p) return null; const c = Cesium.Cartographic.fromCartesian(p); return { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) }; }).filter(Boolean);
    for (const p of pts) {
      const near = pts.filter(q => haversine(p.lat, p.lon, q.lat, q.lon) < 300);
      if (near.length >= 5) {
        const key = Math.round(p.lat/3)+','+Math.round(p.lon/3);
        if (!clusterSeen.has(key)) {
          clusterSeen.add(key); setTimeout(() => clusterSeen.delete(key), 30*60000);
          document.dispatchEvent(new CustomEvent('ares:alert', { detail: { text: `Event cluster: ${near.length} quake/conflict events near ${p.lat.toFixed(1)},${p.lon.toFixed(1)}`, emergency: false } }));
        }
        break;
      }
    }
  };
  clusterTimer = setInterval(scan, 60000); scan();
  toast('Watching for event clustering');
});
const TRIPWIRE_WORDS = ['nuclear','invasion','missile strike','declares war','martial law','coup','mass casualty','evacuation order'];
const tripwireSeen = new Set();
let tripwireTimer = null;
addTool('monitor', '🗞 News Tripwire', 'Flag loaded headlines with high-severity keywords', b => {
  if (tripwireTimer) { clearInterval(tripwireTimer); tripwireTimer = null; b.classList.remove('active'); return; }
  b.classList.add('active');
  const scan = () => document.querySelectorAll('#news-feed .nc-title').forEach(el => {
    const text = el.textContent.toLowerCase();
    const hit = TRIPWIRE_WORDS.find(w => text.includes(w));
    if (hit && !tripwireSeen.has(text)) { tripwireSeen.add(text); document.dispatchEvent(new CustomEvent('ares:alert', { detail: { text: `Tripwire "${hit}": ${el.textContent.slice(0,80)}`, emergency: true } })); }
  });
  tripwireTimer = setInterval(scan, 20000); scan();
  toast('Watching loaded headlines');
});
const watchSeen = new Set();
let watchTimer = null;
addTool('monitor', '👁 Watchlist', 'Get alerted when a flight callsign or vessel name/MMSI reappears', () => {
  const action = prompt('Type "add <term>", "list", or "clear":'); if (!action) return;
  let list = []; try { list = JSON.parse(localStorage.getItem('ares_watchlist')) || []; } catch {}
  if (action.toLowerCase() === 'list') { alert(list.length ? list.join('\n') : 'Empty.'); return; }
  if (action.toLowerCase() === 'clear') { localStorage.setItem('ares_watchlist', '[]'); watchSeen.clear(); toast('Cleared'); return; }
  const m = action.match(/^add\s+(.+)/i); if (!m) return;
  list.push(m[1].trim()); localStorage.setItem('ares_watchlist', JSON.stringify(list));
  toast(`Watching for "${m[1].trim()}"`);
  if (!watchTimer) watchTimer = setInterval(() => {
    let l = []; try { l = JSON.parse(localStorage.getItem('ares_watchlist')) || []; } catch {}
    for (const e of viewer.entities.values) {
      if (!(e.id?.startsWith?.('flight-') || e.id?.startsWith?.('vessel-'))) continue;
      for (const term of l) if (e.id.toLowerCase().includes(term.toLowerCase()) && !watchSeen.has(e.id)) {
        watchSeen.add(e.id);
        document.dispatchEvent(new CustomEvent('ares:alert', { detail: { text: `Watchlist hit: ${e.id.replace(/^(flight|vessel)-/,'')}`, emergency: false } }));
      }
    }
  }, 15000);
});
addTool('monitor', '🌋 Quake Alert Threshold', 'Filter your own alert noise by minimum magnitude', () => {
  const cur = localStorage.getItem('ares_quake_threshold') || '5';
  const v = prompt('Minimum magnitude to alert on:', cur); if (v == null) return;
  const n = parseFloat(v); if (isNaN(n)) return;
  localStorage.setItem('ares_quake_threshold', String(n));
  toast(`Threshold set to M${n}`);
});
document.addEventListener('ares:alert', e => {
  const thresh = parseFloat(localStorage.getItem('ares_quake_threshold') || '0');
  const m = e.detail.text.match(/M(\d+(\.\d+)?)/);
  if (m && parseFloat(m[1]) < thresh) e.stopImmediatePropagation?.();
}, true);
addTool('monitor', '🔊 Alert Sound', 'Toggle audible beep on new alerts', b => {
  soundOn = !soundOn; localStorage.setItem('ares_sound', soundOn ? 'on' : 'off');
  b.classList.toggle('active', soundOn);
});

// live status (data freshness) — refreshes while drawer is open
const freshness = { flights:0, vessels:0, quakes:0, fires:0, conflicts:0 };
const lastCounts = { flights:-1, vessels:-1, quakes:-1, fires:-1, conflicts:-1 };
setInterval(() => {
  const e = viewer.entities.values;
  const counts = {
    flights: e.filter(x=>x.id?.startsWith?.('flight-')).length,
    vessels: e.filter(x=>x.id?.startsWith?.('vessel-')).length,
    quakes: e.filter(x=>x.id?.startsWith?.('quake-')).length,
    conflicts: e.filter(x=>x.id?.startsWith?.('conflict-')).length,
  };
  for (const k of Object.keys(counts)) if (counts[k] !== lastCounts[k]) { freshness[k] = Date.now(); lastCounts[k] = counts[k]; }
  if (drawer.classList.contains('open')) {
    const ago = t => t ? `${Math.max(0,Math.round((Date.now()-t)/1000))}s ago` : 'no data yet';
    document.getElementById('ares-live-status').innerHTML = '<b style="color:#4facde">DATA FRESHNESS</b><br>' +
      Object.entries(freshness).map(([k,t]) => `${k}: ${ago(t)}`).join('<br>');
  }
}, 5000);

// ═══════════════════════════════ NEARBY ═══════════════════════════════
addTool('nearby', '✈ Nearest Airport', 'Closest loaded airport to a clicked point (needs Airports layer on)', async () => {
  const pt = await pickPoint(); if (!pt) return;
  const airports = viewer.entities.values.filter(e => e.id?.startsWith?.('airport-'));
  if (!airports.length) { toast('Enable the Airports layer first'); return; }
  let best = null, bestKm = Infinity;
  for (const a of airports) {
    const p = a.position?.getValue?.(Cesium.JulianDate.now()); if (!p) continue;
    const c = Cesium.Cartographic.fromCartesian(p);
    const km = haversine(pt.lat, pt.lon, Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
    if (km < bestKm) { bestKm = km; best = a; }
  }
  if (best) { viewer.flyTo(best, { duration: 2 }); toast(`${bestKm.toFixed(0)} km away`); }
});
addTool('nearby', '🔌 Nearest Cable Landing', 'Closest submarine cable landing point (needs Submarine Cables layer on)', async () => {
  const pt = await pickPoint(); if (!pt) return;
  const landings = viewer.entities.values.filter(e => e.id?.startsWith?.('landing-'));
  if (!landings.length) { toast('Enable the Submarine Cables layer first'); return; }
  let best = null, bestKm = Infinity;
  for (const l of landings) {
    const p = l.position?.getValue?.(Cesium.JulianDate.now()); if (!p) continue;
    const c = Cesium.Cartographic.fromCartesian(p);
    const km = haversine(pt.lat, pt.lon, Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
    if (km < bestKm) { bestKm = km; best = l; }
  }
  if (best) { viewer.flyTo(best, { duration: 2 }); toast(`${bestKm.toFixed(0)} km away`); }
});
addTool('nearby', '📷 Camera Density', 'Count loaded CCTV cameras within 25km of a click (needs CCTV layer on)', async () => {
  const pt = await pickPoint(); if (!pt) return;
  if (!window._allCamerasRef) { toast('Enable the CCTV layer first'); return; }
  const nearby = [...window._allCamerasRef.values()].filter(cam => haversine(pt.lat, pt.lon, cam.lat, cam.lon) <= 25);
  toast(`${nearby.length} cameras within 25km`);
});
addTool('nearby', "🛰 What's Overhead", 'Nearest tracked satellite to a clicked point (needs Satellites layer on)', async () => {
  const pt = await pickPoint(); if (!pt) return;
  let best = null, bestKm = Infinity;
  for (let i = 0; i < viewer.scene.primitives.length; i++) {
    const p = viewer.scene.primitives.get(i);
    if (!(p instanceof Cesium.PointPrimitiveCollection)) continue;
    for (let j = 0; j < p.length; j++) {
      const sat = p.get(j);
      if (!sat._satRecord || sat.show === false) continue;
      const c = Cesium.Cartographic.fromCartesian(sat.position);
      const km = haversine(pt.lat, pt.lon, Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
      if (km < bestKm) { bestKm = km; best = sat; }
    }
  }
  if (!best) { toast('Enable the Satellites layer first'); return; }
  toast(`${best._satRecord.name}\n${bestKm.toFixed(0)} km ground distance · ${best._satRecord.alt?.toFixed(0)} km altitude`);
});
addTool('nearby', '🌌 Space Weather', 'Current Kp index / solar wind Bz (needs Space Weather layer on)', () => {
  const sw = window._spaceWeather;
  if (!sw) { toast('Enable the Space Weather layer first'); return; }
  toast(`Kp ${sw.kp} · Bz ${sw.bz} nT\n${sw.kp>=7?'Major storm':sw.kp>=5?'Storm — possible aurora':sw.kp>=4?'Unsettled':'Quiet'}`);
});
addTool('nearby', '📜 Historical Quakes', 'Real USGS search by date range and minimum magnitude', async () => {
  const start = prompt('Start date (YYYY-MM-DD):', '2024-01-01'); if (!start) return;
  const end = prompt('End date (YYYY-MM-DD):', new Date().toISOString().slice(0,10)); if (!end) return;
  const minMag = prompt('Minimum magnitude:', '6.5'); if (!minMag) return;
  try {
    const d = await (await fetch(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${start}&endtime=${end}&minmagnitude=${minMag}&orderby=magnitude`)).json();
    const top = (d.features||[]).slice(0,10);
    alert(top.length ? `${d.features.length} found:\n\n` + top.map(f=>`M${f.properties.mag.toFixed(1)} — ${f.properties.place}`).join('\n') : 'No matches');
  } catch { toast('USGS query failed'); }
});

// ═══════════════════════════════ TOOLS & EXPORT ═══════════════════════════════
let areaPts = [], areaMode = false, areaEnt = null;
const areaHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
areaHandler.setInputAction(click => {
  if (!areaMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid); if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  areaPts.push({ lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) });
  if (areaEnt) viewer.entities.remove(areaEnt);
  if (areaPts.length >= 2) areaEnt = viewer.entities.add({ id:'area-poly-'+Date.now(), polygon:{ hierarchy: areaPts.map(p=>Cesium.Cartesian3.fromDegrees(p.lon,p.lat)), material: Cesium.Color.CYAN.withAlpha(0.2), outline:true, outlineColor:Cesium.Color.CYAN } });
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
areaHandler.setInputAction(() => {
  if (!areaMode || areaPts.length < 3) return;
  const avgLat = areaPts.reduce((s,p)=>s+p.lat,0)/areaPts.length;
  const toRad = d => d*Math.PI/180;
  const kmLat = 111.32, kmLon = 111.32*Math.cos(toRad(avgLat));
  const xy = areaPts.map(p => [p.lon*kmLon, p.lat*kmLat]);
  let sum = 0;
  for (let i=0;i<xy.length;i++){ const [x1,y1]=xy[i],[x2,y2]=xy[(i+1)%xy.length]; sum += x1*y2-x2*y1; }
  toast(`Approx area: ${(Math.abs(sum/2)).toFixed(0)} km²`);
}, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
addTool('tools', '📐 Area Calculator', 'Left-click 3+ points to trace a shape, right-click for approximate area', b => {
  areaMode = !areaMode; b.classList.toggle('active', areaMode);
  if (!areaMode) { if (areaEnt) viewer.entities.remove(areaEnt); areaEnt = null; areaPts = []; }
  else toast('Left-click to trace, right-click when done');
});
const alertLog = [];
document.addEventListener('ares:alert', e => alertLog.push({ time: new Date().toISOString(), text: e.detail.text, emergency: !!e.detail.emergency }));
addTool('tools', '📑 Export Alerts CSV', 'Download every alert seen this session', () => {
  if (!alertLog.length) { toast('No alerts logged yet'); return; }
  const rows = ['time,emergency,text', ...alertLog.map(a => `"${a.time}",${a.emergency},"${a.text.replace(/"/g,'""')}"`)];
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' }));
  link.download = `ares-alerts-${Date.now()}.csv`; link.click();
});
addTool('tools', '🖨 Print Report', 'Open a printable summary of stats and briefing', () => {
  const briefing = document.getElementById('world-briefing')?.textContent || '';
  const w = window.open('', '_blank');
  w.document.write(`<html><body style="font-family:monospace;padding:24px"><h2>ARES Report</h2><p>${new Date()}</p><hr><h3>Briefing</h3><p>${escapeHtml(briefing)}</p></body></html>`);
  w.document.close(); w.print();
});
function encodeView() {
  const c = viewer.camera, p = c.positionCartographic;
  return [Cesium.Math.toDegrees(p.longitude).toFixed(4), Cesium.Math.toDegrees(p.latitude).toFixed(4), p.height.toFixed(0), c.heading.toFixed(3), c.pitch.toFixed(3)].join(',');
}
function flyToView(v) {
  viewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(v.lon, v.lat, v.h), orientation: { heading: v.heading, pitch: v.pitch, roll: 0 } });
}
addTool('tools', '⭐ Saved Views', 'Save the current camera view, or list/fly to saved ones (keys 1–9)', () => {
  const action = prompt('Type "save <name>", "list", or "del <name>":'); if (!action) return;
  let views = {}; try { views = JSON.parse(localStorage.getItem('ares_views')) || {}; } catch {}
  if (action.toLowerCase() === 'list') { alert(Object.keys(views).map((n,i)=>`${i+1}. ${n}`).join('\n') || 'No saved views.'); return; }
  const del = action.match(/^del\s+(.+)/i);
  if (del) { delete views[del[1]]; localStorage.setItem('ares_views', JSON.stringify(views)); toast('Deleted'); return; }
  const save = action.match(/^save\s+(.+)/i);
  if (save) {
    const c = viewer.camera, p = c.positionCartographic;
    views[save[1]] = { lon: Cesium.Math.toDegrees(p.longitude), lat: Cesium.Math.toDegrees(p.latitude), h: p.height, heading: c.heading, pitch: c.pitch };
    localStorage.setItem('ares_views', JSON.stringify(views));
    toast(`Saved "${save[1]}" — press ${Object.keys(views).length} to fly back`);
  }
});
document.addEventListener('keydown', e => {
  if (['INPUT','TEXTAREA'].includes(e.target.tagName)) return;
  if (/^[1-9]$/.test(e.key)) {
    let views = {}; try { views = JSON.parse(localStorage.getItem('ares_views')) || {}; } catch {}
    const v = Object.values(views)[+e.key - 1];
    if (v) flyToView(v);
  }
});
addTool('tools', '🔗 Share This View', 'Copy a link that reopens this exact camera position', () => {
  const hash = '#view=' + encodeView();
  history.replaceState(null, '', hash);
  const url = location.origin + location.pathname + hash;
  navigator.clipboard?.writeText(url).then(() => toast('🔗 Link copied'), () => toast(url));
});
(function loadViewFromHash() {
  const m = location.hash.match(/view=([-\d.,]+)/); if (!m) return;
  const [lon, lat, h, heading, pitch] = m[1].split(',').map(Number);
  if ([lon, lat, h].some(Number.isNaN)) return;
  setTimeout(() => viewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, h), orientation: { heading: heading||0, pitch: pitch||-Math.PI/2, roll: 0 } }), 800);
})();
addTool('tools', '📸 Screenshot', 'Save a PNG of the globe', () => {
  viewer.render();
  const a = document.createElement('a');
  a.href = viewer.scene.canvas.toDataURL('image/png');
  a.download = `ares-${Date.now()}.png`; a.click();
});
addTool('tools', '♻ Reset Render', 'Recover if a shader crash freezes the globe', () => {
  try { viewer.useDefaultRenderLoop = true; resetShader(); } catch {}
  toast('♻ Render loop restarted, shader reset');
});
addTool('tools', '🔋 Performance Mode', 'Only render frames on change — reduces GPU/CPU load. May make pulsing markers look static between updates.', b => {
  const on = !viewer.scene.requestRenderMode;
  viewer.scene.requestRenderMode = on;
  viewer.scene.maximumRenderTimeChange = on ? Infinity : 0;
  b.classList.toggle('active', on);
  toast(on ? '🔋 Perf mode on' : '🔋 Perf mode off');
});
addTool('tools', '🗑 Reset All Saved Data', 'Clear pins, saved views, journal notes, and watchlist', () => {
  if (!confirm('This clears pins, saved views, journal notes, watchlist, and geofences from this browser. Continue?')) return;
  ['ares_pins','ares_views','ares_journal','ares_watchlist','ares_geofences'].forEach(k => localStorage.removeItem(k));
  toast('Cleared — reload to see it everywhere');
});

// ═══════════════════════════════ MEDIA ═══════════════════════════════
const TV_CHANNELS = [
  { name: 'Al Jazeera English', handle: 'aljazeeraenglish' },
  { name: 'France 24 English', handle: 'france24_en' },
  { name: 'DW News', handle: 'dwnews' },
  { name: 'Sky News', handle: 'SkyNews' },
  { name: 'NASA', handle: 'NASA' },
  { name: 'Bloomberg Television', handle: 'business' },
];
addTool('media', '📺 Live TV', 'Open a real 24/7 news channel in a new tab', () => {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:940;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center';
  wrap.innerHTML = `<div style="background:#0c0c10;border:1px solid #2a2a38;border-radius:10px;padding:20px;font:12px monospace;color:#ddd;min-width:280px">
    <div style="color:#4facde;margin-bottom:10px">◆ LIVE TV</div>
    ${TV_CHANNELS.map(c=>`<button class="tool-btn tv-open" data-h="${c.handle}" style="display:block;width:100%;margin-bottom:5px">${c.name}</button>`).join('')}
    <div style="text-align:right;margin-top:8px"><button class="field-btn" id="tv-close">Close</button></div></div>`;
  document.body.appendChild(wrap);
  wrap.querySelectorAll('.tv-open').forEach(b => b.onclick = () => window.open(`https://www.youtube.com/@${b.dataset.h}/live`, '_blank'));
  document.getElementById('tv-close').onclick = () => wrap.remove();
});
addTool('media', '📡 WebSDR', 'Open a real public shortwave radio receiver near the current view', () => {
  const c = viewer.camera.positionCartographic;
  const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
  const sdrs = [{n:'Twente NL',lat:52.3,lon:6.9,url:'http://websdr.ewi.utwente.nl:8901/'},{n:'Utah US',lat:41.7,lon:-111.8,url:'http://k7fry.com:8901/'}];
  let best = sdrs[0], bestD = Infinity;
  for (const s of sdrs) { const d = Math.hypot(s.lat-lat, s.lon-lon); if (d < bestD) { bestD = d; best = s; } }
  window.open(best.url, '_blank');
});
addTool('media', '📻 Open Radio Tab', 'Jump to the built-in Radio tab', () => window.switchTab?.('radio'));

// ═══════════════════════════════ PINS (Ctrl+click) & JOURNAL (Notes tab) ═══════════════════════════════
const PINS_KEY = 'ares_pins';
const loadPins = () => { try { return JSON.parse(localStorage.getItem(PINS_KEY)) || []; } catch { return []; } };
const savePins = l => localStorage.setItem(PINS_KEY, JSON.stringify(l));
let pinEnts = [];
function renderPins() {
  pinEnts.forEach(e => viewer.entities.remove(e)); pinEnts = [];
  for (const p of loadPins()) {
    // Both name and description are escaped — Cesium renders entity descriptions as raw HTML,
    // and pins can come back out of localStorage on reload, so this is a real stored-XSS vector otherwise.
    const safeText = escapeHtml(p.text).slice(0, 200);
    pinEnts.push(viewer.entities.add({ id:'pin-'+p.id, name: safeText, position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat), point:{ pixelSize:10, color:Cesium.Color.LIME, outlineColor:Cesium.Color.BLACK, outlineWidth:1 }, description: safeText }));
  }
}
viewer.scene.canvas.addEventListener('click', e => {
  if (!e.ctrlKey) return;
  const rect = viewer.scene.canvas.getBoundingClientRect();
  const cart = viewer.camera.pickEllipsoid(new Cesium.Cartesian2(e.clientX-rect.left, e.clientY-rect.top), viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  const text = prompt('Pin note:'); if (!text) return;
  const pins = loadPins();
  pins.push({ id: Date.now(), lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude), text });
  savePins(pins); renderPins(); toast('📌 Pin dropped');
});
renderPins();

const JOURNAL_KEY = 'ares_journal';
const loadJournal = () => { try { return JSON.parse(localStorage.getItem(JOURNAL_KEY)) || []; } catch { return []; } };
const saveJournal = l => localStorage.setItem(JOURNAL_KEY, JSON.stringify(l));
function renderJournal() {
  const list = document.getElementById('journal-list'); if (!list) return;
  const notes = loadJournal();
  if (!notes.length) { list.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:20px;">No notes yet</div>'; return; }
  list.innerHTML = notes.slice().reverse().map(n => `<div class="journal-item"><span class="ji-del" data-id="${n.id}">✕</span><div class="ji-time">${new Date(n.time).toLocaleString()}</div><div>${escapeHtml(n.text)}</div></div>`).join('');
  list.querySelectorAll('.ji-del').forEach(el => el.onclick = () => { saveJournal(loadJournal().filter(n => n.id !== +el.dataset.id)); renderJournal(); });
}
function addJournalEntry(text) {
  if (!text.trim()) return;
  const notes = loadJournal();
  notes.push({ id: Date.now(), time: Date.now(), text: text.trim() });
  saveJournal(notes); renderJournal();
}
document.getElementById('journal-add-btn')?.addEventListener('click', () => { const i = document.getElementById('journal-input'); addJournalEntry(i.value); i.value = ''; });
document.getElementById('journal-input')?.addEventListener('keydown', e => { if (e.key === 'Enter') { addJournalEntry(e.target.value); e.target.value = ''; } });
document.addEventListener('ares:alert', e => addJournalEntry('⚠ ' + e.detail.text));
renderJournal();