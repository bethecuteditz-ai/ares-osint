// ui.js
import { viewer } from './globe.js';

// ═══ TAB SWITCHING ═══
window.switchTab = function(tabName) {
  document.querySelectorAll('.panel-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.panel-view').forEach(v => v.classList.remove('active'));
  const tab = document.querySelector(`.panel-tab[data-tab="${tabName}"]`);
  const view = document.querySelector(`.panel-view[data-view="${tabName}"]`);
  if (tab) tab.classList.add('active');
  if (view) view.classList.add('active');
};

document.querySelectorAll('.panel-tab').forEach(tab => {
  tab.onclick = () => {
    switchTab(tab.dataset.tab);
    if (tab.dataset.tab === 'news') loadNews('breaking world news');
    if (tab.dataset.tab === 'radio') loadRadio('world');
    if (tab.dataset.tab === 'cctv') loadPanelCCTV();
  };
});

// ═══ LAYER TOGGLES ═══
document.querySelectorAll('.layer-item[data-layer]').forEach(item => {
  item.addEventListener('click', () => {
    item.classList.toggle('active');
    const layer = item.dataset.layer;
    const active = item.classList.contains('active');
    document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer, active } }));
  });
});

// ═══ LIVE CLOCK + COORDS ═══
setInterval(() => {
  const el = document.getElementById('bb-time');
  if (el) el.textContent = new Date().toUTCString().slice(17, 25) + ' UTC';
}, 1000);

viewer.camera.changed.addEventListener(() => {
  const cart = viewer.camera.positionCartographic;
  const lat = Cesium.Math.toDegrees(cart.latitude).toFixed(3);
  const lon = Cesium.Math.toDegrees(cart.longitude).toFixed(3);
  const alt = (cart.height / 1000).toFixed(0);
  const el = document.getElementById('bb-coords');
  if (el) el.textContent = `${lat}° ${lon}° | ${alt}km`;
});

// ═══ LIVE STATS UPDATE ═══
function updateStats() {
  const entities = viewer.entities.values;
  const flights = entities.filter(e => e.id?.startsWith?.('flight-')).length;
  const vessels = entities.filter(e => e.id?.startsWith?.('vessel-')).length;
  const quakes = entities.filter(e => e.id?.startsWith?.('quake-')).length;
  const conflicts = entities.filter(e => e.id?.startsWith?.('conflict-')).length;

  let fires = 0;
  for (let i = 0; i < viewer.scene.primitives.length; i++) {
    const p = viewer.scene.primitives.get(i);
    if (p instanceof Cesium.PointPrimitiveCollection && p._fireCollection) fires += p.length;
  }

  const updates = {
    'pill-flights': flights, 'pill-vessels': vessels,
    'pill-quakes': quakes, 'pill-fires': fires, 'pill-conflicts': conflicts,
    's-flights': flights, 's-vessels': vessels,
    's-quakes': quakes, 's-fires': fires, 's-conflicts': conflicts,
    'lc-flights': flights, 'lc-ships': vessels,
    'lc-quakes': quakes, 'lc-fires': fires, 'lc-conflicts': conflicts,
  };
  Object.entries(updates).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val ?? '—';
  });

  const total = flights + vessels + quakes + conflicts + fires;
  let level = 1;
  if (total > 100) level = 2;
  if (total > 500) level = 3;
  if (conflicts > 10) level = Math.max(level, 3);
  if (conflicts > 20) level = 4;

  const colors = ['', 'var(--green)', '#8aad4a', '#d4ad4a', '#d47a4a', 'var(--red)'];
  const labels = ['', 'LOW', 'GUARDED', 'ELEVATED', 'HIGH', 'SEVERE'];
  for (let i = 1; i <= 5; i++) {
    const seg = document.getElementById(`ts${i}`);
    if (seg) seg.className = `threat-seg${i <= level ? ` active l${i}` : ''}`;
  }
  const tl = document.getElementById('threat-label');
  if (tl) { tl.textContent = labels[level]; tl.style.color = colors[level]; }
}
setInterval(updateStats, 5000);
setTimeout(updateStats, 2500);

// ═══ SEARCH ═══
window.toggleSearch = function() {
  const overlay = document.getElementById('search-overlay');
  overlay.classList.toggle('open');
  if (overlay.classList.contains('open')) {
    document.getElementById('search-main-input').focus();
  }
};

const searchInput = document.getElementById('search-main-input');
let searchTimer = null;
searchInput.addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runSearch(e.target.value), 300);
});
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleSearch();
});

