import type { LatLon } from './types';

// Land/sea mask from public/land.json (Natural Earth 110m, clipped to Europe).
// Used to drop grid cells over water before fetching forecasts — the sea has a
// temperature too, but you can't camp on it.

interface Polygon {
  /** rings: [outer, ...holes], each a list of [lon, lat]. */
  rings: number[][][];
  bbox: { minLon: number; maxLon: number; minLat: number; maxLat: number };
}

const ASSET_URL = `${import.meta.env.BASE_URL}land.json`;

let cache: Polygon[] | null = null;
let inflight: Promise<Polygon[]> | null = null;

function bboxOf(rings: number[][][]): Polygon['bbox'] {
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lon, lat] of rings[0]) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return { minLon, maxLon, minLat, maxLat };
}

function loadLand(): Promise<Polygon[]> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = fetch(ASSET_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load land mask: ${res.status}`);
      return res.json() as Promise<{ polygons: number[][][][] }>;
    })
    .then(({ polygons }) => {
      cache = polygons.map((rings) => ({ rings, bbox: bboxOf(rings) }));
      inflight = null;
      return cache;
    });
  return inflight;
}

/** Even-odd ray casting across all rings of a polygon (parity handles holes). */
function pointInPolygon(lon: number, lat: number, poly: Polygon): boolean {
  const { minLon, maxLon, minLat, maxLat } = poly.bbox;
  if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return false;
  let inside = false;
  for (const ring of poly.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      if (
        yi > lat !== yj > lat &&
        lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
      ) {
        inside = !inside;
      }
    }
  }
  return inside;
}

/** Keep only the cells that fall on land. */
export async function filterToLand(cells: LatLon[]): Promise<LatLon[]> {
  const land = await loadLand();
  return cells.filter((c) => land.some((p) => pointInPolygon(c.lon, c.lat, p)));
}
