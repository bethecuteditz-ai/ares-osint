import { viewer } from './globe.js';

function toast4(msg, ms = 3500) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:210px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:70vw';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
const bar4 = document.createElement('div');
bar4.style.cssText = 'position:fixed;right:316px;bottom:160px;z-index:60;display:flex;flex-direction:row-reverse;flex-wrap:wrap;gap:4px;width:250px;justify-content:flex-start';document.body.appendChild(bar4);
function addBtn4(label, title, fn) {
  const b = document.createElement('button');
  b.className = 'top-btn';
  b.textContent = label; b.title = title;
  b.style.background = 'rgba(6,6,8,0.9)';
  b.onclick = () => fn(b);
  bar4.appendChild(b);
  return b;
}

// ═══ LIVE TV — opens the real channel's live page (embeds are usually blocked by news orgs) ═══
const TV_CHANNELS = [
  { name: 'Al Jazeera English', handle: 'aljazeeraenglish' },
  { name: 'France 24 English', handle: 'france24_en' },
  { name: 'DW News', handle: 'dwnews' },
  { name: 'Sky News', handle: 'SkyNews' },
  { name: 'NASA', handle: 'NASA' },
  { name: 'Bloomberg Television', handle: 'business' },
];
function openTV() {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:940;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center';
  wrap.innerHTML = `
    <div style="background:#0c0c10;border:1px solid #2a2a38;border-radius:10px;padding:20px;font:12px monospace;color:#ddd;min-width:300px">
      <div style="color:#4facde;font-size:13px;margin-bottom:12px">◆ LIVE TV — opens in a new tab</div>
      ${TV_CHANNELS.map(c => `<button class="top-btn tv-open" data-h="${c.handle}" style="display:block;width:100%;margin-bottom:6px;text-align:left">${c.name}</button>`).join('')}
      <div style="margin-top:10px;text-align:right"><button class="field-btn" id="tv-close">Close</button></div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.querySelectorAll('.tv-open').forEach(b => b.onclick = () => window.open(`https://www.youtube.com/@${b.dataset.h}/live`, '_blank'));
  document.getElementById('tv-close').onclick = () => wrap.remove();
}
addBtn4('📺 TV', 'Open a live 24/7 news channel in a new tab', openTV);
// ═══════════════════════════════════════════════════════════════
// 2. EMERGENCY SQUAWK DETECTOR — 7500 hijack / 7600 lost comms / 7700 emergency
// ═══════════════════════════════════════════════════════════════
const SQUAWK_CODES = { '7500': 'HIJACK', '7600': 'RADIO FAILURE', '7700': 'GENERAL EMERGENCY' };
const seenSquawks = new Set();
function scanSquawks() {
  for (const e of viewer.entities.values) {
    if (!e.id?.startsWith?.('flight-')) continue;
    const raw = e.description?.getValue ? e.description.getValue(Cesium.JulianDate.now()) : e.description;
    const text = typeof raw === 'string' ? raw : '';
    const m = text.match(/Squawk[:\s]*([0-9]{4})/i);
    if (!m) continue;
    const code = m[1];
    if (SQUAWK_CODES[code] && !seenSquawks.has(e.id + code)) {
      seenSquawks.add(e.id + code);
      document.dispatchEvent(new CustomEvent('ares:alert', {
        detail: { text: `🚨 SQUAWK ${code} (${SQUAWK_CODES[code]}) — ${e.id.replace('flight-', '')}`, emergency: true }
      }));
      window._showEmergencyBanner?.(`SQUAWK ${code}: ${SQUAWK_CODES[code]} — ${e.id.replace('flight-', '')}`);
      viewer.flyTo(e, { duration: 2 }).catch(() => {});
    }
  }
}
let squawkOn = false, squawkTimer = null;
addBtn4('🚨 Squawk Watch', 'Auto-detect 7500/7600/7700 emergency codes', b => {
  squawkOn = !squawkOn;
  b.classList.toggle('active', squawkOn);
  if (squawkOn) { squawkTimer = setInterval(scanSquawks, 8000); scanSquawks(); toast4('Watching for emergency squawk codes'); }
  else clearInterval(squawkTimer);
});

