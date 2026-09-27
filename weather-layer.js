import { viewer } from './globe.js';

const RAINVIEWER_INDEX_URL='https://api.rainviewer.com/public/weather-maps.json';
const FRAME_ADVANCE_MS=500, REFETCH_INDEX_MS=10*60*1000;
let frames=[], currentFrameIndex=0, currentLayer=null, host='', animationTimer=null, indexRefreshTimer=null, layerEnabled=false, currentOpacity=0.6;

function injectSidebarControls() {
  const toggle=document.querySelector('.layer-toggle[data-layer="weather"]');
  if (!toggle||document.getElementById('weather-controls-row')) return;
  const row=document.createElement('div'); row.id='weather-controls-row'; row.style.cssText='padding:6px 10px;display:flex;flex-direction:column;gap:4px;';
  row.innerHTML=`<input type="range" id="weather-opacity-slider" min="0" max="100" value="60" style="width:100%;" /><div style="font-size:10px;color:var(--ares-text-dim);display:flex;justify-content:space-between;"><span>Opacity</span><span id="weather-timestamp">—</span></div>`;
  toggle.closest('.layer-group').appendChild(row);
  document.getElementById('weather-opacity-slider').addEventListener('input',(e)=>{ currentOpacity=parseInt(e.target.value,10)/100; if (currentLayer) currentLayer.alpha=currentOpacity; });
}

async function fetchFrameIndex() { const res=await fetch(RAINVIEWER_INDEX_URL); if (!res.ok) throw new Error(`RainViewer ${res.status}`); const data=await res.json(); host=data.host; frames=[...(data.radar.past||[]),...(data.radar.nowcast||[])]; }

function showFrame(index) {
  if (!frames[index]) return;
  const frame=frames[index];
  const newLayer=viewer.imageryLayers.addImageryProvider(new Cesium.UrlTemplateImageryProvider({ url:`${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`, credit:'RainViewer', maximumLevel:8 }));
  newLayer.alpha=currentOpacity;
  if (currentLayer) viewer.imageryLayers.remove(currentLayer,true);
  currentLayer=newLayer;
  const el=document.getElementById('weather-timestamp'); if (el) el.textContent=new Date(frame.time*1000).toLocaleTimeString();
}

async function startWeatherLayer() {
  layerEnabled=true; injectSidebarControls();
  try { await fetchFrameIndex(); currentFrameIndex=frames.length-1; showFrame(currentFrameIndex); animationTimer=setInterval(()=>{ if (!layerEnabled||!frames.length) return; currentFrameIndex=(currentFrameIndex+1)%frames.length; showFrame(currentFrameIndex); },FRAME_ADVANCE_MS); indexRefreshTimer=setInterval(async()=>{ if (!layerEnabled) return; try { await fetchFrameIndex(); } catch {} },REFETCH_INDEX_MS); }
  catch (err) { console.error('Weather layer failed:',err); }
}

function stopWeatherLayer() { layerEnabled=false; clearInterval(animationTimer); clearInterval(indexRefreshTimer); if (currentLayer) { viewer.imageryLayers.remove(currentLayer,true); currentLayer=null; } }

document.addEventListener('ares:layer-toggle',(e)=>{ if (e.detail.layer==='weather') e.detail.active?startWeatherLayer():stopWeatherLayer(); });
export { startWeatherLayer, stopWeatherLayer };