import { viewer } from './globe.js';

const IMG_PROXY = 'https://images.weserv.nl/?url=';

const CATEGORY_COLORS = {
  traffic: '#3ecfff', beach: '#2dd4bf', airport: '#a78bfa',
  port: '#1e40af', city: '#facc15', nature: '#4ade80',
  weather: '#9ca3af', faa: '#f472b6',
};
const STATUS_COLORS = { green:'#4ade80', yellow:'#facc15', red:'#ef4444', unknown:'#facc15' };

let billboardCollection = null;
let allCameras = new Map();
let activeCategories = new Set(Object.keys(CATEGORY_COLORS));
let layerEnabled = false;
let statusTimer = null;
const iconCache = new Map();

window._allCamerasRef = allCameras;
window._showCamPopup  = showCameraPopup;

// ── Icon builder ──────────────────────────────────────────────────────────────
function buildIcon(category, status) {
  const key = `${category}_${status}`;
  if (iconCache.has(key)) return iconCache.get(key);

  const c = document.createElement('canvas');
  c.width = 40; c.height = 40;
  const ctx = c.getContext('2d');
  const color = CATEGORY_COLORS[category] || '#facc15';

  const grad = ctx.createRadialGradient(20,20,8,20,20,19);
  grad.addColorStop(0, 'transparent');
  grad.addColorStop(1, color + '44');
  ctx.beginPath(); ctx.arc(20,20,19,0,Math.PI*2);
  ctx.fillStyle = grad; ctx.fill();

  ctx.beginPath(); ctx.arc(20,20,11,0,Math.PI*2);
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,0.7)'; ctx.lineWidth=1.5; ctx.stroke();

  ctx.fillStyle='#060608'; ctx.fillRect(13,16,14,8); ctx.strokeStyle=color; ctx.lineWidth=0.8; ctx.strokeRect(13,16,14,8);
  ctx.beginPath(); ctx.arc(20,20,3,0,Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.9)'; ctx.fill();
  ctx.beginPath(); ctx.arc(20,20,1.5,0,Math.PI*2); ctx.fillStyle='#060608'; ctx.fill();
  ctx.fillStyle=color; ctx.fillRect(24,14,3,3);

  const sColor = STATUS_COLORS[status] || STATUS_COLORS.unknown;
  ctx.beginPath(); ctx.arc(31,9,5,0,Math.PI*2);
  ctx.fillStyle=sColor; ctx.fill();
  ctx.strokeStyle='#060608'; ctx.lineWidth=1.5; ctx.stroke();

  iconCache.set(key, c.toDataURL());
  return iconCache.get(key);
}

function proxyUrl(url) {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  return `${IMG_PROXY}${encodeURIComponent(url)}&n=0&output=webp&q=80`;
}

// cache-bust helper that works whether or not the URL already has a query
function bust(url) { return url + (url.includes('?') ? '&' : '?') + '_=' + Date.now(); }

// ── SOURCE 1: Singapore LTA ───────────────────────────────────────────────────
async function fetchSingapore() {
  const cameras = [];
  try {
    const res = await fetch('https://api.data.gov.sg/v1/transport/traffic-images');
    if (!res.ok) throw new Error('Singapore failed');
    const data = await res.json();
    for (const cam of data.items?.[0]?.cameras || []) {
      cameras.push({
        id:        `sg-${cam.camera_id}`,
        name:      `Singapore ${cam.camera_id}`,
        lat:       parseFloat(cam.location.latitude),
        lon:       parseFloat(cam.location.longitude),
        category:  'traffic',
        source:    'Singapore LTA',
        image_url: cam.image,
        proxied:   false,
      });
    }
  } catch {}
  console.log(`Singapore: ${cameras.length}`);
  return cameras;
}

