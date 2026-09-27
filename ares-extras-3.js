import { viewer } from './globe.js';

function toast3(msg, ms = 3000) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:170px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:70vw';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
const bar3 = document.createElement('div');
bar3.style.cssText = 'position:fixed;right:316px;top:96px;z-index:60;display:flex;flex-direction:row-reverse;flex-wrap:wrap;gap:4px;width:250px;justify-content:flex-start';document.body.appendChild(bar3);
function addBtn3(label, title, fn) {
  const b = document.createElement('button');
  b.className = 'top-btn';
  b.textContent = label; b.title = title;
  b.style.background = 'rgba(6,6,8,0.9)';
  b.onclick = () => fn(b);
  bar3.appendChild(b);
  return b;
}

// ═══ 1. DAY/NIGHT TERMINATOR LINE ═══
function subsolar(date) {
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
function terminatorPoints(sub) {
  const rad = Math.PI / 180, lat1 = sub.lat * rad, lon1 = sub.lon * rad, d = Math.PI / 2;
  const pts = [];
  for (let b = 0; b <= 360; b += 4) {
    const brng = b * rad;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng));
    const lon2 = lon1 + Math.atan2(Math.sin(brng) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
    pts.push(Cesium.Cartesian3.fromDegrees(lon2 / rad, lat2 / rad));
  }
  return pts;
}
let termEntity = null, termOn = false, termTimer = null;
function toggleTerminator(btn) {
  termOn = !termOn;
  btn.classList.toggle('active', termOn);
  if (!termOn) { clearInterval(termTimer); if (termEntity) viewer.entities.remove(termEntity); termEntity = null; return; }
  const update = () => {
    const pts = terminatorPoints(subsolar(new Date()));
    if (!termEntity) {
      termEntity = viewer.entities.add({
        id: 'terminator-line', name: 'Day/night line',
        polyline: { positions: new Cesium.CallbackProperty(() => pts, false), width: 2, material: Cesium.Color.YELLOW.withAlpha(0.5), arcType: Cesium.ArcType.RHUMB },
        description: 'The line between day and night on Earth right now.',
      });
    } else termEntity.polyline.positions = pts;
  };
  update();
  termTimer = setInterval(update, 60000);
  toast3('🌗 Day/night terminator on');
}
addBtn3('🌗 Terminator', 'Show the live day/night boundary', toggleTerminator);

// ═══ 2. FOLLOW MODE — camera tracks the selected moving object ═══
let followOn = false;
function toggleFollow(btn) {
  followOn = !followOn;
  btn.classList.toggle('active', followOn);
  if (followOn) {
    if (viewer.selectedEntity) { viewer.trackedEntity = viewer.selectedEntity; toast3('🎯 Following ' + (viewer.selectedEntity.name || viewer.selectedEntity.id)); }
    else toast3('Select an object first, then click Follow again');
  } else {
    viewer.trackedEntity = undefined;
  }
}
viewer.selectedEntityChanged.addEventListener(e => { if (followOn && e) viewer.trackedEntity = e; });
addBtn3('🎯 Follow', 'Lock camera onto the selected object (T to toggle)', toggleFollow);
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 't' || e.key === 'T') {
    followOn = !followOn;
    if (followOn && viewer.selectedEntity) viewer.trackedEntity = viewer.selectedEntity;
    else viewer.trackedEntity = undefined;
    toast3(followOn ? '🎯 Follow on' : '🎯 Follow off');
  }
});

// ═══ 3. SHAREABLE VIEW LINKS ═══
function encodeView() {
  const c = viewer.camera, p = c.positionCartographic;
  const parts = [
    Cesium.Math.toDegrees(p.longitude).toFixed(4),
    Cesium.Math.toDegrees(p.latitude).toFixed(4),
    p.height.toFixed(0),
    c.heading.toFixed(3),
    c.pitch.toFixed(3),
  ];
  return parts.join(',');
}
function shareView() {
  const hash = '#view=' + encodeView();
  const url = location.origin + location.pathname + hash;
  history.replaceState(null, '', hash);
  navigator.clipboard?.writeText(url).then(
    () => toast3('🔗 Link copied to clipboard'),
    () => toast3('🔗 ' + url)
  );
}
addBtn3('🔗 Share', 'Copy a link to this exact camera view', shareView);
(function loadViewFromHash() {
  const m = location.hash.match(/view=([-\d.,]+)/);
  if (!m) return;
  const [lon, lat, h, heading, pitch] = m[1].split(',').map(Number);
  if ([lon, lat, h].some(Number.isNaN)) return;
  setTimeout(() => {
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat, h),
      orientation: { heading: heading || 0, pitch: pitch || -Math.PI / 2, roll: 0 },
    });
  }, 800);
})();

