import { viewer } from './globe.js';

function toast7(msg, ms = 5000) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:330px;transform:translateX(-50%);z-index:900;background:#000d;border:1px solid #4facde;color:#e8e8f0;padding:8px 14px;border-radius:8px;font:11px monospace;pointer-events:none;max-width:75vw;white-space:pre-line';
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function makeDock7(style) {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;z-index:60;display:flex;flex-wrap:wrap;gap:4px;width:250px;${style}`;
  document.body.appendChild(el);
  return (label, title, fn) => {
    const b = document.createElement('button');
    b.className = 'top-btn'; b.textContent = label; b.title = title;
    b.style.background = 'rgba(6,6,8,0.9)';
    b.onclick = () => fn(b);
    el.appendChild(b);
    return b;
  };
}
const dockE = makeDock7('top:230px;left:230px;flex-direction:column');
const dockF = makeDock7('bottom:260px;left:230px;flex-direction:column');
const dockG = makeDock7('top:230px;right:316px;flex-direction:column');
const dockH = makeDock7('bottom:260px;right:316px;flex-direction:column');

function pickPoint(cb) {
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  toast7('Click a point on the globe…', 3000);
  handler.setInputAction(click => {
    const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
    handler.destroy();
    if (!cart) return;
    const c = Cesium.Cartographic.fromCartesian(cart);
    cb(Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}
async function fetchCountry7(name) {
  const res = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fullText=true`);
  if (!res.ok) throw new Error('Country not found');
  const d = await res.json();
  return Array.isArray(d) ? d[0] : d;
}
async function reverseGeo7(lat, lon) {
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=6`, { headers: { 'Accept-Language': 'en' } });
  const d = await res.json();
  return d.address?.country || d.display_name || null;
}

// ═══ 1. AIR QUALITY at a clicked point (real, Open-Meteo Air Quality API, free/no key) ═══
dockE('🌬 Air Quality', 'Real PM2.5 / AQI at any point you click', () => pickPoint(async (lat, lon) => {
  toast7('Fetching air quality…', 3000);
  try {
    const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm2_5,pm10,us_aqi,ozone`);
    const d = await res.json();
    const c = d.current;
    const level = c.us_aqi <= 50 ? 'Good' : c.us_aqi <= 100 ? 'Moderate' : c.us_aqi <= 150 ? 'Unhealthy (sensitive groups)' : c.us_aqi <= 200 ? 'Unhealthy' : 'Very Unhealthy';
    toast7(`US AQI: ${c.us_aqi} (${level})\nPM2.5: ${c.pm2_5} µg/m³ · PM10: ${c.pm10} µg/m³ · Ozone: ${c.ozone} µg/m³`);
  } catch { toast7('Air quality lookup failed'); }
}));

// ═══ 2. ELEVATION at a clicked point (real, Open-Elevation API, free/no key) ═══
dockE('⛰ Elevation', 'Real ground elevation at any point you click', () => pickPoint(async (lat, lon) => {
  toast7('Fetching elevation…', 3000);
  try {
    const res = await fetch(`https://api.open-elevation.com/api/v1/lookup?locations=${lat},${lon}`);
    const d = await res.json();
    const m = d.results?.[0]?.elevation;
    toast7(m == null ? 'No elevation data here' : `Elevation: ${m} m (${(m * 3.281).toFixed(0)} ft)`);
  } catch { toast7('Elevation lookup failed (Open-Elevation can be slow/rate-limited)'); }
}));

// ═══ 3. UV INDEX today at a clicked point (real, Open-Meteo) ═══
dockE('☀️ UV Index', "Real today's peak UV index at any point you click", () => pickPoint(async (lat, lon) => {
  toast7('Fetching UV forecast…', 3000);
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=uv_index_max&timezone=auto&forecast_days=1`);
    const d = await res.json();
    const uv = d.daily?.uv_index_max?.[0];
    const risk = uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very High' : 'Extreme';
    toast7(`Peak UV today: ${uv} (${risk})`);
  } catch { toast7('UV lookup failed'); }
}));

// ═══ 4. "FEELS LIKE" temperature right now at a clicked point (real, Open-Meteo) ═══
dockE('🌡 Feels Like', 'Real current temperature + apparent temperature at a point you click', () => pickPoint(async (lat, lon) => {
  toast7('Fetching conditions…', 3000);
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,wind_speed_10m`);
    const c = (await res.json()).current;
    toast7(`Actual: ${c.temperature_2m}°C · Feels like: ${c.apparent_temperature}°C · Wind: ${c.wind_speed_10m} km/h`);
  } catch { toast7('Weather lookup failed'); }
}));