// ── SOURCE 2: TfL London (real data only — random fallback removed) ──────────
async function fetchTfL() {
  const cameras = [];
  try {
    const res = await fetch('https://api.tfl.gov.uk/Place/Type/JamCam');
    if (!res.ok) throw new Error('TfL failed');
    const data = await res.json();
    for (const place of data) {
      const imgProp = place.additionalProperties?.find(p => p.key === 'imageUrl');
      if (!imgProp?.value) continue;
      cameras.push({
        id:        `tfl-${place.id}`,
        name:      place.commonName || 'London Camera',
        lat:       place.lat,
        lon:       place.lon,
        category:  'traffic',
        source:    'TfL London',
        image_url: imgProp.value,
        proxied:   true,
      });
    }
  } catch {}
  console.log(`TfL: ${cameras.length}`);
  return cameras;
}

// ── SOURCE 3: NYC DOT (live API only — fake fill/guessed seeds removed) ──────
async function fetchNYC() {
  const cameras = [];
  try {
    const res = await fetch('https://webcams.nyctmc.org/api/cameras?showDisabled=false');
    if (res.ok) {
      const d = await res.json();
      const list = d.cameras || d || [];
      list.forEach(cam => {
        const lat = parseFloat(cam.Latitude || cam.latitude);
        const lon = parseFloat(cam.Longitude || cam.longitude);
        const id  = cam.ID || cam.id;
        if (!lat || !lon || !id) return;
        cameras.push({
          id:`nycdot-${id}`, name:cam.Name||`NYC Camera ${id}`,
          lat, lon, category:'traffic', source:'NYC DOT',
          image_url:`https://webcams.nyctmc.org/cameras/get_camera_image.php?cameraId=${id}`,
          proxied:true,
        });
      });
    }
  } catch {}
  console.log(`NYC: ${cameras.length}`);
  return cameras;
}

// ── SOURCE 4: Caltrans ────────────────────────────────────────────────────────
async function fetchCaltrans() {
  const cameras = [];
  const districts = ['d3','d4','d5','d6','d7','d8','d10','d11','d12'];
  await Promise.all(districts.map(async d => {
    try {
      const res = await fetch(`https://cwwp2.dot.ca.gov/data/${d}/cctv/cctvStatus${d.toUpperCase()}.json`);
      if (!res.ok) return;
      const data = await res.json();
      for (const entry of data.data || []) {
        const cctv = entry.cctv;
        if (!cctv?.location?.latitude || cctv?.inService !== 'true') continue;
        const imgUrl = cctv.imageData?.static?.currentImageURL;
        cameras.push({
          id:        `caltrans-${d}-${cctv.index}`,
          name:      cctv.location.nearbyPlace || `Caltrans ${d.toUpperCase()} ${cctv.index}`,
          lat:       parseFloat(cctv.location.latitude),
          lon:       parseFloat(cctv.location.longitude),
          category:  'traffic',
          source:    `Caltrans ${d.toUpperCase()}`,
          image_url: imgUrl || null,
          stream_url:cctv.imageData?.streamingVideoURL || null,
          proxied:   false,
        });
      }
    } catch {}
  }));
  console.log(`Caltrans: ${cameras.length}`);
  return cameras;
}

// ── SOURCE 5: DriveBC ─────────────────────────────────────────────────────────
async function fetchDriveBC() {
  const cameras = [];
  try {
    const res = await fetch('https://www.drivebc.ca/api/cameras/?format=json&limit=2000');
    if (!res.ok) throw new Error('DriveBC failed');
    const data = await res.json();
    for (const cam of data.results || data || []) {
      const lat = parseFloat(cam.lat || cam.latitude);
      const lon = parseFloat(cam.lon || cam.longitude || cam.lng);
      if (!lat || !lon) continue;
      cameras.push({
        id:        `drivebc-${cam.id}`,
        name:      cam.caption || cam.name || `BC Camera ${cam.id}`,
        lat, lon, category:'traffic', source:'DriveBC BC',
        image_url: cam.links?.imageSource || cam.image || null,
        proxied:   true,
      });
    }
  } catch {}
  console.log(`DriveBC: ${cameras.length}`);
  return cameras;
}

