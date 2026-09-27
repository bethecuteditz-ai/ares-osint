// shaders.js
import { viewer } from './globe.js';

const OSM_TILE_URL='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const BLACK_MARBLE_LAYER='VIIRS_Black_Marble';
const BLACK_MARBLE_DATE='2016-01-01';
const SHADER_MODES=['Normal','CRT','Night Vision','FLIR Thermal','Ironbow','Noir','Snow'];
let currentModeIndex=0, activeStage=null, nightLightsActive=false, osmLayer=null;

const FRAGMENT_SHADERS={
  CRT:`uniform sampler2D colorTexture;varying vec2 v_textureCoordinates;uniform float u_time;void main(){vec2 uv=v_textureCoordinates;vec2 curved=uv*2.0-1.0;curved*=1.0+0.03*(curved.yx*curved.yx);curved=(curved+1.0)*0.5;if(curved.x<0.0||curved.x>1.0||curved.y<0.0||curved.y>1.0){gl_FragColor=vec4(0.0,0.0,0.0,1.0);return;}vec4 color=texture2D(colorTexture,curved);float scanline=sin(curved.y*800.0)*0.04;color.rgb-=scanline;float vignette=1.0-distance(curved,vec2(0.5))*0.6;color.rgb*=vignette;color.r*=1.05;gl_FragColor=color;}`,
  'Night Vision':`uniform sampler2D colorTexture;varying vec2 v_textureCoordinates;float rand(vec2 co){return fract(sin(dot(co.xy,vec2(12.9898,78.233)))*43758.5453);}void main(){vec4 color=texture2D(colorTexture,v_textureCoordinates);float lum=dot(color.rgb,vec3(0.299,0.587,0.114));float noise=(rand(v_textureCoordinates)-0.5)*0.08;float amplified=clamp(lum*2.5+noise,0.0,1.0);float vignette=1.0-distance(v_textureCoordinates,vec2(0.5))*0.9;gl_FragColor=vec4(0.05,amplified*vignette,0.05,1.0);}`,
  'FLIR Thermal':`uniform sampler2D colorTexture;varying vec2 v_textureCoordinates;vec3 thermalRamp(float t){vec3 c1=vec3(0.0,0.0,0.2);vec3 c2=vec3(0.6,0.0,0.6);vec3 c3=vec3(1.0,0.2,0.0);vec3 c4=vec3(1.0,0.9,0.0);vec3 c5=vec3(1.0,1.0,1.0);if(t<0.25)return mix(c1,c2,t/0.25);if(t<0.5)return mix(c2,c3,(t-0.25)/0.25);if(t<0.75)return mix(c3,c4,(t-0.5)/0.25);return mix(c4,c5,(t-0.75)/0.25);}void main(){vec4 color=texture2D(colorTexture,v_textureCoordinates);float lum=dot(color.rgb,vec3(0.299,0.587,0.114));gl_FragColor=vec4(thermalRamp(lum),1.0);}`,
  Ironbow:`uniform sampler2D colorTexture;varying vec2 v_textureCoordinates;vec3 ironbow(float t){vec3 black=vec3(0.0);vec3 purple=vec3(0.3,0.0,0.4);vec3 red=vec3(0.8,0.1,0.0);vec3 orange=vec3(1.0,0.5,0.0);vec3 yellow=vec3(1.0,1.0,0.3);vec3 white=vec3(1.0,1.0,0.9);if(t<0.2)return mix(black,purple,t/0.2);if(t<0.4)return mix(purple,red,(t-0.2)/0.2);if(t<0.6)return mix(red,orange,(t-0.4)/0.2);if(t<0.8)return mix(orange,yellow,(t-0.6)/0.2);return mix(yellow,white,(t-0.8)/0.2);}void main(){vec4 color=texture2D(colorTexture,v_textureCoordinates);float lum=dot(color.rgb,vec3(0.299,0.587,0.114));gl_FragColor=vec4(ironbow(lum),1.0);}`,
  Noir:`uniform sampler2D colorTexture;varying vec2 v_textureCoordinates;float rand(vec2 co){return fract(sin(dot(co.xy,vec2(12.9898,78.233)))*43758.5453);}void main(){vec4 color=texture2D(colorTexture,v_textureCoordinates);float lum=dot(color.rgb,vec3(0.299,0.587,0.114));lum=clamp((lum-0.5)*1.6+0.5,0.0,1.0);float grain=(rand(v_textureCoordinates)-0.5)*0.05;float vignette=1.0-distance(v_textureCoordinates,vec2(0.5))*0.7;gl_FragColor=vec4(vec3(clamp(lum*vignette+grain,0.0,1.0)),1.0);}`,
  Snow:`uniform sampler2D colorTexture;varying vec2 v_textureCoordinates;uniform float u_time;float rand(vec2 co){return fract(sin(dot(co.xy,vec2(12.9898,78.233)))*43758.5453);}void main(){vec4 color=texture2D(colorTexture,v_textureCoordinates);color.rgb=mix(color.rgb,vec3(0.85,0.9,1.0),0.15);color.rgb*=1.15;vec2 flakeUv=v_textureCoordinates*60.0+vec2(0.0,u_time*4.0);float flake=step(0.995,rand(floor(flakeUv)));color.rgb+=flake*0.6;gl_FragColor=clamp(color,0.0,1.0);}`,
};

