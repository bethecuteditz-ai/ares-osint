import { viewer } from './globe.js';

function toast6(msg, ms = 4000) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:290px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:75vw';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function makeDock6(style) {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;z-index:60;display:flex;flex-wrap:wrap;gap:4px;width:250px;${style}`;
  document.body.appendChild(el);
  return (label, title, fn) => {
    const b = document.createElement('button');
    b.className = 'top-btn'; b.textContent = label; b.title = title;
    b.style.background = 'rgba(6,6,8,0.9)';
    b.onclick = () => fn(b);
    el.appendChild(b);
    return b;
  };
}
const dockA = makeDock6('top:150px;left:50%;transform:translateX(-50%);justify-content:center'); // top-center-2
const dockB = makeDock6('bottom:90px;left:50%;transform:translateX(-50%);justify-content:center'); // bottom-center-2
const dockC = makeDock6('left:230px;top:74%;flex-direction:column'); // left-lower
const dockD = makeDock6('right:316px;top:74%;flex-direction:column'); // right-lower

async function reverseGeo(lat, lon) {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=6`, { headers: { 'Accept-Language': 'en' } });
    const d = await res.json();
    return { name: d.address?.country || d.display_name || 'Unknown', code: d.address?.country_code?.toUpperCase() || null };
  } catch { return { name: null, code: null }; }
}
async function fetchCountry(name) {
  const res = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fullText=true`);
  if (!res.ok) throw new Error('Country not found');
  const d = await res.json();
  return Array.isArray(d) ? d[0] : d;
}

// ═══ 1. DATA FRESHNESS — when did each layer's data last actually change? ═══
const freshness = { flights: 0, vessels: 0, quakes: 0, fires: 0, conflicts: 0 };
const lastCounts = { flights: -1, vessels: -1, quakes: -1, fires: -1, conflicts: -1 };
let freshPanel = null;
function checkFreshness() {
  const e = viewer.entities.values;
  const counts = {
    flights: e.filter(x => x.id?.startsWith?.('flight-')).length,
    vessels: e.filter(x => x.id?.startsWith?.('vessel-')).length,
    quakes: e.filter(x => x.id?.startsWith?.('quake-')).length,
    conflicts: e.filter(x => x.id?.startsWith?.('conflict-')).length,
  };
  for (const k of Object.keys(counts)) {
    if (counts[k] !== lastCounts[k]) { freshness[k] = Date.now(); lastCounts[k] = counts[k]; }
  }
  if (freshPanel) renderFreshness();
}
setInterval(checkFreshness, 5000);
function renderFreshness() {
  const ago = t => t ? `${Math.max(0, Math.round((Date.now() - t) / 1000))}s ago` : 'no data yet';
  freshPanel.innerHTML = `<div style="color:#4facde;margin-bottom:4px">◆ DATA FRESHNESS</div>` +
    Object.entries(freshness).map(([k, t]) => `<div style="display:flex;justify-content:space-between"><span>${k}</span><b>${ago(t)}</b></div>`).join('');
}
dockA('🕐 Freshness', 'How stale is each live layer right now', b => {
  if (freshPanel) { freshPanel.remove(); freshPanel = null; b.classList.remove('active'); return; }
  freshPanel = document.createElement('div');
  freshPanel.style.cssText = 'position:fixed;top:190px;left:50%;transform:translateX(-50%);z-index:59;background:rgba(6,6,8,.93);border:1px solid #222;border-radius:8px;padding:8px 12px;font:10px monospace;color:#ddd;min-width:180px';
  document.body.appendChild(freshPanel);
  b.classList.add('active');
  renderFreshness();
});