// ── SOURCE 6: Iowa DOT ────────────────────────────────────────────────────────
async function fetchIowaDOT() {
  const cameras = [];
  try {
    const res = await fetch('https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/Traffic_Cameras/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=1000');
    if (!res.ok) throw new Error('Iowa DOT failed');
    const data = await res.json();
    for (const f of data.features || []) {
      const [lon, lat] = f.geometry.coordinates;
      const p = f.properties;
      cameras.push({
        id:        `iowa-${p.CAMERA_ID || p.OBJECTID}`,
        name:      p.CAMERA_NAME || 'Iowa DOT Camera',
        lat, lon, category:'traffic', source:'Iowa DOT',
        image_url: p.CAMERA_URL || p.IMAGE_URL || null,
        proxied:   true,
      });
    }
  } catch {}
  console.log(`Iowa DOT: ${cameras.length}`);
  return cameras;
}

// ── SOURCE 7: Windy (NEEDS an API key — disabled unless you add one) ─────────
const WINDY_KEY = ''; // put your Windy Webcams API key here to enable
async function fetchWindy() {
  if (!WINDY_KEY) return [];
  const cameras = [];
  const regions = [
    {lat:40.71,lon:-74.01},{lat:51.50,lon:-0.12},{lat:48.85,lon:2.35},
    {lat:35.68,lon:139.69},{lat:-33.87,lon:151.21},{lat:55.75,lon:37.62},
    {lat:28.61,lon:77.21},{lat:-23.55,lon:-46.63},{lat:19.43,lon:-99.13},
    {lat:30.04,lon:31.24},{lat:1.35,lon:103.82},{lat:25.20,lon:55.27},
  ];
  const results = await Promise.allSettled(regions.map(async r => {
    try {
      const res = await fetch(`https://api.windy.com/webcams/api/v3/webcams?nearby=${r.lat},${r.lon},200&limit=50&include=images,location`,
        { headers: { 'x-windy-api-key': WINDY_KEY } });
      if (!res.ok) return [];
      const d = await res.json();
      return (d.webcams || []).filter(w => w.location?.latitude && w.images?.current?.preview).map(w => ({
        id:        `windy-${w.id}`,
        name:      w.title || 'Webcam',
        lat:       w.location.latitude,
        lon:       w.location.longitude,
        category:  detectWindyCat(w),
        source:    'Windy',
        image_url: w.images.current.preview,
        proxied:   true,
      }));
    } catch { return []; }
  }));
  const seen = new Set();
  for (const r of results) {
    if (r.status === 'fulfilled') {
      for (const cam of r.value) {
        if (!seen.has(cam.id)) { seen.add(cam.id); cameras.push(cam); }
      }
    }
  }
  console.log(`Windy: ${cameras.length}`);
  return cameras;
}

function detectWindyCat(w) {
  const t = (w.title || '').toLowerCase();
  if (t.includes('beach') || t.includes('surf'))   return 'beach';
  if (t.includes('airport'))                        return 'airport';
  if (t.includes('port') || t.includes('harbour')) return 'port';
  if (t.includes('mountain') || t.includes('park'))return 'nature';
  if (t.includes('weather') || t.includes('meteo'))return 'weather';
  return 'city';
}