// ═══════════════════════════════════════════════════════════════
// 3. EMERGENCY BROADCAST BANNER — full-width flash on critical events
// ═══════════════════════════════════════════════════════════════
const banner = document.createElement('div');
banner.style.cssText = 'position:fixed;top:44px;left:0;right:0;z-index:980;background:#7a1010;color:#fff;font:13px monospace;font-weight:700;text-align:center;padding:10px;display:none;letter-spacing:1px;box-shadow:0 4px 20px rgba(0,0,0,.6)';
document.body.appendChild(banner);
window._showEmergencyBanner = function(text) {
  banner.textContent = `⚠ EMERGENCY BROADCAST — ${text}`;
  banner.style.display = 'block';
  banner.style.animation = 'aresBannerFlash 1s ease-in-out 3';
  clearTimeout(banner._t);
  banner._t = setTimeout(() => { banner.style.display = 'none'; }, 12000);
};
const bannerStyle = document.createElement('style');
bannerStyle.textContent = '@keyframes aresBannerFlash { 0%,100%{background:#7a1010} 50%{background:#c41414} }';
document.head.appendChild(bannerStyle);
document.addEventListener('ares:alert', e => { if (e.detail.emergency) window._showEmergencyBanner(e.detail.text); });

// ═══════════════════════════════════════════════════════════════
// 4. VESSEL LOITERING DETECTOR — flags ships that barely move (suspicious near infra)
// ═══════════════════════════════════════════════════════════════
const loiterHistory = new Map();
const LOITER_RADIUS_KM = 3, LOITER_SAMPLES = 6, LOITER_INTERVAL_MS = 5 * 60000;
let loiterOn = false, loiterTimer = null;
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
  return R * 2 * Math.asin(Math.sqrt(a));
}
function scanLoitering() {
  for (const e of viewer.entities.values) {
    if (!e.id?.startsWith?.('vessel-')) continue;
    const pos = e.position?.getValue?.(Cesium.JulianDate.now());
    if (!pos) continue;
    const c = Cesium.Cartographic.fromCartesian(pos);
    const lat = Cesium.Math.toDegrees(c.latitude), lon = Cesium.Math.toDegrees(c.longitude);
    let h = loiterHistory.get(e.id);
    if (!h) { h = []; loiterHistory.set(e.id, h); }
    h.push({ lat, lon, t: Date.now() });
    if (h.length > LOITER_SAMPLES) h.shift();
    if (h.length === LOITER_SAMPLES) {
      const spread = Math.max(...h.map(p => haversine(h[0].lat, h[0].lon, p.lat, p.lon)));
      if (spread < LOITER_RADIUS_KM && !e._loiterFlagged) {
        e._loiterFlagged = true;
        document.dispatchEvent(new CustomEvent('ares:alert', {
          detail: { text: `⚓ Vessel loitering: ${e.id.replace('vessel-', '')} — within ${LOITER_RADIUS_KM}km for ${(LOITER_SAMPLES * LOITER_INTERVAL_MS / 3600000).toFixed(1)}h`, emergency: false }
        }));
      }
      if (spread >= LOITER_RADIUS_KM) e._loiterFlagged = false;
    }
  }
}
addBtn4('⚓ Loiter Watch', 'Flag vessels barely moving for hours (possible transfer / anchoring)', b => {
  loiterOn = !loiterOn;
  b.classList.toggle('active', loiterOn);
  if (loiterOn) { loiterTimer = setInterval(scanLoitering, LOITER_INTERVAL_MS); toast4('Watching for loitering vessels (checks every 5 min)'); }
  else { clearInterval(loiterTimer); loiterHistory.clear(); }
});

