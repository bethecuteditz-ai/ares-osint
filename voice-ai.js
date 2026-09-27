import { viewer } from './globe.js';

// ═══════════════════════════════════════════════════════════════
// CONFIGURATION
// ═══════════════════════════════════════════════════════════════
const WAKE_WORDS = [
  'ares', 'hello', 'globe', 'global', 'computer', 'hey',
  'what\'s up', 'whats up', 'yo', 'ok globe', 'ok ares',
  'wake up', 'activate', 'listen',
];
const SILENCE_AFTER_SPEECH_MS = 900;
const STAY_AWAKE_MS           = 18000;
const CLAP_THRESHOLD          = 0.4;
const CLAP_COOLDOWN_MS        = 1200;

// Gemini key — shared with ui.js via localStorage
const GEM_KEY_STORAGE = 'ares_gemini_key';
const GEM_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash']; // fallback only; real list comes from ui.js
function getGeminiKey() { return (localStorage.getItem(GEM_KEY_STORAGE) || '').trim(); }
function setGeminiKey(k) {
  k = (k || '').trim().replace(/^["']|["']$/g, '');
  if (k) localStorage.setItem(GEM_KEY_STORAGE, k);
  return k;
}
let lastGeminiError = null;

// ═══════════════════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════════════════
let audioCtx      = null;
let analyser      = null;
let micSource     = null;
let clapReady     = true;
let recognition   = null;
let isListening   = false;
let isAwake       = false;
let sleepTimer    = null;
let silenceTimer  = null;
let speechBuffer  = '';
let isSpeaking    = false;
let barOpen       = false;
let micGranted    = false;

const sessionMemory = {
  commands: [],
  reports:  [],
  alerts:   [],
  news:     [],
};

// ═══════════════════════════════════════════════════════════════
// VOICE SYNTHESIS
// ═══════════════════════════════════════════════════════════════
let chosenVoice = null;

function pickVoice() {
  const voices  = speechSynthesis.getVoices();
  if (!voices.length) return;

  const ranked = [
    v => v.name === 'Google UK English Male',
    v => v.name === 'Google UK English Female',
    v => v.name === 'Microsoft Guy Online (Natural) - English (United States)',
    v => v.name === 'Microsoft Aria Online (Natural) - English (United States)',
    v => v.name.includes('Natural') && v.lang.startsWith('en'),
    v => v.name.includes('Neural')  && v.lang.startsWith('en'),
    v => v.name === 'Samantha',
    v => v.name === 'Daniel',
    v => v.name.includes('Google') && v.lang === 'en-US',
    v => v.lang === 'en-US' && !v.name.includes('('),
    v => v.lang.startsWith('en'),
  ];

  for (const test of ranked) {
    const v = voices.find(test);
    if (v) { chosenVoice = v; break; }
  }
}

speechSynthesis.addEventListener('voiceschanged', pickVoice);
pickVoice();

function speak(text, interrupt = true) {
  if (!text?.trim()) return;
  if (interrupt) speechSynthesis.cancel();

  const parts = text.match(/[^.!?…]+[.!?…]*/g) || [text];
  let i = 0;

  function sayNext() {
    if (i >= parts.length) { isSpeaking = false; setWave(false); return; }
    const utt    = new SpeechSynthesisUtterance(parts[i++].trim());
    utt.rate     = 1.08;
    utt.pitch    = 0.94;
    utt.volume   = 1.0;
    if (chosenVoice) utt.voice = chosenVoice;
    utt.onstart  = () => { isSpeaking = true; setWave(true); };
    utt.onend    = sayNext;
    utt.onerror  = () => { isSpeaking = false; setWave(false); sayNext(); };
    speechSynthesis.speak(utt);
  }
  sayNext();
  setStatus(`🔊 ${text.slice(0, 60)}${text.length > 60 ? '…' : ''}`);
}

function stopSpeaking() {
  speechSynthesis.cancel();
  isSpeaking = false;
}

// ═══════════════════════════════════════════════════════════════
// MICROPHONE + CLAP DETECTION
// ═══════════════════════════════════════════════════════════════
async function requestMicAndStart() {
  if (micGranted) { startContinuousRecognition(); return; }
  try {
    const stream  = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    micGranted    = true;

    audioCtx      = new (window.AudioContext || window.webkitAudioContext)();
    analyser       = audioCtx.createAnalyser();
    analyser.fftSize              = 256;
    analyser.smoothingTimeConstant = 0.3;
    micSource      = audioCtx.createMediaStreamSource(stream);
    micSource.connect(analyser);

    const buf = new Float32Array(analyser.fftSize);

    (function detectClap() {
      if (!micGranted) return;
      analyser.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);

      if (rms > CLAP_THRESHOLD && clapReady && !isSpeaking) {
        clapReady = false;
        onWakeDetected('clap');
        setTimeout(() => { clapReady = true; }, CLAP_COOLDOWN_MS);
      }
      requestAnimationFrame(detectClap);
    })();

    startContinuousRecognition();
    setStatus(`💤 Clap or say "${WAKE_WORDS.slice(0,4).join(' / ')}" to wake`);
    speak('ARES ready. Clap or say hello to wake me.', true);

  } catch (err) {
    setStatus('⚠ Microphone denied — grant mic permission and reopen');
    appendHistory('system', 'Mic access denied. Click the lock icon in your browser address bar and allow microphone.');
  }
}

// ═══════════════════════════════════════════════════════════════
// SPEECH RECOGNITION
// ═══════════════════════════════════════════════════════════════
function startContinuousRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { setStatus('⚠ Use Chrome/Edge for voice'); return; }

  if (recognition) { try { recognition.stop(); } catch {} }
  recognition                = new SR();
  recognition.continuous     = true;
  recognition.interimResults = true;
  recognition.lang           = 'en-US';
  recognition.maxAlternatives = 1;

  recognition.onresult = event => {
    if (isSpeaking) return;

    let interim = '';
    let finalChunk = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalChunk += t;
      else                           interim     += t;
    }

    const display = finalChunk || interim;
    if (display) showInterim(display);

    if (!isAwake) {
      const combined = (finalChunk + interim).toLowerCase();
      const woke     = WAKE_WORDS.some(w => combined.includes(w));
      if (woke) {
        let cmd = combined;
        WAKE_WORDS.forEach(w => { cmd = cmd.replace(new RegExp(w, 'g'), ''); });
        cmd = cmd.trim();
        onWakeDetected('voice');
        if (cmd.length > 3) {
          speechBuffer = cmd;
          scheduleAutoSubmit();
        }
      }
      return;
    }

    if (finalChunk) {
      speechBuffer += ' ' + finalChunk;
      speechBuffer  = speechBuffer.trim();
      scheduleAutoSubmit();
    }
  };

  recognition.onerror = e => {
    if (['no-speech','aborted','network'].includes(e.error)) return;
    console.warn('SR error:', e.error);
  };

  recognition.onend = () => {
    if (isListening) {
      try { recognition.start(); } catch {}
    }
  };

  try { recognition.start(); isListening = true; }
  catch {}
}

