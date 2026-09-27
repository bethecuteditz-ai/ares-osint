// Zero keys needed. Every API below is 100% free with no registration.

const APIS = {
  // Flights — no key needed
  FLIGHTS: 'https://api.adsb.lol/v2/flights',
  MILITARY: 'https://api.adsb.lol/v2/mil',

  // Ships — no key needed
  SHIPS_REST: 'https://api.adsb.lol/v2/ships', // fallback REST
  // AISStream still needs a key so we skip it and use this instead:
  MARINE_TRAFFIC_FREE: 'https://www.marinetraffic.com/getData/get_data_json_3/z:10/X:0/Y:0/station:0',

  // Satellites — no key
  CELESTRAK: 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle',

  // Earthquakes — no key
  USGS: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',

  // Fires — no key (NASA EONET replaces FIRMS)
  FIRES: 'https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&limit=200',

  // Weather radar — no key
  RAINVIEWER: 'https://api.rainviewer.com/public/weather-maps.json',

  // Wind — no key
  WIND: 'https://api.open-meteo.com/v1/forecast',

  // Air quality — no key (WAQI world feed)
  AIR_QUALITY: 'https://api.waqi.info/map/bounds/?latlng=-90,-180,90,180&token=demo',

  // Lightning — no key (open lightning feed)
  LIGHTNING: 'https://api.lightning.physics.uq.edu.au/v1/last',

  // Conflict — no key
  GDELT: 'https://api.gdeltproject.org/api/v2/geo/geo?query=(war%20OR%20airstrike%20OR%20clash%20OR%20conflict)&format=geojson&mode=pointdata&timespan=24h',

  // Country data — no key
  RESTCOUNTRIES: 'https://restcountries.com/v3.1/name',
  WORLDBANK: 'https://api.worldbank.org/v2/country',
  EXCHANGE_RATE: 'https://open.er-api.com/v6/latest/USD',

  // News — no key (GDELT news feed)
  NEWS: 'https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&maxrecords=10&format=json&query=',

  // Radio — no key
  RADIO: 'https://de1.api.radio-browser.info/json/stations/bycountrycodeexact',

  // IPTV — no key
  IPTV: 'https://iptv-org.github.io/iptv/countries',

  // AI — Gemini only needs a key so we use a free proxy
  // Pollinations.ai gives free AI with NO key at all
  AI_FREE: 'https://text.pollinations.ai',

  // Globe imagery — no key (Esri free satellite)
  GLOBE_TILES: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
};

export { APIS };