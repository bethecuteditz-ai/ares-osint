import { viewer } from './globe.js';

let buoyEntities = [];
let hurricaneEntities = [];
let oceanTempLayer = null;

// ══════════════════════════════════════════════
// NOAA OCEAN BUOYS — live temperature, wave height, wind
// ══════════════════════════════════════════════
async function loadOceanBuoys() {
  try {
    const res = await fetch('https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt');
    if (!res.ok) throw new Error('NDBC failed');
    const text = await res.text();
    const lines = text.split('\n');

    // Skip header lines
    let i = 0;
    while (i < lines.length && (lines[i].startsWith('#') || !lines[i].trim())) i++;

    let added = 0;
    for (; i < lines.length && added < 500; i++) {
      const parts = lines[i].trim().split(/\s+/);
      if (parts.length < 6) continue;

      const stationId = parts[0];
      const lat = parseFloat(parts[1]);
      const lon = parseFloat(parts[2]);
      const waveHeight = parseFloat(parts[8]) || null;
      const waterTemp = parseFloat(parts[14]) || null;
      const windSpeed = parseFloat(parts[6]) || null;

      if (isNaN(lat) || isNaN(lon)) continue;

      // Color by wave height
      let color = '#3ecfff';
      if (waveHeight > 4) color = '#ff3b3b';
      else if (waveHeight > 2) color = '#ffb454';
      else if (waveHeight > 1) color = '#facc15';

      const entity = viewer.entities.add({
        id: `buoy-${stationId}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        point: {
          pixelSize: 6,
          color: Cesium.Color.fromCssColorString(color).withAlpha(0.8),
          outlineColor: Cesium.Color.WHITE.withAlpha(0.3),
          outlineWidth: 1,
          scaleByDistance: new Cesium.NearFarScalar(1e4, 1.5, 5e6, 0.4),
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#3ecfff;font-size:14px;margin-bottom:8px;">🌊 NOAA Buoy ${stationId}</div>
          <div>Wave Height: ${waveHeight != null ? waveHeight.toFixed(1) + ' m' : '—'}</div>
          <div>Water Temp: ${waterTemp != null ? waterTemp.toFixed(1) + '°C' : '—'}</div>
          <div>Wind: ${windSpeed != null ? windSpeed.toFixed(1) + ' m/s' : '—'}</div>
          <div>Location: ${lat.toFixed(3)}, ${lon.toFixed(3)}</div>
          <div style="margin-top:6px;"><a href="https://www.ndbc.noaa.gov/station_page.php?station=${stationId}" target="_blank" style="color:#3ecfff;">View Station Data →</a></div>
        </div>`,
      });
      buoyEntities.push(entity);
      added++;
    }
    console.log(`Ocean buoys: ${added}`);
  } catch (err) { console.warn('Ocean buoys failed:', err.message); }
}

// ══════════════════════════════════════════════
// HURRICANE / TROPICAL STORM TRACKS — NOAA NHC
// ══════════════════════════════════════════════
async function loadHurricanes() {
  try {
    const res = await fetch('https://www.nhc.noaa.gov/CurrentStorms.json');
    if (!res.ok) throw new Error('NHC failed');
    const data = await res.json();

    for (const storm of data.currentStorms || []) {
      const lat = parseFloat(storm.lastPublicAdvisory?.latitude);
      const lon = parseFloat(storm.lastPublicAdvisory?.longitude);
      if (isNaN(lat) || isNaN(lon)) continue;

      const intensity = storm.lastPublicAdvisory?.intensity || '—';
      const category = storm.lastPublicAdvisory?.category || '—';
      const isHurricane = category !== 'TD' && category !== 'TS';

      const entity = viewer.entities.add({
        id: `hurricane-${storm.id}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        ellipse: {
          semiMajorAxis: new Cesium.CallbackProperty(() => {
            const r = 200000; let grow = true; let sz = r;
            return sz;
          }, false),
          semiMinorAxis: 200000,
          material: Cesium.Color.fromCssColorString('#ff3b3b').withAlpha(0.2),
          outlineColor: Cesium.Color.fromCssColorString('#ff3b3b'),
          outline: true,
        },
        point: {
          pixelSize: 18,
          color: Cesium.Color.fromCssColorString('#ff3b3b').withAlpha(0.9),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
        },
        label: {
          text: `🌀 ${storm.name}`,
          font: '11px JetBrains Mono',
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          pixelOffset: new Cesium.Cartesian2(0, -25),
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#ff3b3b;font-size:14px;margin-bottom:8px;">🌀 ${storm.name}</div>
          <div>Category: ${category}</div>
          <div>Intensity: ${intensity} kt</div>
          <div>Location: ${lat.toFixed(2)}°N, ${lon.toFixed(2)}°W</div>
        </div>`,
      });
      hurricaneEntities.push(entity);

      if (window.pushAlert) {
        window.pushAlert(`🌀 Active Storm: ${storm.name} Cat.${category} — ${lat.toFixed(1)}N ${lon.toFixed(1)}W`, true);
      }
    }
    console.log(`Hurricanes/storms: ${hurricaneEntities.length}`);
  } catch (err) { console.warn('Hurricanes failed:', err.message); }
}

export async function startOceanLayer() {
  await Promise.all([loadOceanBuoys(), loadHurricanes()]);
}

export function stopOceanLayer() {
  buoyEntities.forEach(e => viewer.entities.remove(e));
  buoyEntities = [];
  hurricaneEntities.forEach(e => viewer.entities.remove(e));
  hurricaneEntities = [];
}

// Add to sidebar
function injectOceanSidebar() {
  const section = document.getElementById('infra-section');
  if (!section) return;

  const oceanDiv = document.createElement('div');
  oceanDiv.innerHTML = `
    <div class="panel-section-header" style="margin-top:8px;">Ocean & Weather</div>
    <div class="layer-item" data-layer="ocean-buoys"><span class="li-icon">🌊</span><span class="li-name">Ocean Buoys</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="layer-item" data-layer="hurricanes"><span class="li-icon">🌀</span><span class="li-name">Tropical Storms</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="layer-item" data-layer="space-live"><span class="li-icon">🛸</span><span class="li-name">ISS + Launches</span><span class="li-count"></span><div class="li-toggle"></div></div>
  `;
  oceanDiv.querySelectorAll('.layer-item').forEach(item => {
    item.addEventListener('click', () => {
      item.classList.toggle('active');
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', {
        detail: { layer: item.dataset.layer, active: item.classList.contains('active') }
      }));
    });
  });
  section.appendChild(oceanDiv);
}

document.addEventListener('ares:layer-toggle', async (e) => {
  if (e.detail.layer === 'ocean-buoys') {
    if (e.detail.active) await loadOceanBuoys();
    else { buoyEntities.forEach(e => viewer.entities.remove(e)); buoyEntities = []; }
  }
  if (e.detail.layer === 'hurricanes') {
    if (e.detail.active) await loadHurricanes();
    else { hurricaneEntities.forEach(e => viewer.entities.remove(e)); hurricaneEntities = []; }
  }
});

setTimeout(injectOceanSidebar, 2000);
export { loadOceanBuoys, loadHurricanes };