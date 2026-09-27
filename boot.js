// boot.js — the globe, UI shell, and shaders load instantly because none of the
// layer files below auto-start themselves anymore (see the four one-line removals
// in Phase 1). Instead, this file waits for the browser to be idle after first
// paint, then dispatches the exact same 'ares:layer-toggle' event each layer
// already listens for — staggered, so they don't all hit network/CPU in the same tick.
const DEFAULT_ON_LAYERS = ['flights', 'satellites', 'ships', 'earthquakes', 'fires', 'conflicts'];
const STAGGER_MS = 180;

function idle(fn) {
  if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 1500 });
  else setTimeout(fn, 300);
}

idle(() => {
  DEFAULT_ON_LAYERS.forEach((layer, i) => {
    setTimeout(() => {
      document.dispatchEvent(new CustomEvent('ares:layer-toggle', { detail: { layer, active: true } }));
    }, i * STAGGER_MS);
  });
});