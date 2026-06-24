// Smoke test for the two riskiest assumptions (run with `node scripts/smoke.mjs`):
//  1. Open-Meteo multi-coordinate request shape.
//  2. Grid cell counts at 250km / 500km radius.

// --- 1. Open-Meteo multi-coord contract ---
const coords = [
  { lat: 59.9139, lon: 10.7522 }, // Oslo
  { lat: 60.5339, lon: 8.2065 }, // Geilo
  { lat: 60.3913, lon: 5.3221 }, // Bergen
];
const params = new URLSearchParams({
  latitude: coords.map((c) => c.lat).join(','),
  longitude: coords.map((c) => c.lon).join(','),
  daily: 'temperature_2m_max,temperature_2m_min',
  forecast_days: '4',
  timezone: 'auto',
});
const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
const json = await res.json();
const isArray = Array.isArray(json);
console.log('multi-coord returns array:', isArray, '(len', isArray ? json.length : 'n/a', ')');
const first = isArray ? json[0] : json;
console.log('daily.time:', first.daily.time);
console.log('daily.temperature_2m_max:', first.daily.temperature_2m_max);
console.log('daily.temperature_2m_min:', first.daily.temperature_2m_min);

// --- 2. Grid cell counts (inline copy of geo.ts math) ---
const R = 6371,
  DEG = 1 / 111;
const toRad = (d) => (d * Math.PI) / 180;
const hav = (a, b) => {
  const dLat = toRad(b.lat - a.lat),
    dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};
const snap = (v, s) => Math.floor(v / s) * s;
function grid(origin, radiusKm, step = 0.5) {
  const latSpan = radiusKm * DEG;
  const lonSpan = (radiusKm * DEG) / Math.max(Math.cos(toRad(origin.lat)), 0.01);
  const cells = [];
  for (let lat = snap(origin.lat - latSpan, step); lat <= origin.lat + latSpan + 1e-9; lat += step)
    for (let lon = snap(origin.lon - lonSpan, step); lon <= origin.lon + lonSpan + 1e-9; lon += step)
      if (hav(origin, { lat, lon }) <= radiusKm) cells.push({ lat, lon });
  return cells;
}
const oslo = { lat: 59.9139, lon: 10.7522 };
console.log('cells @250km:', grid(oslo, 250).length);
console.log('cells @500km:', grid(oslo, 500).length);