async function runSearch(query) {
  const results = document.getElementById('search-results');
  if (!query.trim()) { results.innerHTML = ''; return; }

  results.innerHTML = '<div style="padding:12px 16px;color:var(--text-dim);font-size:11px;">Searching...</div>';

  const items = [];

  for (const entity of viewer.entities.values) {
    if (entity.id?.startsWith?.('flight-') && entity.description) {
      const desc = entity.description.getValue ? entity.description.getValue(Cesium.JulianDate.now()) : entity.description;
      const text = desc?.replace(/<[^>]*>/g, ' ') || '';
      if (text.toLowerCase().includes(query.toLowerCase())) {
        items.push({
          icon: '✈', title: entity.id.replace('flight-', ''), sub: 'Active flight',
          badge: 'LIVE', action: () => { viewer.selectedEntity = entity; toggleSearch(); }
        });
      }
    }
    if (entity.id?.startsWith?.('vessel-') && entity.description) {
      const desc = entity.description.getValue ? entity.description.getValue(Cesium.JulianDate.now()) : entity.description;
      const text = desc?.replace(/<[^>]*>/g, ' ') || '';
      if (text.toLowerCase().includes(query.toLowerCase())) {
        items.push({
          icon: '🚢', title: entity.id.replace('vessel-', ''), sub: 'Tracked vessel',
          badge: 'LIVE', action: () => { viewer.selectedEntity = entity; toggleSearch(); }
        });
      }
    }
  }

  try {
    const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5`);
    if (geoRes.ok) {
      const geoData = await geoRes.json();
      for (const loc of geoData.results || []) {
        items.push({
          icon: '📍', title: loc.name, sub: `${loc.country} — ${loc.latitude.toFixed(2)}, ${loc.longitude.toFixed(2)}`,
          badge: 'LOCATION', action: () => {
            viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(loc.longitude, loc.latitude, 300000), duration: 2 });
            toggleSearch();
            loadCountryResult(loc.country_code);
          }
        });
      }
    }
  } catch {}

  try {
    const gdeltRes = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&maxrecords=3&format=json&query=${encodeURIComponent(query)}&timespan=24h`);
    if (gdeltRes.ok) {
      const gdeltData = await gdeltRes.json();
      for (const article of (gdeltData.articles || []).slice(0, 3)) {
        items.push({
          icon: '📰', title: article.title, sub: article.domain,
          badge: 'NEWS', action: () => { window.open(article.url, '_blank'); toggleSearch(); }
        });
      }
    }
  } catch {}

  if (!items.length) {
    results.innerHTML = '<div style="padding:12px 16px;color:var(--text-dim);font-size:11px;">No results found</div>';
    return;
  }

  results.innerHTML = items.slice(0, 12).map((item, i) => `
    <div class="sr-item" data-idx="${i}">
      <span class="sri-icon">${item.icon}</span>
      <div class="sri-main">
        <div class="sri-title">${item.title}</div>
        <div class="sri-sub">${item.sub}</div>
      </div>
      <span class="sri-badge">${item.badge}</span>
    </div>
  `).join('');

  results.querySelectorAll('.sr-item').forEach((el, i) => {
    el.onclick = () => items[i].action();
  });
}

// ═══ TIMELINE ═══
window.toggleTimeline = function() {
  const bar = document.getElementById('timeline-bar');
  const btn = document.getElementById('timeline-btn');
  bar.classList.toggle('open');
  btn.classList.toggle('active');
};

document.getElementById('timeline-slider').addEventListener('input', (e) => {
  const val = parseInt(e.target.value);
  const label = document.getElementById('timeline-label');
  if (val === 100) {
    label.textContent = 'LIVE';
    label.style.color = 'var(--blue)';
  } else {
    const hoursBack = ((100 - val) / 100) * 24;
    const d = new Date(Date.now() - hoursBack * 3600000);
    label.textContent = d.toLocaleTimeString();
    label.style.color = 'var(--amber)';
  }
});

