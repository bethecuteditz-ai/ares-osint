// sat-worker.js — all TLE parsing and SGP4 propagation runs here, off the main thread.
import * as satellite from 'https://cdn.jsdelivr.net/npm/satellite.js@5.0.0/+esm';

const ISS_NORAD = '25544';
const TIANGONG_NORAD = '48274';
let satRecords = [];
let tickTimer = null;

function parseTLE(text) {
  const lines = text.trim().split('\n').map(l => l.trim());
  const records = [];
  for (let i = 0; i < lines.length - 2; i += 3) {
    const name = lines[i], line1 = lines[i + 1], line2 = lines[i + 2];
    if (!line1?.startsWith('1 ') || !line2?.startsWith('2 ')) continue;
    try {
      const satrec = satellite.twoline2satrec(line1, line2);
      const noradId = line1.substring(2, 7).trim();
      records.push({ name: name.trim(), noradId, satrec, isISS: noradId === ISS_NORAD, isTiangong: noradId === TIANGONG_NORAD });
    } catch {}
  }
  return records;
}

function tick() {
  const now = new Date();
  const gmst = satellite.gstime(now);
  const out = [];
  for (const r of satRecords) {
    const pv = satellite.propagate(r.satrec, now);
    if (!pv.position || !pv.velocity) continue;
    const geo = satellite.eciToGeodetic(pv.position, gmst);
    const lon = satellite.degreesLong(geo.longitude);
    const lat = satellite.degreesLat(geo.latitude);
    const alt = geo.height;
    if (isNaN(lon) || isNaN(lat) || isNaN(alt)) continue;
    const speed = Math.sqrt(pv.velocity.x ** 2 + pv.velocity.y ** 2 + pv.velocity.z ** 2);
    out.push({ id: r.noradId, name: r.name, isISS: r.isISS, isTiangong: r.isTiangong, lon, lat, alt, speed });
  }
  postMessage({ type: 'positions', data: out });
}

self.onmessage = (e) => {
  const { type } = e.data;
  if (type === 'load') {
    const { activeTLE, stationsTLE, maxSats, recomputeMs } = e.data;
    const all = [...parseTLE(activeTLE || ''), ...parseTLE(stationsTLE || '')];
    const seen = new Set();
    const deduped = all.filter(r => { if (seen.has(r.noradId)) return false; seen.add(r.noradId); return true; });
    const highlighted = deduped.filter(r => r.isISS || r.isTiangong);
    const rest = deduped.filter(r => !r.isISS && !r.isTiangong);
    satRecords = [...highlighted, ...rest.slice(0, (maxSats || 400) - highlighted.length)];
    postMessage({ type: 'loaded', count: satRecords.length });
    tick();
    clearInterval(tickTimer);
    tickTimer = setInterval(tick, recomputeMs || 8000);
  } else if (type === 'stop') {
    clearInterval(tickTimer);
    tickTimer = null;
  } else if (type === 'resume') {
    if (satRecords.length && !tickTimer) { tick(); tickTimer = setInterval(tick, e.data.recomputeMs || 8000); }
  }
};