// ═══ 2. DISTANCE & BEARING between two clicked points ═══
let dbMode = false, dbFirst = null;
const dbHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
dbHandler.setInputAction(click => {
  if (!dbMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  const pt = { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) };
  if (!dbFirst) { dbFirst = pt; toast6('First point set — click the second point'); return; }
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(pt.lat - dbFirst.lat), dLon = toRad(pt.lon - dbFirst.lon);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(dbFirst.lat)) * Math.cos(toRad(pt.lat)) * Math.sin(dLon/2)**2;
  const km = R * 2 * Math.asin(Math.sqrt(a));
  const y = Math.sin(dLon) * Math.cos(toRad(pt.lat));
  const x = Math.cos(toRad(dbFirst.lat)) * Math.sin(toRad(pt.lat)) - Math.sin(toRad(dbFirst.lat)) * Math.cos(toRad(pt.lat)) * Math.cos(dLon);
  const bearing = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  toast6(`📐 ${km.toFixed(0)} km, bearing ${bearing.toFixed(0)}° from point A`, 6000);
  dbFirst = null;
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
dockA('📐 Distance+Bearing', 'Click two points for exact distance and compass bearing', b => {
  dbMode = !dbMode; dbFirst = null; b.classList.toggle('active', dbMode);
  if (dbMode) toast6('Click the first point');
});

// ═══ 3. QUICK FLIGHT/VESSEL SEARCH & TRACK ═══
dockA('🔍 Track', 'Find and fly to a specific flight or vessel already loaded', () => {
  const q = prompt('Enter a callsign, vessel name, or partial ID:');
  if (!q) return;
  const ql = q.trim().toLowerCase();
  const match = viewer.entities.values.find(e => {
    if (!(e.id?.startsWith?.('flight-') || e.id?.startsWith?.('vessel-'))) return false;
    if (e.id.toLowerCase().includes(ql)) return true;
    const d = e.description?.getValue ? e.description.getValue(Cesium.JulianDate.now()) : e.description;
    return typeof d === 'string' && d.toLowerCase().includes(ql);
  });
  if (!match) { toast6(`No loaded flight/vessel matches "${q}" — it may not be in range or the layer isn't on`); return; }
  viewer.selectedEntity = match;
  viewer.flyTo(match, { duration: 2 }).catch(() => {});
});

// ═══ 4. COUNTRY COMPARISON (real restcountries + World Bank data, no AI guessing) ═══
dockA('⚖ Compare Countries', 'Side-by-side real stats for two countries', async () => {
  const a = prompt('First country:'); if (!a) return;
  const b = prompt('Second country:'); if (!b) return;
  toast6('Fetching data…');
  try {
    const [ca, cb] = await Promise.all([fetchCountry(a), fetchCountry(b)]);
    const gdp = async cca2 => fetch(`https://api.worldbank.org/v2/country/${cca2}/indicator/NY.GDP.MKTP.CD?format=json&per_page=1`).then(r => r.json()).then(d => d[1]?.[0]?.value).catch(() => null);
    const [ga, gb] = await Promise.all([gdp(ca.cca2), gdp(cb.cca2)]);
    const fmt = n => n == null ? '—' : n >= 1e12 ? `$${(n/1e12).toFixed(1)}T` : `$${(n/1e9).toFixed(0)}B`;
    alert(
      `${ca.name.common} vs ${cb.name.common}\n` +
      `${'-'.repeat(30)}\n` +
      `Population: ${(ca.population/1e6).toFixed(1)}M vs ${(cb.population/1e6).toFixed(1)}M\n` +
      `GDP: ${fmt(ga)} vs ${fmt(gb)}\n` +
      `Area: ${ca.area?.toLocaleString()} km² vs ${cb.area?.toLocaleString()} km²\n` +
      `Capital: ${ca.capital?.[0] || '—'} vs ${cb.capital?.[0] || '—'}`
    );
  } catch (e) { toast6('Lookup failed: ' + e.message); }
});

// ═══ 5. CSV EXPORT OF ALERT LOG ═══
const alertLog = [];
document.addEventListener('ares:alert', e => alertLog.push({ time: new Date().toISOString(), text: e.detail.text, emergency: !!e.detail.emergency }));
dockA('📑 Export Alerts CSV', 'Download every alert seen since this page loaded', () => {
  if (!alertLog.length) { toast6('No alerts logged yet this session'); return; }
  const rows = ['time,emergency,text', ...alertLog.map(a => `"${a.time}",${a.emergency},"${a.text.replace(/"/g,'""')}"`)];
  const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `ares-alerts-${Date.now()}.csv`;
  link.click();
});

// ═══ 6. ROUGH TIMEZONE ESTIMATE (longitude-based — not real IANA boundaries) ═══
let tzMode = false;
const tzHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
tzHandler.setInputAction(click => {
  if (!tzMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  const lon = Cesium.Math.toDegrees(c.longitude);
  const offset = Math.round(lon / 15);
  const utc = new Date();
  const local = new Date(utc.getTime() + offset * 3600000);
  toast6(`🕒 Rough estimate: UTC${offset >= 0 ? '+' : ''}${offset} — local time ≈ ${local.toUTCString().slice(17, 25)}. (Longitude-based approximation, not the real timezone boundary.)`, 7000);
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
dockB('🕒 Rough Timezone', 'Approximate local time at a clicked point (longitude-based estimate)', b => {
  tzMode = !tzMode; b.classList.toggle('active', tzMode);
  if (tzMode) toast6('Click a point on the globe');
});

// ═══ 7. NEIGHBORING / BORDER COUNTRIES ═══
dockB('🗺 Border Countries', 'List the real neighboring countries of any country', async () => {
  const name = prompt('Country name:'); if (!name) return;
  try {
    const c = await fetchCountry(name);
    if (!c.borders?.length) { alert(`${c.name.common} has no land borders (or is an island nation).`); return; }
    const res = await fetch(`https://restcountries.com/v3.1/alpha?codes=${c.borders.join(',')}`);
    const neighbors = await res.json();
    alert(`${c.name.common} borders:\n` + neighbors.map(n => `• ${n.name.common}`).join('\n'));
  } catch (e) { toast6('Lookup failed: ' + e.message); }
});

// ═══ 8. RECENT SEARCH HISTORY ═══
const SEARCH_HIST_KEY = 'ares_search_history';
function logSearch(q) {
  if (!q?.trim()) return;
  let h = []; try { h = JSON.parse(localStorage.getItem(SEARCH_HIST_KEY)) || []; } catch {}
  h = [q, ...h.filter(x => x !== q)].slice(0, 15);
  localStorage.setItem(SEARCH_HIST_KEY, JSON.stringify(h));
}
document.getElementById('search-main-input')?.addEventListener('keydown', e => { if (e.key === 'Enter') logSearch(e.target.value); });
dockB('🕓 Search History', 'See your last 15 searches', () => {
  let h = []; try { h = JSON.parse(localStorage.getItem(SEARCH_HIST_KEY)) || []; } catch {}
  alert(h.length ? 'Recent searches:\n' + h.map((q, i) => `${i + 1}. ${q}`).join('\n') : 'No search history yet — try the top-bar Search first.');
});

// ═══ 9. QUAKE ALERT THRESHOLD (reduce noise — only alert on magnitude ≥ N) ═══
const QUAKE_THRESH_KEY = 'ares_quake_threshold';
dockB('🌋 Quake Threshold', 'Only get alerted for earthquakes at or above a magnitude you choose', () => {
  const cur = localStorage.getItem(QUAKE_THRESH_KEY) || '5';
  const v = prompt('Minimum magnitude to alert on (earthquakes.js already alerts at M5+; raise it to reduce noise):', cur);
  if (v == null) return;
  const n = parseFloat(v);
  if (isNaN(n)) return;
  localStorage.setItem(QUAKE_THRESH_KEY, String(n));
  toast6(`Threshold set to M${n}. This filters the on-screen toast only — earthquakes.js still logs everything to the Alert Feed panel.`);
});
document.addEventListener('ares:alert', e => {
  const thresh = parseFloat(localStorage.getItem(QUAKE_THRESH_KEY) || '0');
  const m = e.detail.text.match(/M(\d+(\.\d+)?)/);
  if (m && parseFloat(m[1]) < thresh) e.stopImmediatePropagation?.();
}, true);

// ═══ 10. CAMERA DENSITY NEAR A POINT ═══
let camDensityMode = false;
const camHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
camHandler.setInputAction(click => {
  if (!camDensityMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart || !window._allCamerasRef) { toast6('Enable the CCTV layer first'); return; }
  const c = Cesium.Cartographic.fromCartesian(cart);
  const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
  const R = 6371, toRad = d => d * Math.PI / 180;
  const nearby = [...window._allCamerasRef.values()].filter(cam => {
    const dLat = toRad(cam.lat - lat), dLon = toRad(cam.lon - lon);
    const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat)) * Math.cos(toRad(cam.lat)) * Math.sin(dLon/2)**2;
    return R * 2 * Math.asin(Math.sqrt(a)) <= 25;
  });
  toast6(`📷 ${nearby.length} cameras within 25km of this point`, 5000);
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
dockC('📷 Camera Density', 'Click a point to count nearby CCTV cameras (needs CCTV layer on)', b => {
  camDensityMode = !camDensityMode; b.classList.toggle('active', camDensityMode);
  if (camDensityMode) toast6('Click a point on the globe');
});

// ═══ 11. HISTORICAL EARTHQUAKE SEARCH (real USGS query, not just today) ═══
dockC('📜 Historical Quakes', 'Search USGS for past earthquakes by date and minimum magnitude', async () => {
  const start = prompt('Start date (YYYY-MM-DD):', '2024-01-01'); if (!start) return;
  const end = prompt('End date (YYYY-MM-DD):', new Date().toISOString().slice(0, 10)); if (!end) return;
  const minMag = prompt('Minimum magnitude:', '6.5'); if (!minMag) return;
  toast6('Querying USGS…');
  try {
    const res = await fetch(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${start}&endtime=${end}&minmagnitude=${minMag}&orderby=magnitude`);
    const d = await res.json();
    const top = (d.features || []).slice(0, 10);
    if (!top.length) { toast6('No matching earthquakes found'); return; }
    alert(`Top matches (${d.features.length} total found):\n\n` +
      top.map(f => `M${f.properties.mag.toFixed(1)} — ${f.properties.place} — ${new Date(f.properties.time).toLocaleDateString()}`).join('\n'));
  } catch (e) { toast6('USGS query failed: ' + e.message); }
});

// ═══ 12. CURRENCY CONVERTER (real ECB rates via frankfurter.app, free, no key) ═══
dockC('💱 Currency', 'Convert an amount between two real currencies (live ECB rates)', async () => {
  const amt = prompt('Amount:', '100'); if (!amt) return;
  const from = prompt('From currency (e.g. USD):', 'USD'); if (!from) return;
  const to = prompt('To currency (e.g. EUR):', 'EUR'); if (!to) return;
  try {
    const res = await fetch(`https://api.frankfurter.app/latest?amount=${amt}&from=${from.toUpperCase()}&to=${to.toUpperCase()}`);
    const d = await res.json();
    const val = d.rates?.[to.toUpperCase()];
    if (val == null) { toast6('Unknown currency code'); return; }
    toast6(`💱 ${amt} ${from.toUpperCase()} = ${val.toFixed(2)} ${to.toUpperCase()} (ECB rate, ${d.date})`, 6000);
  } catch (e) { toast6('Conversion failed: ' + e.message); }
});

// ═══ 13. PUBLIC HOLIDAY LOOKUP for wherever the camera is (real, date.nager.at) ═══
dockC('🎉 Holidays Here', 'Real public holidays this year for the country under the camera', async () => {
  const c = viewer.camera.positionCartographic;
  const { name, code } = await reverseGeo(Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
  if (!code) { toast6('Could not identify a country here'); return; }
  try {
    const res = await fetch(`https://date.nager.at/api/v3/publicholidays/${new Date().getFullYear()}/${code}`);
    if (!res.ok) { toast6(`No holiday data available for ${name}`); return; }
    const list = await res.json();
    const upcoming = list.filter(h => new Date(h.date) >= new Date()).slice(0, 5);
    alert(`${name} — next public holidays:\n\n` + (upcoming.length ? upcoming.map(h => `${h.date} — ${h.localName}`).join('\n') : 'None remaining this year in this dataset.'));
  } catch (e) { toast6('Holiday lookup failed: ' + e.message); }
});

// ═══ 14. MOON PHASE (real synodic-month calculation) ═══
dockD('🌙 Moon Phase', "Today's real moon phase", () => {
  const synodic = 29.53058867;
  const known = Date.UTC(2000, 0, 6, 18, 14); // known new moon reference
  const days = (Date.now() - known) / 86400000;
  const phase = ((days % synodic) + synodic) % synodic;
  const pct = phase / synodic;
  const names = ['🌑 New Moon', '🌒 Waxing Crescent', '🌓 First Quarter', '🌔 Waxing Gibbous', '🌕 Full Moon', '🌖 Waning Gibbous', '🌗 Last Quarter', '🌘 Waning Crescent'];
  const idx = Math.round(pct * 8) % 8;
  toast6(`${names[idx]} — ${(pct * 100).toFixed(0)}% through the lunar cycle`, 6000);
});

// ═══ 15. MARKET-OPEN INDICATOR (real hours/timezones; holidays not accounted for) ═══
const MARKETS = [
  { name: 'NYSE', tz: 'America/New_York', open: 9.5, close: 16 },
  { name: 'LSE', tz: 'Europe/London', open: 8, close: 16.5 },
  { name: 'Tokyo (TSE)', tz: 'Asia/Tokyo', open: 9, close: 15 },
];
dockD('🏦 Markets Open?', 'Real trading-hours check for NYSE/LSE/TSE (holidays not accounted for)', () => {
  const lines = MARKETS.map(m => {
    const now = new Date();
    const local = new Date(now.toLocaleString('en-US', { timeZone: m.tz }));
    const day = local.getDay();
    const hourFloat = local.getHours() + local.getMinutes() / 60;
    const isWeekday = day >= 1 && day <= 5;
    const isOpen = isWeekday && hourFloat >= m.open && hourFloat < m.close;
    return `${m.name}: ${isOpen ? '🟢 OPEN' : '🔴 CLOSED'} (local time ${local.toTimeString().slice(0,5)})`;
  });
  alert(lines.join('\n') + '\n\n(Public holidays are not factored in.)');
});

// ═══ 16. US SEVERE WEATHER ALERTS (real, free, National Weather Service) ═══
dockD('⛈ NWS Alerts', 'Real active severe-weather alerts near the current camera view (US only)', async () => {
  const c = viewer.camera.positionCartographic;
  const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
  if (lat < 24 || lat > 50 || lon < -125 || lon > -66) { toast6('NWS only covers the continental US — fly there first'); return; }
  try {
    const res = await fetch(`https://api.weather.gov/alerts/active?point=${lat.toFixed(2)},${lon.toFixed(2)}`);
    const d = await res.json();
    const active = d.features || [];
    if (!active.length) { toast6('✅ No active NWS alerts here'); return; }
    alert(`Active NWS alerts here:\n\n` + active.slice(0, 5).map(a => `⚠ ${a.properties.event}: ${a.properties.headline}`).join('\n\n'));
  } catch (e) { toast6('NWS lookup failed: ' + e.message); }
});

// ═══ 17. FLIGHT/VESSEL WATCHLIST — alerts you when a tracked ID reappears ═══
const WATCH_KEY = 'ares_watchlist';
const loadWatch = () => { try { return JSON.parse(localStorage.getItem(WATCH_KEY)) || []; } catch { return []; } };
const saveWatch = w => localStorage.setItem(WATCH_KEY, JSON.stringify(w));
const watchSeen = new Set();
function scanWatchlist() {
  const list = loadWatch();
  if (!list.length) return;
  for (const e of viewer.entities.values) {
    if (!(e.id?.startsWith?.('flight-') || e.id?.startsWith?.('vessel-'))) continue;
    for (const term of list) {
      if (e.id.toLowerCase().includes(term.toLowerCase()) && !watchSeen.has(e.id)) {
        watchSeen.add(e.id);
        document.dispatchEvent(new CustomEvent('ares:alert', { detail: { text: `👁 Watchlist hit: ${e.id.replace(/^(flight|vessel)-/, '')}`, emergency: false } }));
      }
    }
  }
}
let watchTimer = null;
dockD('👁 Watchlist', 'Get alerted when a specific flight callsign or vessel name/MMSI appears on the globe', b => {
  const action = prompt('Type "add <term>" to watch something, or "list" to see your watchlist, or "clear" to reset:');
  if (!action) return;
  const list = loadWatch();
  if (action.toLowerCase() === 'list') { alert(list.length ? list.join('\n') : 'Watchlist is empty.'); return; }
  if (action.toLowerCase() === 'clear') { saveWatch([]); watchSeen.clear(); toast6('Watchlist cleared'); return; }
  const m = action.match(/^add\s+(.+)/i);
  if (m) {
    list.push(m[1].trim());
    saveWatch(list);
    toast6(`👁 Now watching for "${m[1].trim()}"`);
    if (!watchTimer) watchTimer = setInterval(scanWatchlist, 15000);
  }
});