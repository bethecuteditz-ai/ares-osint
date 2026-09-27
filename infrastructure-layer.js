import { viewer } from './globe.js';

let layers = {
  cables: { active: false, primitives: [], entities: [] },
  nuclear: { active: false, primitives: [], entities: [] },
  airports: { active: false, primitives: [], entities: [] },
  gpsjam: { active: false, primitives: [], entities: [] },
  powerplants: { active: false, primitives: [], entities: [] },
  disasters: { active: false, primitives: [], entities: [] },
  spaceweather: { active: false, primitives: [], entities: [] },
};

// ══════════════════════════════════════════════
// SUBMARINE CABLES — TeleGeography free API
// ══════════════════════════════════════════════
async function loadSubmarineCables() {
  const layer = layers.cables;
  if (layer.active) return;
  layer.active = true;

  try {
    const [cableGeo, landingGeo] = await Promise.all([
      fetch('https://www.submarinecablemap.com/api/v3/cable/cable-geo.json').then(r => r.json()),
      fetch('https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json').then(r => r.json()),
    ]);

    // Draw cable lines
    for (const feature of cableGeo.features || []) {
      if (!feature.geometry) continue;
      const color = Cesium.Color.fromCssColorString(feature.properties?.color || '#00ff88').withAlpha(0.6);
      const coords = feature.geometry.type === 'MultiLineString'
        ? feature.geometry.coordinates
        : [feature.geometry.coordinates];

      for (const line of coords) {
        const positions = line.map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat, -100));
        if (positions.length < 2) continue;
        const entity = viewer.entities.add({
          id: `cable-${feature.properties?.id || Math.random()}`,
          polyline: {
            positions,
            width: 1.5,
            material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.15, color }),
            clampToGround: false,
          },
          description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
            <div style="color:#00ff88;font-size:14px;margin-bottom:6px;">🔌 ${feature.properties?.name || 'Submarine Cable'}</div>
            <div>Length: ${feature.properties?.length || '—'}</div>
            <div>Owners: ${feature.properties?.owners?.join(', ') || '—'}</div>
          </div>`,
        });
        layer.entities.push(entity);
      }
    }

    // Draw landing points
    for (const feature of landingGeo.features || []) {
      const [lon, lat] = feature.geometry.coordinates;
      const entity = viewer.entities.add({
        id: `landing-${feature.properties?.id || Math.random()}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        point: { pixelSize: 6, color: Cesium.Color.fromCssColorString('#00ff88'), outlineColor: Cesium.Color.WHITE.withAlpha(0.5), outlineWidth: 1 },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#00ff88;font-size:14px;margin-bottom:6px;">⚓ ${feature.properties?.name || 'Cable Landing'}</div>
          <div>Location: ${feature.properties?.country || '—'}</div>
          <div>Cables: ${feature.properties?.cables?.join(', ') || '—'}</div>
        </div>`,
      });
      layer.entities.push(entity);
    }
    console.log(`Submarine cables: ${layer.entities.length} entities`);
  } catch (err) { console.warn('Submarine cables failed:', err.message); }
}

// ══════════════════════════════════════════════
// NUCLEAR PLANTS — OpenStreetMap Overpass API (free, no key)
// ══════════════════════════════════════════════
async function loadNuclearPlants() {
  const layer = layers.nuclear;
  if (layer.active) return;
  layer.active = true;

  try {
    const query = `[out:json][timeout:30];
node["power"="plant"]["plant:source"="nuclear"];
out body;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    const data = await res.json();

    for (const node of data.elements || []) {
      const entity = viewer.entities.add({
        id: `nuclear-${node.id}`,
        position: Cesium.Cartesian3.fromDegrees(node.lon, node.lat, 0),
        point: {
          pixelSize: 10,
          color: Cesium.Color.fromCssColorString('#ffff00').withAlpha(0.9),
          outlineColor: Cesium.Color.fromCssColorString('#ff6600'),
          outlineWidth: 2,
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#ffff00;font-size:14px;margin-bottom:6px;">☢ ${node.tags?.name || 'Nuclear Plant'}</div>
          <div>Country: ${node.tags?.['addr:country'] || '—'}</div>
          <div>Operator: ${node.tags?.operator || '—'}</div>
          <div>Output: ${node.tags?.['plant:output:electricity'] || '—'}</div>
          <div>Status: <span style="color:${node.tags?.['plant:status'] === 'decommissioned' ? '#ff3b3b' : '#4ade80'}">${node.tags?.['plant:status'] || 'operational'}</span></div>
        </div>`,
      });
      layer.entities.push(entity);
    }
    console.log(`Nuclear plants: ${layer.entities.length}`);
  } catch (err) { console.warn('Nuclear plants failed:', err.message); }
}

// ══════════════════════════════════════════════
// AIRPORTS — OurAirports free CSV (no key)
// ══════════════════════════════════════════════
async function loadAirports() {
  const layer = layers.airports;
  if (layer.active) return;
  layer.active = true;

  try {
   import { cachedFetchText } from './cache-fetch.js'; // add to top of file
// ...
const text = await cachedFetchText('https://davidmegginson.github.io/ourairports-data/airports.csv', 24 * 60 * 60 * 1000);
    const text = await res.text();
    const lines = text.split('\n');
    const headers = lines[0].split(',').map(h => h.replace(/"/g, '').trim());

    const getIdx = name => headers.indexOf(name);
    const typeIdx = getIdx('type'), latIdx = getIdx('latitude_deg'), lonIdx = getIdx('longitude_deg');
    const nameIdx = getIdx('name'), iataIdx = getIdx('iata_code'), countryIdx = getIdx('iso_country');

    let added = 0;
    for (let i = 1; i < lines.length && added < 3000; i++) {
      const cols = lines[i].split(',').map(c => c.replace(/"/g, '').trim());
      const type = cols[typeIdx];
      if (!['large_airport', 'medium_airport'].includes(type)) continue;
      const lat = parseFloat(cols[latIdx]);
      const lon = parseFloat(cols[lonIdx]);
      if (isNaN(lat) || isNaN(lon)) continue;

      const color = type === 'large_airport'
        ? Cesium.Color.fromCssColorString('#a78bfa')
        : Cesium.Color.fromCssColorString('#6366f1').withAlpha(0.7);

      const entity = viewer.entities.add({
        id: `airport-${i}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        point: {
          pixelSize: type === 'large_airport' ? 7 : 4,
          color,
          outlineColor: Cesium.Color.WHITE.withAlpha(0.4),
          outlineWidth: 1,
          scaleByDistance: new Cesium.NearFarScalar(1e5, 1.5, 1e7, 0.4),
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#a78bfa;font-size:14px;margin-bottom:6px;">✈ ${cols[nameIdx]}</div>
          <div>IATA: ${cols[iataIdx] || '—'}</div>
          <div>Country: ${cols[countryIdx]}</div>
          <div>Type: ${type.replace('_', ' ').toUpperCase()}</div>
        </div>`,
      });
      layer.entities.push(entity);
      added++;
    }
    console.log(`Airports: ${added}`);
  } catch (err) { console.warn('Airports failed:', err.message); }
}

// ══════════════════════════════════════════════
// GPS JAMMING — GPSJam.org daily CSV (free, no key)
// ══════════════════════════════════════════════
async function loadGPSJamming() {
  const layer = layers.gpsjam;
  if (layer.active) return;
  layer.active = true;

  try {
    const today = new Date();
    const yesterday = new Date(today - 86400000);
    const dateStr = yesterday.toISOString().split('T')[0];
    const res = await fetch(`https://gpsjam.org/data/${dateStr}.csv`);
    if (!res.ok) throw new Error('GPSJam CSV not found');
    const text = await res.text();
    const lines = text.trim().split('\n').slice(1);

    for (const line of lines) {
      const [lat, lon, level] = line.split(',').map(parseFloat);
      if (isNaN(lat) || isNaN(lon) || level < 0.1) continue;

      const intensity = Math.min(1, level);
      const color = intensity > 0.7
        ? Cesium.Color.fromCssColorString('#ff3b3b').withAlpha(0.6)
        : intensity > 0.4
          ? Cesium.Color.fromCssColorString('#ffb454').withAlpha(0.5)
          : Cesium.Color.fromCssColorString('#facc15').withAlpha(0.3);

      const entity = viewer.entities.add({
        id: `gpsjam-${lat}-${lon}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        ellipse: {
          semiMajorAxis: 50000,
          semiMinorAxis: 50000,
          material: color,
          height: 0,
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#ffb454;font-size:14px;margin-bottom:6px;">📡 GPS Jamming Detected</div>
          <div>Intensity: ${(intensity * 100).toFixed(0)}%</div>
          <div>Location: ${lat.toFixed(2)}, ${lon.toFixed(2)}</div>
          <div>Date: ${dateStr}</div>
          <div style="color:#ff3b3b;margin-top:6px;">⚠ Navigation may be unreliable</div>
        </div>`,
      });
      layer.entities.push(entity);
    }
    console.log(`GPS Jamming: ${layer.entities.length} zones`);
  } catch (err) { console.warn('GPS Jamming failed:', err.message); }
}

// ══════════════════════════════════════════════
// GDACS DISASTER ALERTS — UN/EU free RSS (no key)
// ══════════════════════════════════════════════
async function loadDisasterAlerts() {
  const layer = layers.disasters;
  if (layer.active) return;
  layer.active = true;

  try {
    const res = await fetch('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://www.gdacs.org/xml/rss.xml'));
    if (!res.ok) throw new Error('GDACS failed');
    const data = await res.json();

    for (const item of data.items || []) {
      const latMatch = item.content?.match(/lat[^:]*:\s*([-\d.]+)/i) || item.description?.match(/latitude[^:]*:\s*([-\d.]+)/i);
      const lonMatch = item.content?.match(/lon[^:]*:\s*([-\d.]+)/i) || item.description?.match(/longitude[^:]*:\s*([-\d.]+)/i);

      if (!latMatch || !lonMatch) continue;
      const lat = parseFloat(latMatch[1]);
      const lon = parseFloat(lonMatch[1]);
      if (isNaN(lat) || isNaN(lon)) continue;

      const isAlert = item.title?.toLowerCase().includes('alert');
      const color = isAlert ? '#ff3b3b' : '#ffb454';

      const entity = viewer.entities.add({
        id: `disaster-${Math.random()}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        point: {
          pixelSize: 14,
          color: Cesium.Color.fromCssColorString(color).withAlpha(0.9),
          outlineColor: Cesium.Color.WHITE.withAlpha(0.6),
          outlineWidth: 2,
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:${color};font-size:14px;margin-bottom:6px;">🚨 ${item.title}</div>
          <div>${item.pubDate || '—'}</div>
          <div style="margin-top:6px;"><a href="${item.link}" target="_blank" style="color:#3ecfff;">View Details →</a></div>
        </div>`,
      });
      layer.entities.push(entity);

      // Push to alert feed
      if (window.pushAlert) window.pushAlert(`GDACS Alert: ${item.title}`, isAlert);
    }
    console.log(`GDACS Disasters: ${layer.entities.length}`);
  } catch (err) { console.warn('GDACS failed:', err.message); }
}

// ══════════════════════════════════════════════
// SPACE WEATHER — NOAA SWPC (free, no key)
// Aurora borealis oval + solar storm data
// ══════════════════════════════════════════════
async function loadSpaceWeather() {
  const layer = layers.spaceweather;
  if (layer.active) return;
  layer.active = true;

  try {
    // Aurora forecast
    const auroraRes = await fetch('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json');
    if (auroraRes.ok) {
      const auroraData = await auroraRes.json();
      const coordinates = auroraData.coordinates || [];

      for (let i = 0; i < coordinates.length; i += 2) {
        const [lon, lat, aurora] = coordinates[i];
        if (!aurora || aurora < 5) continue;
        const intensity = Math.min(1, aurora / 100);
        const entity = viewer.entities.add({
          id: `aurora-${i}`,
          position: Cesium.Cartesian3.fromDegrees(lon, lat, 80000),
          ellipse: {
            semiMajorAxis: 80000,
            semiMinorAxis: 80000,
            material: Cesium.Color.fromHsl(0.33, 1.0, 0.5).withAlpha(intensity * 0.6),
            height: 80000,
          },
        });
        layer.entities.push(entity);
      }
    }

    // Solar wind + Kp index
    const [solarWind, kpData] = await Promise.all([
      fetch('https://services.swpc.noaa.gov/products/solar-wind/mag-7-day.json').then(r => r.json()).catch(() => null),
      fetch('https://services.swpc.noaa.gov/json/boulder_k_index_1m.json').then(r => r.json()).catch(() => null),
    ]);

    const latestKp = kpData?.[kpData.length - 1]?.[1] || 0;
    const latestBz = solarWind?.[solarWind.length - 1]?.[3] || 0;

    // Update OSINT display
    window._spaceWeather = { kp: latestKp, bz: latestBz };

    if (latestKp >= 5) {
      if (window.pushAlert) window.pushAlert(`⚠ Geomagnetic Storm! Kp=${latestKp} — possible aurora, radio disruption`, true);
    }

    console.log(`Space weather: Kp=${latestKp}, Bz=${latestBz}`);
  } catch (err) { console.warn('Space weather failed:', err.message); }
}

// ══════════════════════════════════════════════
// POWER PLANTS — Global Power Plant DB (free, WRI)
// ══════════════════════════════════════════════
async function loadPowerPlants() {
  const layer = layers.powerplants;
  if (layer.active) return;
  layer.active = true;

  try {
    // WRI Global Power Plant Database — free CSV
    const res = await fetch('https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv');
    if (!res.ok) throw new Error('Power plants failed');
    const text = await res.text();
    const lines = text.split('\n');
    const headers = lines[0].split(',').map(h => h.replace(/"/g, '').trim());

    const getIdx = h => headers.indexOf(h);
    const latIdx = getIdx('latitude'), lonIdx = getIdx('longitude');
    const nameIdx = getIdx('name'), fuelIdx = getIdx('primary_fuel');
    const capacityIdx = getIdx('capacity_mw'), countryIdx = getIdx('country');

    const fuelColors = {
      'Nuclear': '#ffff00', 'Coal': '#8b4513', 'Gas': '#87ceeb',
      'Oil': '#8b0000', 'Hydro': '#0077ff', 'Wind': '#90ee90',
      'Solar': '#ffd700', 'Biomass': '#228b22', 'Geothermal': '#ff4500',
      'Wave and Tidal': '#00ced1', 'Storage': '#da70d6', 'Cogeneration': '#ff8c00',
    };

    let added = 0;
    for (let i = 1; i < lines.length && added < 2000; i++) {
      const cols = lines[i].split(',').map(c => c.replace(/"/g, '').trim());
      const lat = parseFloat(cols[latIdx]);
      const lon = parseFloat(cols[lonIdx]);
      if (isNaN(lat) || isNaN(lon)) continue;
      const fuel = cols[fuelIdx];
      const capacity = parseFloat(cols[capacityIdx]) || 0;
      if (capacity < 100) continue; // only large plants

      const color = Cesium.Color.fromCssColorString(fuelColors[fuel] || '#8888a0').withAlpha(0.8);
      const size = Math.min(12, Math.max(4, Math.sqrt(capacity / 100)));

      const entity = viewer.entities.add({
        id: `power-${i}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 0),
        point: { pixelSize: size, color, outlineColor: Cesium.Color.WHITE.withAlpha(0.3), outlineWidth: 1 },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:${fuelColors[fuel] || '#8888a0'};font-size:14px;margin-bottom:6px;">⚡ ${cols[nameIdx]}</div>
          <div>Fuel: ${fuel}</div>
          <div>Capacity: ${capacity.toLocaleString()} MW</div>
          <div>Country: ${cols[countryIdx]}</div>
        </div>`,
      });
      layer.entities.push(entity);
      added++;
    }
    console.log(`Power plants: ${added}`);
  } catch (err) { console.warn('Power plants failed:', err.message); }
}

// ══════════════════════════════════════════════
// LAYER MANAGEMENT
// ══════════════════════════════════════════════
function clearLayer(layerKey) {
  const layer = layers[layerKey];
  for (const entity of layer.entities) viewer.entities.remove(entity);
  layer.entities = [];
  layer.active = false;
}

const LAYER_LOADERS = {
  'cables': loadSubmarineCables,
  'nuclear': loadNuclearPlants,
  'airports': loadAirports,
  'gpsjam': loadGPSJamming,
  'disasters': loadDisasterAlerts,
  'spaceweather': loadSpaceWeather,
  'powerplants': loadPowerPlants,
};

document.addEventListener('ares:layer-toggle', async (e) => {
  const loader = LAYER_LOADERS[e.detail.layer];
  if (!loader) return;
  if (e.detail.active) {
    await loader();
  } else {
    clearLayer(e.detail.layer);
  }
});

// Add sidebar section for infrastructure layers
function injectInfrastructureSidebar() {
  const sidebar = document.getElementById('left-panel');
  if (!sidebar || document.getElementById('infra-section')) return;

  const section = document.createElement('div');
  section.className = 'panel-section';
  section.id = 'infra-section';
  section.innerHTML = `
    <div class="panel-section-header">Infrastructure</div>
    <div class="layer-item" data-layer="cables"><span class="li-icon">🔌</span><span class="li-name">Submarine Cables</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="layer-item" data-layer="nuclear"><span class="li-icon">☢</span><span class="li-name">Nuclear Plants</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="layer-item" data-layer="airports"><span class="li-icon">🛫</span><span class="li-name">Airports (3000+)</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="layer-item" data-layer="powerplants"><span class="li-icon">⚡</span><span class="li-name">Power Plants</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="panel-section-header" style="margin-top:8px;">Intelligence</div>
    <div class="layer-item" data-layer="gpsjam"><span class="li-icon">📡</span><span class="li-name">GPS Jamming</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="layer-item" data-layer="disasters"><span class="li-icon">🚨</span><span class="li-name">GDACS Disasters</span><span class="li-count"></span><div class="li-toggle"></div></div>
    <div class="layer-item" data-layer="spaceweather"><span class="li-icon">🌌</span><span class="li-name">Space Weather</span><span class="li-count"></span><div class="li-toggle"></div></div>
  `;

  // Wire up toggles
  section.querySelectorAll('.layer-item[data-layer]').forEach(item => {
    item.addEventListener('click', () => {
      item.classList.toggle('active');
      const layer = item.dataset.layer;
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', {
        detail: { layer, active: item.classList.contains('active') }
      }));
    });
  });

  // Insert before the empty spacer at bottom
  const spacer = sidebar.querySelector('.panel-section[style*="flex:1"]');
  sidebar.insertBefore(section, spacer || null);
}

injectInfrastructureSidebar();
export { loadSubmarineCables, loadNuclearPlants, loadAirports, loadGPSJamming };