// ═══ NEWS ═══
async function loadNews(topic) {
  const feed = document.getElementById('news-feed');
  if (!feed) return;
  feed.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">Loading...</div>';
  try {
    const q = encodeURIComponent(topic);
    const res = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&maxrecords=20&format=json&query=${q}&timespan=24h`);
    if (!res.ok) throw new Error('Failed');
    const data = await res.json();
    const articles = data.articles || [];
    if (!articles.length) { feed.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">No articles found</div>'; return; }
    feed.innerHTML = articles.map(a => `
      <div class="news-card" onclick="window.open('${a.url}','_blank')">
        ${a.socialimage ? `<img src="${a.socialimage}" onerror="this.style.display='none'" loading="lazy" />` : ''}
        <div class="nc-body">
          <div class="nc-title">${a.title || 'No title'}</div>
          <div class="nc-meta"><span>${a.domain || '—'}</span><span>${a.seendate ? new Date(a.seendate.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/,'$1-$2-$3T$4:$5:$6Z')).toLocaleTimeString() : ''}</span></div>
        </div>
      </div>
    `).join('');
  } catch { feed.innerHTML = '<div style="color:var(--red);font-size:11px;text-align:center;padding:16px;">Failed to load news</div>'; }
}

document.getElementById('news-search-btn').onclick = () => {
  const q = document.getElementById('news-input').value.trim();
  if (q) loadNews(q);
};
document.getElementById('news-input').addEventListener('keydown', e => { if (e.key === 'Enter') { const q = e.target.value.trim(); if (q) loadNews(q); } });
document.querySelectorAll('.tag[data-topic]').forEach(tag => {
  tag.onclick = () => {
    document.querySelectorAll('.tag[data-topic]').forEach(t => t.classList.remove('active'));
    tag.classList.add('active');
    loadNews(tag.dataset.topic);
  };
});

// ═══ WEATHER ═══
const WX_CODES = {
  0:'☀️ Clear',1:'🌤 Mostly Clear',2:'⛅ Partly Cloudy',3:'☁️ Overcast',
  45:'🌫 Fog',48:'🌫 Icy Fog',51:'🌦 Light Drizzle',53:'🌦 Drizzle',55:'🌧 Heavy Drizzle',
  61:'🌧 Light Rain',63:'🌧 Rain',65:'🌧 Heavy Rain',71:'❄️ Light Snow',73:'❄️ Snow',75:'❄️ Heavy Snow',
  80:'🌦 Rain Showers',81:'🌧 Showers',82:'⛈ Heavy Showers',95:'⛈ Thunderstorm',99:'⛈ Severe Storm',
};

async function loadWeather(query) {
  const result = document.getElementById('wx-result');
  result.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">Loading weather...</div>';
  try {
    const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1`);
    const geoData = await geoRes.json();
    const loc = geoData.results?.[0];
    if (!loc) { result.innerHTML = '<div style="color:var(--red);font-size:11px;text-align:center;padding:16px;">Location not found</div>'; return; }

    const wxRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,precipitation,cloud_cover,pressure_msl,visibility,apparent_temperature,uv_index&hourly=precipitation_probability,temperature_2m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weathercode&timezone=auto&forecast_days=3`);
    const wx = await wxRes.json();
    const c = wx.current;
    const condition = WX_CODES[c.weather_code] || '🌡 Unknown';
    const windDirs = ['N','NE','E','SE','S','SW','W','NW'];
    const windDir = windDirs[Math.round((c.wind_direction_10m || 0) / 45) % 8];

    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(loc.longitude, loc.latitude, 400000), duration: 2 });

    result.innerHTML = `
      <div class="wx-hero">
        <div class="wx-icon">${condition.split(' ')[0]}</div>
        <div class="wx-temp">${c.temperature_2m?.toFixed(1)}°C</div>
        <div style="font-size:10px;color:var(--text-dim);">Feels like ${c.apparent_temperature?.toFixed(1)}°C</div>
        <div class="wx-desc">${loc.name}, ${loc.country} · ${condition.split(' ').slice(1).join(' ')}</div>
      </div>
      <div class="wx-row"><span>💧 Humidity</span><span>${c.relative_humidity_2m}%</span></div>
      <div class="wx-row"><span>🌬 Wind</span><span>${c.wind_speed_10m} km/h ${windDir}</span></div>
      <div class="wx-row"><span>🌧 Precip</span><span>${c.precipitation} mm</span></div>
      <div class="wx-row"><span>☁️ Cloud</span><span>${c.cloud_cover}%</span></div>
      <div class="wx-row"><span>🔵 Pressure</span><span>${c.pressure_msl?.toFixed(0)} hPa</span></div>
      <div class="wx-row"><span>👁 Visibility</span><span>${c.visibility ? (c.visibility/1000).toFixed(1) + ' km' : '—'}</span></div>
      <div class="wx-row"><span>☀️ UV Index</span><span>${c.uv_index ?? '—'}</span></div>
      ${wx.daily ? `
      <div class="divider"></div>
      <div class="section-title">3-Day Forecast</div>
      ${(wx.daily.time || []).slice(0,3).map((day, i) => `
        <div class="wx-row">
          <span>${new Date(day).toLocaleDateString('en',{weekday:'short'})}</span>
          <span>${WX_CODES[wx.daily.weathercode?.[i]]?.split(' ')[0] || '🌡'} ${wx.daily.temperature_2m_min?.[i]?.toFixed(0)}° / ${wx.daily.temperature_2m_max?.[i]?.toFixed(0)}°</span>
        </div>`).join('')}` : ''}
    `;
  } catch (err) { result.innerHTML = `<div style="color:var(--red);font-size:11px;text-align:center;padding:16px;">Error: ${err.message}</div>`; }
}

document.getElementById('wx-search-btn').onclick = () => { const q = document.getElementById('wx-input').value.trim(); if (q) loadWeather(q); };
document.getElementById('wx-input').addEventListener('keydown', e => { if (e.key === 'Enter') { const q = e.target.value.trim(); if (q) loadWeather(q); } });

// ═══ OSINT ═══
let osintType = 'auto';
document.querySelectorAll('[id^="ot-"]').forEach(tag => {
  tag.onclick = () => {
    document.querySelectorAll('[id^="ot-"]').forEach(t => t.classList.remove('active'));
    tag.classList.add('active');
    osintType = tag.dataset.type;
  };
});

async function runOsint(query) {
  const result = document.getElementById('osint-result');
  result.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">Investigating...</div>';

  let dataContext = '';
  let type = osintType;

  if (type === 'auto') {
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(query)) type = 'ip';
    else if (/^[A-Z]{3}\d+$/i.test(query)) type = 'flight';
    else if (/^\d{9}$/.test(query)) type = 'vessel';
    else type = 'location';
  }

  if (type === 'flight') {
    try {
      const res = await fetch(`https://api.adsb.lol/v2/callsign/${query.toUpperCase()}`);
      if (res.ok) {
        const d = await res.json();
        const ac = d.ac?.[0];
        if (ac) dataContext = `Flight ${query}: Alt ${ac.alt_baro}ft, Speed ${ac.gs}kts, Heading ${ac.track}°, Squawk ${ac.squawk}, Aircraft type ${ac.t}, Registration ${ac.r}`;
      }
    } catch {}
  }

  if (type === 'ip') {
    try {
      const res = await fetch(`https://ipapi.co/${query}/json/`);
      if (res.ok) {
        const d = await res.json();
        dataContext = `IP ${query}: Country ${d.country_name}, City ${d.city}, ISP ${d.org}, Timezone ${d.timezone}, Lat ${d.latitude}, Lon ${d.longitude}`;
        if (d.latitude && d.longitude) {
          viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(d.longitude, d.latitude, 800000), duration: 2 });
        }
      }
    } catch {}
  }

  if (type === 'location') {
    try {
      const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1`);
      if (res.ok) {
        const d = await res.json();
        const loc = d.results?.[0];
        if (loc) {
          dataContext = `Location ${loc.name}, ${loc.country}: Population ${loc.population?.toLocaleString() || 'unknown'}, Timezone ${loc.timezone}, Coordinates ${loc.latitude}, ${loc.longitude}`;
          viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(loc.longitude, loc.latitude, 200000), duration: 2 });
        }
      }
    } catch {}
  }

  let newsContext = '';
  try {
    const res = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&maxrecords=5&format=json&query=${encodeURIComponent(query)}&timespan=7d`);
    if (res.ok) {
      const d = await res.json();
      newsContext = (d.articles || []).slice(0, 4).map(a => `• ${a.title} (${a.domain})`).join('\n');
    }
  } catch {}

  const prompt = `You are an elite OSINT intelligence analyst. Provide comprehensive intelligence on: "${query}" (type: ${type}).\n\nAvailable data:\n${dataContext || 'No direct data found'}\n\nRecent news:\n${newsContext || 'No recent news'}\n\nProvide:\n1. Identity & Overview\n2. Current Status\n3. Intelligence Significance\n4. Associated Entities\n5. Risk Assessment\n6. Recommended Follow-up Queries\n\nBe factual, analytical, professional. Format clearly.`;

  const analysis = await window.callAI(prompt);

  result.innerHTML = `
    <div class="osint-result">
      <div class="or-title">◆ OSINT REPORT: ${query.toUpperCase()} <span class="badge ${type === 'flight' ? 'blue' : type === 'ip' ? 'amber' : 'green'}">${type.toUpperCase()}</span></div>
      <div class="or-body">${analysis}</div>
    </div>
    ${newsContext ? `<div class="divider"></div><div class="section-title">Recent Intelligence</div><div style="font-size:10px;color:var(--text-dim);line-height:1.7;">${newsContext}</div>` : ''}
  `;
}