function scheduleAutoSubmit() {
  clearTimeout(silenceTimer);
  silenceTimer = setTimeout(() => {
    if (speechBuffer.length > 1) {
      const cmd    = speechBuffer;
      speechBuffer = '';
      clearInterim();
      processVoiceCommand(cmd);
    }
  }, SILENCE_AFTER_SPEECH_MS);
}

// ═══════════════════════════════════════════════════════════════
// WAKE / SLEEP
// ═══════════════════════════════════════════════════════════════
function onWakeDetected(method) {
  if (isAwake) { resetSleepTimer(); return; }
  isAwake      = true;
  speechBuffer = '';
  setAwakeUI(true);

  if (method === 'clap') {
    speak('Yes?', true);
    setStatus('🟢 Listening — speak your command');
  } else {
    speak('Go ahead.', true);
    setStatus('🟢 Listening…');
  }
  resetSleepTimer();
}

function goToSleep() {
  isAwake      = false;
  speechBuffer = '';
  clearTimeout(sleepTimer);
  setAwakeUI(false);
  setStatus(`💤 Clap or say "${WAKE_WORDS.slice(0,3).join(' / ')}" to wake`);
}

function resetSleepTimer() {
  clearTimeout(sleepTimer);
  sleepTimer = setTimeout(goToSleep, STAY_AWAKE_MS);
}

// ═══════════════════════════════════════════════════════════════
// COMMAND PARSING + GLOBE CONTROL
// ═══════════════════════════════════════════════════════════════
const LAYER_MAP = {
  flights:      ['flights','planes','aircraft','aviation','air traffic','flying'],
  military:     ['military','military flights','military aircraft','military planes'],
  ships:        ['ships','vessels','maritime','boats','shipping','ais','navy'],
  satellites:   ['satellites','sats','orbital','space objects'],
  earthquakes:  ['earthquakes','quakes','seismic','tremors','earthquake'],
  fires:        ['fires','wildfires','wildfire','fire','burning'],
  conflicts:    ['conflicts','conflict zones','wars','war zones','war','combat'],
  weather:      ['weather','radar','rain','precipitation','storm','clouds'],
  wind:         ['wind','wind flow','air flow','wind layer'],
  airquality:   ['air quality','pollution','aqi','air pollution'],
  cctv:         ['cameras','cctv','surveillance','webcams','camera network','live cameras'],
  cables:       ['cables','submarine cables','internet cables','undersea'],
  nuclear:      ['nuclear','nuclear plants','reactors','nuclear power'],
  airports:     ['airports','airport layer'],
  powerplants:  ['power plants','power stations','energy','electricity'],
  gpsjam:       ['gps jamming','gps interference','jamming','gps'],
  disasters:    ['disasters','gdacs','disaster alerts'],
  spaceweather: ['space weather','solar storm','aurora','solar wind'],
  crypto:       ['crypto','bitcoin','cryptocurrency','whale transactions'],
  'ocean-buoys':['buoys','ocean buoys','wave data','ocean sensors','ocean'],
  hurricanes:   ['hurricanes','tropical storms','cyclones','typhoons','hurricane'],
  'space-live': ['iss','space station','launches','rockets','space launches'],
  cities:       ['cities','city markers','population','megacities'],
};

