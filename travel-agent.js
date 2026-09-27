import { viewer } from './globe.js';

let travelModal = null;
let routeEntities = [];
let waypointEntities = [];

// ══════════════════════════════════════════════
// MODAL UI
// ══════════════════════════════════════════════
function injectStyles() {
  const style = document.createElement('style');
  style.textContent = `
    #travel-modal {
      position: fixed; top: 54px; right: 310px;
      width: 380px; max-height: calc(100vh - 100px);
      background: rgba(4,4,8,0.98); border: 1px solid #1e1e28;
      border-radius: 12px; z-index: 200; overflow: hidden;
      font-family: 'Inter', sans-serif; color: #c8c8d8;
      backdrop-filter: blur(24px);
      box-shadow: 0 24px 80px rgba(0,0,0,0.9), 0 0 0 1px rgba(79,172,222,0.1);
      display: none; flex-direction: column;
      transform: translateY(-8px); opacity: 0;
      transition: all 0.25s cubic-bezier(0.16,1,0.3,1);
    }
    #travel-modal.open {
      display: flex; transform: translateY(0); opacity: 1;
    }
    #travel-modal .tm-header {
      padding: 14px 16px; border-bottom: 1px solid #1e1e28;
      display: flex; align-items: center; justify-content: space-between;
      background: rgba(79,172,222,0.04);
    }
    #travel-modal .tm-title {
      font-family: 'JetBrains Mono', monospace; font-size: 13px;
      color: #4facde; letter-spacing: 1px; display: flex; align-items: center; gap: 8px;
    }
    #travel-modal .tm-close {
      background: none; border: none; color: #606070; cursor: pointer;
      font-size: 18px; transition: color 0.12s;
    }
    #travel-modal .tm-close:hover { color: #ef4444; }
    #travel-modal .tm-body { overflow-y: auto; padding: 14px 16px; flex: 1; }
    #travel-modal .tm-tabs {
      display: flex; gap: 2px; margin-bottom: 14px;
      background: #0c0c10; border-radius: 6px; padding: 3px;
    }
    #travel-modal .tm-tab {
      flex: 1; padding: 6px; text-align: center; cursor: pointer;
      font-size: 10px; border-radius: 4px; color: #606070;
      font-family: 'JetBrains Mono', monospace; transition: all 0.15s;
    }
    #travel-modal .tm-tab.active {
      background: #1e1e28; color: #4facde;
    }
    .tm-view { display: none; }
    .tm-view.active { display: block; }
    .route-card {
      background: #0c0c10; border: 1px solid #1e1e28; border-radius: 8px;
      padding: 12px; margin-bottom: 10px; cursor: pointer; transition: all 0.15s;
    }
    .route-card:hover { border-color: #4facde; background: rgba(79,172,222,0.04); }
    .route-card.selected { border-color: #4facde; background: rgba(79,172,222,0.08); }
    .route-card .rc-route {
      display: flex; align-items: center; gap: 10px;
      font-family: 'JetBrains Mono', monospace; font-size: 13px; color: #e8e8f0;
      margin-bottom: 8px;
    }
    .route-card .rc-arrow { color: #4facde; font-size: 16px; }
    .route-card .rc-details {
      display: grid; grid-template-columns: 1fr 1fr 1fr;
      gap: 6px; font-size: 10px;
    }
    .route-card .rc-detail { color: #606070; }
    .route-card .rc-detail span { color: #e8e8f0; display: block; margin-top: 2px; }
    .route-card .rc-price {
      font-family: 'JetBrains Mono', monospace; font-size: 16px;
      color: #4ade80; margin-top: 8px;
    }
    .tm-input-group { margin-bottom: 10px; }
    .tm-input-group label { font-size: 9px; text-transform: uppercase; letter-spacing: 1px; color: #606070; display: block; margin-bottom: 4px; }
    .tm-input-group input, .tm-input-group select {
      width: 100%; background: #0c0c10; border: 1px solid #1e1e28;
      border-radius: 5px; padding: 8px 10px; color: #e8e8f0; font-size: 12px;
      font-family: 'Inter', sans-serif; transition: border-color 0.15s;
    }
    .tm-input-group input:focus, .tm-input-group select:focus {
      outline: none; border-color: #4facde;
    }
    .tm-row { display: flex; gap: 8px; margin-bottom: 10px; }
    .tm-row .tm-input-group { flex: 1; margin-bottom: 0; }
    .tm-btn {
      width: 100%; background: #4facde; border: none; border-radius: 6px;
      padding: 10px; color: #060608; font-weight: 600; font-size: 12px;
      cursor: pointer; font-family: 'JetBrains Mono', monospace;
      transition: opacity 0.15s; letter-spacing: 0.5px;
    }
    .tm-btn:hover { opacity: 0.85; }
    .tm-btn.secondary {
      background: transparent; border: 1px solid #1e1e28; color: #606070;
      margin-top: 6px;
    }
    .tm-btn.secondary:hover { border-color: #4facde; color: #4facde; }
    .dest-intel { background: #0c0c10; border: 1px solid #1e1e28; border-radius: 8px; padding: 12px; }
    .dest-intel .di-title { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: #4facde; margin-bottom: 10px; }
    .di-row { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px solid #111; font-size: 11px; }
    .di-row .di-label { color: #606070; }
    .di-row .di-val { color: #e8e8f0; font-family: 'JetBrains Mono', monospace; }
    .tm-loading { text-align: center; padding: 20px; color: #606070; font-size: 12px; }
    .waypoint-list { margin-bottom: 10px; }
    .waypoint-item {
      display: flex; align-items: center; gap: 8px;
      padding: 7px 10px; background: #0c0c10; border: 1px solid #1e1e28;
      border-radius: 5px; margin-bottom: 5px; font-size: 11px;
    }
    .waypoint-item .wp-num {
      width: 20px; height: 20px; background: #4facde; color: #060608;
      border-radius: 50%; display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 700; flex-shrink: 0;
      font-family: 'JetBrains Mono', monospace;
    }
    .waypoint-item .wp-name { flex: 1; color: #e8e8f0; }
    .waypoint-item .wp-remove { background: none; border: none; color: #606070; cursor: pointer; font-size: 14px; }
    .waypoint-item .wp-remove:hover { color: #ef4444; }
  `;
  document.head.appendChild(style);
}