document.getElementById('osint-btn').onclick = () => { const q = document.getElementById('osint-input').value.trim(); if (q) runOsint(q); };
document.getElementById('osint-input').addEventListener('keydown', e => { if (e.key === 'Enter') { const q = e.target.value.trim(); if (q) runOsint(q); } });

// ═══ COUNTRY ═══
async function loadCountryResult(nameOrCode) {
  const result = document.getElementById('country-result');
  result.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">Loading...</div>';
  try {
    const endpoint = nameOrCode.length === 2
      ? `https://restcountries.com/v3.1/alpha/${nameOrCode}`
      : `https://restcountries.com/v3.1/name/${encodeURIComponent(nameOrCode)}?fullText=true`;
    const res = await fetch(endpoint);
    if (!res.ok) throw new Error('Not found');
    const data = await res.json();
    const country = Array.isArray(data) ? data[0] : data;
    const cca2 = country.cca2;
    const currencyCode = Object.keys(country.currencies || {})[0];

    const [gdp, inflation] = await Promise.all([
      fetch(`https://api.worldbank.org/v2/country/${cca2}/indicator/NY.GDP.MKTP.CD?format=json&per_page=1`).then(r => r.json()).then(d => d[1]?.[0]?.value).catch(() => null),
      fetch(`https://api.worldbank.org/v2/country/${cca2}/indicator/FP.CPI.TOTL.ZG?format=json&per_page=1`).then(r => r.json()).then(d => d[1]?.[0]?.value).catch(() => null),
    ]);

    let newsHtml = '';
    try {
      const nr = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&maxrecords=4&format=json&query=${encodeURIComponent(country.name.common)}&timespan=24h`);
      if (nr.ok) {
        const nd = await nr.json();
        newsHtml = (nd.articles || []).slice(0,3).map(a => `<div style="padding:6px 0;border-bottom:1px solid var(--border);font-size:10px;"><a href="${a.url}" target="_blank" style="color:var(--text);text-decoration:none;">${a.title}</a><div style="color:var(--text-dim);font-size:9px;margin-top:2px;">${a.domain}</div></div>`).join('');
      }
    } catch {}

    if (country.latlng) {
      viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(country.latlng[1], country.latlng[0], 2000000), duration: 2 });
    }

    const fmt = n => n == null ? '—' : n >= 1e12 ? `$${(n/1e12).toFixed(1)}T` : n >= 1e9 ? `$${(n/1e9).toFixed(1)}B` : `$${(n/1e6).toFixed(0)}M`;

    result.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
        <img src="${country.flags?.svg}" style="height:36px;border-radius:3px;border:1px solid var(--border);" />
        <div><div style="font-size:14px;color:var(--text-bright);font-weight:500;">${country.name.common}</div><div style="font-size:10px;color:var(--text-dim);">${country.name.official}</div></div>
      </div>
      <div class="stat-grid" style="grid-template-columns:1fr 1fr;">
        <div class="stat-card"><div class="sc-val" style="font-size:14px;">${(country.population/1e6).toFixed(1)}M</div><div class="sc-label">Population</div></div>
        <div class="stat-card"><div class="sc-val" style="font-size:14px;">${fmt(gdp)}</div><div class="sc-label">GDP</div></div>
        <div class="stat-card"><div class="sc-val" style="font-size:14px;">${inflation ? inflation.toFixed(1)+'%' : '—'}</div><div class="sc-label">Inflation</div></div>
        <div class="stat-card"><div class="sc-val" style="font-size:14px;">${country.area?.toLocaleString() || '—'}</div><div class="sc-label">Area km²</div></div>
      </div>
      <div class="info-row"><span class="ir-label">Capital</span><span class="ir-val">${country.capital?.[0] || '—'}</span></div>
      <div class="info-row"><span class="ir-label">Region</span><span class="ir-val">${country.region} · ${country.subregion}</span></div>
      <div class="info-row"><span class="ir-label">Languages</span><span class="ir-val">${Object.values(country.languages||{}).join(', ') || '—'}</span></div>
      <div class="info-row"><span class="ir-label">Currency</span><span class="ir-val">${currencyCode || '—'}</span></div>
      <div class="info-row"><span class="ir-label">UN Member</span><span class="ir-val"><span class="badge ${country.unMember ? 'green' : 'red'}">${country.unMember ? 'YES' : 'NO'}</span></span></div>
      ${newsHtml ? `<div class="divider"></div><div class="section-title">Latest News</div>${newsHtml}` : ''}
      <div class="divider"></div>
      <button class="field-btn" style="width:100%;" onclick="loadRadioByCountry('${cca2}')">📻 Radio Stations</button>
    `;
  } catch { result.innerHTML = '<div style="color:var(--red);font-size:11px;text-align:center;padding:16px;">Country not found</div>'; }
}

document.getElementById('country-btn').onclick = () => { const q = document.getElementById('country-input').value.trim(); if (q) { switchTab('country'); loadCountryResult(q); } };
document.getElementById('country-input').addEventListener('keydown', e => { if (e.key === 'Enter') { const q = e.target.value.trim(); if (q) { switchTab('country'); loadCountryResult(q); } } });

// ═══ RADIO ═══
const RADIO_MIRRORS = ['de1', 'de2', 'at1', 'nl1'];
async function radioFetch(path) {
  for (const host of RADIO_MIRRORS) {
    try {
      const res = await fetch(`https://${host}.api.radio-browser.info${path}`);
      if (res.ok) return res;
    } catch {}
  }
  throw new Error('All radio-browser mirrors are unreachable');
}

async function loadRadio(query) {
  const list = document.getElementById('radio-list');
  list.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">Loading stations...</div>';
  try {
    const res = await radioFetch(`/json/stations/search?name=${encodeURIComponent(query)}&limit=30&order=clickcount&reverse=true`);
    const stations = await res.json();
    renderRadioList(stations);
  } catch (e) { list.innerHTML = `<div style="color:var(--red);font-size:11px;text-align:center;padding:16px;">Failed to load: ${e.message}</div>`; }
}

window.loadRadioByCountry = async function(countryCode) {
  switchTab('radio');
  const list = document.getElementById('radio-list');
  list.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">Loading...</div>';
  try {
    const res = await radioFetch(`/json/stations/bycountrycodeexact/${countryCode}?limit=30&order=clickcount&reverse=true`);
    const stations = await res.json();
    renderRadioList(stations);
  } catch (e) { list.innerHTML = `<div style="color:var(--red);font-size:11px;text-align:center;padding:16px;">Failed to load: ${e.message}</div>`; }
};

function renderRadioList(stations) {
  const list = document.getElementById('radio-list');
  if (!stations.length) { list.innerHTML = '<div style="color:var(--text-dim);font-size:11px;text-align:center;padding:16px;">No stations found</div>'; return; }
  list.innerHTML = stations.map((s, i) => `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-bottom:1px solid var(--border);cursor:pointer;transition:background 0.1s;" data-idx="${i}" class="radio-item">
      <div style="flex:1;min-width:0;">
        <div style="font-size:11px;color:var(--text-bright);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${s.name}</div>
        <div style="font-size:9px;color:var(--text-dim);">${s.country} · ${s.codec} · ${s.bitrate}kbps</div>
      </div>
      <span style="font-size:9px;color:var(--green);padding:2px 6px;background:rgba(74,173,111,0.1);border-radius:3px;border:1px solid rgba(74,173,111,0.2);">▶</span>
    </div>
  `).join('');
  list.querySelectorAll('.radio-item').forEach((el, i) => {
    el.onmouseover = () => el.style.background = 'var(--glow-blue)';
    el.onmouseout = () => el.style.background = '';
    el.onclick = () => playRadio(stations[i]);
  });
}

function playRadio(station) {
  const player = document.getElementById('radio-player');
  const audio = document.getElementById('radio-audio');
  const now = document.getElementById('radio-now');
  player.style.display = 'block';
  now.textContent = `📻 ${station.name} — ${station.country}`;
  audio.src = station.url_resolved || station.url;
    audio.play().catch(err => { now.textContent += ` — playback failed: ${err.message}`; });
}

document.getElementById('radio-search-btn').onclick = () => { const q = document.getElementById('radio-input').value.trim(); if (q) loadRadio(q); };
document.getElementById('radio-input').addEventListener('keydown', e => { if (e.key === 'Enter') { const q = e.target.value.trim(); if (q) loadRadio(q); } });

// ═══ CCTV PANEL ═══
async function loadPanelCCTV() {
  const grid = document.getElementById('panel-cctv-grid');
  if (!grid) return;
  if (!window._allCamerasRef || window._allCamerasRef.size === 0) {
    grid.innerHTML = '<div style="color:var(--text-dim);font-size:11px;grid-column:span 2;text-align:center;padding:16px;">Toggle CCTV layer first to load cameras</div>';
    return;
  }
  const cameras = Array.from(window._allCamerasRef.values()).filter(c => c.image_url || c.embed_url).slice(0, 8);
  renderPanelCCTV(cameras);
}

function renderPanelCCTV(cameras) {
  const grid = document.getElementById('panel-cctv-grid');
  if (!grid) return;
  grid.innerHTML = cameras.map((cam) => `
    <div class="cctv-thumb" onclick="window._showCamPopup && window._showCamPopup('${cam.id}')">
      ${cam.image_url ? `<img src="${cam.image_url}?_t=${Date.now()}" loading="lazy" onerror="this.parentElement.style.background='#111'" />` : '<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:20px;">📷</div>'}
      <div class="ct-live">● LIVE</div>
      <div class="ct-label">${cam.name}</div>
    </div>
  `).join('');
}

document.getElementById('cctv-search-btn').onclick = () => {
  const q = document.getElementById('cctv-search-input').value.trim().toLowerCase();
  if (!window._allCamerasRef) return;
  const filtered = Array.from(window._allCamerasRef.values()).filter(c =>
    (c.name.toLowerCase().includes(q) || c.category.includes(q) || c.source.toLowerCase().includes(q)) &&
    (c.image_url || c.embed_url)
  ).slice(0, 8);
  renderPanelCCTV(filtered);
};

document.querySelectorAll('.tag[data-cctv-cat]').forEach(tag => {
  tag.onclick = () => {
    document.querySelectorAll('.tag[data-cctv-cat]').forEach(t => t.classList.remove('active'));
    tag.classList.add('active');
    if (!window._allCamerasRef) return;
    const cat = tag.dataset.cctvCat;
    const filtered = Array.from(window._allCamerasRef.values()).filter(c =>
      (cat === 'all' || c.category === cat) && (c.image_url || c.embed_url)
    ).slice(0, 8);
    renderPanelCCTV(filtered);
  };
});

// ═══ CONTROL ROOM ═══
let crLayout = 3;
let crCurrentPage = 0;

window.openControlRoom = function() {
  document.getElementById('control-room').classList.add('open');
  renderControlRoom();
};

window._openControlRoom = window.openControlRoom;

window.closeControlRoom = function() {
  document.getElementById('control-room').classList.remove('open');
};

window.setCRLayout = function(n) {
  crLayout = n;
  crCurrentPage = 0;
  document.querySelectorAll('[id^="crl-"]').forEach(b => b.classList.remove('active'));
  document.getElementById(`crl-${n}`)?.classList.add('active');
  renderControlRoom();
};

window.crPage = function(dir) {
  const cameras = window._allCamerasRef ? Array.from(window._allCamerasRef.values()).filter(c => c.image_url || c.embed_url) : [];
  const total = Math.ceil(cameras.length / (crLayout * crLayout));
  crCurrentPage = Math.max(0, Math.min(total - 1, crCurrentPage + dir));
  renderControlRoom();
};

function renderControlRoom() {
  const grid = document.getElementById('cr-grid');
  const cameras = window._allCamerasRef ? Array.from(window._allCamerasRef.values()).filter(c => c.image_url || c.embed_url) : [];
  const perPage = crLayout * crLayout;
  const start = crCurrentPage * perPage;
  const pageCams = cameras.slice(start, start + perPage);
  const total = Math.ceil(cameras.length / perPage);

  document.getElementById('cr-count').textContent = `${cameras.length} feeds`;
  document.getElementById('cr-page').textContent = `${crCurrentPage + 1} / ${total || 1}`;

  grid.style.gridTemplateColumns = `repeat(${crLayout},1fr)`;
  grid.style.gridTemplateRows = `repeat(${crLayout},1fr)`;

  grid.innerHTML = Array.from({ length: perPage }).map((_, i) => {
    const cam = pageCams[i];
    if (!cam) return `<div class="cr-cell"><div class="cr-empty">No Feed</div></div>`;
    let media = '';
    if (cam.embed_url) {
      media = `<iframe src="${cam.embed_url}" allowfullscreen></iframe>`;
    } else if (cam.image_url) {
      media = `<img src="${cam.image_url}?_t=${Date.now()}" data-base="${cam.image_url}" />`;
    }
    return `
      <div class="cr-cell" onclick="window._showCamPopup && window._showCamPopup('${cam.id}')">
        ${media}
        <div class="cr-overlay"></div>
        <div class="cr-num">${start + i + 1}</div>
        <div class="cr-name">${cam.name}</div>
        <div class="cr-status" style="color:${cam.status==='green'?'var(--green)':cam.status==='red'?'var(--red)':'var(--amber)'};">● ${(cam.status||'UNKNOWN').toUpperCase()}</div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('img[data-base]').forEach(img => {
    const refreshFn = () => {
      if (document.getElementById('control-room').classList.contains('open')) {
        img.src = `${img.dataset.base}?_t=${Date.now()}`;
      }
    };
    if (img._refreshTimer) clearInterval(img._refreshTimer);
    img._refreshTimer = setInterval(refreshFn, 12000);
  });
}

// ═══ ALERTS ═══
window.pushAlert = function(text, isEmergency) {
  const feed = document.getElementById('alert-feed');
  if (!feed) return;
  const item = document.createElement('div');
  item.className = `alert-item${isEmergency ? ' critical' : ''}`;
  item.innerHTML = `<div>${text}</div><div class="ai-time">${new Date().toLocaleTimeString()}</div>`;
  feed.prepend(item);
  while (feed.children.length > 50) feed.removeChild(feed.lastChild);
};
document.addEventListener('ares:alert', e => window.pushAlert(e.detail.text, !!e.detail.emergency));

// ═══ AI (shared) — key lives in localStorage, never in source ═══
const KEY_NAME = 'ares_gemini_key';
// gemini-flash-latest is Google's alias for "whatever Flash model is current" — it should never go stale
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash']; // last-resort fallback only
const ALIAS_MODELS = ['gemini-flash-latest'];
let _modelCache = null;

window.getGeminiModels = async (key) => {
  if (_modelCache) return _modelCache;
  let discovered = [];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      { headers: { 'x-goog-api-key': key } });
    if (r.ok) {
      const d = await r.json();
      discovered = (d.models || [])
        .filter(m => m.supportedGenerationMethods?.includes('generateContent')
          && /flash/i.test(m.name) && !/(lite|image|tts|live|exp|thinking|embedding)/i.test(m.name))
        .map(m => m.name.replace('models/', ''))
        .sort().reverse();
    }
  } catch {}
  const list = [...new Set([...ALIAS_MODELS, ...discovered, ...GEMINI_MODELS])];
  return (_modelCache = list.slice(0, 6));
};

window.getGeminiKey = () =>
  (localStorage.getItem(KEY_NAME) || window.ARES_CONFIG?.GEMINI_API_KEY || '').trim();

window.setGeminiKey = (k) => {
  k = (k || '').trim().replace(/^["']|["']$/g, '');
  if (k) { localStorage.setItem(KEY_NAME, k); _modelCache = null; }
  return k;
};

window.lastAIError = null;

window.callAI = async function (prompt) {
  const key = window.getGeminiKey();
  window.lastAIError = null;
  if (key) {
    for (const model of await window.getGeminiModels(key)) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          }
        );
        if (res.ok) {
          const d = await res.json();
          const t = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
          if (t) { window.lastAIError = null; return t; }
          continue;
        }
        const err = await res.json().catch(() => ({}));
        window.lastAIError = `Gemini ${res.status}: ${err.error?.message || res.statusText}`;
        console.error(window.lastAIError);
        if (res.status === 401 || res.status === 403) break;
      } catch (e) {
        window.lastAIError = `Network error: ${e.message}`;
        console.error(window.lastAIError);
      }
    }
  }
  try {
    const res = await fetch(`https://text.pollinations.ai/${encodeURIComponent(prompt.slice(0, 500))}`);
    if (res.ok) return await res.text();
  } catch {}
  return window.lastAIError
    ? `AI unavailable (${window.lastAIError})`
    : 'AI unavailable. No API key set — open Voice and paste your Gemini key.';
};

// Refresh the briefing as soon as a new key is saved (from Voice bar or console)
let _lastKey = window.getGeminiKey();
setInterval(() => {
  const k = window.getGeminiKey();
  if (k !== _lastKey) { _lastKey = k; _modelCache = null; window.generateBriefing?.(); }
}, 2000);

// ═══ CHAT ═══
function addMsg(text, role) {
  const feed = document.getElementById('chat-messages');
  if (!feed) return null;
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.textContent = text;
  feed.appendChild(div);
  feed.scrollTop = feed.scrollHeight;
  return div;
}

async function sendChat(text) {
  addMsg(text, 'user');
  const thinking = addMsg('Analyzing...', 'thinking');

  const entities = viewer.entities.values;
  const stats = {
    flights: entities.filter(e => e.id?.startsWith?.('flight-')).length,
    vessels: entities.filter(e => e.id?.startsWith?.('vessel-')).length,
    quakes: entities.filter(e => e.id?.startsWith?.('quake-')).length,
    conflicts: entities.filter(e => e.id?.startsWith?.('conflict-')).length,
  };

  const system = `You are ARES, elite global intelligence AI. Live data: ${stats.flights} flights, ${stats.vessels} vessels, ${stats.quakes} quakes, ${stats.conflicts} conflicts.

Globe commands in [CMD:...]:
[CMD:ZOOM:lat,lon,alt] — fly camera (alt: 200000=city, 1000000=country, 5000000=region, 15000000=global)
[CMD:LAYER_ON:name] / [CMD:LAYER_OFF:name] — flights,military,ships,satellites,earthquakes,fires,conflicts,weather,wind,airquality
[CMD:ALL_LAYERS_OFF] / [CMD:ALL_LAYERS_ON]

Be sharp, analytical, expert-level. Execute commands to help user see what you describe.`;

  const response = await window.callAI(`${system}\n\nUser: ${text}`);
  const cmdRegex = /\[CMD:([^\]]+)\]/g;
  let match;
  while ((match = cmdRegex.exec(response)) !== null) execCmd(match[1]);
  const clean = response.replace(/\[CMD:[^\]]+\]/g, '').trim();
  if (thinking) { thinking.className = 'msg ai'; thinking.textContent = clean || 'Done.'; }
}