const LOCATIONS = {
  'new york': {lat:40.71,lon:-74.01,alt:200000},
  'nyc':      {lat:40.71,lon:-74.01,alt:200000},
  'london':   {lat:51.50,lon:-0.12, alt:200000},
  'paris':    {lat:48.85,lon:2.35,  alt:200000},
  'tokyo':    {lat:35.68,lon:139.69,alt:250000},
  'beijing':  {lat:39.91,lon:116.39,alt:350000},
  'moscow':   {lat:55.75,lon:37.62, alt:300000},
  'dubai':    {lat:25.20,lon:55.27, alt:180000},
  'singapore':{lat:1.35, lon:103.82,alt:120000},
  'hong kong':{lat:22.32,lon:114.17,alt:120000},
  'sydney':   {lat:-33.87,lon:151.21,alt:250000},
  'mumbai':   {lat:19.08,lon:72.88, alt:200000},
  'istanbul': {lat:41.01,lon:28.96, alt:250000},
  'cairo':    {lat:30.04,lon:31.24, alt:250000},
  'seoul':    {lat:37.57,lon:126.98,alt:200000},
  'berlin':   {lat:52.52,lon:13.40, alt:200000},
  'madrid':   {lat:40.42,lon:-3.70, alt:200000},
  'rome':     {lat:41.89,lon:12.49, alt:200000},
  'chicago':  {lat:41.88,lon:-87.63,alt:200000},
  'los angeles':{lat:34.05,lon:-118.24,alt:250000},
  'miami':    {lat:25.78,lon:-80.19,alt:180000},
  'bangkok':  {lat:13.75,lon:100.52,alt:200000},
  'jakarta':  {lat:-6.21,lon:106.85,alt:250000},
  'karachi':  {lat:24.86,lon:67.01, alt:250000},
  'lahore':   {lat:31.55,lon:74.34, alt:200000},
  'delhi':    {lat:28.70,lon:77.10, alt:250000},
  'nairobi':  {lat:-1.29,lon:36.82, alt:200000},
  'lagos':    {lat:6.52, lon:3.37,  alt:200000},
  'riyadh':   {lat:24.71,lon:46.68, alt:250000},
  'tehran':   {lat:35.69,lon:51.39, alt:250000},
  'taiwan':   {lat:23.70,lon:120.96,alt:500000},
  'taiwan strait':{lat:24.00,lon:120.00,alt:800000},
  'ukraine':  {lat:49.00,lon:31.00, alt:1200000},
  'middle east':{lat:27.00,lon:43.00,alt:3500000},
  'persian gulf':{lat:26.00,lon:53.00,alt:1200000},
  'south china sea':{lat:14.00,lon:115.00,alt:2000000},
  'asia':     {lat:30.00,lon:100.00,alt:9000000},
  'europe':   {lat:50.00,lon:10.00, alt:6000000},
  'africa':   {lat:0.00, lon:20.00, alt:8000000},
  'north america':{lat:45.00,lon:-100.00,alt:9000000},
  'south america':{lat:-15.00,lon:-60.00,alt:8000000},
  'world':    {lat:20.00,lon:0.00,  alt:22000000},
  'earth':    {lat:20.00,lon:0.00,  alt:22000000},
};