// ═══ 4. JOURNAL / ANALYST NOTES (uses the NOTES tab in index.html) ═══
const JOURNAL_KEY = 'ares_journal';
const loadJournal = () => { try { return JSON.parse(localStorage.getItem(JOURNAL_KEY)) || []; } catch { return []; } };
const saveJournal = list => localStorage.setItem(JOURNAL_KEY, JSON.stringify(list));
function renderJournal() {
  const list = document.getElementById('journal-list');
  if (!list) return;
  const notes = loadJournal();
  if (!notes.length) { list.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:20px;">No notes yet</div>'; return; }
  list.innerHTML = notes.slice().reverse().map(n => `
    <div class="journal-item">
      <span class="ji-del" data-id="${n.id}">✕</span>
      <div class="ji-time">${new Date(n.time).toLocaleString()}${n.cam ? ` · <a href="#view=${n.cam}" style="color:var(--blue);text-decoration:none">📍view</a>` : ''}</div>
      <div>${n.text.replace(/</g, '&lt;')}</div>
    </div>`).join('');
  list.querySelectorAll('.ji-del').forEach(el => {
    el.onclick = () => { const id = +el.dataset.id; saveJournal(loadJournal().filter(n => n.id !== id)); renderJournal(); };
  });
}
function addJournalEntry(text, attachView) {
  if (!text.trim()) return;
  const notes = loadJournal();
  notes.push({ id: Date.now(), time: Date.now(), text: text.trim(), cam: attachView ? encodeView() : null });
  saveJournal(notes);
  renderJournal();
}
document.getElementById('journal-add-btn')?.addEventListener('click', () => {
  const inp = document.getElementById('journal-input');
  addJournalEntry(inp.value, true);
  inp.value = '';
});
document.getElementById('journal-input')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') { addJournalEntry(e.target.value, true); e.target.value = ''; }
});
renderJournal();
// Also log every alert into the journal automatically, so nothing important is lost
document.addEventListener('ares:alert', e => addJournalEntry('⚠ ' + e.detail.text, false));

// ═══ 5. NEAREST-OBJECT FINDER ═══
let nearestMode = false;
const nearestHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
nearestHandler.setInputAction(click => {
  if (!nearestMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  let best = null, bestDist = Infinity;
  for (const e of viewer.entities.values) {
    const id = String(e.id);
    if (id.startsWith('measure-') || id.startsWith('ring-') || id.startsWith('trail-') || id.startsWith('pin-') || id === 'terminator-line' || id === 'sun-subsolar') continue;
    const pos = e.position?.getValue?.(Cesium.JulianDate.now());
    if (!pos) continue;
    const dist = Cesium.Cartesian3.distance(pos, cart);
    if (dist < bestDist) { bestDist = dist; best = e; }
  }
  if (best) { viewer.selectedEntity = best; toast3(`Nearest object: ${best.name || best.id} (${(bestDist / 1000).toFixed(0)} km away)`); }
  else toast3('No tracked objects loaded yet');
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
addBtn3('📡 Nearest', 'Click the globe to find and select the nearest tracked object', b => {
  nearestMode = !nearestMode;
  b.classList.toggle('active', nearestMode);
  if (nearestMode) toast3('Click anywhere on the globe');
});

// ═══ 6. KEYBOARD SHORTCUT CHEAT SHEET (press ?) ═══
const SHORTCUTS = [
  ['S', 'Cycle visual shader'], ['F', 'Toggle search'], ['G', 'Toggle control room'],
  ['V', 'Toggle voice bar'], ['T', 'Toggle follow on selected object'],
  ['1–9', 'Fly to saved view N'], ['Ctrl+Click', 'Drop a labeled pin'],
  ['Esc', 'Close overlays'], ['?', 'Show this list'],
];
let cheatEl = null;
function toggleCheatSheet() {
  if (cheatEl) { cheatEl.remove(); cheatEl = null; return; }
  cheatEl = document.createElement('div');
  cheatEl.style.cssText = 'position:fixed;inset:0;z-index:950;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center';
  cheatEl.innerHTML = `<div style="background:#0c0c10;border:1px solid #2a2a38;border-radius:10px;padding:20px 26px;font:12px monospace;color:#ddd;min-width:280px">
    <div style="color:#4facde;font-size:13px;margin-bottom:10px">◆ KEYBOARD SHORTCUTS</div>
    ${SHORTCUTS.map(([k, d]) => `<div style="display:flex;justify-content:space-between;gap:20px;padding:4px 0;border-bottom:1px solid #1e1e28"><b style="color:#facc15">${k}</b><span>${d}</span></div>`).join('')}
    <div style="text-align:right;margin-top:12px"><button class="field-btn" id="cheat-close">Close</button></div>
  </div>`;
  document.body.appendChild(cheatEl);
  document.getElementById('cheat-close').onclick = toggleCheatSheet;
}
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === '?') toggleCheatSheet();
});
addBtn3('⌨ Shortcuts', 'Show keyboard shortcuts (?)', toggleCheatSheet);

