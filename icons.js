import { viewer } from './globe.js';

// ══════════════════════════════════════════════
// LUCIDE ICON MAP — every sidebar layer
// ══════════════════════════════════════════════
export const LAYER_ICONS = {
  flights:      { lucide: 'plane',           color: '#4facde', label: 'Live Flights' },
  military:     { lucide: 'shield',          color: '#ffb454', label: 'Military' },
  ships:        { lucide: 'anchor',          color: '#2dd4bf', label: 'Vessels' },
  satellites:   { lucide: 'satellite',       color: '#a78bfa', label: 'Satellites' },
  earthquakes:  { lucide: 'activity',        color: '#fb923c', label: 'Earthquakes' },
  fires:        { lucide: 'flame',           color: '#ff3b3b', label: 'Active Fires' },
  conflicts:    { lucide: 'swords',          color: '#ef4444', label: 'Conflicts' },
  weather:      { lucide: 'cloud-rain',      color: '#60a5fa', label: 'Weather Radar' },
  wind:         { lucide: 'wind',            color: '#86efac', label: 'Wind Flow' },
  airquality:   { lucide: 'lungs',           color: '#c4b5fd', label: 'Air Quality' },
  cctv:         { lucide: 'camera',          color: '#facc15', label: 'CCTV Network' },
  cables:       { lucide: 'cable',           color: '#34d399', label: 'Submarine Cables' },
  nuclear:      { lucide: 'zap',             color: '#fde047', label: 'Nuclear Plants' },
  airports:     { lucide: 'plane-landing',   color: '#a78bfa', label: 'Airports' },
  powerplants:  { lucide: 'plug',            color: '#fdba74', label: 'Power Plants' },
  gpsjam:       { lucide: 'radio',           color: '#fb7185', label: 'GPS Jamming' },
  disasters:    { lucide: 'triangle-alert',  color: '#ff3b3b', label: 'GDACS Disasters' },
  spaceweather: { lucide: 'sparkles',        color: '#818cf8', label: 'Space Weather' },
  crypto:       { lucide: 'bitcoin',         color: '#f7931a', label: 'Crypto Intel' },
  'ocean-buoys':{ lucide: 'waves',           color: '#38bdf8', label: 'Ocean Buoys' },
  hurricanes:   { lucide: 'tornado',         color: '#f472b6', label: 'Tropical Storms' },
  'space-live': { lucide: 'orbit',           color: '#ffd700', label: 'ISS + Launches' },
  cities:       { lucide: 'building-2',      color: '#facc15', label: 'World Cities' },
};

// ══════════════════════════════════════════════
// BUILD LUCIDE SVG STRING
// ══════════════════════════════════════════════
function getLucideIcon(name, color = 'currentColor', size = 14) {
  // Create a temp element to render Lucide icon
  const el = document.createElement('i');
  el.setAttribute('data-lucide', name);
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  document.body.appendChild(el);
  if (window.lucide) window.lucide.createIcons({ elements: [el] });
  const svg = el.querySelector('svg');
  if (svg) {
    svg.setAttribute('stroke', color);
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    const str = svg.outerHTML;
    document.body.removeChild(el);
    return str;
  }
  document.body.removeChild(el);
  return '';
}

// ══════════════════════════════════════════════
// INJECT ICONS INTO SIDEBAR
// ══════════════════════════════════════════════
export function injectSidebarIcons() {
  document.querySelectorAll('.layer-item[data-layer]').forEach(item => {
    const layer = item.dataset.layer;
    const config = LAYER_ICONS[layer];
    if (!config) return;

    // Replace li-icon content with Lucide icon
    const iconEl = item.querySelector('.li-icon');
    if (iconEl) {
      iconEl.innerHTML = '';
      const svgWrap = document.createElement('span');
      svgWrap.style.cssText = `display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;`;
      const i = document.createElement('i');
      i.setAttribute('data-lucide', config.lucide);
      svgWrap.appendChild(i);
      iconEl.appendChild(svgWrap);
    }

    // Colorize the active dot with layer color
    item.style.setProperty('--layer-color', config.color);
    const toggle = item.querySelector('.li-toggle');
    if (toggle) {
      item.addEventListener('click', () => {
        if (item.classList.contains('active')) {
          toggle.style.background = config.color;
          toggle.querySelector('::after') && (toggle.style.boxShadow = `0 0 8px ${config.color}`);
        }
      });
    }
  });

  // Re-run Lucide to render all new icons
  if (window.lucide) window.lucide.createIcons();
}

// ══════════════════════════════════════════════
// GLOBE ENTITY MARKERS
// Custom billboard images rendered as canvas SVG
// ══════════════════════════════════════════════