function parseAndExecuteLocally(text) {
  const t = text.toLowerCase();
  const executed = [];

  const flyRe = /(?:fly|zoom|go|take me|navigate|show me|look at|focus)\s+(?:to|at|over)?\s*([a-z\s]+?)(?:\s+and|\s+show|\s+enable|$)/i;
  const flyM  = t.match(flyRe);
  if (flyM) {
    const place = flyM[1].trim();
    const loc   = LOCATIONS[place];
    if (loc) {
      viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(loc.lon, loc.lat, loc.alt), duration: 2 });
      executed.push(`Flying to ${place}`);
    }
  }
  if (!flyM) {
    for (const [place, loc] of Object.entries(LOCATIONS)) {
      if (t.includes(place)) {
        viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(loc.lon, loc.lat, loc.alt), duration: 2 });
        executed.push(`Zooming to ${place}`);
        break;
      }
    }
  }

  if (t.match(/\b(clear|nothing|all off|clean|blank|hide everything)\b/)) {
    document.querySelectorAll('.layer-item[data-layer]').forEach(el => {
      el.classList.remove('active');
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{ layer:el.dataset.layer, active:false } }));
    });
    executed.push('Cleared all layers');
  }

  if (t.match(/\b(everything|all on|show all|load all)\b/)) {
    document.querySelectorAll('.layer-item[data-layer]').forEach(el => {
      el.classList.add('active');
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{ layer:el.dataset.layer, active:true } }));
    });
    executed.push('All layers on');
  }

  const showRe = /(?:show|enable|turn on|activate|load|open)\s+(.+)/i;
  const hideRe = /(?:hide|disable|turn off|deactivate|remove)\s+(.+)/i;
  const showM  = t.match(showRe);
  const hideM  = t.match(hideRe);

  for (const [layer, aliases] of Object.entries(LAYER_MAP)) {
    if (showM && aliases.some(a => showM[1].includes(a))) {
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{ layer, active:true } }));
      document.querySelector(`.layer-item[data-layer="${layer}"]`)?.classList.add('active');
      executed.push(`Enabled ${layer}`);
    }
    if (hideM && aliases.some(a => hideM[1].includes(a))) {
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{ layer, active:false } }));
      document.querySelector(`.layer-item[data-layer="${layer}"]`)?.classList.remove('active');
      executed.push(`Disabled ${layer}`);
    }
  }

  const shaderMap = {
    'night vision':'Night Vision','nvg':'Night Vision',
    'thermal':'FLIR Thermal','flir':'FLIR Thermal',
    'ironbow':'Ironbow','noir':'Noir','crt':'CRT','snow':'Snow',
    'normal':'Normal','clear view':'Normal',
  };
  for (const [trigger, name] of Object.entries(shaderMap)) {
    if (t.includes(trigger)) {
      document.dispatchEvent(new CustomEvent('ares:shader-set', { detail:{ name } }));
      executed.push(`${name} mode`);
      break;
    }
  }

  if (t.includes('control room') || t.includes('camera grid') || t.includes('grid view')) {
    window.openControlRoom?.();
    executed.push('Opened control room');
  }

  if (t.includes('flight') || t.includes('travel') || t.includes('book')) {
    window.openTravelModal?.();
    executed.push('Opened travel agent');
  }

  if (t.includes('news')) {
    window.switchTab?.('news');
    executed.push('Opened news');
  }

  if (t.match(/\b(sleep|stop|quiet|mute|standby|go to sleep)\b/)) {
    goToSleep();
    speak('Standing by.', true);
    executed.push('Sleeping');
  }

  return executed;
}

