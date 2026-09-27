import { viewer } from './globe.js';

const COUNTRY_BOUNDARIES_URL = 'https://raw.githubusercontent.com/johan/world.geo.json/master/countries.geo.json';
const NEWS_CATEGORIES = {
  All: [], Politics: ['election','government','president','parliament'],
  Conflict: ['war','attack','military','strike','clash'],
  Economy: ['gdp','inflation','trade','market','economy'],
  Disaster: ['earthquake','flood','hurricane','wildfire','storm'],
};

let panelEl = null;
let radioPlayerEl = null;
let stylesInjected = false;

// Free AI via Pollinations — no key needed
async function callAI(prompt) {
  try {
    const res = await fetch(`https://text.pollinations.ai/${encodeURIComponent(prompt)}`);
    if (!res.ok) throw new Error('AI failed');
    return await res.text();
  } catch { return 'AI briefing unavailable.'; }
}

function injectStyles() {
  if (stylesInjected) return; stylesInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    #country-panel { position:fixed;top:0;right:0;width:420px;height:100%;background:rgba(18,18,26,0.97);backdrop-filter:blur(12px);border-left:1px solid var(--ares-border);z-index:50;transform:translateX(100%);transition:transform 0.35s cubic-bezier(0.16,1,0.3,1);overflow-y:auto;font-family:'Inter',-apple-system,sans-serif;color:var(--ares-text); }
    #country-panel.open { transform:translateX(0); }
    #country-panel .cp-header { display:flex;align-items:center;gap:12px;padding:20px 18px 16px;border-bottom:1px solid var(--ares-border);position:sticky;top:0;background:rgba(18,18,26,0.97);z-index:2; }
    #country-panel .cp-flag { width:40px;height:28px;object-fit:cover;border-radius:3px;border:1px solid var(--ares-border); }
    #country-panel .cp-title { flex:1; }
    #country-panel .cp-title h2 { font-family:'JetBrains Mono',monospace;font-size:16px;color:var(--ares-accent-blue); }
    #country-panel .cp-title span { font-size:11px;color:var(--ares-text-dim); }
    #country-panel .cp-close { background:none;border:1px solid var(--ares-border);color:var(--ares-text-dim);width:28px;height:28px;border-radius:6px;cursor:pointer;font-size:14px; }
    #country-panel .cp-tabs { display:flex;gap:4px;padding:12px 18px 0;border-bottom:1px solid var(--ares-border);flex-wrap:wrap; }
    #country-panel .cp-tab { padding:6px 10px;font-size:11px;text-transform:uppercase;color:var(--ares-text-dim);cursor:pointer;border-bottom:2px solid transparent; }
    #country-panel .cp-tab.active { color:var(--ares-accent-blue);border-bottom-color:var(--ares-accent-blue); }
    #country-panel .cp-section { padding:16px 18px; }
    #country-panel .cp-stat-grid { display:grid;grid-template-columns:1fr 1fr;gap:10px; }
    #country-panel .cp-stat { background:rgba(255,255,255,0.03);border:1px solid var(--ares-border);border-radius:8px;padding:10px 12px; }
    #country-panel .cp-stat-label { font-size:10px;color:var(--ares-text-dim);text-transform:uppercase; }
    #country-panel .cp-stat-value { font-family:'JetBrains Mono',monospace;font-size:15px;margin-top:4px; }
    #country-panel .cp-briefing { font-size:13px;line-height:1.7;background:rgba(62,207,255,0.05);border:1px solid rgba(62,207,255,0.2);border-radius:8px;padding:14px;white-space:pre-wrap; }
    #country-panel .cp-loading { color:var(--ares-text-dim);font-size:12px;font-style:italic; }
    #country-panel .cp-news-item { padding:10px 0;border-bottom:1px solid var(--ares-border);font-size:12px; }
    #country-panel .cp-news-item a { color:var(--ares-text);text-decoration:none; }
    #country-panel .cp-news-item a:hover { color:var(--ares-accent-blue); }
    #country-panel .cp-news-meta { color:var(--ares-text-dim);font-size:10px;margin-top:4px; }
    #country-panel .cp-station-list { display:flex;flex-direction:column;gap:6px; }
    #country-panel .cp-station-item { display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:rgba(255,255,255,0.03);border-radius:6px;font-size:12px;cursor:pointer; }
    #country-panel .cp-station-item:hover { background:rgba(62,207,255,0.08); }
    #ares-radio-player { position:fixed;bottom:44px;left:260px;right:320px;background:rgba(18,18,26,0.97);border-top:1px solid var(--ares-border);backdrop-filter:blur(10px);padding:10px 16px;z-index:60;display:none;align-items:center;gap:12px;font-family:'JetBrains Mono',monospace;font-size:12px; }
    #ares-radio-player.visible { display:flex; }
    #ares-radio-player button { background:none;border:1px solid var(--ares-border);color:var(--ares-text-dim);border-radius:4px;padding:4px 10px;cursor:pointer; }
  `;
  document.head.appendChild(style);
}

function ensureRadioPlayer() {
  if (radioPlayerEl) return radioPlayerEl;
  radioPlayerEl = document.createElement('div');
  radioPlayerEl.id = 'ares-radio-player';
  radioPlayerEl.innerHTML = `<span id="radio-now-playing">—</span><audio id="ares-radio-audio" style="flex:1;height:28px;" controls></audio><button id="radio-close-btn">✕</button>`;
  document.body.appendChild(radioPlayerEl);
  radioPlayerEl.querySelector('#radio-close-btn').onclick = () => {
    document.getElementById('ares-radio-audio').pause();
    radioPlayerEl.classList.remove('visible');
  };
  return radioPlayerEl;
}

function playStation(station) {
  ensureRadioPlayer();
  const audio = document.getElementById('ares-radio-audio');
  audio.src = station.url_resolved || station.url;
  audio.play().catch(() => {});
  document.getElementById('radio-now-playing').textContent = `📻 ${station.name}`;
  radioPlayerEl.classList.add('visible');
}

async function loadCountryBoundaries() {
  const dataSource = await Cesium.GeoJsonDataSource.load(COUNTRY_BOUNDARIES_URL, {
    stroke: Cesium.Color.fromCssColorString('#3ecfff').withAlpha(0.3),
    fill: Cesium.Color.TRANSPARENT, strokeWidth: 1, clampToGround: true,
  });
  viewer.dataSources.add(dataSource);
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction((click) => {
    const picked = viewer.scene.pick(click.position);
    if (Cesium.defined(picked) && picked.id && picked.id.properties) {
      const name = picked.id.properties.name?.getValue?.() ?? picked.id.properties.name;
      if (name) openCountryPanel(name);
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}

async function fetchCountryData(name) {
  const res = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fullText=true`);
  if (!res.ok) throw new Error('not found');
  const [c] = await res.json(); return c;
}

