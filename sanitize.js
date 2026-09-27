export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
export function isValidLat(n) { return typeof n === 'number' && Number.isFinite(n) && n >= -90 && n <= 90; }
export function isValidLon(n) { return typeof n === 'number' && Number.isFinite(n) && n >= -180 && n <= 180; }
export function sanitizePolygon(points, { minVertices = 3, maxVertices = 200 } = {}) {
  if (!Array.isArray(points)) return null;
  const clean = points.filter(p => p && isValidLat(p.lat) && isValidLon(p.lon));
  if (clean.length < minVertices || clean.length > maxVertices) return null;
  return clean;
}
export function sanitizeLabel(str, maxLen = 120) {
  return escapeHtml(String(str ?? '').trim().slice(0, maxLen));
}