function execCmd(cmd) {
  if (cmd.startsWith('ZOOM:')) {
    const [lat, lon, alt] = cmd.replace('ZOOM:', '').split(',').map(Number);
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, alt || 8000000), duration: 2.5 });
  } else if (cmd.startsWith('LAYER_ON:')) {
    const layer = cmd.replace('LAYER_ON:', '').trim();
    document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer, active: true } }));
    document.querySelector(`.layer-item[data-layer="${layer}"]`)?.classList.add('active');
  } else if (cmd.startsWith('LAYER_OFF:')) {
    const layer = cmd.replace('LAYER_OFF:', '').trim();
    document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer, active: false } }));
    document.querySelector(`.layer-item[data-layer="${layer}"]`)?.classList.remove('active');
  } else if (cmd === 'ALL_LAYERS_OFF') {
    document.querySelectorAll('.layer-item[data-layer]').forEach(item => {
      item.classList.remove('active');
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer: item.dataset.layer, active: false } }));
    });
  } else if (cmd === 'ALL_LAYERS_ON') {
    document.querySelectorAll('.layer-item[data-layer]').forEach(item => {
      item.classList.add('active');
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer: item.dataset.layer, active: true } }));
    });
  }
}

document.getElementById('ai-send').onclick = () => {
  const input = document.getElementById('ai-input');
  if (input.value.trim()) { sendChat(input.value.trim()); input.value = ''; }
};
document.getElementById('ai-input').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const input = document.getElementById('ai-input'); if (input.value.trim()) { sendChat(input.value.trim()); input.value = ''; } }
});
document.querySelectorAll('.quick-btn[data-cmd]').forEach(btn => {
  btn.onclick = () => { const cmd = btn.dataset.cmd; execCmdsInText(cmd); sendChat(cmd.replace(/\[CMD:[^\]]+\]/g, '').trim()); };
});