// ── SOURCE 8: NPS ─────────────────────────────────────────────────────────────
function getNPSCameras() {
  return [
    {id:'nps-yosemite-valley',name:'Yosemite Valley',lat:37.7459,lon:-119.5332,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-yose/yosemitevalley.jpg',proxied:true},
    {id:'nps-old-faithful',name:'Old Faithful Geyser',lat:44.4605,lon:-110.8281,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-yell/YellowstoneLake.jpg',proxied:true},
    {id:'nps-grand-canyon',name:'Grand Canyon S Rim',lat:36.0544,lon:-112.1401,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-grca/BrightAngelTrail.jpg',proxied:true},
    {id:'nps-glacier',name:'Glacier NP Many Glacier',lat:48.7988,lon:-113.6706,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-glac/ManyGlacierHotel.jpg',proxied:true},
    {id:'nps-denali',name:'Denali Visitor Ctr',lat:63.1148,lon:-151.1926,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-dena/EielsonVC.jpg',proxied:true},
    {id:'nps-olympic',name:'Hurricane Ridge Olympic',lat:47.969,lon:-123.498,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-olym/HurricaneRidge.jpg',proxied:true},
    {id:'nps-acadia',name:'Acadia Cadillac Mtn',lat:44.3776,lon:-68.2278,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-acad/CadillacMountain.jpg',proxied:true},
    {id:'nps-rocky',name:'Rocky Mountain NP',lat:40.3428,lon:-105.6836,category:'nature',source:'NPS',image_url:'https://www.nps.gov/webcams-romo/AlpineVC.jpg',proxied:true},
  ];
}

// ── SOURCE 9: Earthcam embeds ────────────────────────────────────────────────
function getEarthcamCameras() {
  return [
    {id:'ec-timessquare',name:'Times Square NYC',lat:40.758,lon:-73.9855,category:'city',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/newyork/timessquare/?cam=tsstreet'},
    {id:'ec-waikiki',name:'Waikiki Beach HI',lat:21.2793,lon:-157.8292,category:'beach',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/hawaii/honolulu/waikiki/?cam=waikiki2'},
    {id:'ec-vegas',name:'Las Vegas Strip',lat:36.1147,lon:-115.1728,category:'city',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/nevada/lasvegas/?cam=vegasstrip'},
    {id:'ec-chicago',name:'Chicago Mag Mile',lat:41.8929,lon:-87.6251,category:'city',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/illinois/chicago/?cam=chicagomile'},
    {id:'ec-miami',name:'Miami South Beach',lat:25.7825,lon:-80.13,category:'beach',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/florida/miami/southbeach/?cam=southbeach'},
    {id:'ec-neworleans',name:'New Orleans Bourbon St',lat:29.9584,lon:-90.0644,category:'city',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/louisiana/neworleans/?cam=bourbonst'},
    {id:'ec-nashville',name:'Nashville Broadway',lat:36.1627,lon:-86.7816,category:'city',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/tennessee/nashville/?cam=nashville'},
    {id:'ec-boston',name:'Boston Faneuil Hall',lat:42.360,lon:-71.0563,category:'city',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/usa/massachusetts/boston/?cam=boston'},
    {id:'ec-dublin',name:'Dublin Temple Bar',lat:53.3454,lon:-6.2651,category:'city',source:'Earthcam',image_url:null,embed_url:'https://www.earthcam.com/world/ireland/dublin/?cam=templebar'},
  ];
}

// ── RENDER ────────────────────────────────────────────────────────────────────
function renderCameras(cams) {
  if (!billboardCollection) {
    billboardCollection = viewer.scene.primitives.add(new Cesium.BillboardCollection());
    setupClickHandler();
  }
  for (const cam of cams) {
    if (!cam.lat || !cam.lon || isNaN(cam.lat) || isNaN(cam.lon)) continue;
    if (allCameras.has(cam.id)) continue;

    cam.status = cam.embed_url ? 'green' : 'unknown';
    cam.consecutiveFailures = 0;

    const bb = billboardCollection.add({
      position: Cesium.Cartesian3.fromDegrees(cam.lon, cam.lat, 10),
      image:    buildIcon(cam.category, cam.status),
      width:    30, height: 30,
      show:     activeCategories.has(cam.category) && layerEnabled,
      scaleByDistance:       new Cesium.NearFarScalar(5e4, 2.0, 8e6, 0.25),
      translucencyByDistance:new Cesium.NearFarScalar(2e6, 1.0, 8e6, 0.0),
      eyeOffset: new Cesium.Cartesian3(0, 0, -50),
      disableDepthTestDistance: 1e6,
    });

    bb._cameraData = cam;
    cam._billboard = bb;
    allCameras.set(cam.id, cam);
  }
  updateCount();
}

function updateCount() {
  const online  = Array.from(allCameras.values()).filter(c => c.status !== 'red').length;
  const total   = allCameras.size;
  const els     = ['lc-cctv','s-cameras','pill-cameras','cctv-online-count'];
  els.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = id === 'cctv-online-count'
      ? `${total.toLocaleString()} cameras (${online} live)`
      : total.toLocaleString();
  });
}

// ── Click → popup (FIX: pick returns { primitive }) ──────────────────────────
function setupClickHandler() {
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction(click => {
    if (!layerEnabled) return;
    const picks = viewer.scene.drillPick(click.position);
    for (const p of picks) {
      const cd = p.primitive?._cameraData;
      if (cd) { showCameraPopup(cd); return; }
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}

function showCameraPopup(cameraOrId) {
  const camera = typeof cameraOrId === 'string' ? allCameras.get(cameraOrId) : cameraOrId;
  if (!camera) return;

  document.getElementById('cctv-popup')?.remove();
  const popup = document.createElement('div');
  popup.id = 'cctv-popup';
  popup.style.cssText = `
    position:fixed;top:54px;left:50%;transform:translateX(-50%);
    background:rgba(4,4,8,0.98);border:1px solid ${CATEGORY_COLORS[camera.category]||'#1e1e28'};
    border-radius:12px;z-index:400;color:#c8c8d8;
    backdrop-filter:blur(24px);width:420px;overflow:hidden;
    font-family:'JetBrains Mono',monospace;
    box-shadow:0 24px 80px rgba(0,0,0,0.95),0 0 0 1px rgba(255,255,255,0.04);
  `;

  let mediaHtml = '';
  if (camera.embed_url) {
    mediaHtml = `
      <div style="position:relative;background:#000;height:260px;">
        <iframe src="${camera.embed_url}" style="width:100%;height:100%;border:none;" allowfullscreen loading="lazy"></iframe>
        <div style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.8);color:#4ade80;font-size:9px;padding:3px 8px;border-radius:3px;">● LIVE</div>
      </div>`;
  } else if (camera.image_url) {
    const imgSrc = camera.proxied ? proxyUrl(camera.image_url) : camera.image_url;
    mediaHtml = `
      <div style="position:relative;background:#000;height:260px;">
        <img id="cctv-feed-img" src="${imgSrc}" style="width:100%;height:100%;object-fit:cover;display:block;" />
        <div style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.8);color:#4ade80;font-size:9px;padding:3px 8px;border-radius:3px;">● LIVE</div>
        <div style="position:absolute;top:8px;left:8px;background:rgba(0,0,0,0.8);color:#606070;font-size:9px;padding:3px 8px;border-radius:3px;" id="cctv-ts">${new Date().toLocaleTimeString()}</div>
      </div>`;
  } else {
    mediaHtml = `<div style="height:200px;display:flex;align-items:center;justify-content:center;background:#0a0a10;flex-direction:column;gap:12px;">
      <div style="font-size:40px;">📷</div>
      <div style="color:#606070;font-size:11px;text-align:center;">${camera.source}<br><span style="color:#404050;font-size:10px;">No live feed available for this camera</span></div>
    </div>`;
  }

  popup.innerHTML = `
    ${mediaHtml}
    <div style="padding:14px 16px;">
      <div style="color:${CATEGORY_COLORS[camera.category]};font-size:13px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
        <span>📷 ${camera.name}</span>
        <span style="font-size:9px;color:${STATUS_COLORS[camera.status]};border:1px solid ${STATUS_COLORS[camera.status]};padding:2px 7px;border-radius:3px;background:rgba(0,0,0,0.3);">${(camera.status||'unknown').toUpperCase()}</span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:10px;margin-bottom:12px;">
        <div><span style="color:#606070;">Category:</span> <span style="text-transform:capitalize;">${camera.category}</span></div>
        <div><span style="color:#606070;">Source:</span> ${camera.source}</div>
        <div><span style="color:#606070;">Lat:</span> ${camera.lat?.toFixed(4)}</div>
        <div><span style="color:#606070;">Lon:</span> ${camera.lon?.toFixed(4)}</div>
      </div>
      <div style="display:flex;gap:6px;">
        ${camera.image_url ? `
        <button id="cctv-refresh-btn"
          style="flex:1;background:rgba(79,172,222,0.1);border:1px solid #4facde;color:#4facde;border-radius:6px;padding:8px;font-size:10px;cursor:pointer;font-family:'JetBrains Mono',monospace;">
          🔄 Refresh Feed
        </button>` : ''}
        <button id="cctv-close-btn"
          style="flex:1;background:rgba(255,255,255,0.05);border:1px solid #1e1e28;color:#606070;border-radius:6px;padding:8px;font-size:10px;cursor:pointer;font-family:'JetBrains Mono',monospace;">
          ✕ Close
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(popup);

  // offline fallback (attached in JS to avoid broken inline quoting)
  const feedImg = document.getElementById('cctv-feed-img');
  if (feedImg) {
    feedImg.onerror = () => {
      feedImg.parentElement.innerHTML = `<div style="height:260px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;background:#0a0a10;"><div style="font-size:36px;">📷</div><div style="color:#606070;font-size:11px;">Feed temporarily offline</div><div style="font-size:9px;color:#404050;">${camera.source}</div></div>`;
    };
  }

  document.getElementById('cctv-close-btn')?.addEventListener('click', () => popup.remove());
  const refresh = () => {
    const img = document.getElementById('cctv-feed-img');
    const ts  = document.getElementById('cctv-ts');
    if (img) img.src = bust(camera.proxied ? proxyUrl(camera.image_url) : camera.image_url);
    if (ts) ts.textContent = new Date().toLocaleTimeString();
  };
  document.getElementById('cctv-refresh-btn')?.addEventListener('click', refresh);

  if (camera.image_url && !camera.embed_url) {
    const handle = setInterval(() => {
      if (!document.getElementById('cctv-popup')) { clearInterval(handle); return; }
      refresh();
    }, 12000);
  }

  document.dispatchEvent(new CustomEvent('ares:entity-selected', {
    detail: {
      type: 'camera',
      description: `Public camera: ${camera.name}, ${camera.source}, category: ${camera.category}, coordinates: ${camera.lat?.toFixed(3)}, ${camera.lon?.toFixed(3)}`
    }
  }));
}

// ── Status check ──────────────────────────────────────────────────────────────
async function checkStatus(camera) {
  if (camera.embed_url) { camera.status = 'green'; return; }
  if (!camera.image_url) { camera.status = 'unknown'; return; }
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 5000);
    const testUrl = camera.proxied
      ? `${IMG_PROXY}${encodeURIComponent(camera.image_url)}&n=0&output=webp&q=10&w=10`
      : camera.image_url;
    const res = await fetch(testUrl, { signal: ctrl.signal });
    if (res.ok) {
      camera.consecutiveFailures = 0;
      camera.status = 'green';
    } else throw new Error('bad status');
  } catch {
    camera.consecutiveFailures = (camera.consecutiveFailures || 0) + 1;
    camera.status = camera.consecutiveFailures >= 3 ? 'red' : 'yellow';
  }
  if (camera._billboard) camera._billboard.image = buildIcon(camera.category, camera.status);
}

async function runStatusSweep() {
  if (!layerEnabled) return;
  const cams = Array.from(allCameras.values());
  for (let i = 0; i < cams.length; i += 20) {
    if (!layerEnabled) break;
    await Promise.all(cams.slice(i, i + 20).map(checkStatus));
    await new Promise(r => setTimeout(r, 400));
  }
  updateCount();
}

function applyFilters() {
  if (!billboardCollection) return;
  for (const cam of allCameras.values()) {
    if (cam._billboard) cam._billboard.show = layerEnabled && activeCategories.has(cam.category);
  }
}

function injectSidebar() {
  const toggle = document.getElementById('cctv-main-toggle');
  if (!toggle || document.getElementById('cctv-extra')) return;
  const extra = document.createElement('div');
  extra.id = 'cctv-extra';
  extra.style.display = 'none';
  extra.innerHTML = `
    <div style="padding:3px 14px 2px;font-size:9px;color:#606070;text-transform:uppercase;letter-spacing:1px;" id="cctv-online-count">Toggle to load</div>
    ${Object.entries(CATEGORY_COLORS).map(([cat, color]) => `
      <div class="layer-item active" data-cctv-cat="${cat}" style="padding:5px 14px;">
        <span class="li-icon" style="color:${color};">●</span>
        <span class="li-name" style="font-size:10px;text-transform:capitalize;">${cat}</span>
        <div class="li-toggle" style="background:${color};"></div>
      </div>`).join('')}
    <div style="padding:6px 14px 10px;">
      <button onclick="openControlRoom()" style="width:100%;background:#4facde;border:none;border-radius:5px;padding:7px;color:#060608;font-weight:700;font-size:10px;cursor:pointer;font-family:'JetBrains Mono',monospace;">🖥 Control Room Grid</button>
    </div>
  `;
  toggle.parentNode.insertBefore(extra, toggle.nextSibling);

  extra.querySelectorAll('[data-cctv-cat]').forEach(item => {
    item.addEventListener('click', () => {
      item.classList.toggle('active');
      const cat = item.dataset.cctvCat;
      if (item.classList.contains('active')) activeCategories.add(cat);
      else activeCategories.delete(cat);
      applyFilters();
    });
  });
}

async function loadAllCameras() {
  updateCount();
  renderCameras([...getEarthcamCameras(), ...getNPSCameras()]);

  const fast = await Promise.allSettled([fetchSingapore(), fetchNYC()]);
  fast.forEach(r => r.status === 'fulfilled' && renderCameras(r.value));

  const med = await Promise.allSettled([fetchTfL(), fetchIowaDOT()]);
  med.forEach(r => r.status === 'fulfilled' && renderCameras(r.value));

  const heavy = await Promise.allSettled([fetchCaltrans(), fetchDriveBC(), fetchWindy()]);
  heavy.forEach(r => r.status === 'fulfilled' && renderCameras(r.value));

  console.log(`✅ TOTAL CAMERAS: ${allCameras.size}`);
  updateCount();

  setTimeout(runStatusSweep, 2000);
  clearInterval(statusTimer);
  statusTimer = setInterval(runStatusSweep, 5 * 60 * 1000);
}

function startCctvLayer() {
  layerEnabled = true;
  injectSidebar();
  const extra = document.getElementById('cctv-extra');
  if (extra) extra.style.display = 'block';
  const dot = document.getElementById('pill-cctv-dot');
  if (dot) { dot.style.background='#4ade80'; dot.style.boxShadow='0 0 6px #4ade80'; }
  if (allCameras.size > 0) { applyFilters(); return; }
  loadAllCameras();
}

function stopCctvLayer() {
  layerEnabled = false;
  clearInterval(statusTimer);
  const extra = document.getElementById('cctv-extra');
  if (extra) extra.style.display = 'none';
  applyFilters();
  const dot = document.getElementById('pill-cctv-dot');
  if (dot) { dot.style.background=''; dot.style.boxShadow=''; }
}

document.addEventListener('ares:layer-toggle', e => {
  if (e.detail.layer !== 'cctv') return;
  const toggle = document.getElementById('cctv-main-toggle');
  if (toggle) toggle.classList.toggle('active', e.detail.active);
  e.detail.active ? startCctvLayer() : stopCctvLayer();
});

export { startCctvLayer, stopCctvLayer, showCameraPopup };