async function fetchWorldBankIndicator(cca2, indicator) {
  try {
    const res = await fetch(`https://api.worldbank.org/v2/country/${cca2}/indicator/${indicator}?format=json&per_page=10`);
    if (!res.ok) return null;
    const [, series] = await res.json();
    const latest = (series || []).find((r) => r.value !== null);
    return latest ? { value: latest.value, year: latest.date } : null;
  } catch { return null; }
}

async function fetchExchangeRate(currencyCode) {
  if (!currencyCode) return null;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    if (!res.ok) return null;
    const data = await res.json();
    return data.rates?.[currencyCode] ?? null;
  } catch { return null; }
}

// GDELT news — zero key
async function fetchCountryNews(countryName) {
  try {
    const query = encodeURIComponent(`"${countryName}"`);
    const res = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&maxrecords=10&format=json&query=${query}`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.articles || []).map((a) => ({
      title: a.title, url: a.url, source: a.domain || 'Unknown', publishedAt: a.seendate,
    }));
  } catch { return []; }
}

async function fetchRadioStations(cca2) {
  try {
    const res = await fetch(`https://de1.api.radio-browser.info/json/stations/bycountrycodeexact/${cca2.toUpperCase()}?limit=20&order=clickcount&reverse=true`);
    if (!res.ok) return [];
    return await res.json();
  } catch { return []; }
}

