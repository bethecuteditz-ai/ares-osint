import { viewer } from './globe.js';

const now = () => Cesium.JulianDate.now();
const plain = h => String(h || '').replace(/<\/(div|p)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/\n\s*\n/g, '\n').trim();
const descOf = e => { const d = e?.description; return d?.getValue ? d.getValue(now()) : d; };
const FONT = '11px "JetBrains Mono",monospace';

function toast(msg, ms = 3500) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = `position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:${FONT};pointer-events:none;max-width:70vw`;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// Double-click on a dot would lock the camera to it — disable
viewer.screenSpaceEventHandler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

// ═══ TOOLBAR ═══
const bar = document.createElement('div');
bar.style.cssText = 'position:fixed;left:230px;top:96px;z-index:60;display:flex;flex-direction:row;flex-wrap:wrap;gap:4px;width:250px;align-content:flex-start';
document.body.appendChild(bar);

function addBtn(label, title, fn) {
  const b = document.createElement('button');
  b.className = 'top-btn';
  b.textContent = label;
  b.title = title;
  b.style.background = 'rgba(6,6,8,0.9)';
  b.onclick = () => fn(b);
  bar.appendChild(b);
  return b;
}

// ═══ MENUS ═══
let menuEl = null;
const closeMenu = () => { menuEl?.remove(); menuEl = null; };
function openMenu(btn, items) {
  const wasOpen = menuEl && menuEl._for === btn;
  closeMenu();
  if (wasOpen) return;
  const r = btn.getBoundingClientRect();
  menuEl = document.createElement('div');
  menuEl._for = btn;
  menuEl.style.cssText = `position:fixed;left:${r.right + 6}px;top:${r.top}px;z-index:70;background:rgba(6,6,8,.97);border:1px solid #2a2a38;border-radius:8px;padding:4px;min-width:180px;max-height:50vh;overflow:auto;font:${FONT}`;
  for (const [label, fn, onContext] of items) {
    const d = document.createElement('div');
    d.textContent = label;
    d.style.cssText = 'padding:6px 10px;cursor:pointer;color:#c8c8d8;border-radius:4px';
    d.onmouseover = () => d.style.background = 'rgba(79,172,222,.15)';
    d.onmouseout = () => d.style.background = '';
    d.onclick = () => { closeMenu(); fn(); };
    if (onContext) d.oncontextmenu = e => { e.preventDefault(); closeMenu(); onContext(); };
    menuEl.appendChild(d);
  }
  document.body.appendChild(menuEl);
}
document.addEventListener('mousedown', e => {
  if (menuEl && !menuEl.contains(e.target) && !bar.contains(e.target)) closeMenu();
});

// ═══ LAYER PRESETS ═══
const PRESETS = {
  '⚔ Conflict watch': ['conflicts', 'military', 'gpsjam', 'earthquakes', 'ships'],
  '🌋 Disasters':      ['earthquakes', 'fires', 'disasters', 'hurricanes', 'weather'],
  '✈ Travel':          ['flights', 'airports', 'weather', 'airquality'],
  '🔌 Infrastructure': ['cables', 'nuclear', 'powerplants', 'airports'],
  '🛰 Space':          ['satellites', 'space-live', 'spaceweather'],
  '🌐 Clean globe':    [],
};
function applyPreset(list) {
  document.querySelectorAll('.layer-item[data-layer]').forEach(el => {
    const want = list.includes(el.dataset.layer);
    if (want === el.classList.contains('active')) return;
    el.classList.toggle('active', want);
    document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer: el.dataset.layer, active: want } }));
  });
}
addBtn('🎛 Presets', 'One-click layer sets', b =>
  openMenu(b, Object.entries(PRESETS).map(([n, l]) => [n, () => { applyPreset(l); toast(`Preset: ${n}`); }])));

