import { KEY_DEFS, getKey, setKey } from './ares-config.js';

function injectStyles() {
  const style = document.createElement('style');
  style.textContent = `
    #settings-gear { position: fixed; top: 16px; right: 336px; z-index: 30; width: 32px; height: 32px; border-radius: 8px; background: rgba(18,18,26,0.9); border: 1px solid var(--ares-border); color: var(--ares-text-dim); display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 16px; }
    #settings-gear:hover { color: var(--ares-accent-blue); border-color: var(--ares-accent-blue); }
    #settings-overlay { position: fixed; inset: 0; background: rgba(5,5,10,0.75); backdrop-filter: blur(4px); z-index: 300; display: none; align-items: center; justify-content: center; }
    #settings-overlay.open { display: flex; }
    #settings-modal { width: 480px; max-height: 80vh; overflow-y: auto; background: rgba(18,18,26,0.98); border: 1px solid var(--ares-border); border-radius: 12px; padding: 24px; font-family: 'Inter', -apple-system, sans-serif; color: var(--ares-text); }
    #settings-modal h2 { font-family: 'JetBrains Mono', monospace; font-size: 15px; color: var(--ares-accent-blue); margin-bottom: 4px; }
    #settings-modal .sm-subtitle { font-size: 11px; color: var(--ares-text-dim); margin-bottom: 20px; }
    .sm-field { margin-bottom: 14px; }
    .sm-field label { display: block; font-size: 11px; color: var(--ares-text-dim); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px; }
    .sm-field .sm-help { font-size: 10px; color: var(--ares-text-dim); margin-top: 3px; }
    .sm-field input { width: 100%; background: rgba(255,255,255,0.05); border: 1px solid var(--ares-border); border-radius: 6px; padding: 8px 10px; color: var(--ares-text); font-size: 13px; font-family: 'JetBrains Mono', monospace; }
    .sm-field input:focus { outline: none; border-color: var(--ares-accent-blue); }
    .sm-field.saved input { border-color: #4ade80; }
    #settings-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--ares-border); }
    #settings-footer button { padding: 8px 16px; border-radius: 6px; font-size: 12px; cursor: pointer; font-weight: 600; }
    #settings-save { background: var(--ares-accent-blue); border: none; color: #0a0a0f; }
    #settings-close { background: none; border: 1px solid var(--ares-border); color: var(--ares-text-dim); }
  `;
  document.head.appendChild(style);
}

function buildModal() {
  const overlay = document.createElement('div');
  overlay.id = 'settings-overlay';
  overlay.innerHTML = `
    <div id="settings-modal">
      <h2>◆ API KEYS</h2>
      <div class="sm-subtitle">Stored locally in this browser only. Never sent anywhere else.</div>
      ${KEY_DEFS.map((def) => `
        <div class="sm-field" id="field-${def.id}">
          <label>${def.label}</label>
          <input type="text" id="input-${def.id}" placeholder="Paste key here" autocomplete="off" />
          <div class="sm-help">Get it free at ${def.help}</div>
        </div>
      `).join('')}
      <div id="settings-footer">
        <button id="settings-close">Close</button>
        <button id="settings-save">Save Keys</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  KEY_DEFS.forEach((def) => {
    const input = document.getElementById(`input-${def.id}`);
    input.value = getKey(def.id);
    if (getKey(def.id)) document.getElementById(`field-${def.id}`).classList.add('saved');
  });
  document.getElementById('settings-save').onclick = () => {
    KEY_DEFS.forEach((def) => {
      const input = document.getElementById(`input-${def.id}`);
      setKey(def.id, input.value.trim());
      document.getElementById(`field-${def.id}`).classList.toggle('saved', input.value.trim().length > 0);
    });
    document.dispatchEvent(new CustomEvent('ares:settings-updated'));
    setTimeout(() => overlay.classList.remove('open'), 400);
  };
  document.getElementById('settings-close').onclick = () => overlay.classList.remove('open');
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.classList.remove('open'); });
  return overlay;
}

function injectGearButton(overlay) {
  const gear = document.createElement('div');
  gear.id = 'settings-gear';
  gear.innerHTML = '⚙';
  gear.title = 'API Keys';
  document.body.appendChild(gear);
  gear.onclick = () => overlay.classList.add('open');
}

injectStyles();
const overlay = buildModal();
injectGearButton(overlay);