import { viewer } from './globe.js';
import { getKey } from './ares-config.js';

const REFRESH_INTERVAL_MS=15*60*1000;
let pointCollection=null, layerEnabled=false, refreshTimer=null;

function aqiColor(pm25) { if (pm25==null) return '#8888a0'; if (pm25<=12) return '#4ade80'; if (pm25<=35.4) return '#facc15'; if (pm25<=55.4) return '#fb923c'; if (pm25<=150.4) return '#ef4444'; if (pm25<=250.4) return '#a855f7'; return '#7e22ce'; }
function pm25Label(pm25) { if (pm25==null) return 'Unknown'; if (pm25<=12) return 'Good'; if (pm25<=35.4) return 'Moderate'; if (pm25<=55.4) return 'Unhealthy (Sensitive)'; if (pm25<=150.4) return 'Unhealthy'; if (pm25<=250.4) return 'Very Unhealthy'; return 'Hazardous'; }

function buildDescription(station) {
  return `<div style="font-family:'JetBrains Mono',monospace;font-size:13px;line-height:1.6;">
    <div style="color:${aqiColor(station.pm25)};font-size:15px;margin-bottom:6px;">${station.name}</div>
    <div>PM2.5: ${station.pm25!=null?station.pm25.toFixed(1)+' µg/m³':'—'}</div>
    <div>PM10: ${station.pm10!=null?station.pm10.toFixed(1)+' µg/m³':'—'}</div>
    <div>Category: ${pm25Label(station.pm25)}</div>
    <div>Last updated: ${station.lastUpdated?new Date(station.lastUpdated).toLocaleString():'—'}</div>
  </div>`;
}

async function fetchStationLatestMeasurements(locationId) {
  const key=getKey('openaq');
  try { const res=await fetch(`https://api.openaq.org/v3/locations/${locationId}/latest`,{headers:{'X-API-Key':key}}); if (!res.ok) return {pm25:null,pm10:null,lastUpdated:null}; const data=await res.json(); const results=data.results||[]; const pm25Entry=results.find((r)=>r.parameter?.name==='pm25'); const pm10Entry=results.find((r)=>r.parameter?.name==='pm10'); return {pm25:pm25Entry?.value??null,pm10:pm10Entry?.value??null,lastUpdated:pm25Entry?.datetime?.utc||pm10Entry?.datetime?.utc||null}; }
  catch { return {pm25:null,pm10:null,lastUpdated:null}; }
}

async function fetchStations() {
  const key=getKey('openaq'); if (!key) { console.warn('OpenAQ key not set — open ⚙ settings'); return []; }
  const res=await fetch('https://api.openaq.org/v3/locations?limit=1000&order_by=id',{headers:{'X-API-Key':key}});
  if (!res.ok) throw new Error(`OpenAQ ${res.status}`);
  const data=await res.json();
  const locations=(data.results||[]).filter((loc)=>loc.coordinates?.latitude&&loc.coordinates?.longitude);
  const stations=[]; const BATCH_SIZE=20;
  for (let i=0;i<locations.length;i+=BATCH_SIZE) {
    const batch=locations.slice(i,i+BATCH_SIZE);
    const results=await Promise.all(batch.map(async(loc)=>{ const m=await fetchStationLatestMeasurements(loc.id); return {id:loc.id,name:loc.name||'Unnamed Station',lat:loc.coordinates.latitude,lon:loc.coordinates.longitude,...m}; }));
    stations.push(...results);
    await new Promise((r)=>setTimeout(r,1100));
  }
  return stations;
}

function renderStations(stations) {
  pointCollection.removeAll();
  for (const station of stations) {
    const point=pointCollection.add({ position:Cesium.Cartesian3.fromDegrees(station.lon,station.lat,0), pixelSize:8, color:Cesium.Color.fromCssColorString(aqiColor(station.pm25)), outlineColor:Cesium.Color.WHITE.withAlpha(0.4), outlineWidth:1 });
    point._stationData=station;
  }
}

function setupClickHandler() {
  const handler=new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction((click)=>{ const picked=viewer.scene.pick(click.position); if (Cesium.defined(picked)&&picked._stationData) showStationPopup(picked._stationData); },Cesium.ScreenSpaceEventType.LEFT_CLICK);
}

function showStationPopup(station) {
  const existing=document.getElementById('aq-popup'); if (existing) existing.remove();
  const popup=document.createElement('div'); popup.id='aq-popup';
  popup.style.cssText='position:fixed;top:80px;left:50%;transform:translateX(-50%);background:rgba(18,18,26,0.95);border:1px solid #2a2a3a;border-radius:8px;padding:16px 20px;z-index:100;color:#e8e8f0;backdrop-filter:blur(10px);';
  popup.innerHTML=buildDescription(station)+`<div style="margin-top:10px;text-align:right;"><button id="aq-popup-close" style="background:none;border:1px solid #2a2a3a;color:#8888a0;padding:4px 10px;border-radius:4px;cursor:pointer;">Close</button></div>`;
  document.body.appendChild(popup);
  document.getElementById('aq-popup-close').onclick=()=>popup.remove();
}

async function refreshStations() { if (!layerEnabled) return; try { const stations=await fetchStations(); renderStations(stations); } catch (err) { console.error('Air quality refresh failed:',err); } }

function startAirQualityLayer() { layerEnabled=true; if (!pointCollection) { pointCollection=viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection()); setupClickHandler(); } refreshStations(); refreshTimer=setInterval(refreshStations,REFRESH_INTERVAL_MS); }
function stopAirQualityLayer() { layerEnabled=false; clearInterval(refreshTimer); if (pointCollection) pointCollection.removeAll(); }

document.addEventListener('ares:layer-toggle',(e)=>{ if (e.detail.layer==='airquality') e.detail.active?startAirQualityLayer():stopAirQualityLayer(); });
document.addEventListener('ares:settings-updated',()=>{ if (layerEnabled) refreshStations(); });
export { startAirQualityLayer, stopAirQualityLayer };