// Airplane icon for flights
function buildFlightIcon(color = '#4facde', heading = 0, isEmergency = false) {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const ctx = c.getContext('2d');

  ctx.save();
  ctx.translate(16, 16);
  ctx.rotate((heading * Math.PI) / 180);

  if (isEmergency) {
    ctx.shadowColor = '#ff3b3b';
    ctx.shadowBlur = 10;
  }

  // Airplane body
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 2);
  ctx.lineTo(-8, 4);
  ctx.lineTo(-3, 3);
  ctx.lineTo(-2, 8);
  ctx.lineTo(-4, 9);
  ctx.lineTo(-4, 10);
  ctx.lineTo(0, 9);
  ctx.lineTo(4, 10);
  ctx.lineTo(4, 9);
  ctx.lineTo(2, 8);
  ctx.lineTo(3, 3);
  ctx.lineTo(8, 4);
  ctx.lineTo(8, 2);
  ctx.lineTo(3, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  return c.toDataURL();
}

// Ship icon
function buildShipIcon(color = '#2dd4bf', isDark = false) {
  const c = document.createElement('canvas');
  c.width = 28; c.height = 28;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.translate(14, 14);

  if (isDark) { ctx.shadowColor = '#ff3b3b'; ctx.shadowBlur = 8; }

  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1;

  // Hull
  ctx.beginPath();
  ctx.moveTo(-8, 2);
  ctx.lineTo(8, 2);
  ctx.lineTo(6, 8);
  ctx.lineTo(-6, 8);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // Superstructure
  ctx.beginPath();
  ctx.rect(-4, -4, 8, 6);
  ctx.fill(); ctx.stroke();

  // Mast
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(0, -9);
  ctx.stroke();

  ctx.restore();
  return c.toDataURL();
}

// Satellite icon
function buildSatelliteIcon(color = '#a78bfa', isISS = false) {
  const c = document.createElement('canvas');
  c.width = 28; c.height = 28;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.translate(14, 14);

  if (isISS) { ctx.shadowColor = '#ffd700'; ctx.shadowBlur = 12; color = '#ffd700'; }

  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1;

  // Body
  ctx.fillRect(-3, -3, 6, 6);
  ctx.strokeRect(-3, -3, 6, 6);

  // Solar panels
  ctx.fillStyle = isISS ? '#3b82f6' : '#60a5fa';
  ctx.fillRect(-12, -2, 8, 4);
  ctx.strokeRect(-12, -2, 8, 4);
  ctx.fillRect(4, -2, 8, 4);
  ctx.strokeRect(4, -2, 8, 4);

  // Panel lines
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  for (let i = -10; i < -4; i += 2) {
    ctx.beginPath(); ctx.moveTo(i, -2); ctx.lineTo(i, 2); ctx.stroke();
  }
  for (let i = 6; i < 12; i += 2) {
    ctx.beginPath(); ctx.moveTo(i, -2); ctx.lineTo(i, 2); ctx.stroke();
  }

  ctx.restore();
  return c.toDataURL();
}

