const AresKey = {
  NAME: 'ares_gemini_key',
  get() {
    return (localStorage.getItem(this.NAME) || window.ARES_CONFIG?.GEMINI_API_KEY || '').trim();
  },
  set(k) {
    k = (k || '').trim().replace(/^["']|["']$/g, '');
    if (k) localStorage.setItem(this.NAME, k);
    return k;
  },
  clear() { localStorage.removeItem(this.NAME); }
};