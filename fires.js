import { viewer } from './globe.js';

const FIRES_URL = 'https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&limit=300';
const POLL_INTERVAL_MS = 15 * 60 * 1000;

let pointCollection = null;
let pollTimer = null;
let layerEnabled = true;
let clickHandler = null;

function buildDescription(fire) {
  return `<div style="font-family:'JetBrains Mono',monospace;font-size:13px;line-height:1.6;">
    <div style="color:#ff9d3b;font-size:15px;margin-bottom:6px;">🔥 ${fire.title}</div>
    <div>Date: ${fire.date || '—'}</div>
    <div>Source: <a href="${fire.source || '#'}" target="_blank" style="color:#3ecfff;">View →</a></div>
  </div>`;
}

function renderFireEvents(events) {
  pointCollection.removeAll();
  for (const event of events) {
    for (const geometry of event.geometry || []) {
      if (!geometry.coordinates) continue;
      const [lon, lat] = geometry.coordinates;
      if (Number.isNaN(lon) || Number.isNaN(lat)) continue;
      const point = pointCollection.add({
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        pixelSize: 9,
        color: Cesium.Color.fromCssColorString('#ff9d3b').withAlpha(0.9),
        outlineColor: Cesium.Color.fromCssColorString('#ff3b3b').withAlpha(0.5),
        outlineWidth: 2,
      });
      point._fireData = { title: event.title, date: geometry.date, source: event.sources?.[0]?.url || '—' };
    }
  }
}

function setupClickHandler() {
  clickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  clickHandler.setInputAction((click) => {
    const picked = viewer.scene.pick(click.position);
    // FIX: Cesium returns { primitive, id } — data lives on picked.primitive
    const fd = picked?.primitive?._fireData;
    if (Cesium.defined(picked) && fd) {
      showFirePopup(fd);
      document.dispatchEvent(new CustomEvent('ares:entity-selected', {
        detail: { description: `Active wildfire: ${fd.title} detected on ${fd.date}` }
      }));
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}

function showFirePopup(fireData) {
  const existing = document.getElementById('fire-popup'); if (existing) existing.remove();
  const popup = document.createElement('div');
  popup.id = 'fire-popup';
  popup.style.cssText = 'position:fixed;top:80px;left:50%;transform:translateX(-50%);background:rgba(18,18,26,0.95);border:1px solid #2a2a3a;border-radius:8px;padding:16px 20px;z-index:100;color:#e8e8f0;backdrop-filter:blur(10px);';
  popup.innerHTML = buildDescription(fireData) + `<div style="margin-top:10px;text-align:right;"><button onclick="this.closest('#fire-popup').remove()" style="background:none;border:1px solid #2a2a3a;color:#8888a0;padding:4px 10px;border-radius:4px;cursor:pointer;">Close</button></div>`;
  document.body.appendChild(popup);
}

async function pollFires() {
  if (!layerEnabled || !pointCollection) return;
  try {
    const res = await fetch(FIRES_URL);
    if (!res.ok) return;
    const data = await res.json();
    renderFireEvents(data.events || []);
  } catch (err) { console.error('Fire poll error:', err); }
}

function startFireLayer() {
  layerEnabled = true;
  if (!pointCollection) {
    pointCollection = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());
    pointCollection._fireCollection = true; // FIX: ui.js counts collections with this flag
    setupClickHandler();
  }
  clearInterval(pollTimer);
  pollFires();
  pollTimer = setInterval(pollFires, POLL_INTERVAL_MS);
}

function stopFireLayer() {
  layerEnabled = false;
  clearInterval(pollTimer);
  if (pointCollection) pointCollection.removeAll();
}

document.addEventListener('ares:layer-toggle', (e) => {
  if (e.detail.layer === 'fires') e.detail.active ? startFireLayer() : stopFireLayer();
});

startFireLayer();
export { startFireLayer, stopFireLayer };