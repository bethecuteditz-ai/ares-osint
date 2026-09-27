import { viewer } from './globe.js';

let whaleEntities = [];
let cryptoTimer = null;
let priceOverlay = null;

// ══════════════════════════════════════════════
// BITCOIN WHALE TRANSACTIONS — Blockchain.com (free, no key)
// Real-time large BTC movements shown as globe arcs
// ══════════════════════════════════════════════
async function loadBTCWhales() {
  try {
    const res = await fetch('https://blockchain.info/unconfirmed-transactions?format=json&limit=20');
    if (!res.ok) throw new Error('Blockchain failed');
    const data = await res.json();

    const whales = (data.txs || []).filter(tx => {
      const btcValue = tx.out.reduce((sum, o) => sum + (o.value || 0), 0) / 1e8;
      return btcValue > 10; // only 10+ BTC transactions
    });

    for (const tx of whales.slice(0, 10)) {
      const btcValue = tx.out.reduce((sum, o) => sum + (o.value || 0), 0) / 1e8;
      // Map hash to globe coords (visualization only)
      const lat = ((parseInt(tx.hash.substring(0, 4), 16) / 65535) - 0.5) * 140;
      const lon = ((parseInt(tx.hash.substring(4, 8), 16) / 65535) - 0.5) * 360;

      const entity = viewer.entities.add({
        id: `whale-${tx.hash}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 200000),
        point: {
          pixelSize: Math.min(20, Math.max(8, Math.sqrt(btcValue))),
          color: Cesium.Color.fromCssColorString('#f7931a').withAlpha(0.9),
          outlineColor: Cesium.Color.fromCssColorString('#ffb454'),
          outlineWidth: 2,
        },
        description: `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
          <div style="color:#f7931a;font-size:14px;margin-bottom:8px;">₿ Bitcoin Whale Transaction</div>
          <div>Amount: ${btcValue.toFixed(4)} BTC</div>
          <div>Hash: ${tx.hash.substring(0, 16)}...</div>
          <div>Inputs: ${tx.inputs?.length || 0}</div>
          <div>Outputs: ${tx.out?.length || 0}</div>
          <div style="margin-top:6px;"><a href="https://blockchain.com/btc/tx/${tx.hash}" target="_blank" style="color:#3ecfff;">View on Blockchain →</a></div>
        </div>`,
      });
      whaleEntities.push(entity);
    }

    setTimeout(() => {
      whaleEntities.forEach(e => viewer.entities.remove(e));
      whaleEntities = [];
    }, 30000); // Remove after 30s, will refresh

  } catch (err) { console.warn('BTC whales failed:', err.message); }
}

// ══════════════════════════════════════════════
// CRYPTO PRICE TICKER — inject into intel panel
// ══════════════════════════════════════════════
async function loadCryptoPrices() {
  try {
    const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,ripple,cardano&vs_currencies=usd&include_24hr_change=true');
    if (!res.ok) throw new Error('CoinGecko failed');
    const data = await res.json();

    let panel = document.getElementById('crypto-panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'crypto-panel';
      panel.style.cssText = `
        position:fixed;bottom:40px;left:225px;
        background:rgba(6,6,8,0.95);border:1px solid #1e1e28;border-radius:6px;
        backdrop-filter:blur(16px);z-index:60;padding:8px 12px;
        font-family:'JetBrains Mono',monospace;display:flex;gap:14px;align-items:center;
      `;
      document.body.appendChild(panel);
    }

    const coins = { bitcoin: '₿', ethereum: 'Ξ', solana: '◎', ripple: '✕', cardano: '₳' };
    panel.innerHTML = Object.entries(data).map(([coin, info]) => {
      const change = info.usd_24h_change || 0;
      const color = change > 0 ? '#4ade80' : '#ff3b3b';
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
        <span style="font-size:9px;color:#606070;">${coins[coin]} ${coin.slice(0,3).toUpperCase()}</span>
        <span style="font-size:11px;color:#e8e8f0;">$${info.usd.toLocaleString()}</span>
        <span style="font-size:9px;color:${color};">${change > 0 ? '+' : ''}${change.toFixed(1)}%</span>
      </div>`;
    }).join('');

  } catch (err) { console.warn('Crypto prices failed:', err.message); }
}

export async function startCryptoLayer() {
  await Promise.all([loadBTCWhales(), loadCryptoPrices()]);
  cryptoTimer = setInterval(async () => {
    await loadBTCWhales();
    await loadCryptoPrices();
  }, 60000);
}

export function stopCryptoLayer() {
  clearInterval(cryptoTimer);
  whaleEntities.forEach(e => viewer.entities.remove(e));
  whaleEntities = [];
  document.getElementById('crypto-panel')?.remove();
}

document.addEventListener('ares:layer-toggle', (e) => {
  if (e.detail.layer === 'crypto') {
    e.detail.active ? startCryptoLayer() : stopCryptoLayer();
  }
});