function execCmdsInText(text) {
  const cmdRegex = /\[CMD:([^\]]+)\]/g;
  let match;
  while ((match = cmdRegex.exec(text)) !== null) execCmd(match[1]);
}

// ═══ KEYBOARD SHORTCUTS ═══
// (S handled only in shaders.js — a second listener here caused the double-toggle bug)
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'f' || e.key === 'F') document.getElementById('search-overlay').classList.toggle('open');
  if (e.key === 'g' || e.key === 'G') {
    const cr = document.getElementById('control-room');
    if (cr.classList.contains('open')) closeControlRoom();
    else openControlRoom();
  }
  if (e.key === 'Escape') {
    document.getElementById('search-overlay').classList.remove('open');
    closeControlRoom();
  }
});

// ═══ WORLD BRIEFING ═══
async function generateBriefing() {
  const el = document.getElementById('world-briefing');
  if (!el) return;
  const entities = viewer.entities.values;
  const flights = entities.filter(e => e.id?.startsWith?.('flight-')).length;
  const conflicts = entities.filter(e => e.id?.startsWith?.('conflict-')).length;
  const quakes = entities.filter(e => e.id?.startsWith?.('quake-')).length;
  const prompt = `3 sentence global intelligence briefing. Data: ${flights} flights, ${quakes} earthquakes, ${conflicts} conflict events. Be sharp, note anything unusual.`;
  el.textContent = await window.callAI(prompt);
}
window.generateBriefing = generateBriefing;

