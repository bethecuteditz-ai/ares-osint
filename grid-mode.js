let overlayEl=null, layout=3, currentCameras=[], availableCameras=[], expandedIndex=null, isOpen=false;

function injectStyles() {
  const style=document.createElement('style');
  style.textContent=`
    #ares-grid-overlay{position:fixed;inset:0;background:#05050a;z-index:200;display:none;flex-direction:column;font-family:'JetBrains Mono',monospace;}
    #ares-grid-overlay.open{display:flex;}
    #ares-grid-header{display:flex;align-items:center;justify-content:space-between;padding:12px 20px;border-bottom:1px solid #2a2a3a;color:#e8e8f0;}
    #ares-grid-header .title{font-size:14px;letter-spacing:1px;color:#3ecfff;}
    #ares-grid-header .controls{display:flex;gap:8px;}
    #ares-grid-header button{background:none;border:1px solid #2a2a3a;color:#8888a0;padding:6px 12px;border-radius:6px;cursor:pointer;font-size:12px;}
    #ares-grid-header button.active,#ares-grid-header button:hover{color:#3ecfff;border-color:#3ecfff;}
    #ares-grid-body{flex:1;display:grid;gap:4px;padding:4px;}
    .ares-grid-cell{position:relative;background:#000;border-radius:4px;overflow:hidden;cursor:pointer;border:1px solid #1a1a24;}
    .ares-grid-cell.expanded{position:fixed;inset:60px 4px 4px 4px;z-index:210;}
    .ares-grid-cell video,.ares-grid-cell img{width:100%;height:100%;object-fit:cover;display:block;}
    .ares-grid-cell .label{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent,rgba(0,0,0,0.85));color:#e8e8f0;font-size:11px;padding:16px 8px 6px;}
    .ares-grid-cell .empty-msg{display:flex;align-items:center;justify-content:center;height:100%;color:#4a4a5a;font-size:11px;}
    .ares-grid-cell .slot-number{position:absolute;top:6px;left:6px;background:rgba(0,0,0,0.6);color:#3ecfff;font-size:10px;padding:2px 6px;border-radius:4px;}
  `;
  document.head.appendChild(style);
}

function ensureOverlay() {
  if (overlayEl) return overlayEl;
  overlayEl=document.createElement('div'); overlayEl.id='ares-grid-overlay';
  overlayEl.innerHTML=`<div id="ares-grid-header"><div class="title">◆ ARES CONTROL ROOM</div><div class="controls"><button id="grid-layout-2x2">2×2</button><button id="grid-layout-3x3" class="active">3×3</button><button id="grid-close-btn">✕ Close (ESC)</button></div></div><div id="ares-grid-body"></div>`;
  document.body.appendChild(overlayEl);
  document.getElementById('grid-layout-2x2').onclick=()=>setLayout(2);
  document.getElementById('grid-layout-3x3').onclick=()=>setLayout(3);
  document.getElementById('grid-close-btn').onclick=closeGrid;
  return overlayEl;
}

function setLayout(n) { layout=n; document.getElementById('grid-layout-2x2').classList.toggle('active',n===2); document.getElementById('grid-layout-3x3').classList.toggle('active',n===3); renderGrid(); }

function buildCellMedia(camera) {
  if (!camera) return `<div class="empty-msg">No feed assigned</div>`;
  if (camera.stream_url?.includes('.m3u8')) return `<video autoplay muted playsinline data-hls-src="${camera.stream_url}"></video>`;
  if (camera.image_url) return `<img data-refresh-src="${camera.image_url}" src="${camera.image_url}" />`;
  if (camera.embed_url) return `<iframe src="${camera.embed_url}" style="width:100%;height:100%;border:none;" allowfullscreen></iframe>`;
  return `<div class="empty-msg">No live feed available</div>`;
}

function renderGrid() {
  const body=document.getElementById('ares-grid-body'); if (!body) return;
  body.style.gridTemplateColumns=`repeat(${layout},1fr)`; body.style.gridTemplateRows=`repeat(${layout},1fr)`; body.innerHTML='';
  const intervals=[];
  for (let i=0;i<layout*layout;i++) {
    const camera=currentCameras[i]||null;
    const cell=document.createElement('div'); cell.className='ares-grid-cell'; cell.dataset.index=i;
    cell.innerHTML=`<span class="slot-number">${i+1}</span>${buildCellMedia(camera)}${camera?`<div class="label">${camera.name}</div>`:''}`;
    cell.addEventListener('click',()=>toggleExpand(i)); body.appendChild(cell);
    const video=cell.querySelector('video[data-hls-src]');
    if (video) { const src=video.dataset.hlsSrc; if (window.Hls&&Hls.isSupported()) { const hls=new Hls(); hls.loadSource(src); hls.attachMedia(video); } else if (video.canPlayType('application/vnd.apple.mpegurl')) { video.src=src; } video.play().catch(()=>{}); }
    const img=cell.querySelector('img[data-refresh-src]');
    if (img) { const base=img.dataset.refreshSrc; intervals.push(setInterval(()=>{ img.src=`${base}${base.includes('?')?'&':'?'}t=${Date.now()}`; },5000)); }
  }
  overlayEl._refreshIntervals=intervals;
}

function toggleExpand(index) {
  const cells=document.querySelectorAll('.ares-grid-cell');
  if (expandedIndex===index) { cells.forEach((c)=>{ c.classList.remove('expanded'); c.style.display=''; }); expandedIndex=null; }
  else { cells.forEach((c,i)=>{ c.classList.toggle('expanded',i===index); c.style.display=i===index?'block':'none'; }); expandedIndex=index; }
}

function swapFeed(slotIndex) {
  if (!isOpen||!availableCameras.length) return;
  const current=currentCameras[slotIndex];
  const idx=current?availableCameras.findIndex((c)=>c.id===current.id):-1;
  currentCameras[slotIndex]=availableCameras[(idx+1)%availableCameras.length];
  renderGrid();
  if (expandedIndex!==null) { const cells=document.querySelectorAll('.ares-grid-cell'); cells.forEach((c,i)=>{ c.classList.toggle('expanded',i===expandedIndex); c.style.display=i===expandedIndex?'block':'none'; }); }
}

function clearIntervals() { overlayEl?._refreshIntervals?.forEach(clearInterval); if (overlayEl) overlayEl._refreshIntervals=[]; }

function openGrid(cameras) { ensureOverlay(); currentCameras=cameras.slice(0,layout*layout); expandedIndex=null; isOpen=true; overlayEl.classList.add('open'); renderGrid(); }
function closeGrid() { if (!overlayEl) return; clearIntervals(); overlayEl.classList.remove('open'); isOpen=false; expandedIndex=null; }
function setAvailableCameras(cameras) { availableCameras=cameras; }

document.addEventListener('keydown',(e)=>{
  if ((e.key==='g'||e.key==='G')&&!isTypingInInput(e.target)) { if (isOpen) closeGrid(); else if (availableCameras.length) openGrid(availableCameras.slice(0,layout*layout)); return; }
  if (e.key==='Escape'&&isOpen) { if (expandedIndex!==null) toggleExpand(expandedIndex); else closeGrid(); return; }
  if (isOpen&&/^[1-9]$/.test(e.key)) swapFeed(parseInt(e.key,10)-1);
});

function isTypingInInput(target) { return target.tagName==='INPUT'||target.tagName==='TEXTAREA'; }

injectStyles();
export { openGrid, closeGrid, setAvailableCameras };