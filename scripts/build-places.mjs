// Processes the GeoNames cities1000 dump into a compact European places asset.
// Usage: node scripts/build-places.mjs /tmp/cities1000.txt
//
// Output: public/places-eu.json — array of [name, lat, lon, kindCode] tuples.
//   kindCode: 0 = town, 1 = city.
// NOTE: cities1000 contains only populated places. Park/natural features
// (GeoNames feature classes L/T) require the much larger allCountries dump and
// remain a follow-up (see SPEC.md).

import { readFileSync, writeFileSync } from 'node:fs';

const input = process.argv[2] ?? '/tmp/cities1000.txt';

// European ISO-3166 alpha-2 country codes (incl. European Russia, trimmed by bbox below).
const EUROPE = new Set([
  'AL', 'AD', 'AT', 'BY', 'BE', 'BA', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FO',
  'FI', 'FR', 'DE', 'GI', 'GR', 'GG', 'HU', 'IS', 'IE', 'IM', 'IT', 'JE', 'XK',
  'LV', 'LI', 'LT', 'LU', 'MT', 'MD', 'MC', 'ME', 'NL', 'MK', 'NO', 'PL', 'PT',
  'RO', 'RU', 'SM', 'RS', 'SK', 'SI', 'ES', 'SE', 'CH', 'UA', 'GB', 'VA', 'TR',
]);

// Bounding box to trim Asian Russia/Turkey and Atlantic outliers.
const BBOX = { latMin: 34, latMax: 72, lonMin: -32, lonMax: 45 };

const rows = readFileSync(input, 'utf8').split('\n');
const out = [];

for (const line of rows) {
  if (!line) continue;
  const f = line.split('\t');
  const name = f[1];
  const lat = Number(f[4]);
  const lon = Number(f[5]);
  const featureCode = f[7];
  const country = f[8];
  const population = Number(f[14]) || 0;

  if (!EUROPE.has(country)) continue;
  if (lat < BBOX.latMin || lat > BBOX.latMax) continue;
  if (lon < BBOX.lonMin || lon > BBOX.lonMax) continue;

  const isCity =
    featureCode === 'PPLC' || featureCode === 'PPLA' || population >= 50000;
  out.push([
    name,
    Math.round(lat * 1e4) / 1e4,
    Math.round(lon * 1e4) / 1e4,
    isCity ? 1 : 0,
  ]);
}

writeFileSync('public/places-eu.json', JSON.stringify(out));
console.log(`wrote ${out.length} European places to public/places-eu.json`);