// Earthquake pulse icon
function buildQuakeIcon(magnitude = 3) {
  const size = Math.min(40, Math.max(20, magnitude * 5));
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const r = size / 2;
  ctx.translate(r, r);

  const color = magnitude < 3 ? '#4ade80' : magnitude < 5 ? '#facc15' : magnitude < 7 ? '#fb923c' : '#ff3b3b';

  // Outer ring
  ctx.beginPath();
  ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner dot
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, r / 3, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // M label
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${r * 0.5}px JetBrains Mono`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`M${magnitude.toFixed(0)}`, 0, 0);

  return c.toDataURL();
}

// Fire icon
function buildFireIcon(intensity = 1) {
  const c = document.createElement('canvas');
  c.width = 24; c.height = 24;
  const ctx = c.getContext('2d');
  ctx.translate(12, 12);

  const grad = ctx.createRadialGradient(0, 2, 0, 0, 2, 10);
  grad.addColorStop(0, 'rgba(255,255,200,0.9)');
  grad.addColorStop(0.4, 'rgba(255,100,0,0.8)');
  grad.addColorStop(1, 'rgba(255,0,0,0)');

  ctx.beginPath();
  ctx.ellipse(0, 2, 5, 8 * intensity, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  return c.toDataURL();
}

// Camera pin icon
function buildCameraIcon(color = '#facc15', status = 'unknown') {
  const c = document.createElement('canvas');
  c.width = 36; c.height = 36;
  const ctx = c.getContext('2d');

  const statusColor = { green: '#4ade80', yellow: '#facc15', red: '#ef4444', unknown: '#facc15' }[status];

  // Outer glow
  ctx.beginPath();
  ctx.arc(18, 18, 17, 0, Math.PI * 2);
  const glow = ctx.createRadialGradient(18, 18, 8, 18, 18, 17);
  glow.addColorStop(0, 'transparent');
  glow.addColorStop(1, color + '44');
  ctx.fillStyle = glow;
  ctx.fill();

  // Main circle
  ctx.beginPath();
  ctx.arc(18, 18, 11, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Camera body
  ctx.fillStyle = '#060608';
  ctx.fillRect(11, 14, 14, 9);
  ctx.beginPath();
  ctx.arc(18, 18, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(18, 18, 2, 0, Math.PI * 2);
  ctx.fillStyle = '#060608';
  ctx.fill();

  // Status dot
  ctx.beginPath();
  ctx.arc(27, 9, 5, 0, Math.PI * 2);
  ctx.fillStyle = statusColor;
  ctx.fill();
  ctx.strokeStyle = '#060608';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return c.toDataURL();
}

// Nuclear icon
function buildNuclearIcon() {
  const c = document.createElement('canvas');
  c.width = 28; c.height = 28;
  const ctx = c.getContext('2d');
  ctx.translate(14, 14);

  // Background
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fillStyle = '#1a1a00';
  ctx.fill();

  // Radiation symbol
  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 2;

  // Center circle
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffff00';
  ctx.fill();

  // Three blades
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.arc(0, 0, 9, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2) / 3);
    ctx.closePath();
    ctx.fillStyle = '#ffff00';
    ctx.fill();
    ctx.restore();
  }

  // Outer ring
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 1;
  ctx.stroke();

  return c.toDataURL();
}

// ══════════════════════════════════════════════
// PATCH EXISTING LAYERS — upgrade their markers
// ══════════════════════════════════════════════

// Intercept entity adds and upgrade flight markers
const _originalAdd = viewer.entities.add.bind(viewer.entities);
viewer.entities.add = function(entity) {
  // Upgrade flight entities with airplane icons
  if (entity.id?.startsWith('flight-') && entity.point) {
    const isMil = entity.description?.getValue?.()?.includes('MILITARY') || false;
    const isEmergency = entity.point?.color?.getValue?.()?.red > 0.9 &&
                        entity.point?.color?.getValue?.()?.blue < 0.1;
    const color = isMil ? '#ffb454' : isEmergency ? '#ff3b3b' : '#4facde';
    // Replace point with billboard
    entity.billboard = {
      image: buildFlightIcon(color, entity._heading || 0, isEmergency),
      width: 28,
      height: 28,
      scaleByDistance: new Cesium.NearFarScalar(1e3, 1.5, 5e6, 0.4),
      rotation: new Cesium.CallbackProperty(() => {
        return Cesium.Math.toRadians(entity._trackHeading || 0);
      }, false),
    };
    delete entity.point;
  }

  // Upgrade ship entities
  if (entity.id?.startsWith('vessel-') && entity.point) {
    const isDark = entity.description?.getValue?.()?.includes('AIS-SILENT') || false;
    entity.billboard = {
      image: buildShipIcon('#2dd4bf', isDark),
      width: 24,
      height: 24,
      scaleByDistance: new Cesium.NearFarScalar(1e3, 1.5, 5e6, 0.4),
    };
    delete entity.point;
  }

  // Upgrade satellite entities with proper icons
  if (entity.id?.startsWith('sat-') && entity.point) {
    const isISS = entity.id?.includes('25544') || entity.id?.includes('iss');
    entity.billboard = {
      image: buildSatelliteIcon('#a78bfa', isISS),
      width: isISS ? 30 : 18,
      height: isISS ? 30 : 18,
      scaleByDistance: new Cesium.NearFarScalar(1e4, 2.0, 1e7, 0.3),
    };
    delete entity.point;
  }

  return _originalAdd(entity);
};

// Export builder functions for use in other layers
export {
  buildFlightIcon, buildShipIcon, buildSatelliteIcon,
  buildQuakeIcon, buildFireIcon, buildCameraIcon, buildNuclearIcon,
  getLucideIcon,
};

// Initialize after DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(injectSidebarIcons, 500);
});

// Also export a CSS string for inline layer-color styling
export function injectIconStyles() {
  const style = document.createElement('style');
  style.textContent = `
    .layer-item .li-icon svg { transition: all 0.15s; }
    .layer-item:hover .li-icon svg { transform: scale(1.2); }
    .layer-item.active .li-icon svg { filter: drop-shadow(0 0 4px var(--layer-color, #4facde)); }
    .layer-item.active .li-toggle { background: var(--layer-color, #4facde) !important; }
    .layer-item.active .li-name { color: var(--layer-color, #4facde); }

    /* Glowing entity label tooltips */
    .cesium-infoBox { display: none !important; }

    /* Pulsing animation for critical entities */
    @keyframes pulse-entity {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.3); opacity: 0.7; }
    }
  `;
  document.head.appendChild(style);
}

injectIconStyles();