function ensurePanel() {
  if (panelEl) return panelEl;
  panelEl = document.createElement('div');
  panelEl.id = 'country-panel';
  document.body.appendChild(panelEl);
  return panelEl;
}

function formatNumber(n) {
  if (n == null) return '—';
  if (n >= 1e12) return `$${(n/1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n/1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n/1e6).toFixed(2)}M`;
  return n.toLocaleString();
}

async function openCountryPanel(name) {
  const gp = document.getElementById('gemini-panel');
  if (gp) gp.style.display = 'none';
  const panel = ensurePanel();
  panel.innerHTML = `<div class="cp-section"><div class="cp-loading">Loading intelligence for ${name}...</div></div>`;
  panel.classList.add('open');

  let country;
  try { country = await fetchCountryData(name); }
  catch { panel.innerHTML = `<div class="cp-section">Could not load data for "${name}".</div>`; return; }

  const cca2 = country.cca2;
  const currencyCode = Object.keys(country.currencies || {})[0] || null;
  const currencyName = currencyCode ? country.currencies[currencyCode].name : '—';

  panel.innerHTML = `
    <div class="cp-header">
      <img class="cp-flag" src="${country.flags?.svg || country.flags?.png}" alt="flag" />
      <div class="cp-title"><h2>${country.name.common}</h2><span>${country.capital?.[0] || '—'} · ${country.region}</span></div>
      <button class="cp-close">✕</button>
    </div>
    <div class="cp-tabs">
      <div class="cp-tab active" data-tab="overview">Overview</div>
      <div class="cp-tab" data-tab="economy">Economy</div>
      <div class="cp-tab" data-tab="news">News</div>
      <div class="cp-tab" data-tab="radio">Radio</div>
      <div class="cp-tab" data-tab="briefing">AI Briefing</div>
    </div>
    <div id="cp-tab-content"></div>
  `;

  panel.querySelector('.cp-close').onclick = () => closeCountryPanel();
  panel.querySelectorAll('.cp-tab').forEach((tab) => {
    tab.onclick = () => {
      panel.querySelectorAll('.cp-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      renderTab(tab.dataset.tab, country, cca2, currencyCode, currencyName);
    };
  });
  renderTab('overview', country, cca2, currencyCode, currencyName);
}

async function renderTab(tab, country, cca2, currencyCode, currencyName) {
  const content = document.getElementById('cp-tab-content');
  if (!content) return;

  if (tab === 'overview') {
    content.innerHTML = `<div class="cp-section"><div class="cp-stat-grid">
      <div class="cp-stat"><div class="cp-stat-label">Population</div><div class="cp-stat-value">${country.population?.toLocaleString() ?? '—'}</div></div>
      <div class="cp-stat"><div class="cp-stat-label">Capital</div><div class="cp-stat-value">${country.capital?.[0] ?? '—'}</div></div>
      <div class="cp-stat"><div class="cp-stat-label">Languages</div><div class="cp-stat-value" style="font-size:12px;">${Object.values(country.languages || {}).join(', ') || '—'}</div></div>
      <div class="cp-stat"><div class="cp-stat-label">Currency</div><div class="cp-stat-value" style="font-size:12px;">${currencyName}</div></div>
      <div class="cp-stat"><div class="cp-stat-label">Area</div><div class="cp-stat-value">${country.area?.toLocaleString() ?? '—'} km²</div></div>
      <div class="cp-stat"><div class="cp-stat-label">UN Member</div><div class="cp-stat-value">${country.unMember ? 'Yes' : 'No'}</div></div>
    </div></div>`;
  }

  if (tab === 'economy') {
    content.innerHTML = `<div class="cp-section"><div class="cp-loading">Loading World Bank data...</div></div>`;
    const [gdp, gdpGrowth, inflation, unemployment, rate] = await Promise.all([
      fetchWorldBankIndicator(cca2, 'NY.GDP.MKTP.CD'),
      fetchWorldBankIndicator(cca2, 'NY.GDP.MKTP.KD.ZG'),
      fetchWorldBankIndicator(cca2, 'FP.CPI.TOTL.ZG'),
      fetchWorldBankIndicator(cca2, 'SL.UEM.TOTL.ZS'),
      fetchExchangeRate(currencyCode),
    ]);
    content.innerHTML = `<div class="cp-section"><div class="cp-stat-grid">
      <div class="cp-stat"><div class="cp-stat-label">GDP</div><div class="cp-stat-value">${gdp ? formatNumber(gdp.value) : '—'}</div></div>
      <div class="cp-stat"><div class="cp-stat-label">GDP Growth</div><div class="cp-stat-value">${gdpGrowth ? gdpGrowth.value.toFixed(1) + '%' : '—'}</div></div>
      <div class="cp-stat"><div class="cp-stat-label">Inflation</div><div class="cp-stat-value">${inflation ? inflation.value.toFixed(1) + '%' : '—'}</div></div>
      <div class="cp-stat"><div class="cp-stat-label">Unemployment</div><div class="cp-stat-value">${unemployment ? unemployment.value.toFixed(1) + '%' : '—'}</div></div>
      <div class="cp-stat" style="grid-column:span 2;"><div class="cp-stat-label">1 USD =</div><div class="cp-stat-value">${rate ? rate.toFixed(2) + ' ' + currencyCode : '—'}</div></div>
    </div></div>`;
  }

  if (tab === 'news') {
    content.innerHTML = `<div class="cp-section"><div class="cp-loading">Loading news...</div></div>`;
    const articles = await fetchCountryNews(country.name.common);
    if (!articles.length) { content.innerHTML = `<div class="cp-section">No news found.</div>`; return; }
    content.innerHTML = `<div class="cp-section">${articles.map((a) => `
      <div class="cp-news-item">
        <a href="${a.url}" target="_blank" rel="noopener">${a.title}</a>
        <div class="cp-news-meta">${a.source}</div>
      </div>`).join('')}</div>`;
  }

  if (tab === 'radio') {
    content.innerHTML = `<div class="cp-section"><div class="cp-loading">Loading stations...</div></div>`;
    const stations = await fetchRadioStations(cca2);
    if (!stations.length) { content.innerHTML = `<div class="cp-section">No stations found.</div>`; return; }
    content.innerHTML = `<div class="cp-section"><div class="cp-station-list">${stations.map((s, i) => `
      <div class="cp-station-item" data-idx="${i}">
        <span>${s.name}</span><span style="color:var(--ares-text-dim);">${s.bitrate || '—'}kbps</span>
      </div>`).join('')}</div></div>`;
    content.querySelectorAll('.cp-station-item').forEach((item) => {
      item.onclick = () => playStation(stations[parseInt(item.dataset.idx, 10)]);
    });
  }

  if (tab === 'briefing') {
    content.innerHTML = `<div class="cp-section"><div class="cp-loading">AI is generating briefing...</div></div>`;
    const [gdp, inflation, articles] = await Promise.all([
      fetchWorldBankIndicator(cca2, 'NY.GDP.MKTP.CD'),
      fetchWorldBankIndicator(cca2, 'FP.CPI.TOTL.ZG'),
      fetchCountryNews(country.name.common),
    ]);
    const context = `Country: ${country.name.common}. Population: ${country.population}. Capital: ${country.capital?.[0]}. GDP: ${gdp ? formatNumber(gdp.value) : 'unknown'}. Inflation: ${inflation ? inflation.value.toFixed(1) + '%' : 'unknown'}. Headlines: ${articles.slice(0, 3).map((a) => a.title).join(' | ') || 'none'}. Write a 3 paragraph intelligence briefing: economy, current events, outlook.`;
    const briefing = await callAI(context);
    content.innerHTML = `<div class="cp-section"><div class="cp-briefing">${briefing}</div></div>`;
  }
}

function closeCountryPanel() {
  if (panelEl) panelEl.classList.remove('open');
  const gp = document.getElementById('gemini-panel');
  if (gp) gp.style.display = '';
}

injectStyles();
loadCountryBoundaries().catch(console.error);
export { openCountryPanel, closeCountryPanel };