function injectShaderBar() {
  const prevBtn = document.getElementById('shader-prev');
  const nextBtn = document.getElementById('shader-next');
  const nightBtn = document.getElementById('nightlights-btn');

  if (prevBtn) prevBtn.onclick = () => cycleShader(-1);
  if (nextBtn) nextBtn.onclick = () => cycleShader(1);
  if (nightBtn) nightBtn.onclick = toggleNightLights;

  const updateLabel = () => {
    const label = document.getElementById('shader-label');
    if (label) label.textContent = SHADER_MODES[currentModeIndex];
  };

  const origCycle = cycleShader;
  window.cycleShader = (dir) => {
    origCycle(dir);
    updateLabel();
  };

  updateLabel();
}

function safeRemoveStage() {
  if (activeStage) {
    try { viewer.scene.postProcessStages.remove(activeStage); } catch (e) { console.warn('Shader remove failed:', e); }
    activeStage = null;
  }
}

function applyShader(modeName) {
  safeRemoveStage();
  if (modeName === 'Normal') return;
  const fs = FRAGMENT_SHADERS[modeName];
  if (!fs) return;
  try {
    activeStage = viewer.scene.postProcessStages.add(new Cesium.PostProcessStage({
      fragmentShader: fs,
      uniforms: { u_time: () => performance.now() / 1000 },
    }));
  } catch (err) {
    console.error(`Shader "${modeName}" failed:`, err);
    alert(`The "${modeName}" shader failed to compile:\n\n${err.message || err}\n\nReverting to Normal. Please copy this message and send it back.`);
    activeStage = null;
    currentModeIndex = 0;
    const label = document.getElementById('shader-label');
    if (label) label.textContent = 'Normal';
  }
}

function cycleShader(direction) {
  currentModeIndex = (currentModeIndex + direction + SHADER_MODES.length) % SHADER_MODES.length;
  const modeName = SHADER_MODES[currentModeIndex];
  applyShader(modeName);
  const label = document.getElementById('shader-label');
  if (label) label.textContent = SHADER_MODES[currentModeIndex];
}

// Force everything back to Normal — used by the "Reset Render" recovery button
function resetShader() {
  safeRemoveStage();
  currentModeIndex = 0;
  const label = document.getElementById('shader-label');
  if (label) label.textContent = 'Normal';
}

document.addEventListener('keydown',(e)=>{ if ((e.key==='s'||e.key==='S')&&e.target.tagName!=='INPUT'&&e.target.tagName!=='TEXTAREA') cycleShader(1); });

injectShaderBar();
export { cycleShader, toggleNightLights, resetShader };

function toggleNightLights() {
  nightLightsActive=!nightLightsActive;
  const btn=document.getElementById('nightlights-btn');
  if (nightLightsActive) {
    if (osmLayer) viewer.imageryLayers.remove(osmLayer,false); else osmLayer=viewer.imageryLayers.get(0);
    viewer.imageryLayers.addImageryProvider(new Cesium.WebMapTileServiceImageryProvider({ url:`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${BLACK_MARBLE_LAYER}/default/${BLACK_MARBLE_DATE}/GoogleMapsCompatible_Level8/{TileMatrix}/{TileRow}/{TileCol}.jpg`, layer:BLACK_MARBLE_LAYER, style:'default', format:'image/jpeg', tileMatrixSetID:'GoogleMapsCompatible_Level8', maximumLevel:8, credit:'NASA GIBS — VIIRS Black Marble' }));
    if (btn) btn.textContent='🌙 Night Lights: ON';
  } else {
    const topLayer=viewer.imageryLayers.get(viewer.imageryLayers.length-1); viewer.imageryLayers.remove(topLayer,true);
    if (osmLayer&&!viewer.imageryLayers.contains(osmLayer)) viewer.imageryLayers.add(osmLayer,0);
    else if (!osmLayer) viewer.imageryLayers.addImageryProvider(new Cesium.UrlTemplateImageryProvider({url:OSM_TILE_URL,credit:'© OpenStreetMap contributors'}),0);
    if (btn) btn.textContent='🌙 Night Lights: OFF';
  }
}