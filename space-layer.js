import { viewer } from './globe.js';
import * as satellite from 'https://cdn.jsdelivr.net/npm/satellite.js@5.0.0/+esm';

let issEntity = null;
let issTrailPositions = [];
let issTimer = null;
let launchEntities = [];
let debrisCollection = null;
let asteroidEntities = [];

// ══════════════════════════════════════════════
// ISS LIVE POSITION — Open-Notify (free, no key)
// ══════════════════════════════════════════════
async function trackISS() {
  try {
    const res = await fetch('https://api.wheretheiss.at/v1/satellites/25544');
    if (!res.ok) throw new Error('ISS failed');
    const data = await res.json();

    const pos = Cesium.Cartesian3.fromDegrees(data.longitude, data.latitude, data.altitude * 1000);
    issTrailPositions.push(pos);
    if (issTrailPositions.length > 120) issTrailPositions.shift();

    if (!issEntity) {
      issEntity = viewer.entities.add({
        id: 'iss-live',
        position: pos,
        point: {
          pixelSize: 16,
          color: Cesium.Color.fromCssColorString('#ffd700'),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
        },
        label: {
          text: '🛸 ISS',
          font: '12px JetBrains Mono',
          fillColor: Cesium.Color.fromCssColorString('#ffd700'),
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          pixelOffset: new Cesium.Cartesian2(0, -20),
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        },
        polyline: {
          positions: new Cesium.CallbackProperty(() => [...issTrailPositions], false),
          width: 1.5,
          material: new Cesium.PolylineGlowMaterialProperty({
            glowPower: 0.3,
            color: Cesium.Color.fromCssColorString('#ffd700').withAlpha(0.5),
          }),
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#ffd700;font-size:15px;margin-bottom:8px;">🛸 International Space Station</div>
          <div>Altitude: ${data.altitude.toFixed(1)} km</div>
          <div>Speed: ${data.velocity.toFixed(0)} km/h</div>
          <div>Lat: ${data.latitude.toFixed(4)}°</div>
          <div>Lon: ${data.longitude.toFixed(4)}°</div>
          <div>Visibility: ${data.visibility}</div>
          <div style="margin-top:6px;color:#8888a0;">Updates every 5 seconds</div>
        </div>`,
      });
    } else {
      issEntity.position = pos;
      issEntity.description = `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
        <div style="color:#ffd700;font-size:15px;margin-bottom:8px;">🛸 International Space Station</div>
        <div>Altitude: ${data.altitude.toFixed(1)} km</div>
        <div>Speed: ${data.velocity.toFixed(0)} km/h</div>
        <div>Lat: ${data.latitude.toFixed(4)}°</div>
        <div>Lon: ${data.longitude.toFixed(4)}°</div>
        <div>Visibility: ${data.visibility}</div>
      </div>`;
    }
  } catch (err) { console.warn('ISS tracking failed:', err.message); }
}

// ══════════════════════════════════════════════
// SPACE LAUNCHES — The Space Devs (free, no key)
// ══════════════════════════════════════════════
async function loadSpaceLaunches() {
  try {
    const res = await fetch('https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=20&format=json');
    if (!res.ok) throw new Error('Launches failed');
    const data = await res.json();

    for (const launch of data.results || []) {
      const lat = launch.pad?.latitude;
      const lon = launch.pad?.longitude;
      if (!lat || !lon) continue;

      const isImminent = new Date(launch.net) - Date.now() < 86400000;
      const entity = viewer.entities.add({
        id: `launch-${launch.id}`,
        position: Cesium.Cartesian3.fromDegrees(parseFloat(lon), parseFloat(lat), 0),
        point: {
          pixelSize: isImminent ? 16 : 10,
          color: isImminent
            ? Cesium.Color.fromCssColorString('#ff6600')
            : Cesium.Color.fromCssColorString('#a78bfa'),
          outlineColor: Cesium.Color.WHITE.withAlpha(0.7),
          outlineWidth: 2,
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#a78bfa;font-size:14px;margin-bottom:8px;">🚀 ${launch.name}</div>
          <div>Status: <span style="color:${launch.status?.name === 'Go' ? '#4ade80' : '#ffb454'}">${launch.status?.name || '—'}</span></div>
          <div>Launch: ${new Date(launch.net).toLocaleString()}</div>
          <div>Pad: ${launch.pad?.name || '—'}</div>
          <div>Location: ${launch.pad?.location?.name || '—'}</div>
          <div>Provider: ${launch.launch_service_provider?.name || '—'}</div>
          <div>Mission: ${launch.mission?.name || '—'}</div>
          ${isImminent ? '<div style="color:#ff6600;margin-top:6px;">⚠ LAUNCH IMMINENT (&lt;24h)</div>' : ''}
        </div>`,
      });
      launchEntities.push(entity);

      if (isImminent && window.pushAlert) {
        window.pushAlert(`🚀 Launch Imminent: ${launch.name} in &lt;24h`, true);
      }
    }
    console.log(`Space launches: ${launchEntities.length}`);
  } catch (err) { console.warn('Space launches failed:', err.message); }
}

// ══════════════════════════════════════════════
// NEAR-EARTH ASTEROIDS — NASA NeoWS (free, no key)
// ══════════════════════════════════════════════
async function loadAsteroids() {
  try {
    const today = new Date().toISOString().split('T')[0];
    const res = await fetch(`https://api.nasa.gov/neo/rest/v1/feed?start_date=${today}&end_date=${today}&api_key=DEMO_KEY`);
    if (!res.ok) throw new Error('NASA NEO failed');
    const data = await res.json();

    const neos = Object.values(data.near_earth_objects || {}).flat();
    for (const neo of neos.slice(0, 30)) {
      const isHazardous = neo.is_potentially_hazardous_asteroid;
      const diameter = neo.estimated_diameter?.meters?.estimated_diameter_max || 0;

      // Place around Earth at varying orbital distances
      const angle = Math.random() * Math.PI * 2;
      const dist = 150000 + Math.random() * 500000;
      const lat = (Math.random() - 0.5) * 60;
      const lon = Math.random() * 360 - 180;

      const entity = viewer.entities.add({
        id: `neo-${neo.id}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, dist * 1000),
        point: {
          pixelSize: isHazardous ? 10 : 6,
          color: isHazardous
            ? Cesium.Color.fromCssColorString('#ff3b3b').withAlpha(0.9)
            : Cesium.Color.fromCssColorString('#fb923c').withAlpha(0.7),
          outlineColor: Cesium.Color.WHITE.withAlpha(0.4),
          outlineWidth: 1,
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:${isHazardous ? '#ff3b3b' : '#fb923c'};font-size:14px;margin-bottom:8px;">☄ ${neo.name}</div>
          <div>Hazardous: <span style="color:${isHazardous ? '#ff3b3b' : '#4ade80'}">${isHazardous ? 'YES ⚠' : 'No'}</span></div>
          <div>Diameter: ${diameter.toFixed(0)} m</div>
          <div>Close Approach: ${neo.close_approach_data?.[0]?.close_approach_date || '—'}</div>
          <div>Miss Distance: ${parseFloat(neo.close_approach_data?.[0]?.miss_distance?.lunar || 0).toFixed(1)} lunar distances</div>
          <div>Speed: ${parseFloat(neo.close_approach_data?.[0]?.relative_velocity?.kilometers_per_hour || 0).toFixed(0)} km/h</div>
        </div>`,
      });
      asteroidEntities.push(entity);

      if (isHazardous && window.pushAlert) {
        window.pushAlert(`☄ Potentially Hazardous Asteroid: ${neo.name} — ${diameter.toFixed(0)}m diameter`, true);
      }
    }
    console.log(`Asteroids: ${asteroidEntities.length}`);
  } catch (err) { console.warn('Asteroids failed:', err.message); }
}

// Start ISS tracking
export async function startSpaceLayer() {
  await Promise.all([trackISS(), loadSpaceLaunches(), loadAsteroids()]);
  issTimer = setInterval(trackISS, 5000);
}

export function stopSpaceLayer() {
  clearInterval(issTimer);
  if (issEntity) { viewer.entities.remove(issEntity); issEntity = null; }
  launchEntities.forEach(e => viewer.entities.remove(e));
  launchEntities = [];
  asteroidEntities.forEach(e => viewer.entities.remove(e));
  asteroidEntities = [];
  issTrailPositions = [];
}

document.addEventListener('ares:layer-toggle', (e) => {
  if (e.detail.layer === 'space-live') {
    e.detail.active ? startSpaceLayer() : stopSpaceLayer();
  }
});