// ═══ 7. AUTO NIGHT LIGHTS (schedules itself by local time) ═══
let autoNightOn = localStorage.getItem('ares_auto_night') === 'on';
let autoNightTimer = null;
function checkAutoNight() {
  const hr = new Date().getHours();
  const shouldBeNight = hr >= 19 || hr < 6;
  const btn = document.getElementById('nightlights-btn');
  const isNight = btn?.textContent.includes('ON');
  if (shouldBeNight && !isNight) window.toggleNightLights?.();
  if (!shouldBeNight && isNight) window.toggleNightLights?.();
}
const autoNightBtn = addBtn3(autoNightOn ? '🌓 Auto Night: ON' : '🌓 Auto Night: OFF', 'Automatically switch night-lights view by local time of day', b => {
  autoNightOn = !autoNightOn;
  localStorage.setItem('ares_auto_night', autoNightOn ? 'on' : 'off');
  b.textContent = autoNightOn ? '🌓 Auto Night: ON' : '🌓 Auto Night: OFF';
  clearInterval(autoNightTimer);
  if (autoNightOn) { checkAutoNight(); autoNightTimer = setInterval(checkAutoNight, 5 * 60000); }
});
if (autoNightOn) { setTimeout(checkAutoNight, 3000); autoNightTimer = setInterval(checkAutoNight, 5 * 60000); }

// ═══ 8. MINI POSITION MAP (simplified — a graticule + dot, not real map tiles) ═══
const mini = document.createElement('canvas');
mini.width = 180; mini.height = 90;
mini.style.cssText = 'position:fixed;right:316px;bottom:46px;z-index:60;background:#04040a;border:1px solid #2a2a38;border-radius:6px;cursor:pointer';
document.body.appendChild(mini);
const miniCtx = mini.getContext('2d');
function drawMini() {
  miniCtx.clearRect(0, 0, 180, 90);
  miniCtx.strokeStyle = '#1e1e28';
  for (let x = 0; x <= 180; x += 30) { miniCtx.beginPath(); miniCtx.moveTo(x, 0); miniCtx.lineTo(x, 90); miniCtx.stroke(); }
  for (let y = 0; y <= 90; y += 22.5) { miniCtx.beginPath(); miniCtx.moveTo(0, y); miniCtx.lineTo(180, y); miniCtx.stroke(); }
  const cart = viewer.camera.positionCartographic;
  const lon = Cesium.Math.toDegrees(cart.longitude), lat = Cesium.Math.toDegrees(cart.latitude);
  const x = ((lon + 180) / 360) * 180, y = ((90 - lat) / 180) * 90;
  miniCtx.fillStyle = '#ef4444';
  miniCtx.beginPath(); miniCtx.arc(x, y, 4, 0, Math.PI * 2); miniCtx.fill();
  miniCtx.fillStyle = '#606070'; miniCtx.font = '9px monospace';
  miniCtx.fillText(`${lat.toFixed(0)}°,${lon.toFixed(0)}°`, 4, 88);
}
viewer.camera.changed.addEventListener(drawMini);
setInterval(drawMini, 4000);
drawMini();
mini.addEventListener('click', e => {
  const rect = mini.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const lon = (x / 180) * 360 - 180, lat = 90 - (y / 90) * 180;
  viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, 8000000), duration: 2 });
});

// ═══ 9. BLOOM / ATMOSPHERE GLOW TOGGLE ═══
let bloomOn = false, bloomStage = null;
function toggleBloom(btn) {
  bloomOn = !bloomOn;
  btn.classList.toggle('active', bloomOn);
  if (bloomOn) {
    bloomStage = Cesium.PostProcessStageLibrary.createBloomStage();
    bloomStage.enabled = true;
    bloomStage.uniforms.glowOnly = false;
    bloomStage.uniforms.contrast = 128;
    bloomStage.uniforms.brightness = -0.2;
    bloomStage.uniforms.delta = 1;
    bloomStage.uniforms.sigma = 2;
    bloomStage.uniforms.stepSize = 1;
    viewer.scene.postProcessStages.add(bloomStage);
    toast3('✨ Bloom glow on');
  } else if (bloomStage) {
    viewer.scene.postProcessStages.remove(bloomStage);
    bloomStage = null;
  }
}
addBtn3('✨ Bloom', 'Toggle a soft glow post-process effect', toggleBloom);

// ═══ 10. EXPORT INTEL REPORT (stats + briefing + journal as a text file) ═══
function exportReport() {
  const entities = viewer.entities.values;
  const flights = entities.filter(e => e.id?.startsWith?.('flight-')).length;
  const vessels = entities.filter(e => e.id?.startsWith?.('vessel-')).length;
  const quakes = entities.filter(e => e.id?.startsWith?.('quake-')).length;
  const conflicts = entities.filter(e => e.id?.startsWith?.('conflict-')).length;
  const briefing = document.getElementById('world-briefing')?.textContent || '';
  const notes = loadJournal();

  const lines = [
    'ARES INTELLIGENCE REPORT',
    new Date().toString(),
    '='.repeat(40),
    '',
    'LIVE STATS',
    `Flights: ${flights}   Vessels: ${vessels}   Quakes: ${quakes}   Conflicts: ${conflicts}`,
    '',
    'WORLD BRIEFING',
    briefing,
    '',
    'ANALYST NOTES',
    ...(notes.length ? notes.map(n => `[${new Date(n.time).toLocaleString()}] ${n.text}`) : ['(none)']),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ares-report-${Date.now()}.txt`;
  a.click();
  toast3('📄 Report downloaded');
}
addBtn3('📄 Report', 'Download a text report: stats, briefing, and your notes', exportReport);