// ═══════════════════════════════════════════════════════════════
// 5. SIGINT DETECTOR PANEL — aggregate live threat signals into one readout
// ═══════════════════════════════════════════════════════════════
const sigPanel = document.createElement('div');
sigPanel.style.cssText = 'position:fixed;left:230px;top:96px;z-index:59;width:200px;background:rgba(6,6,8,.93);border:1px solid #222;border-radius:8px;padding:8px 10px;font:10px monospace;color:#ddd;display:none';
document.body.appendChild(sigPanel);
let sigOn = false, sigTimer = null;
function renderSignalPanel() {
  const darkVessels = [...viewer.entities.values].filter(e => e.id?.startsWith?.('vessel-') && e.point?.color?.getValue?.()?.equals?.(Cesium.Color.fromCssColorString('#ff3b3b'))).length;
  const jamZones = [...viewer.entities.values].filter(e => e.id?.startsWith?.('gpsjam-')).length;
  const quakes = [...viewer.entities.values].filter(e => e.id?.startsWith?.('quake-')).length;
  const conflicts = [...viewer.entities.values].filter(e => e.id?.startsWith?.('conflict-')).length;
  const score = darkVessels * 2 + jamZones + conflicts * 3 + (quakes > 20 ? 5 : 0);
  const level = score > 40 ? ['SEVERE', '#ef4444'] : score > 20 ? ['ELEVATED', '#fb923c'] : score > 8 ? ['GUARDED', '#facc15'] : ['LOW', '#4ade80'];
  sigPanel.innerHTML = `
    <div style="color:#4facde;margin-bottom:6px">◆ SIGINT DETECTOR</div>
    <div style="display:flex;justify-content:space-between"><span>AIS-dark vessels</span><b>${darkVessels}</b></div>
    <div style="display:flex;justify-content:space-between"><span>GPS jam zones</span><b>${jamZones}</b></div>
    <div style="display:flex;justify-content:space-between"><span>Conflict events</span><b>${conflicts}</b></div>
    <div style="display:flex;justify-content:space-between"><span>Active quakes</span><b>${quakes}</b></div>
    <div style="margin-top:6px;padding-top:6px;border-top:1px solid #222;display:flex;justify-content:space-between">
      <span>THREAT SCORE</span><b style="color:${level[1]}">${score} · ${level[0]}</b>
    </div>`;
}
addBtn4('🛰 SIGINT', 'Aggregated live threat-signal readout', b => {
  sigOn = !sigOn;
  b.classList.toggle('active', sigOn);
  sigPanel.style.display = sigOn ? 'block' : 'none';
  if (sigOn) { renderSignalPanel(); sigTimer = setInterval(renderSignalPanel, 10000); }
  else clearInterval(sigTimer);
});

// ═══════════════════════════════════════════════════════════════
// 6. WEBSDR — real shortwave radio receivers, tuned to nearest public station
// ═══════════════════════════════════════════════════════════════
// A short curated list of long-running public WebSDR receivers around the world.
const WEBSDRS = [
  { name: 'Twente, Netherlands', lat: 52.3, lon: 6.9, url: 'http://websdr.ewi.utwente.nl:8901/' },
  { name: 'Northern Utah, USA', lat: 41.7, lon: -111.8, url: 'http://k7fry.com:8901/' },
  { name: 'Kiwi SDR Network (directory)', lat: 0, lon: 0, url: 'http://sdr.hu/' },
];
function openWebSDR() {
  const cart = viewer.camera.positionCartographic;
  const lat = Cesium.Math.toDegrees(cart.latitude), lon = Cesium.Math.toDegrees(cart.longitude);
  let best = WEBSDRS[WEBSDRS.length - 1], bestD = Infinity;
  for (const s of WEBSDRS.slice(0, -1)) {
    const d = Math.hypot(s.lat - lat, s.lon - lon);
    if (d < bestD) { bestD = d; best = s; }
  }
  window.open(best.url, '_blank');
  toast4(`📡 Opening ${best.name} — a real public shortwave radio receiver`);
}
addBtn4('📡 WebSDR', 'Open a live shortwave radio receiver near your current map view', openWebSDR);

// ═══════════════════════════════════════════════════════════════
// 7. CCTV CHANNEL SURF — auto-cycles the Control Room like scanning TV channels
// ═══════════════════════════════════════════════════════════════
let surfOn = false, surfTimer = null;
addBtn4('🎚 Channel Surf', 'Auto-cycle Control Room camera pages every 6s', b => {
  surfOn = !surfOn;
  b.classList.toggle('active', surfOn);
  if (surfOn) {
    window.openControlRoom?.();
    surfTimer = setInterval(() => window.crPage?.(1), 6000);
    toast4('🎚 Surfing camera feeds — open Control Room to watch');
  } else clearInterval(surfTimer);
});

