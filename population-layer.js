import { viewer } from './globe.js';

let cityEntities = [];
let populationLayer = null;

// Major world cities with population data
const WORLD_CITIES = [
  {name:'Tokyo',lat:35.6762,lon:139.6503,pop:37400000,country:'Japan'},
  {name:'Delhi',lat:28.7041,lon:77.1025,pop:32900000,country:'India'},
  {name:'Shanghai',lat:31.2304,lon:121.4737,pop:28500000,country:'China'},
  {name:'Dhaka',lat:23.8103,lon:90.4125,pop:22400000,country:'Bangladesh'},
  {name:'São Paulo',lat:-23.5505,lon:-46.6333,pop:22400000,country:'Brazil'},
  {name:'Mexico City',lat:19.4326,lon:-99.1332,pop:22100000,country:'Mexico'},
  {name:'Cairo',lat:30.0444,lon:31.2357,pop:21750000,country:'Egypt'},
  {name:'Beijing',lat:39.9042,lon:116.4074,pop:21540000,country:'China'},
  {name:'Mumbai',lat:19.0760,lon:72.8777,pop:20700000,country:'India'},
  {name:'Osaka',lat:34.6937,lon:135.5023,pop:19100000,country:'Japan'},
  {name:'New York',lat:40.7128,lon:-74.0060,pop:18800000,country:'USA'},
  {name:'Karachi',lat:24.8607,lon:67.0011,pop:16100000,country:'Pakistan'},
  {name:'Chongqing',lat:29.5630,lon:106.5516,pop:15600000,country:'China'},
  {name:'Istanbul',lat:41.0082,lon:28.9784,pop:15200000,country:'Turkey'},
  {name:'Buenos Aires',lat:-34.6037,lon:-58.3816,pop:15200000,country:'Argentina'},
  {name:'Kolkata',lat:22.5726,lon:88.3639,pop:14900000,country:'India'},
  {name:'Lagos',lat:6.5244,lon:3.3792,pop:14900000,country:'Nigeria'},
  {name:'Kinshasa',lat:-4.4419,lon:15.2663,pop:14400000,country:'Congo'},
  {name:'Manila',lat:14.5995,lon:120.9842,pop:13900000,country:'Philippines'},
  {name:'Rio de Janeiro',lat:-22.9068,lon:-43.1729,pop:13500000,country:'Brazil'},
  {name:'Tianjin',lat:39.3434,lon:117.3616,pop:13400000,country:'China'},
  {name:'Guangzhou',lat:23.1291,lon:113.2644,pop:13300000,country:'China'},
  {name:'Moscow',lat:55.7558,lon:37.6173,pop:12500000,country:'Russia'},
  {name:'Lahore',lat:31.5204,lon:74.3587,pop:12200000,country:'Pakistan'},
  {name:'Los Angeles',lat:34.0522,lon:-118.2437,pop:12100000,country:'USA'},
  {name:'Shenzhen',lat:22.5431,lon:114.0579,pop:12600000,country:'China'},
  {name:'Bangalore',lat:12.9716,lon:77.5946,pop:12400000,country:'India'},
  {name:'Paris',lat:48.8566,lon:2.3522,pop:11000000,country:'France'},
  {name:'Jakarta',lat:-6.2088,lon:106.8456,pop:10700000,country:'Indonesia'},
  {name:'London',lat:51.5074,lon:-0.1278,pop:9100000,country:'UK'},
  {name:'Lima',lat:-12.0464,lon:-77.0428,pop:10700000,country:'Peru'},
  {name:'Bogota',lat:4.7110,lon:-74.0721,pop:10600000,country:'Colombia'},
  {name:'Seoul',lat:37.5665,lon:126.9780,pop:9700000,country:'South Korea'},
  {name:'Nairobi',lat:-1.2921,lon:36.8219,pop:4700000,country:'Kenya'},
  {name:'Tehran',lat:35.6892,lon:51.3890,pop:9100000,country:'Iran'},
  {name:'Baghdad',lat:33.3152,lon:44.3661,pop:7400000,country:'Iraq'},
  {name:'Riyadh',lat:24.7136,lon:46.6753,pop:7600000,country:'Saudi Arabia'},
  {name:'Johannesburg',lat:-26.2041,lon:28.0473,pop:5600000,country:'South Africa'},
  {name:'Singapore',lat:1.3521,lon:103.8198,pop:5900000,country:'Singapore'},
  {name:'Sydney',lat:-33.8688,lon:151.2093,pop:5300000,country:'Australia'},
];

export async function loadCities() {
  for (const city of WORLD_CITIES) {
    const size = Math.min(20, Math.max(6, Math.sqrt(city.pop / 1000000) * 3));
    const alpha = Math.min(0.9, 0.3 + (city.pop / 40000000));

    const entity = viewer.entities.add({
      id: `city-${city.name}`,
      position: Cesium.Cartesian3.fromDegrees(city.lon, city.lat, 0),
      point: {
        pixelSize: size,
        color: Cesium.Color.fromCssColorString('#facc15').withAlpha(alpha),
        outlineColor: Cesium.Color.WHITE.withAlpha(0.3),
        outlineWidth: 1,
        scaleByDistance: new Cesium.NearFarScalar(1e4, 2.0, 5e6, 0.3),
      },
      label: {
        text: city.name,
        font: '10px JetBrains Mono',
        fillColor: Cesium.Color.fromCssColorString('#facc15'),
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -15),
        scaleByDistance: new Cesium.NearFarScalar(1e4, 1.5, 1e6, 0),
        translucencyByDistance: new Cesium.NearFarScalar(5e5, 1.0, 5e6, 0),
      },
      description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
        <div style="color:#facc15;font-size:14px;margin-bottom:8px;">🏙 ${city.name}</div>
        <div>Country: ${city.country}</div>
        <div>Population: ${(city.pop / 1000000).toFixed(1)}M</div>
        <div>Coordinates: ${city.lat.toFixed(3)}°, ${city.lon.toFixed(3)}°</div>
      </div>`,
    });
    cityEntities.push(entity);
  }
  console.log(`Cities: ${cityEntities.length}`);
}

export function unloadCities() {
  cityEntities.forEach(e => viewer.entities.remove(e));
  cityEntities = [];
}

document.addEventListener('ares:layer-toggle', async (e) => {
  if (e.detail.layer === 'cities') {
    if (e.detail.active) await loadCities();
    else unloadCities();
  }
});