// ═══════════════════════════════════════════════════════════════
// AI CALL
// ═══════════════════════════════════════════════════════════════
async function callGemini(userText) {
  const key = getGeminiKey();
  lastGeminiError = null;
  if (!key) { lastGeminiError = 'NO_KEY'; return null; }

  const entities = viewer.entities.values;
  const flights  = entities.filter(e => e.id?.startsWith?.('flight-')).length;
  const vessels  = entities.filter(e => e.id?.startsWith?.('vessel-')).length;
  const quakes   = entities.filter(e => e.id?.startsWith?.('quake-')).length;
  const conflicts= entities.filter(e => e.id?.startsWith?.('conflict-')).length;

  const cart   = viewer.camera.positionCartographic;
  const camLat = Cesium.Math.toDegrees(cart.latitude).toFixed(1);
  const camLon = Cesium.Math.toDegrees(cart.longitude).toFixed(1);
  const camAlt = (cart.height / 1000).toFixed(0);

  const activeLayers = Array.from(document.querySelectorAll('.layer-item.active[data-layer]'))
    .map(el => el.dataset.layer).join(', ') || 'none';

  const recentCmds   = sessionMemory.commands.slice(-5).join(' → ');
  const recentAlerts = sessionMemory.alerts.slice(-3).join(' | ');

  const sys = `You are ARES, elite global intelligence AI. You control a live 3D globe.
CURRENT GLOBE STATE: camera at ${camLat}°, ${camLon}°, altitude ${camAlt}km. Active layers: ${activeLayers}.
LIVE DATA: ${flights} flights, ${vessels} vessels, ${quakes} earthquakes, ${conflicts} conflicts.
SESSION HISTORY: commands: ${recentCmds || 'none'}. alerts: ${recentAlerts || 'none'}.
RESPONSE RULES: Max 2 sentences. Natural spoken English. No markdown. No bullet points. Be direct and expert.
GLOBE COMMANDS to include: [ZOOM:lat,lon,alt] [LAYER_ON:name] [LAYER_OFF:name] [ALL_OFF] [ALL_ON] [SHADER:name] [NEWS:topic]`;

  // Ask ui.js which models this key can use right now (falls back to the hardcoded list)
  let models = GEM_MODELS;
  try { models = (await window.getGeminiModels?.(key)) || GEM_MODELS; } catch {}

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${sys}\n\nUser said: "${userText}"` }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
          }),
        }
      );
      if (res.ok) {
        const d = await res.json();
        const t = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
        if (t) { lastGeminiError = null; return t; }
        lastGeminiError = `Gemini (${model}) returned an empty reply`;
        continue;
      }
      const err = await res.json().catch(() => ({}));
      const msg = err.error?.message || res.statusText;
      lastGeminiError = `Gemini ${res.status}: ${msg}`;
      console.warn(lastGeminiError);
      if (res.status === 401 || res.status === 403 || (res.status === 400 && /key/i.test(msg))) {
        lastGeminiError = 'BAD_KEY|' + lastGeminiError;
        break;
      }
    } catch (e) {
      lastGeminiError = `Network error: ${e.message}`;
      console.warn(lastGeminiError);
    }
  }
  return null;
}

function executeAICommands(aiText) {
  if (!aiText) return;
  const re = /\[([A-Z_]+):?([^\]]*)\]/g;
  let m;
  while ((m = re.exec(aiText)) !== null) {
    const cmd   = m[1];
    const param = m[2]?.trim();
    if (cmd === 'ZOOM') {
      const [lat, lon, alt] = param.split(',').map(Number);
      viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, alt||5e6), duration:2 });
    } else if (cmd === 'LAYER_ON') {
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{layer:param,active:true} }));
      document.querySelector(`.layer-item[data-layer="${param}"]`)?.classList.add('active');
    } else if (cmd === 'LAYER_OFF') {
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{layer:param,active:false} }));
      document.querySelector(`.layer-item[data-layer="${param}"]`)?.classList.remove('active');
    } else if (cmd === 'ALL_OFF') {
      document.querySelectorAll('.layer-item[data-layer]').forEach(el => {
        el.classList.remove('active');
        document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{layer:el.dataset.layer,active:false} }));
      });
    } else if (cmd === 'ALL_ON') {
      document.querySelectorAll('.layer-item[data-layer]').forEach(el => {
        el.classList.add('active');
        document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail:{layer:el.dataset.layer,active:true} }));
      });
    } else if (cmd === 'SHADER') {
      document.dispatchEvent(new CustomEvent('ares:shader-set', { detail:{name:param} }));
    } else if (cmd === 'NEWS' && window.switchTab) {
      window.switchTab('news');
      const inp = document.getElementById('news-input');
      if (inp) { inp.value = param; document.getElementById('news-search-btn')?.click(); }
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// MAIN COMMAND PROCESSOR
// ═══════════════════════════════════════════════════════════════
async function processVoiceCommand(text) {
  if (!text?.trim()) return;
  const clean = text.trim();

  sessionMemory.commands.push(clean);
  appendHistory('user', clean);
  setStatus(`⚡ Processing…`);
  showThinking(true);

  // 1 — local commands instantly
  const localDone = parseAndExecuteLocally(clean);

  // 2 — Gemini
  const aiTextRaw = await callGemini(clean);

  showThinking(false);
  clearInterim();

  // 3 — AI commands
  if (aiTextRaw) executeAICommands(aiTextRaw);

  // 4 — spoken response
  let spoken = '';
  if (aiTextRaw) {
    spoken = aiTextRaw.replace(/\[[A-Z_]+:[^\]]*\]/g, '').replace(/\[[A-Z_]+\]/g, '').trim();
  } else if (lastGeminiError === 'NO_KEY') {
    showKeyPanel();
    spoken = localDone.length ? localDone.join('. ') + '.' : 'I need a Gemini key for AI responses.';
  } else if (lastGeminiError) {
    const bad = lastGeminiError.startsWith('BAD_KEY|');
    const shown = lastGeminiError.replace('BAD_KEY|', '');
    appendHistory('system', shown);
    if (bad) showKeyPanel('Key rejected: ' + shown);
    spoken = localDone.length
      ? localDone.join('. ') + '.'
      : (bad ? 'Gemini rejected the key. Please check it.' : 'The AI request failed. See the message on screen.');
  } else if (localDone.length) {
    spoken = localDone.join('. ') + '.';
  }

  if (spoken) {
    sessionMemory.reports.push({ time: new Date().toLocaleTimeString(), text: spoken });
    appendHistory('ares', spoken);
    speak(spoken, true);
  }

  resetSleepTimer();
  setStatus('🟢 Listening…');
}

// ═══════════════════════════════════════════════════════════════
// BAR UI
// ═══════════════════════════════════════════════════════════════
function injectStyles() {
  if (document.getElementById('ares-voice-styles')) return;
  const s = document.createElement('style');
  s.id    = 'ares-voice-styles';
  s.textContent = `
    #ares-voice-bar {
      position: fixed; bottom: 42px; left: 50%;
      transform: translateX(-50%) translateY(120%);
      width: min(580px, calc(100vw - 20px));
      z-index: 500; border-radius: 20px; overflow: hidden;
      background: rgba(4,4,10,0.97);
      border: 1px solid #1e1e2e;
      backdrop-filter: blur(32px) saturate(180%);
      box-shadow: 0 32px 100px rgba(0,0,0,0.96), 0 0 0 1px rgba(255,255,255,0.04);
      font-family: 'Inter', -apple-system, sans-serif;
      transition: transform 0.45s cubic-bezier(0.16,1,0.3,1),
                  opacity   0.35s ease,
                  border-color 0.3s;
      opacity: 0; pointer-events: none;
    }
    #ares-voice-bar.open {
      transform: translateX(-50%) translateY(0);
      opacity: 1; pointer-events: all;
    }
    #ares-voice-bar.awake {
      border-color: rgba(79,172,222,0.6);
      box-shadow: 0 32px 100px rgba(0,0,0,0.96),
                  0 0 40px rgba(79,172,222,0.18);
    }
    #avb-header {
      display: flex; align-items: center; gap: 10px;
      padding: 12px 16px 10px;
      border-bottom: 1px solid #1e1e2e;
    }
    #avb-logo {
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px; font-weight: 600;
      color: #4facde; letter-spacing: 2px;
    }
    #avb-status {
      flex: 1; font-size: 10px; color: #60607a;
      font-family: 'JetBrains Mono', monospace;
    }
    #avb-close {
      background: none; border: none; color: #40405a;
      cursor: pointer; font-size: 18px; line-height: 1;
      transition: color 0.15s;
    }
    #avb-close:hover { color: #ef4444; }
    #avb-wave {
      display: flex; align-items: center; gap: 2.5px;
      height: 20px; padding: 0 2px;
    }
    .avb-wb {
      width: 3px; border-radius: 2px;
      background: #4facde; height: 4px;
      transition: height 0.08s ease;
    }
    #ares-voice-bar.awake  .avb-wb { animation: avbWave 0.7s ease-in-out infinite; }
    #ares-voice-bar.speaking .avb-wb { animation: avbWave 0.4s ease-in-out infinite; background: #d4924a; }
    .avb-wb:nth-child(1){animation-delay:0.00s}
    .avb-wb:nth-child(2){animation-delay:0.08s}
    .avb-wb:nth-child(3){animation-delay:0.16s}
    .avb-wb:nth-child(4){animation-delay:0.24s}
    .avb-wb:nth-child(5){animation-delay:0.32s}
    .avb-wb:nth-child(6){animation-delay:0.40s}
    .avb-wb:nth-child(7){animation-delay:0.48s}
    @keyframes avbWave {
      0%,100% { height: 3px; }
      50%      { height: 18px; }
    }
    #avb-interim {
      min-height: 22px; padding: 4px 16px;
      font-size: 11px; color: #4facde;
      font-family: 'JetBrains Mono', monospace;
      font-style: italic; letter-spacing: 0.3px;
    }
    #avb-history {
      max-height: 210px; overflow-y: auto;
      padding: 6px 14px 4px;
      display: flex; flex-direction: column; gap: 5px;
      scrollbar-width: thin; scrollbar-color: #1e1e2e transparent;
    }
    .avb-msg {
      font-size: 11px; padding: 7px 11px; border-radius: 8px;
      max-width: 93%; word-break: break-word; line-height: 1.5;
    }
    .avb-msg.u {
      background: rgba(79,172,222,0.1);
      border: 1px solid rgba(79,172,222,0.2);
      align-self: flex-end; color: #c8c8e0;
    }
    .avb-msg.a {
      background: rgba(255,255,255,0.04);
      border: 1px solid #1e1e2e;
      align-self: flex-start; color: #b8b8d0;
    }
    .avb-msg.sys {
      color: #60607a; font-size: 10px; align-self: center;
      background: none; border: none; padding: 2px;
    }
    #avb-thinking {
      display: none; align-self: flex-start;
      padding: 8px 12px; gap: 4px;
    }
    #avb-thinking.show { display: flex; }
    #avb-thinking span {
      width: 6px; height: 6px; border-radius: 50%;
      background: #40405a; animation: avbDots 1.2s infinite;
    }
    #avb-thinking span:nth-child(2){animation-delay:0.2s}
    #avb-thinking span:nth-child(3){animation-delay:0.4s}
    @keyframes avbDots { 0%,60%,100%{opacity:.25} 30%{opacity:1} }
    #avb-input-row {
      display: flex; align-items: center; gap: 8px;
      padding: 8px 12px 10px; border-top: 1px solid #1e1e2e;
    }
    #avb-text {
      flex: 1; background: rgba(255,255,255,0.04);
      border: 1px solid #1e1e2e; border-radius: 10px;
      padding: 8px 12px; color: #d0d0e8; font-size: 12px;
      font-family: 'Inter', sans-serif; transition: border-color 0.15s;
    }
    #avb-text:focus { outline: none; border-color: #4facde; }
    #avb-text::placeholder { color: #40405a; }
    #avb-send {
      background: #4facde; border: none; border-radius: 10px;
      padding: 8px 14px; color: #060610; font-weight: 700;
      font-size: 11px; cursor: pointer; flex-shrink: 0;
      font-family: 'JetBrains Mono', monospace; transition: opacity 0.15s;
    }
    #avb-send:hover { opacity: 0.85; }
    #avb-mic-pill {
      width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0;
      background: #0c0c18; border: 1px solid #1e1e2e;
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; font-size: 15px; transition: all 0.2s;
    }
    #avb-mic-pill.on {
      background: #4facde; border-color: #4facde;
      box-shadow: 0 0 14px rgba(79,172,222,0.5);
    }
    #avb-chips {
      display: flex; flex-wrap: wrap; gap: 4px;
      padding: 8px 14px 2px;
    }
    .avb-chip {
      background: rgba(255,255,255,0.04);
      border: 1px solid #1e1e2e; color: #60607a;
      border-radius: 20px; padding: 4px 10px; font-size: 9px;
      cursor: pointer; transition: all 0.12s; white-space: nowrap;
      font-family: 'JetBrains Mono', monospace;
    }
    .avb-chip:hover { border-color: #4facde; color: #4facde; background: rgba(79,172,222,0.08); }
    #avb-key-panel {
      margin: 8px 14px; padding: 10px 12px;
      background: rgba(212,146,74,0.07);
      border: 1px solid rgba(212,146,74,0.25);
      border-radius: 8px;
    }
    #avb-key-panel .kp-label {
      font-size: 9px; color: #d4924a; text-transform: uppercase;
      letter-spacing: 1px; margin-bottom: 6px;
      font-family: 'JetBrains Mono', monospace;
    }
    #avb-key-panel .kp-row { display: flex; gap: 6px; }
    #avb-key-input {
      flex: 1; background: rgba(0,0,0,0.3); border: 1px solid #2e2e3e;
      border-radius: 6px; padding: 6px 10px; color: #d0d0e8; font-size: 11px;
      font-family: 'JetBrains Mono', monospace;
    }
    #avb-key-input:focus { outline: none; border-color: #d4924a; }
    #avb-key-save {
      background: #d4924a; border: none; border-radius: 6px;
      padding: 6px 12px; color: #060610; font-weight: 700;
      font-size: 10px; cursor: pointer;
      font-family: 'JetBrains Mono', monospace;
    }
    #avb-key-save:hover { opacity: 0.85; }
    #avb-key-hint {
      font-size: 9px; color: #60607a; margin-top: 5px;
      font-family: 'JetBrains Mono', monospace;
    }
    #avb-key-hint a { color: #d4924a; text-decoration: none; }
    #voice-toggle-btn.on {
      color: #4facde; border-color: #4facde;
      background: rgba(79,172,222,0.1);
    }
  `;
  document.head.appendChild(s);
}

function showKeyPanel(errorMsg) {
  const slot = document.getElementById('avb-key-slot');
  if (!slot) return;
  slot.innerHTML = `
    <div id="avb-key-panel">
      <div class="kp-label">⚙ Gemini API Key</div>
      <div id="avb-key-err" style="color:#ef4444;font-size:10px;margin-bottom:6px;font-family:monospace"></div>
      <div class="kp-row">
        <input type="password" id="avb-key-input" placeholder="Paste your Gemini key…" />
        <button id="avb-key-save">Save</button>
      </div>
      <div id="avb-key-hint">Get a key at <a href="https://aistudio.google.com/apikey" target="_blank">aistudio.google.com/apikey</a></div>
    </div>`;
  if (errorMsg) document.getElementById('avb-key-err').textContent = errorMsg;
  document.getElementById('avb-key-save').onclick = () => {
    const k = window.setGeminiKey ? window.setGeminiKey(document.getElementById('avb-key-input').value)
                                  : setGeminiKey(document.getElementById('avb-key-input').value);
    if (!k) return;
    slot.innerHTML = '<div id="avb-key-panel"><div class="kp-label" style="color:#4ade80">✓ Key saved</div></div>';
    setTimeout(() => { slot.innerHTML = ''; }, 2000);
    speak('Key saved.', true);
  };
}

function buildBar() {
  if (document.getElementById('ares-voice-bar')) return;
  injectStyles();

  const bar    = document.createElement('div');
  bar.id       = 'ares-voice-bar';

  bar.innerHTML = `
    <div id="avb-header">
      <div id="avb-wave">
        ${Array.from({length:7}, () => '<div class="avb-wb"></div>').join('')}
      </div>
      <div id="avb-logo">◆ ARES</div>
      <div id="avb-status">Starting microphone…</div>
      <button id="avb-close" title="Close (V)">✕</button>
    </div>

    <div id="avb-key-slot"></div>

    <div id="avb-chips">
      <div class="avb-chip" data-q="Fly me to Tokyo and show active flights">✈ Tokyo + Flights</div>
      <div class="avb-chip" data-q="Show military flights near Taiwan Strait">🛡 Taiwan Strait</div>
      <div class="avb-chip" data-q="World situation report">🌍 Threat Report</div>
      <div class="avb-chip" data-q="Show all conflict zones and earthquakes">⚔ Conflicts</div>
      <div class="avb-chip" data-q="Night vision mode">🌙 Night Vision</div>
      <div class="avb-chip" data-q="Open the control room">🖥 Control Room</div>
      <div class="avb-chip" data-q="Show submarine cables and nuclear plants">🔌 Infrastructure</div>
      <div class="avb-chip" data-q="Clear all layers">✕ Clear All</div>
      <div class="avb-chip" id="avb-change-key">🔑 Change key</div>
    </div>

    <div id="avb-interim"></div>

    <div id="avb-history">
      <div id="avb-thinking"><span></span><span></span><span></span></div>
    </div>

    <div id="avb-input-row">
      <div id="avb-mic-pill" title="Toggle mic">🎤</div>
      <input type="text" id="avb-text" placeholder="Type or speak — clap or say Hello / Ares to wake" />
      <button id="avb-send">↑</button>
    </div>
  `;

  document.body.appendChild(bar);

  document.getElementById('avb-close').onclick = toggleBar;

  const sendCmd = () => {
    const inp = document.getElementById('avb-text');
    if (inp.value.trim()) { processVoiceCommand(inp.value.trim()); inp.value = ''; }
  };
  document.getElementById('avb-send').onclick = sendCmd;
  document.getElementById('avb-text').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendCmd(); }
  });

  document.getElementById('avb-mic-pill').onclick = () => {
    isListening = !isListening;
    if (isListening) {
      startContinuousRecognition();
      document.getElementById('avb-mic-pill').classList.add('on');
      document.getElementById('avb-mic-pill').textContent = '🔴';
    } else {
      recognition?.stop();
      document.getElementById('avb-mic-pill').classList.remove('on');
      document.getElementById('avb-mic-pill').textContent = '🎤';
    }
  };

  bar.querySelectorAll('.avb-chip[data-q]').forEach(chip => {
    chip.onclick = () => processVoiceCommand(chip.dataset.q);
  });

  document.getElementById('avb-change-key').onclick = () => showKeyPanel();

  if (!getGeminiKey()) showKeyPanel();
}

// ── UI helpers ────────────────────────────────────────────────────────────────
function setStatus(text) {
  const el = document.getElementById('avb-status');
  if (el) el.textContent = text;
}

function setWave(speaking) {
  const bar = document.getElementById('ares-voice-bar');
  if (!bar) return;
  if (speaking) { bar.classList.add('speaking'); }
  else          { bar.classList.remove('speaking'); }
}

function setAwakeUI(awake) {
  const bar  = document.getElementById('ares-voice-bar');
  const pill = document.getElementById('avb-mic-pill');
  if (bar) bar.classList.toggle('awake', awake);
  if (awake) {
    setStatus('🟢 Listening — speak your command');
    if (pill) { pill.classList.add('on'); pill.textContent = '🔴'; }
  } else {
    setStatus(`💤 Clap or say "Hello / Ares / Globe" to wake`);
    if (pill) { pill.classList.remove('on'); pill.textContent = '🎤'; }
  }
}

function showInterim(text) {
  const el = document.getElementById('avb-interim');
  if (el) el.textContent = `🎤 "${text}"`;
}

function clearInterim() {
  const el = document.getElementById('avb-interim');
  if (el) el.textContent = '';
}

function appendHistory(role, text) {
  const h = document.getElementById('avb-history');
  if (!h) return;

  const thinking = document.getElementById('avb-thinking');
  if (thinking) h.removeChild(thinking);

  const d = document.createElement('div');
  d.className = `avb-msg ${role === 'user' ? 'u' : role === 'ares' ? 'a' : 'sys'}`;
  d.textContent = role === 'user' ? `You: ${text}` : role === 'ares' ? `ARES: ${text}` : text;
  h.appendChild(d);

  if (thinking) h.appendChild(thinking);

  const msgs = h.querySelectorAll('.avb-msg:not(#avb-thinking)');
  if (msgs.length > 30) msgs[0].remove();

  h.scrollTop = h.scrollHeight;
}

function showThinking(show) {
  const el = document.getElementById('avb-thinking');
  if (el) el.classList.toggle('show', show);
  const h = document.getElementById('avb-history');
  if (h) h.scrollTop = h.scrollHeight;
}

// ═══════════════════════════════════════════════════════════════
// TOGGLE BAR
// ═══════════════════════════════════════════════════════════════
export function toggleBar() {
  barOpen = !barOpen;
  buildBar();
  const bar = document.getElementById('ares-voice-bar');
  if (bar) bar.classList.toggle('open', barOpen);

  const btn = document.getElementById('voice-toggle-btn');
  if (btn) btn.classList.toggle('on', barOpen);

  if (barOpen) {
    setTimeout(requestMicAndStart, 400);
  }
}

// ═══════════════════════════════════════════════════════════════
// TOP BAR BUTTON
// ═══════════════════════════════════════════════════════════════
function injectButton() {
  const actions = document.querySelector('.top-actions');
  if (!actions || document.getElementById('voice-toggle-btn')) return;
  const btn       = document.createElement('button');
  btn.id          = 'voice-toggle-btn';
  btn.className   = 'top-btn';
  btn.textContent = '🎤 Voice';
  btn.title       = 'Voice AI — press V';
  btn.onclick     = toggleBar;
  actions.insertBefore(btn, actions.firstChild);
}

document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'v' || e.key === 'V') toggleBar();
});

document.addEventListener('ares:entity-selected', async e => {
  if (!barOpen) return;
  const { type, description } = e.detail;
  const text = `Tell me about this ${type || 'entity'}: ${description}`;
  await processVoiceCommand(text);
});

document.addEventListener('ares:emergency', e => {
  const f    = e.detail;
  const msg  = `Emergency squawk ${f.squawk} — ${f.flight?.trim() || f.hex}`;
  sessionMemory.alerts.push(msg);
  if (isAwake && !isSpeaking) speak(`Alert: ${msg}.`);
});

// Init
injectStyles();
injectButton();
