import { viewer } from './globe.js';

const GRID_STEP=10, REFETCH_WIND_MS=15*60*1000, PARTICLE_COUNT=1200, PARTICLE_FADE=0.94;
let canvas=null, ctx=null, windGrid=[], particles=[], animationHandle=null, layerEnabled=false;

function speedColor(s) { if (s<3) return 'rgba(255,255,255,'; if (s<8) return 'rgba(250,204,21,'; if (s<15) return 'rgba(251,146,60,'; return 'rgba(239,68,68,'; }

function buildGridPoints() { const pts=[]; for (let lat=-80;lat<=80;lat+=GRID_STEP) for (let lon=-180;lon<180;lon+=GRID_STEP) pts.push({lat,lon}); return pts; }

function degToUV(speed,dir) { const rad=(dir*Math.PI)/180; return { u:-speed*Math.sin(rad), v:-speed*Math.cos(rad) }; }

async function fetchWindGrid() {
  const points=buildGridPoints(); const results=[]; const BATCH_SIZE=100;
  for (let i=0;i<points.length;i+=BATCH_SIZE) {
    const batch=points.slice(i,i+BATCH_SIZE);
    try {
      const res=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${batch.map((p)=>p.lat).join(',')}&longitude=${batch.map((p)=>p.lon).join(',')}&current=wind_speed_10m,wind_direction_10m`);
      if (!res.ok) continue;
      const data=await res.json();
      (Array.isArray(data)?data:[data]).forEach((entry,idx)=>{ const speed=entry.current?.wind_speed_10m; const dir=entry.current?.wind_direction_10m; if (speed==null||dir==null) return; const {u,v}=degToUV(speed,dir); results.push({lat:batch[idx].lat,lon:batch[idx].lon,u,v,speed}); });
    } catch {}
  }
  return results;
}

function bilinearSample(lat,lon) { let closest=null,closestDist=Infinity; for (const cell of windGrid) { const d=(cell.lat-lat)**2+(cell.lon-lon)**2; if (d<closestDist) { closestDist=d; closest=cell; } } return closest||{u:0,v:0,speed:0}; }

function ensureCanvas() { if (canvas) return; canvas=document.createElement('canvas'); canvas.id='wind-particle-canvas'; canvas.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:5;'; document.getElementById('cesiumContainer').appendChild(canvas); ctx=canvas.getContext('2d'); canvas.width=window.innerWidth; canvas.height=window.innerHeight; window.addEventListener('resize',()=>{ canvas.width=window.innerWidth; canvas.height=window.innerHeight; }); }

function spawnParticle() { return {lat:Math.random()*160-80,lon:Math.random()*360-180,age:Math.random()*100}; }
function initParticles() { particles=Array.from({length:PARTICLE_COUNT},spawnParticle); }

function stepParticle(p) { const {u,v,speed}=bilinearSample(p.lat,p.lon); p.lon+=u*0.02; p.lat+=v*0.02; p.age+=1; p.speed=speed; if (p.age>150||p.lat>85||p.lat<-85||p.lon>180||p.lon<-180) Object.assign(p,spawnParticle()); }

function renderFrame() {
  if (!layerEnabled||!ctx) return;
  ctx.fillStyle=`rgba(10,10,15,${1-PARTICLE_FADE})`; ctx.globalCompositeOperation='destination-out'; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.globalCompositeOperation='source-over';
  for (const p of particles) {
    stepParticle(p);
    const cartesian=Cesium.Cartesian3.fromDegrees(p.lon,p.lat,0);
    const screenPos=Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene,cartesian);
    if (!screenPos||screenPos.x<0||screenPos.y<0||screenPos.x>canvas.width||screenPos.y>canvas.height) continue;
    ctx.fillStyle=`${speedColor(p.speed||0)}0.8)`; ctx.beginPath(); ctx.arc(screenPos.x,screenPos.y,1.6,0,2*Math.PI); ctx.fill();
  }
  animationHandle=requestAnimationFrame(renderFrame);
}

async function startWindLayer() {
  layerEnabled=true; ensureCanvas(); canvas.style.display='block'; initParticles();
  try { windGrid=await fetchWindGrid(); } catch { windGrid=[]; }
  animationHandle=requestAnimationFrame(renderFrame);
  window._windRefreshTimer=setInterval(async()=>{ if (!layerEnabled) return; try { windGrid=await fetchWindGrid(); } catch {} },REFETCH_WIND_MS);
}

function stopWindLayer() { layerEnabled=false; cancelAnimationFrame(animationHandle); clearInterval(window._windRefreshTimer); if (canvas) { canvas.style.display='none'; ctx.clearRect(0,0,canvas.width,canvas.height); } }

document.addEventListener('ares:layer-toggle',(e)=>{ if (e.detail.layer==='wind') e.detail.active?startWindLayer():stopWindLayer(); });
export { startWindLayer, stopWindLayer };