// ═══ 5. NEAREST LOADED AIRPORT to a clicked point (uses real data already on the globe) ═══
dockE('✈ Nearest Airport', 'Find the closest airport already loaded on the globe (enable Airports layer first)', () => pickPoint((lat, lon) => {
  const airports = viewer.entities.values.filter(e => e.id?.startsWith?.('airport-'));
  if (!airports.length) { toast7('Enable the Airports layer first'); return; }
  const R = 6371, toRad = d => d * Math.PI / 180;
  let best = null, bestKm = Infinity;
  for (const a of airports) {
    const p = a.position?.getValue?.(Cesium.JulianDate.now());
    if (!p) continue;
    const c = Cesium.Cartographic.fromCartesian(p);
    const alat = Cesium.Math.toDegrees(c.latitude), alon = Cesium.Math.toDegrees(c.longitude);
    const dLat = toRad(alat - lat), dLon = toRad(alon - lon);
    const x = Math.sin(dLat/2)**2 + Math.cos(toRad(lat)) * Math.cos(toRad(alat)) * Math.sin(dLon/2)**2;
    const km = R * 2 * Math.asin(Math.sqrt(x));
    if (km < bestKm) { bestKm = km; best = a; }
  }
  if (best) { viewer.flyTo(best, { duration: 2 }); toast7(`Nearest loaded airport: ${bestKm.toFixed(0)} km away`); }
}));

// ═══ 6. NEAREST SUBMARINE CABLE LANDING POINT (uses real loaded cable data) ═══
dockF('🔌 Nearest Cable Landing', 'Find the closest submarine cable landing point already loaded (enable Submarine Cables layer first)', () => pickPoint((lat, lon) => {
  const landings = viewer.entities.values.filter(e => e.id?.startsWith?.('landing-'));
  if (!landings.length) { toast7('Enable the Submarine Cables layer first'); return; }
  const R = 6371, toRad = d => d * Math.PI / 180;
  let best = null, bestKm = Infinity;
  for (const l of landings) {
    const p = l.position?.getValue?.(Cesium.JulianDate.now());
    if (!p) continue;
    const c = Cesium.Cartographic.fromCartesian(p);
    const llat = Cesium.Math.toDegrees(c.latitude), llon = Cesium.Math.toDegrees(c.longitude);
    const dLat = toRad(llat - lat), dLon = toRad(llon - lon);
    const x = Math.sin(dLat/2)**2 + Math.cos(toRad(lat)) * Math.cos(toRad(llat)) * Math.sin(dLon/2)**2;
    const km = R * 2 * Math.asin(Math.sqrt(x));
    if (km < bestKm) { bestKm = km; best = l; }
  }
  if (best) { viewer.flyTo(best, { duration: 2 }); toast7(`Nearest cable landing: ${bestKm.toFixed(0)} km away`); }
}));

// ═══ 7. SPACE WEATHER NOW — surfaces real data infrastructure-layer.js already fetches but never displays ═══
dockF('🌌 Space Weather', 'Show the current Kp index / solar wind Bz that the Space Weather layer already fetched', () => {
  const sw = window._spaceWeather;
  if (!sw) { toast7('Enable the Space Weather layer first, then wait a few seconds'); return; }
  const status = sw.kp >= 7 ? 'Major geomagnetic storm' : sw.kp >= 5 ? 'Geomagnetic storm — possible aurora' : sw.kp >= 4 ? 'Unsettled' : 'Quiet';
  toast7(`Kp index: ${sw.kp} (${status})\nSolar wind Bz: ${sw.bz} nT`);
});

// ═══ 8. WHAT'S OVERHEAD — nearest real tracked satellite to a clicked point ═══
dockF("🛰 What's Overhead", 'Find the nearest currently-tracked satellite to a point you click (enable Satellites layer)', () => pickPoint((lat, lon) => {
  let best = null, bestKm = Infinity;
  const R = 6371, toRad = d => d * Math.PI / 180;
  for (let i = 0; i < viewer.scene.primitives.length; i++) {
    const p = viewer.scene.primitives.get(i);
    if (!(p instanceof Cesium.PointPrimitiveCollection)) continue;
    for (let j = 0; j < p.length; j++) {
      const pt = p.get(j);
      if (!pt._satRecord) continue;
      const c = Cesium.Cartographic.fromCartesian(pt.position);
      const slat = Cesium.Math.toDegrees(c.latitude), slon = Cesium.Math.toDegrees(c.longitude);
      const dLat = toRad(slat - lat), dLon = toRad(slon - lon);
      const x = Math.sin(dLat/2)**2 + Math.cos(toRad(lat)) * Math.cos(toRad(slat)) * Math.sin(dLon/2)**2;
      const km = R * 2 * Math.asin(Math.sqrt(x));
      if (km < bestKm) { bestKm = km; best = pt; }
    }
  }
  if (!best) { toast7('Enable the Satellites layer first'); return; }
  toast7(`Nearest overhead: ${best._satRecord.name}\nGround distance: ${bestKm.toFixed(0)} km · Altitude: ${best._alt?.toFixed(0)} km`);
}));