// ═══ SAVED VIEWS (keys 1-9 fly to them; right-click a view to delete) ═══
const VIEWS_KEY = 'ares_views';
const loadViews = () => { try { return JSON.parse(localStorage.getItem(VIEWS_KEY)) || {}; } catch { return {}; } };
const flyView = v => viewer.camera.flyTo({
  destination: Cesium.Cartesian3.fromDegrees(v.lon, v.lat, v.h),
  orientation: { heading: v.heading, pitch: v.pitch, roll: 0 }, duration: 2,
});
function saveView() {
  const name = prompt('Name this view:');
  if (!name) return;
  const c = viewer.camera, p = c.positionCartographic;
  const v = loadViews();
  v[name] = { lon: Cesium.Math.toDegrees(p.longitude), lat: Cesium.Math.toDegrees(p.latitude), h: p.height, heading: c.heading, pitch: c.pitch };
  localStorage.setItem(VIEWS_KEY, JSON.stringify(v));
  toast(`⭐ Saved "${name}" (press ${Object.keys(v).length} to fly back)`);
}
addBtn('⭐ Views', 'Saved camera views', b => {
  const v = loadViews();
  openMenu(b, [
    ['＋ Save current view', saveView],
    ...Object.entries(v).map(([n, view], i) => [
      `${i + 1}. ${n}`, () => flyView(view),
      () => { if (confirm(`Delete "${n}"?`)) { delete v[n]; localStorage.setItem(VIEWS_KEY, JSON.stringify(v)); } },
    ]),
  ]);
});
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (/^[1-9]$/.test(e.key)) {
    const v = Object.values(loadViews())[+e.key - 1];
    if (v) flyView(v);
  }
});