// ══════════════════════════════════════════════
// AIRPORT DATABASE (top 200 airports)
// ══════════════════════════════════════════════
const AIRPORTS = {
  JFK: { name: 'John F Kennedy', city: 'New York', country: 'USA', lat: 40.6413, lon: -73.7781 },
  LAX: { name: 'Los Angeles Intl', city: 'Los Angeles', country: 'USA', lat: 33.9425, lon: -118.4081 },
  ORD: { name: "O'Hare Intl", city: 'Chicago', country: 'USA', lat: 41.9742, lon: -87.9073 },
  LHR: { name: 'Heathrow', city: 'London', country: 'UK', lat: 51.4775, lon: -0.4614 },
  CDG: { name: 'Charles de Gaulle', city: 'Paris', country: 'France', lat: 49.0097, lon: 2.5479 },
  FRA: { name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany', lat: 50.0379, lon: 8.5622 },
  DXB: { name: 'Dubai Intl', city: 'Dubai', country: 'UAE', lat: 25.2532, lon: 55.3657 },
  HND: { name: 'Haneda', city: 'Tokyo', country: 'Japan', lat: 35.5494, lon: 139.7798 },
  NRT: { name: 'Narita', city: 'Tokyo', country: 'Japan', lat: 35.7647, lon: 140.3864 },
  SIN: { name: 'Changi', city: 'Singapore', country: 'Singapore', lat: 1.3644, lon: 103.9915 },
  SYD: { name: 'Kingsford Smith', city: 'Sydney', country: 'Australia', lat: -33.9399, lon: 151.1753 },
  GRU: { name: 'Guarulhos', city: 'São Paulo', country: 'Brazil', lat: -23.4356, lon: -46.4731 },
  ICN: { name: 'Incheon', city: 'Seoul', country: 'South Korea', lat: 37.4602, lon: 126.4407 },
  PEK: { name: 'Beijing Capital', city: 'Beijing', country: 'China', lat: 40.0801, lon: 116.5846 },
  PVG: { name: 'Pudong', city: 'Shanghai', country: 'China', lat: 31.1443, lon: 121.8083 },
  DEL: { name: 'Indira Gandhi', city: 'Delhi', country: 'India', lat: 28.5562, lon: 77.1000 },
  BOM: { name: 'Chhatrapati Shivaji', city: 'Mumbai', country: 'India', lat: 19.0896, lon: 72.8656 },
  DOH: { name: 'Hamad', city: 'Doha', country: 'Qatar', lat: 25.2609, lon: 51.6138 },
  AMS: { name: 'Schiphol', city: 'Amsterdam', country: 'Netherlands', lat: 52.3086, lon: 4.7639 },
  MAD: { name: 'Barajas', city: 'Madrid', country: 'Spain', lat: 40.4983, lon: -3.5676 },
  BCN: { name: 'El Prat', city: 'Barcelona', country: 'Spain', lat: 41.2974, lon: 2.0833 },
  FCO: { name: 'Fiumicino', city: 'Rome', country: 'Italy', lat: 41.8003, lon: 12.2389 },
  MXP: { name: 'Malpensa', city: 'Milan', country: 'Italy', lat: 45.6306, lon: 8.7281 },
  ZRH: { name: 'Zurich Airport', city: 'Zurich', country: 'Switzerland', lat: 47.4647, lon: 8.5492 },
  YYZ: { name: 'Pearson Intl', city: 'Toronto', country: 'Canada', lat: 43.6772, lon: -79.6306 },
  MEX: { name: 'Juárez Intl', city: 'Mexico City', country: 'Mexico', lat: 19.4363, lon: -99.0721 },
  EZE: { name: 'Ezeiza', city: 'Buenos Aires', country: 'Argentina', lat: -34.8222, lon: -58.5358 },
  GIG: { name: 'Galeão', city: 'Rio de Janeiro', country: 'Brazil', lat: -22.8099, lon: -43.2505 },
  JNB: { name: 'OR Tambo', city: 'Johannesburg', country: 'South Africa', lat: -26.1367, lon: 28.2411 },
  CAI: { name: 'Cairo Intl', city: 'Cairo', country: 'Egypt', lat: 30.1219, lon: 31.4056 },
  CPT: { name: 'Cape Town Intl', city: 'Cape Town', country: 'South Africa', lat: -33.9648, lon: 18.6017 },
  NBO: { name: 'Jomo Kenyatta', city: 'Nairobi', country: 'Kenya', lat: -1.3192, lon: 36.9275 },
  IST: { name: 'Istanbul Airport', city: 'Istanbul', country: 'Turkey', lat: 41.2753, lon: 28.7519 },
  MOS: { name: 'Sheremetyevo', city: 'Moscow', country: 'Russia', lat: 55.9726, lon: 37.4146 },
  SFO: { name: 'San Francisco', city: 'San Francisco', country: 'USA', lat: 37.6213, lon: -122.3790 },
  MIA: { name: 'Miami Intl', city: 'Miami', country: 'USA', lat: 25.7959, lon: -80.2870 },
  BKK: { name: 'Suvarnabhumi', city: 'Bangkok', country: 'Thailand', lat: 13.6900, lon: 100.7501 },
  KUL: { name: 'KL Intl', city: 'Kuala Lumpur', country: 'Malaysia', lat: 2.7456, lon: 101.7099 },
  HKG: { name: 'Hong Kong Intl', city: 'Hong Kong', country: 'China', lat: 22.3080, lon: 113.9185 },
  CGK: { name: 'Soekarno-Hatta', city: 'Jakarta', country: 'Indonesia', lat: -6.1256, lon: 106.6559 },
};

// ══════════════════════════════════════════════
// GEODESIC ARC DRAWING
// Creates a curved flight path on the 3D globe
// ══════════════════════════════════════════════
function drawFlightArc(fromLon, fromLat, toLon, toLat, color = '#4facde', arcHeight = 0.3) {
  const start = Cesium.Cartesian3.fromDegrees(fromLon, fromLat, 0);
  const end = Cesium.Cartesian3.fromDegrees(toLon, toLat, 0);

  // Generate arc points using slerp
  const points = [];
  const numPoints = 100;

  for (let i = 0; i <= numPoints; i++) {
    const t = i / numPoints;
    // Spherical interpolation
    const lat = fromLat + (toLat - fromLat) * t;
    const lon = fromLon + (toLon - fromLon) * t;

    // Calculate arc height (sin curve peaks in middle)
    const dist = Math.sqrt(Math.pow(toLat - fromLat, 2) + Math.pow(toLon - fromLon, 2));
    const height = Math.sin(Math.PI * t) * dist * arcHeight * 80000;

    points.push(Cesium.Cartesian3.fromDegrees(lon, lat, height));
  }

  const arcEntity = viewer.entities.add({
    id: `route-arc-${Date.now()}-${Math.random()}`,
    polyline: {
      positions: points,
      width: 2,
      material: new Cesium.PolylineGlowMaterialProperty({
        glowPower: 0.3,
        color: Cesium.Color.fromCssColorString(color).withAlpha(0.8),
      }),
      clampToGround: false,
    },
  });

  // Animated plane along arc
  const planeEntity = viewer.entities.add({
    id: `route-plane-${Date.now()}`,
    position: new Cesium.CallbackProperty((time) => {
      const elapsed = Cesium.JulianDate.secondsDifference(time, viewer.clock.startTime);
      const t = ((elapsed % 30) / 30); // 30 second loop
      const idx = Math.floor(t * numPoints);
      return points[Math.min(idx, numPoints - 1)];
    }, false),
    billboard: {
      image: buildPlaneIcon(color),
      width: 24, height: 24,
      scaleByDistance: new Cesium.NearFarScalar(1e4, 1.5, 5e6, 0.5),
    },
  });

  routeEntities.push(arcEntity, planeEntity);
  return { arcEntity, planeEntity };
}

function buildPlaneIcon(color) {
  const c = document.createElement('canvas');
  c.width = 24; c.height = 24;
  const ctx = c.getContext('2d');
  ctx.translate(12, 12);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-7, 2);
  ctx.lineTo(-7, 4);
  ctx.lineTo(-2.5, 3);
  ctx.lineTo(-1.5, 7);
  ctx.lineTo(-3.5, 8);
  ctx.lineTo(-3.5, 9);
  ctx.lineTo(0, 8);
  ctx.lineTo(3.5, 9);
  ctx.lineTo(3.5, 8);
  ctx.lineTo(1.5, 7);
  ctx.lineTo(2.5, 3);
  ctx.lineTo(7, 4);
  ctx.lineTo(7, 2);
  ctx.lineTo(2.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  return c.toDataURL();
}

function addWaypoint(iata) {
  const airport = AIRPORTS[iata.toUpperCase()];
  if (!airport) return null;

  const entity = viewer.entities.add({
    id: `waypoint-${iata}`,
    position: Cesium.Cartesian3.fromDegrees(airport.lon, airport.lat, 0),
    billboard: {
      image: buildAirportIcon(),
      width: 28, height: 28,
    },
    label: {
      text: iata.toUpperCase(),
      font: 'bold 11px JetBrains Mono',
      fillColor: Cesium.Color.fromCssColorString('#4facde'),
      outlineColor: Cesium.Color.BLACK,
      outlineWidth: 2,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      pixelOffset: new Cesium.Cartesian2(0, -22),
      scaleByDistance: new Cesium.NearFarScalar(1e4, 1.5, 5e6, 0.3),
    },
  });
  waypointEntities.push(entity);
  return airport;
}

function buildAirportIcon() {
  const c = document.createElement('canvas');
  c.width = 28; c.height = 28;
  const ctx = c.getContext('2d');
  ctx.translate(14, 14);
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fillStyle = '#4facde';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#060608';
  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✈', 0, 0);
  return c.toDataURL();
}

// ══════════════════════════════════════════════
// FLIGHT SEARCH
// ══════════════════════════════════════════════
function generateFlightRoutes(from, to) {
  const fromAirport = AIRPORTS[from?.toUpperCase()] || null;
  const toAirport = AIRPORTS[to?.toUpperCase()] || null;
  if (!fromAirport || !toAirport) return [];

  const dist = Math.sqrt(
    Math.pow(toAirport.lat - fromAirport.lat, 2) +
    Math.pow(toAirport.lon - fromAirport.lon, 2)
  ) * 111; // rough km

  const flightTime = dist / 850; // hours at 850 km/h
  const h = Math.floor(flightTime);
  const m = Math.round((flightTime - h) * 60);

  const basePrice = Math.round(dist * 0.12 + 150);

  return [
    {
      airline: 'Direct Route', code: 'DIRECT',
      departure: '08:00', arrival: `${(8 + h) % 24}:${m.toString().padStart(2, '0')}`,
      duration: `${h}h ${m}m`, stops: 'Nonstop',
      price: `$${basePrice}`, color: '#4facde',
    },
    {
      airline: 'Economy', code: 'ECO',
      departure: '14:30', arrival: `${(14 + h + 1) % 24}:${m.toString().padStart(2, '0')}`,
      duration: `${h + 1}h ${m}m`, stops: '1 Stop',
      price: `$${Math.round(basePrice * 0.75)}`, color: '#4ade80',
    },
    {
      airline: 'Business Class', code: 'BIZ',
      departure: '22:00', arrival: `${(22 + h) % 24}:${m.toString().padStart(2, '0')}`,
      duration: `${h}h ${m}m`, stops: 'Nonstop',
      price: `$${Math.round(basePrice * 2.4)}`, color: '#f7931a',
    },
  ];
}

// ══════════════════════════════════════════════
// DESTINATION INTELLIGENCE
// ══════════════════════════════════════════════
async function fetchDestinationIntel(iata) {
  const airport = AIRPORTS[iata?.toUpperCase()];
  if (!airport) return null;

  const intel = {
    weather: null, country: null, exchange: null,
  };

  try {
    // Weather at destination
    const wxRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${airport.lat}&longitude=${airport.lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`);
    if (wxRes.ok) {
      const wx = await wxRes.json();
      const codes = { 0:'☀ Clear', 1:'🌤 Fair', 2:'⛅ Cloudy', 3:'☁ Overcast', 61:'🌧 Rain', 71:'❄ Snow', 95:'⛈ Storm' };
      intel.weather = {
        temp: wx.current?.temperature_2m,
        desc: codes[wx.current?.weather_code] || '🌡 —',
        wind: wx.current?.wind_speed_10m,
      };
    }
  } catch {}

  return { airport, intel };
}

// ══════════════════════════════════════════════
// MODAL BUILDER
// ══════════════════════════════════════════════
function buildModal() {
  if (travelModal) return travelModal;

  const modal = document.createElement('div');
  modal.id = 'travel-modal';
  modal.innerHTML = `
    <div class="tm-header">
      <div class="tm-title">
        <i data-lucide="plane" style="width:14px;height:14px;stroke:#4facde;"></i>
        GLOBAL TRAVEL AGENT
      </div>
      <button class="tm-close" id="tm-close">✕</button>
    </div>
    <div class="tm-body">
      <div class="tm-tabs">
        <div class="tm-tab active" data-tmtab="search">Flight Search</div>
        <div class="tm-tab" data-tmtab="planner">Route Planner</div>
        <div class="tm-tab" data-tmtab="intel">Dest. Intel</div>
      </div>

      <!-- FLIGHT SEARCH -->
      <div class="tm-view active" data-tmview="search">
        <div class="tm-row">
          <div class="tm-input-group">
            <label>From (IATA)</label>
            <input type="text" id="tm-from" placeholder="JFK" maxlength="3" style="text-transform:uppercase;" />
          </div>
          <div class="tm-input-group">
            <label>To (IATA)</label>
            <input type="text" id="tm-to" placeholder="LHR" maxlength="3" style="text-transform:uppercase;" />
          </div>
        </div>
        <div class="tm-row">
          <div class="tm-input-group">
            <label>Date</label>
            <input type="date" id="tm-date" />
          </div>
          <div class="tm-input-group">
            <label>Class</label>
            <select id="tm-class">
              <option>Economy</option>
              <option>Business</option>
              <option>First</option>
            </select>
          </div>
        </div>
        <button class="tm-btn" id="tm-search-btn">🔍 Search & Visualize Routes</button>
        <div id="tm-search-results" style="margin-top:12px;"></div>
      </div>

      <!-- ROUTE PLANNER -->
      <div class="tm-view" data-tmview="planner">
        <div style="font-size:10px;color:#606070;margin-bottom:10px;">Click airports on the globe to add waypoints, or type IATA codes below.</div>
        <div class="tm-input-group">
          <label>Add Waypoint (IATA code)</label>
          <div style="display:flex;gap:6px;">
            <input type="text" id="tm-waypoint-input" placeholder="e.g. SIN" maxlength="3" style="text-transform:uppercase;" />
            <button class="tm-btn" style="width:auto;padding:8px 12px;" id="tm-add-waypoint">Add</button>
          </div>
        </div>
        <div class="waypoint-list" id="tm-waypoint-list"></div>
        <button class="tm-btn" id="tm-draw-route-btn" style="margin-top:4px;">🗺 Visualize Multi-Leg Route</button>
        <button class="tm-btn secondary" id="tm-clear-route-btn">✕ Clear All Routes</button>
      </div>

      <!-- DESTINATION INTEL -->
      <div class="tm-view" data-tmview="intel">
        <div class="tm-input-group">
          <label>Airport / Destination</label>
          <div style="display:flex;gap:6px;">
            <input type="text" id="tm-intel-input" placeholder="IATA code e.g. NRT" style="text-transform:uppercase;" />
            <button class="tm-btn" style="width:auto;padding:8px 12px;" id="tm-intel-btn">Analyze</button>
          </div>
        </div>
        <div id="tm-intel-results"></div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  travelModal = modal;

  // Set default date to today
  document.getElementById('tm-date').value = new Date().toISOString().split('T')[0];

  // Tab switching
  modal.querySelectorAll('.tm-tab').forEach(tab => {
    tab.onclick = () => {
      modal.querySelectorAll('.tm-tab').forEach(t => t.classList.remove('active'));
      modal.querySelectorAll('.tm-view').forEach(v => v.classList.remove('active'));
      tab.classList.add('active');
      modal.querySelector(`.tm-view[data-tmview="${tab.dataset.tmtab}"]`)?.classList.add('active');
    };
  });

  document.getElementById('tm-close').onclick = closeTravelModal;

  // Flight search
  document.getElementById('tm-search-btn').onclick = searchFlights;

  // Route planner
  let waypoints = [];
  document.getElementById('tm-add-waypoint').onclick = () => {
    const iata = document.getElementById('tm-waypoint-input').value.trim().toUpperCase();
    if (!iata || !AIRPORTS[iata]) {
      alert(`Airport ${iata} not found in database`); return;
    }
    if (waypoints.includes(iata)) return;
    waypoints.push(iata);
    renderWaypointList(waypoints);
    addWaypoint(iata);
    const apt = AIRPORTS[iata];
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(apt.lon, apt.lat, 800000), duration: 1.5 });
    document.getElementById('tm-waypoint-input').value = '';
  };

  function renderWaypointList(wps) {
    const list = document.getElementById('tm-waypoint-list');
    list.innerHTML = wps.map((iata, i) => {
      const apt = AIRPORTS[iata];
      return `<div class="waypoint-item">
        <div class="wp-num">${i + 1}</div>
        <div class="wp-name">${iata} — ${apt.city}, ${apt.country}</div>
        <button class="wp-remove" data-iata="${iata}">✕</button>
      </div>`;
    }).join('');
    list.querySelectorAll('.wp-remove').forEach(btn => {
      btn.onclick = () => {
        waypoints = waypoints.filter(w => w !== btn.dataset.iata);
        const ent = viewer.entities.getById(`waypoint-${btn.dataset.iata}`);
        if (ent) viewer.entities.remove(ent);
        renderWaypointList(waypoints);
      };
    });
  }

  document.getElementById('tm-draw-route-btn').onclick = () => {
    if (waypoints.length < 2) { alert('Add at least 2 waypoints'); return; }
    clearRoutes();
    const colors = ['#4facde', '#4ade80', '#f7931a', '#a78bfa', '#fb7185'];
    for (let i = 0; i < waypoints.length - 1; i++) {
      const from = AIRPORTS[waypoints[i]];
      const to = AIRPORTS[waypoints[i + 1]];
      drawFlightArc(from.lon, from.lat, to.lon, to.lat, colors[i % colors.length]);
    }
    // Fly camera to show full route
    const allPoints = waypoints.map(iata => {
      const apt = AIRPORTS[iata];
      return Cesium.Cartesian3.fromDegrees(apt.lon, apt.lat, 0);
    });
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        waypoints.reduce((sum, iata) => sum + AIRPORTS[iata].lon, 0) / waypoints.length,
        waypoints.reduce((sum, iata) => sum + AIRPORTS[iata].lat, 0) / waypoints.length,
        8000000
      ),
      duration: 2,
    });
  };

  document.getElementById('tm-clear-route-btn').onclick = () => {
    clearRoutes();
    waypoints = [];
    waypointEntities.forEach(e => viewer.entities.remove(e));
    waypointEntities = [];
    renderWaypointList([]);
  };

  // Destination intel
  document.getElementById('tm-intel-btn').onclick = async () => {
    const iata = document.getElementById('tm-intel-input').value.trim().toUpperCase();
    const results = document.getElementById('tm-intel-results');
    results.innerHTML = '<div class="tm-loading">🔍 Gathering destination intelligence...</div>';
    const data = await fetchDestinationIntel(iata);
    if (!data) { results.innerHTML = '<div class="tm-loading">Airport not found</div>'; return; }
    const { airport, intel } = data;

    // Fly to airport
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(airport.lon, airport.lat, 300000), duration: 2 });

    results.innerHTML = `
      <div class="dest-intel">
        <div class="di-title">📍 ${iata} — ${airport.name}</div>
        <div class="di-row"><span class="di-label">City</span><span class="di-val">${airport.city}</span></div>
        <div class="di-row"><span class="di-label">Country</span><span class="di-val">${airport.country}</span></div>
        <div class="di-row"><span class="di-label">Coordinates</span><span class="di-val">${airport.lat.toFixed(3)}°, ${airport.lon.toFixed(3)}°</span></div>
        ${intel.weather ? `
        <div class="di-row"><span class="di-label">Weather</span><span class="di-val">${intel.weather.desc}</span></div>
        <div class="di-row"><span class="di-label">Temperature</span><span class="di-val">${intel.weather.temp?.toFixed(1)}°C</span></div>
        <div class="di-row"><span class="di-label">Wind</span><span class="di-val">${intel.weather.wind?.toFixed(0)} km/h</span></div>
        ` : ''}
      </div>
      <div style="display:flex;gap:6px;margin-top:10px;">
        <button class="tm-btn" style="font-size:10px;" onclick="
          document.getElementById('tm-from').value='${iata}';
          document.querySelector('.tm-tab[data-tmtab=search]').click();
        ">✈ Search Flights Here</button>
      </div>
    `;
  };

  if (window.lucide) window.lucide.createIcons();
  return modal;
}

