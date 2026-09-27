import { viewer } from './globe.js';
import { cachedFetchText } from './cache-fetch.js';

const CELESTRAK_URLS = {
  active: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle',
  stations: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle',
};
const MAX_SATS = 400;
const RECOMPUTE_MS = 8000;
const TLE_CACHE_TTL = 2 * 60 * 60 * 1000; // Celestrak TLEs don't meaningfully change faster than this

let worker = null;
let pointCollection = null;
const pointsById = new Map();
let loaded = false;

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker('./sat-worker.js', { type: 'module' });
  worker.onmessage = (e) => {
    if (e.data.type === 'loaded') {
      const el = document.getElementById('lc-sats');
      if (el) el.textContent = e.data.count;
    } else if (e.data.type === 'positions') {
      renderPositions(e.data.data);
    }
  };
  return worker;
}

function buildDesc(r) {
  const type = r.isISS ? '🛸 International Space Station' : r.isTiangong ? '🛸 Tiangong Space Station' : '🛰️ Satellite';
  return `<div style="font-family:'JetBrains Mono',monospace;font-size:13px;line-height:1.8;">
    <div style="color:${r.isISS || r.isTiangong ? '#ffd700' : '#e8e8f0'};font-size:14px;margin-bottom:8px;">${type}</div>
    <div><b>Name:</b> ${r.name}</div>
    <div><b>NORAD ID:</b> ${r.id}</div>
    <div><b>Altitude:</b> ${r.alt?.toFixed(1) ?? '—'} km</div>
    <div><b>Velocity:</b> ${r.speed?.toFixed(2) ?? '—'} km/s</div>
  </div>`;
}

function renderPositions(list) {
  if (!pointCollection) return;
  const seen = new Set();
  for (const r of list) {
    seen.add(r.id);
    const pos = Cesium.Cartesian3.fromDegrees(r.lon, r.lat, r.alt * 1000);
    let pt = pointsById.get(r.id);
    if (!pt) {
      pt = pointCollection.add({
        position: pos,
        pixelSize: r.isISS || r.isTiangong ? 14 : 2.5,
        color: r.isISS ? Cesium.Color.fromCssColorString('#ffd700') :
               r.isTiangong ? Cesium.Color.fromCssColorString('#ff9d3b') :
               Cesium.Color.WHITE.withAlpha(0.7),
        outlineColor: Cesium.Color.WHITE.withAlpha(0.2),
        outlineWidth: r.isISS || r.isTiangong ? 2 : 0,
      });
      pointsById.set(r.id, pt);
    } else {
      pt.position = pos;
      pt.show = true;
    }
    pt._satRecord = r;
  }
  for (const [id, pt] of pointsById) if (!seen.has(id)) pt.show = false;
}

function setupClick() {
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction((click) => {
    const picked = viewer.scene.pick(click.position);
    const pt = picked?.primitive;
    if (Cesium.defined(picked) && pt?._satRecord) {
      showPopup(pt._satRecord);
      document.dispatchEvent(new CustomEvent('ares:entity-selected', {
        detail: { description: `Satellite ${pt._satRecord.name}, NORAD ${pt._satRecord.id}, altitude ${pt._satRecord.alt?.toFixed(0)}km` }
      }));
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}

function showPopup(r) {
  document.getElementById('sat-popup')?.remove();
  const popup = document.createElement('div');
  popup.id = 'sat-popup';
  popup.style.cssText = 'position:fixed;top:80px;left:50%;transform:translateX(-50%);background:rgba(18,18,26,0.96);border:1px solid #2a2a3a;border-radius:10px;padding:18px 22px;z-index:200;color:#e8e8f0;backdrop-filter:blur(12px);min-width:280px;';
  popup.innerHTML = buildDesc(r) + `<div style="margin-top:12px;text-align:right;"><button onclick="this.closest('#sat-popup').remove()" style="background:none;border:1px solid #2a2a3a;color:#8888a0;padding:5px 12px;border-radius:5px;cursor:pointer;">Close</button></div>`;
  document.body.appendChild(popup);
}

async function startSatelliteLayer() {
  const w = ensureWorker();
  if (!pointCollection) {
    pointCollection = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());
    setupClick();
  }
  if (!loaded) {
    loaded = true;
    try {
      const [activeTLE, stationsTLE] = await Promise.all([
        cachedFetchText(CELESTRAK_URLS.active, TLE_CACHE_TTL),
        cachedFetchText(CELESTRAK_URLS.stations, TLE_CACHE_TTL),
      ]);
      w.postMessage({ type: 'load', activeTLE, stationsTLE, maxSats: MAX_SATS, recomputeMs: RECOMPUTE_MS });
    } catch (err) {
      console.warn('Satellite TLE fetch failed:', err.message);
      loaded = false;
    }
  } else {
    w.postMessage({ type: 'resume', recomputeMs: RECOMPUTE_MS });
  }
}

function stopSatelliteLayer() {
  worker?.postMessage({ type: 'stop' });
  for (const pt of pointsById.values()) pt.show = false;
}

document.addEventListener('ares:layer-toggle', (e) => {
  if (e.detail.layer === 'satellites') e.detail.active ? startSatelliteLayer() : stopSatelliteLayer();
});

export { startSatelliteLayer, stopSatelliteLayer };