// ═══ MEASURE TOOL ═══
let measuring = false, mPts = [], mEnts = [];
const clearMeasure = () => { mEnts.forEach(e => viewer.entities.remove(e)); mEnts = []; mPts = []; };
const mHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
mHandler.setInputAction(click => {
  if (!measuring) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  if (mPts.length >= 2) clearMeasure();
  mPts.push(cart);
  mEnts.push(viewer.entities.add({
    id: 'measure-pt-' + Math.random(), description: 'Measure point', position: cart,
    point: { pixelSize: 8, color: Cesium.Color.CYAN, disableDepthTestDistance: Number.POSITIVE_INFINITY },
  }));
  if (mPts.length === 2) {
    const a = Cesium.Cartographic.fromCartesian(mPts[0]), b = Cesium.Cartographic.fromCartesian(mPts[1]);
    const g = new Cesium.EllipsoidGeodesic(a, b);
    const km = g.surfaceDistance / 1000;
    const mid = g.interpolateUsingFraction(0.5);
    mEnts.push(viewer.entities.add({
      id: 'measure-line-' + Math.random(), description: 'Measure line',
      polyline: { positions: mPts.slice(), width: 2, arcType: Cesium.ArcType.GEODESIC, material: Cesium.Color.CYAN },
    }));
    mEnts.push(viewer.entities.add({
      id: 'measure-lbl-' + Math.random(), description: 'Measure label',
      position: Cesium.Cartesian3.fromRadians(mid.longitude, mid.latitude),
      label: {
        text: `${km.toFixed(0)} km · ${(km / 1.852).toFixed(0)} nm · ~${(km / 900).toFixed(1)} h by jet`,
        font: '13px monospace', showBackground: true, fillColor: Cesium.Color.WHITE,
        pixelOffset: new Cesium.Cartesian2(0, -18), disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    }));
  }
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
addBtn('📏 Measure', 'Click two points on the globe', b => {
  measuring = !measuring;
  b.classList.toggle('active', measuring);
  viewer.scene.canvas.style.cursor = measuring ? 'crosshair' : '';
  if (!measuring) clearMeasure(); else toast('Click two points on the globe');
});

// ═══ AUTO TOUR (biggest quakes + biggest conflict zones) ═══
let touring = false, tourTimer = null, tourBtn = null;
function tourTargets() {
  const top = (prefix, n) => viewer.entities.values
    .filter(e => e.id?.startsWith?.(prefix) && e._baseRadius)
    .sort((a, b) => b._baseRadius - a._baseRadius).slice(0, n);
  return [...top('quake-', 3), ...top('conflict-', 3)];
}
function stopTour() { touring = false; clearTimeout(tourTimer); tourBtn?.classList.remove('active'); }
function tourStep(list, i) {
  if (!touring) return;
  const e = list[i % list.length];
  const c = e.position?.getValue(now());
  if (c) {
    const p = Cesium.Cartographic.fromCartesian(c);
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(Cesium.Math.toDegrees(p.longitude), Cesium.Math.toDegrees(p.latitude), 1.8e6), duration: 3 });
    toast('🎬 ' + plain(descOf(e)).replace(/\n/g, ' · ').slice(0, 100), 7000);
  }
  tourTimer = setTimeout(() => tourStep(list, i + 1), 9000);
}
tourBtn = addBtn('🎬 Tour', 'Auto-fly to the biggest quakes and conflict zones', b => {
  if (touring) { stopTour(); return; }
  const list = tourTargets();
  if (!list.length) { toast('No quake/conflict data loaded yet — try again in a moment'); return; }
  touring = true; b.classList.add('active');
  tourStep(list, 0);
});
viewer.scene.canvas.addEventListener('mousedown', () => { if (touring) stopTour(); });

// ═══ SCREENSHOT (globe only) ═══
addBtn('📸 Shot', 'Save a PNG of the globe', () => {
  viewer.render();
  const a = document.createElement('a');
  a.href = viewer.scene.canvas.toDataURL('image/png');
  a.download = `ares-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  a.click();
  toast('📸 Screenshot saved');
});

// ═══ MY LOCATION ═══
addBtn('📍 Me', 'Fly to my location', () => {
  navigator.geolocation?.getCurrentPosition(
    p => viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(p.coords.longitude, p.coords.latitude, 400000), duration: 2.5 }),
    () => toast('Location permission denied'));
});

// ═══ OBJECT INFO CARD (entity descriptions were invisible before) ═══
const card = document.createElement('div');
card.style.cssText = `position:fixed;right:316px;top:60px;width:300px;z-index:350;display:none;background:rgba(6,6,8,.97);border:1px solid #2a2a38;border-radius:10px;padding:12px;font:12px "JetBrains Mono",monospace;color:#c8c8d8;max-height:65vh;overflow:auto`;
document.body.appendChild(card);

viewer.selectedEntityChanged.addEventListener(entity => {
  const d = entity && descOf(entity);
  if (!d || String(entity.id).startsWith('measure-')) { card.style.display = 'none'; return; }
  const text = plain(d);
  card.innerHTML = '';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;justify-content:space-between;margin-bottom:8px;color:#4facde';
  head.innerHTML = '<span>◆ OBJECT</span>';
  const x = document.createElement('span');
  x.textContent = '✕'; x.style.cursor = 'pointer';
  x.onclick = () => { card.style.display = 'none'; viewer.selectedEntity = undefined; };
  head.appendChild(x);
  const body = document.createElement('div');
  body.style.cssText = 'white-space:pre-line;line-height:1.6;margin-bottom:10px';
  body.textContent = text;
  const ai = document.createElement('button');
  ai.className = 'field-btn'; ai.textContent = '🤖 Analyze with AI';
  const out = document.createElement('div');
  out.style.cssText = 'margin-top:10px;white-space:pre-wrap;line-height:1.5;font-size:11px';
  ai.onclick = async () => {
    out.textContent = 'Analyzing…';
    out.textContent = await window.callAI(`In 3 short sentences, give an intelligence-style analysis of this map object and why it matters:\n${text}`);
  };
  card.append(head, body, ai, out);
  card.style.display = 'block';
});