// ═══ 9. AREA CALCULATOR — click 3+ points, closes the polygon, real approximate area ═══
let areaPts = [], areaMode = false, areaEnt = null;
const areaHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
function shoelaceAreaKm2(pts) {
  // Approximates lon/lat degrees as a flat plane scaled by real km-per-degree — accurate for
  // areas up to a few hundred km across; distorts increasingly for very large polygons.
  const R = 6371, toRad = d => d * Math.PI / 180;
  const avgLat = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
  const kmPerDegLat = 111.32, kmPerDegLon = 111.32 * Math.cos(toRad(avgLat));
  const xy = pts.map(p => [p.lon * kmPerDegLon, p.lat * kmPerDegLat]);
  let sum = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum / 2);
}
areaHandler.setInputAction(click => {
  if (!areaMode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  areaPts.push({ lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) });
  if (areaEnt) viewer.entities.remove(areaEnt);
  if (areaPts.length >= 2) {
    areaEnt = viewer.entities.add({
      id: 'area-poly-' + Date.now(),
      polygon: {
        hierarchy: areaPts.map(p => Cesium.Cartesian3.fromDegrees(p.lon, p.lat)),
        material: Cesium.Color.CYAN.withAlpha(0.2), outline: true, outlineColor: Cesium.Color.CYAN,
      },
    });
  }
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
areaHandler.setInputAction(() => {
  if (!areaMode || areaPts.length < 3) return;
  const km2 = shoelaceAreaKm2(areaPts);
  toast7(`Approx area: ${km2.toFixed(0)} km² (${(km2 / 2.59).toFixed(0)} sq mi)\nApproximation — accuracy drops for very large areas.`);
}, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
dockG('📐 Area Calculator', 'Left-click 3+ points to trace a shape, right-click to get the approximate area', b => {
  areaMode = !areaMode; b.classList.toggle('active', areaMode);
  if (!areaMode) { if (areaEnt) viewer.entities.remove(areaEnt); areaEnt = null; areaPts = []; }
  else toast7('Left-click to trace points, right-click when done');
});

// ═══ 10. AIRPORT-TO-AIRPORT ROUTE — pick two loaded airports, draw the real great-circle path ═══
let routeMode = false, routeFirst = null, routeEnt = null;
const routeHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
routeHandler.setInputAction(click => {
  if (!routeMode) return;
  const picked = viewer.scene.pick(click.position);
  if (!Cesium.defined(picked) || !picked.id?.id?.startsWith?.('airport-')) { toast7('Click directly on an airport dot'); return; }
  const ent = picked.id;
  if (!routeFirst) { routeFirst = ent; toast7('First airport set — click the destination airport'); return; }
  const p1 = routeFirst.position.getValue(Cesium.JulianDate.now());
  const p2 = ent.position.getValue(Cesium.JulianDate.now());
  const km = Cesium.Cartesian3.distance(p1, p2) / 1000;
  if (routeEnt) viewer.entities.remove(routeEnt);
  routeEnt = viewer.entities.add({
    id: 'route-line-' + Date.now(),
    polyline: { positions: [p1, p2], width: 2, material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.2, color: Cesium.Color.LIME }), arcType: Cesium.ArcType.GEODESIC },
  });
  toast7(`Great-circle distance: ${km.toFixed(0)} km (${(km / 1.852).toFixed(0)} nm) · approx flight time: ${(km / 900).toFixed(1)} h`);
  routeFirst = null;
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
dockG('✈ Airport Route', 'Click two loaded airport dots to draw the real flight path and distance', b => {
  routeMode = !routeMode; routeFirst = null; b.classList.toggle('active', routeMode);
  if (routeMode) toast7('Enable the Airports layer, then click two airport dots');
});

// ═══ 11. NEXT SOLSTICE / EQUINOX (real astronomical dates) ═══
dockG('🌗 Next Solstice/Equinox', 'Days until the next real seasonal marker', () => {
  const y = new Date().getFullYear();
  // Approximate UTC dates — actual moment shifts by up to a day depending on year/leap cycle.
  const events = [
    ['March Equinox', new Date(Date.UTC(y, 2, 20))],
    ['June Solstice', new Date(Date.UTC(y, 5, 21))],
    ['September Equinox', new Date(Date.UTC(y, 8, 22))],
    ['December Solstice', new Date(Date.UTC(y, 11, 21))],
  ];
  const now = new Date();
  let next = events.find(([, d]) => d > now);
  if (!next) next = [events[0][0], new Date(Date.UTC(y + 1, 2, 20))];
  const days = Math.ceil((next[1] - now) / 86400000);
  toast7(`Next: ${next[0]} in ~${days} days (${next[1].toDateString()})\nDates are approximate — the exact moment shifts slightly by year.`);
});

// ═══ 12. POPULATION DENSITY of any country (real compute from RestCountries data) ═══
dockG('👥 Population Density', 'Real population ÷ area for any country', async () => {
  const name = prompt('Country name:'); if (!name) return;
  try {
    const c = await fetchCountry7(name);
    const density = c.population / c.area;
    toast7(`${c.name.common}: ${density.toFixed(1)} people/km²\n(Population ${c.population.toLocaleString()} ÷ Area ${c.area.toLocaleString()} km²)`);
  } catch { toast7('Country not found'); }
});

// ═══ 13. LANGUAGES SPOKEN wherever the camera is looking (real RestCountries data) ═══
dockH('🗣 Languages Here', 'Real official languages of the country under the current camera view', async () => {
  const c = viewer.camera.positionCartographic;
  toast7('Looking up…', 2000);
  const name = await reverseGeo7(Cesium.Math.toDegrees(c.latitude), Cesium.Math.toDegrees(c.longitude));
  if (!name) { toast7('Could not identify a country here'); return; }
  try {
    const country = await fetchCountry7(name);
    const langs = Object.values(country.languages || {});
    toast7(`${country.name.common}: ${langs.length ? langs.join(', ') : 'No official language data'}`);
  } catch { toast7(`Found "${name}" but no country record matched`); }
});

// ═══ 14. ROUGH FLIGHT CO2 ESTIMATE between two clicked points (labeled clearly as an estimate) ═══
let co2Mode = false, co2First = null;
const co2Handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
co2Handler.setInputAction(click => {
  if (!co2Mode) return;
  const cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
  if (!cart) return;
  const c = Cesium.Cartographic.fromCartesian(cart);
  const pt = { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude) };
  if (!co2First) { co2First = pt; toast7('First point set — click the destination'); return; }
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(pt.lat - co2First.lat), dLon = toRad(pt.lon - co2First.lon);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(co2First.lat)) * Math.cos(toRad(pt.lat)) * Math.sin(dLon/2)**2;
  const km = R * 2 * Math.asin(Math.sqrt(a));
  // Rough industry rule-of-thumb: ~90kg CO2 per passenger per 1000km on a typical economy flight.
  const co2 = (km / 1000) * 90;
  toast7(`Distance: ${km.toFixed(0)} km\nRough estimate: ~${co2.toFixed(0)} kg CO₂ per economy passenger\n(Ballpark industry average — actual varies a lot by aircraft and load factor)`, 7000);
  co2First = null;
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
dockH('🛬 Flight CO₂ Estimate', 'Click two points for a rough per-passenger CO₂ estimate', b => {
  co2Mode = !co2Mode; co2First = null; b.classList.toggle('active', co2Mode);
  if (co2Mode) toast7('Click the departure point');
});

// ═══ 15. WIND CHILL / HEAT INDEX at a clicked point (real formulas, real Open-Meteo data) ═══
dockH('🥶 Wind Chill/Heat Index', 'Real feels-like calculation from live temperature, humidity and wind', () => pickPoint(async (lat, lon) => {
  toast7('Fetching conditions…', 3000);
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`);
    const c = (await res.json()).current;
    const T = c.temperature_2m, RH = c.relative_humidity_2m, V = c.wind_speed_10m;
    let result;
    if (T <= 10 && V > 4.8) {
      // NWS wind chill formula (°C, km/h)
      const wc = 13.12 + 0.6215 * T - 11.37 * Math.pow(V, 0.16) + 0.3965 * T * Math.pow(V, 0.16);
      result = `Wind chill: ${wc.toFixed(1)}°C`;
    } else if (T >= 27) {
      // Simplified Rothfusz heat index approximation (°C)
      const hi = -8.78 + 1.61 * T + 2.34 * RH - 0.146 * T * RH;
      result = `Heat index: ${hi.toFixed(1)}°C`;
    } else {
      result = 'Conditions too mild for wind chill or heat index to apply';
    }
    toast7(`Actual: ${T}°C, ${RH}% humidity, ${V} km/h wind\n${result}`);
  } catch { toast7('Weather lookup failed'); }
}));