setTimeout(generateBriefing, 10000);
setInterval(generateBriefing, 3 * 60 * 1000);

document.addEventListener('ares:entity-selected', e => { window._lastSelected = e.detail; });

window.toggleNightLights = window.toggleNightLights || function() {};

// Load voice module (injects Voice button + V shortcut)
import('./voice-ai.js').catch(e => console.warn('voice-ai failed to load:', e));

// ═══ HOVER TOOLTIP ═══
const tip = document.createElement('div');
tip.style.cssText = 'position:fixed;pointer-events:none;display:none;z-index:500;background:#000d;color:#eee;border:1px solid #444;border-radius:6px;padding:5px 8px;font:11px monospace;max-width:280px';
document.body.appendChild(tip);

function labelFor(picked) {
  const p = picked.primitive || picked;
  if (p._cameraData) return `📷 ${p._cameraData.name} · ${p._cameraData.category} · ${p._cameraData.source}`;
  if (p._fireData)   return `🔥 ${p._fireData.title}`;
  if (p._satRecord)  return `🛰 ${p._satRecord.name}`;
  const ent = picked.id;
  if (ent instanceof Cesium.Entity) {
    const d = ent.description?.getValue ? ent.description.getValue(Cesium.JulianDate.now()) : ent.description;
    const text = typeof d === 'string' ? d.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    return text ? text.slice(0, 90) : String(ent.id);
  }
  return null;
}

