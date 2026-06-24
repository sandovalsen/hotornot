// Clips the Natural Earth 110m land polygons to Europe and trims coordinate
// precision, producing a small land/sea mask asset.
// Usage: node scripts/build-landmask.mjs /tmp/ne_110m_land.geojson
//
// Output: public/land.json — { polygons: number[][][] } where each polygon is
// an array of [lon, lat] rings (outer + holes), in European extent only.
// Natural Earth is public domain.

import { readFileSync, writeFileSync } from 'node:fs';

const input = process.argv[2] ?? '/tmp/ne_110m_land.geojson';
const BBOX = { latMin: 34, latMax: 72, lonMin: -32, lonMax: 45 };

const fc = JSON.parse(readFileSync(input, 'utf8'));

function polysOf(geom) {
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}

const round = (n) => Math.round(n * 1e3) / 1e3;

const kept = [];
for (const f of fc.features) {
  for (const poly of polysOf(f.geometry)) {
    // poly is [outerRing, ...holes]; test the outer ring's bbox against Europe.
    const outer = poly[0];
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const [lon, lat] of outer) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    const overlaps =
      maxLon >= BBOX.lonMin && minLon <= BBOX.lonMax &&
      maxLat >= BBOX.latMin && minLat <= BBOX.latMax;
    if (!overlaps) continue;
    kept.push(poly.map((ring) => ring.map(([lon, lat]) => [round(lon), round(lat)])));
  }
}

writeFileSync('public/land.json', JSON.stringify({ polygons: kept }));
const verts = kept.reduce((s, p) => s + p.reduce((t, r) => t + r.length, 0), 0);
console.log(`wrote ${kept.length} polygons (${verts} vertices) to public/land.json`);