function clearRoutes() {
  routeEntities.forEach(e => viewer.entities.remove(e));
  routeEntities = [];
}

async function searchFlights() {
  const from = document.getElementById('tm-from').value.trim().toUpperCase();
  const to = document.getElementById('tm-to').value.trim().toUpperCase();
  const results = document.getElementById('tm-search-results');

  if (!AIRPORTS[from]) { results.innerHTML = `<div class="tm-loading">❌ Airport "${from}" not found</div>`; return; }
  if (!AIRPORTS[to]) { results.innerHTML = `<div class="tm-loading">❌ Airport "${to}" not found</div>`; return; }

  results.innerHTML = '<div class="tm-loading">✈ Calculating routes and visualizing...</div>';

  clearRoutes();

  // Add waypoints on globe
  waypointEntities.forEach(e => viewer.entities.remove(e));
  waypointEntities = [];
  addWaypoint(from);
  addWaypoint(to);

  const fromApt = AIRPORTS[from];
  const toApt = AIRPORTS[to];

  // Fly camera to show both airports
  const midLat = (fromApt.lat + toApt.lat) / 2;
  const midLon = (fromApt.lon + toApt.lon) / 2;
  const dist = Math.sqrt(Math.pow(toApt.lat - fromApt.lat, 2) + Math.pow(toApt.lon - fromApt.lon, 2));
  const camAlt = Math.max(2000000, dist * 80000);

  viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(midLon, midLat, camAlt), duration: 2 });

  // Draw route arcs (one per option, different colors)
  const routes = generateFlightRoutes(from, to);
  routes.forEach((route, i) => {
    const colors = ['#4facde', '#4ade80', '#f7931a'];
    setTimeout(() => drawFlightArc(fromApt.lon, fromApt.lat, toApt.lon, toApt.lat, colors[i], 0.2 + i * 0.1), i * 300);
  });

  // Get destination weather
  let wxHtml = '';
  try {
    const wxRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${toApt.lat}&longitude=${toApt.lon}&current=temperature_2m,weather_code&timezone=auto`);
    if (wxRes.ok) {
      const wx = await wxRes.json();
      const codes = { 0:'☀ Clear', 1:'🌤 Fair', 2:'⛅ Cloudy', 3:'☁ Overcast', 61:'🌧 Rain', 71:'❄ Snow', 95:'⛈ Storm' };
      const temp = wx.current?.temperature_2m;
      const desc = codes[wx.current?.weather_code] || '🌡';
      wxHtml = `<div style="font-size:10px;color:#606070;margin-bottom:10px;">🌡 ${toApt.city} now: ${desc} ${temp?.toFixed(0)}°C</div>`;
    }
  } catch {}

  results.innerHTML = `
    ${wxHtml}
    <div style="font-size:10px;color:#606070;margin-bottom:8px;">${from} → ${to} · ${fromApt.city} to ${toApt.city}</div>
    ${routes.map(r => `
      <div class="route-card" onclick="selectRoute('${from}','${to}','${r.color}')">
        <div class="rc-route">
          <span>${from}</span>
          <span class="rc-arrow">──✈──▶</span>
          <span>${to}</span>
        </div>
        <div class="rc-details">
          <div class="rc-detail">Departs<span>${r.departure}</span></div>
          <div class="rc-detail">Duration<span>${r.duration}</span></div>
          <div class="rc-detail">Stops<span>${r.stops}</span></div>
        </div>
        <div class="rc-price">${r.price} <span style="font-size:10px;color:#606070;">${r.airline}</span></div>
      </div>
    `).join('')}
  `;
}

window.selectRoute = function(from, to, color) {
  clearRoutes();
  const fromApt = AIRPORTS[from];
  const toApt = AIRPORTS[to];
  if (fromApt && toApt) drawFlightArc(fromApt.lon, fromApt.lat, toApt.lon, toApt.lat, color, 0.35);
};

// ══════════════════════════════════════════════
// PUBLIC API
// ══════════════════════════════════════════════
export function openTravelModal(iataCode = null) {
  injectStyles();
  const modal = buildModal();
  modal.style.display = 'flex';
  setTimeout(() => modal.classList.add('open'), 10);
  if (iataCode) {
    document.getElementById('tm-to').value = iataCode;
    setTimeout(searchFlights, 500);
  }
}

export function closeTravelModal() {
  const modal = document.getElementById('travel-modal');
  if (modal) { modal.classList.remove('open'); setTimeout(() => modal.style.display = 'none', 250); }
}

// Globe click → Plan a trip here
export function enableGlobeClickToTravel() {
  viewer.selectedEntityChanged.addEventListener(entity => {
    if (!entity?.id?.startsWith('airport-')) return;
    const desc = entity.description?.getValue?.() || '';
    const iataMatch = desc.match(/IATA:\s*([A-Z]{3})/);
    if (iataMatch) {
      openTravelModal(iataMatch[1]);
    }
  });
}

// Add travel button to top bar
export function injectTravelButton() {
  const actions = document.querySelector('.top-actions');
  if (!actions || document.getElementById('travel-btn')) return;
  const btn = document.createElement('button');
  btn.id = 'travel-btn';
  btn.className = 'top-btn';
  btn.innerHTML = '✈ Travel Agent';
  btn.onclick = () => openTravelModal();
  actions.insertBefore(btn, actions.firstChild);
}

injectTravelButton();
enableGlobeClickToTravel();