// ═══════════════════════════════════════════════════════════════
// 8. RADIO SCANNER MODE — auto-advances through the loaded radio station list
// ═══════════════════════════════════════════════════════════════
let scannerOn = false, scannerTimer = null, scannerIdx = 0;
function scannerTick() {
  const items = document.querySelectorAll('#radio-list .radio-item');
  if (!items.length) return;
  scannerIdx = (scannerIdx + 1) % items.length;
  items[scannerIdx].click();
}
addBtn4('📻 Radio Scan', 'Auto-advance through the current radio station list every 15s', b => {
  scannerOn = !scannerOn;
  b.classList.toggle('active', scannerOn);
  if (scannerOn) {
    window.switchTab?.('radio');
    scannerTimer = setInterval(scannerTick, 15000);
    toast4('📻 Scanning stations — load a search first if the list is empty');
  } else clearInterval(scannerTimer);
});

// ═══════════════════════════════════════════════════════════════
// 9. EVENT CLUSTER DETECTOR — flags when quakes/conflicts bunch up geographically
// ═══════════════════════════════════════════════════════════════
let clusterOn = false, clusterTimer = null;
const clusterSeen = new Set();
function scanClusters() {
  const points = [...viewer.entities.values].filter(e => e.id?.startsWith?.('quake-') || e.id?.startsWith?.('conflict-'))
    .map(e => { const p = e.position?.getValue?.(Cesium.JulianDate.now()); if (!p) return null;
      const c = Cesium.Cartographic.fromCartesian(p);
      return { id: e.id, lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) }; })
    .filter(Boolean);
  const CLUSTER_RADIUS_KM = 300, CLUSTER_MIN = 5;
  for (let i = 0; i < points.length; i++) {
    const near = points.filter(p => haversine(points[i].lat, points[i].lon, p.lat, p.lon) < CLUSTER_RADIUS_KM);
    if (near.length >= CLUSTER_MIN) {
      const key = Math.round(points[i].lat / 3) + ',' + Math.round(points[i].lon / 3);
      if (!clusterSeen.has(key)) {
        clusterSeen.add(key);
        setTimeout(() => clusterSeen.delete(key), 30 * 60000);
        document.dispatchEvent(new CustomEvent('ares:alert', {
          detail: { text: `🧬 Event cluster detected: ${near.length} quake/conflict events within ${CLUSTER_RADIUS_KM}km near ${points[i].lat.toFixed(1)},${points[i].lon.toFixed(1)}`, emergency: false }
        }));
      }
      break;
    }
  }
}
addBtn4('🧬 Cluster Watch', 'Detect geographic clustering of quakes and conflict events', b => {
  clusterOn = !clusterOn;
  b.classList.toggle('active', clusterOn);
  if (clusterOn) { clusterTimer = setInterval(scanClusters, 60000); scanClusters(); toast4('Watching for event clustering'); }
  else clearInterval(clusterTimer);
});

// ═══════════════════════════════════════════════════════════════
// 10. NEWS TRIPWIRE — scans loaded headlines for high-severity keywords
// ═══════════════════════════════════════════════════════════════
const TRIPWIRE_WORDS = ['nuclear', 'invasion', 'missile strike', 'declares war', 'martial law', 'coup', 'mass casualty', 'evacuation order'];
const tripwireSeen = new Set();
let tripwireOn = false, tripwireTimer = null;
function scanNewsTripwire() {
  document.querySelectorAll('#news-feed .nc-title').forEach(el => {
    const text = el.textContent.toLowerCase();
    const hit = TRIPWIRE_WORDS.find(w => text.includes(w));
    if (hit && !tripwireSeen.has(text)) {
      tripwireSeen.add(text);
      document.dispatchEvent(new CustomEvent('ares:alert', {
        detail: { text: `🗞 Tripwire "${hit}": ${el.textContent.slice(0, 80)}`, emergency: true }
      }));
    }
  });
}
addBtn4('🗞 News Tripwire', 'Flag loaded headlines containing high-severity keywords', b => {
  tripwireOn = !tripwireOn;
  b.classList.toggle('active', tripwireOn);
  if (tripwireOn) { tripwireTimer = setInterval(scanNewsTripwire, 20000); scanNewsTripwire(); toast4('Watching loaded headlines for tripwire keywords'); }
  else clearInterval(tripwireTimer);
});