let lastHover = 0;
const hoverHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
hoverHandler.setInputAction(m => {
  const now = performance.now();
  if (now - lastHover < 150) return;
  lastHover = now;
  const picked = viewer.scene.pick(m.endPosition);
  const label = Cesium.defined(picked) ? labelFor(picked) : null;
  if (label) {
    tip.textContent = label;
    tip.style.left = m.endPosition.x + 14 + 'px';
    tip.style.top = m.endPosition.y + 14 + 'px';
    tip.style.display = 'block';
  } else tip.style.display = 'none';
}, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

// ═══ LEGEND (only shows layers that are switched on) ═══
const LEGEND_DEFS = {
  cctv:        ['CCTV cameras', [['Traffic','#3ecfff'],['Beach','#2dd4bf'],['Airport','#a78bfa'],['Port','#1e40af'],['City','#facc15'],['Nature','#4ade80'],['Weather','#9ca3af'],['FAA','#f472b6']]],
  airports:    ['Airports', [['Large','#a78bfa'],['Medium','#6366f1']]],
  fires:       ['Wildfires', [['Active fire','#ff9d3b']]],
  earthquakes: ['Earthquakes (magnitude)', [['< 3','#4ade80'],['3–5','#facc15'],['5–7','#fb923c'],['7+','#ef4444']]],
  conflicts:   ['Conflicts (article mentions)', [['20+','#ff3b3b'],['8–19','#fb923c'],['< 8','#facc15']]],
  ships:       ['Vessels', [['Cargo','#ffb454'],['Tanker','#a855f7'],['Passenger','#3ecfff'],['Fishing / sail','#4ade80'],['AIS dark','#ff3b3b'],['Other','#8888a0']]],
  satellites:  ['Satellites', [['ISS','#ffd700'],['Tiangong','#ff9d3b'],['Other','#ffffff']]],
  nuclear:     ['Nuclear plants', [['Plant','#ffff00']]],
  cables:      ['Submarine cables', [['Cable / landing','#00ff88']]],
  powerplants: ['Power plants', [['Nuclear','#ffff00'],['Coal','#8b4513'],['Gas','#87ceeb'],['Hydro','#0077ff'],['Wind','#90ee90'],['Solar','#ffd700']]],
  gpsjam:      ['GPS jamming', [['High','#ff3b3b'],['Medium','#ffb454'],['Low','#facc15']]],
  disasters:   ['GDACS disasters', [['Alert','#ff3b3b'],['Other','#ffb454']]],
};

const legend = document.createElement('div');
legend.style.cssText = 'position:fixed;left:230px;bottom:46px;z-index:60;background:#000c;border:1px solid #222;padding:8px 10px;border-radius:8px;font:10px monospace;color:#ddd;max-height:45vh;overflow-y:auto;min-width:150px';
document.body.appendChild(legend);
let legendCollapsed = false;

function renderLegend() {
  const active = [...document.querySelectorAll('.layer-item.active[data-layer]')].map(e => e.dataset.layer);
  const blocks = active.filter(k => LEGEND_DEFS[k]).map(k => {
    const [title, rows] = LEGEND_DEFS[k];
    return `<div style="margin-top:6px;color:#8ab">${title}</div>` + rows.map(([n, c]) =>
      `<div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c};margin-right:6px"></span>${n}</div>`).join('');
  });
  legend.style.display = blocks.length ? 'block' : 'none';
  legend.innerHTML = `<b style="cursor:pointer" id="legend-head">LEGEND ${legendCollapsed ? '▸' : '▾'}</b>` + (legendCollapsed ? '' : blocks.join(''));
  document.getElementById('legend-head').onclick = () => { legendCollapsed = !legendCollapsed; renderLegend(); };
}
document.addEventListener('ares:layer-toggle', () => setTimeout(renderLegend, 0));
renderLegend();