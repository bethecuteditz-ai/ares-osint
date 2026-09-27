// Single source of truth for every external host the proxy is permitted to reach.
// Adding a new feed means adding its hostname here — that friction is the point.
export const ALLOWED_DOMAINS = new Set([
  'celestrak.org',
  'davidmegginson.github.io',
  'raw.githubusercontent.com',
  'overpass-api.de',
  'gpsjam.org',
  'api.rss2json.com',
  'services.swpc.noaa.gov',
  'earthquake.usgs.gov',
  'eonet.gsfc.nasa.gov',
  'api.gdeltproject.org',
  'api.adsb.lol',
  'ipapi.co',
  'geocoding-api.open-meteo.com',
  'api.open-meteo.com',
  'air-quality-api.open-meteo.com',
  'restcountries.com',
  'api.worldbank.org',
  'de1.api.radio-browser.info',
  'de2.api.radio-browser.info',
  'at1.api.radio-browser.info',
  'nl1.api.radio-browser.info',
  'api.data.gov.sg',
  'api.tfl.gov.uk',
  'webcams.nyctmc.org',
  'cwwp2.dot.ca.gov',
  'www.drivebc.ca',
  'api.rainviewer.com',
  'tilecache.rainviewer.com',
  'nominatim.openstreetmap.org',
  'api.open-elevation.com',
  'date.nager.at',
  'api.frankfurter.app',
  'api.weather.gov',
  'www.submarinecablemap.com',
]);

export const MAX_RESPONSE_BYTES = 15 * 1024 * 1024; // covers the largest CSVs (WRI power plants, OurAirports)
export const ALLOWED_CONTENT_TYPES = [
  'application/json', 'text/csv', 'text/plain', 'application/geo+json',
  'text/xml', 'application/xml', 'application/vnd.geo+json',
];