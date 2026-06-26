import type { Place } from '../data/places';
import { haversineKm } from './geo';
import type { LatLon } from './types';

const KM_PER_DEG_LAT = 111;

/**
 * Cell size for spatial binning (~30 km). The search radius is divided into a
 * lattice of cells of roughly this size; each occupied cell contributes one
 * representative place. Larger cells mean fewer candidate towns per search,
 * which keeps us well under Open-Meteo's rate limits. See SPEC v2.
 */
export const CELL_SIZE_KM = 30;

/**
 * Pick the search candidates: of all places within `radiusKm` of `origin`,
 * bucket them into ~CELL_SIZE_KM cells and keep the most-populous place in each
 * cell. This gives even spatial coverage across the whole radius (far matches
 * aren't hidden), real named towns (no coordinates-to-nowhere), automatic
 * exclusion of sea/empty wilderness (no towns there), and a bounded candidate
 * count regardless of how dense the region is.
 */
export function selectCandidates(
  origin: LatLon,
  radiusKm: number,
  places: Place[],
): Place[] {
  // Equal-ish-area cells: longitude degrees shrink with latitude, so size the
  // lon step using the origin latitude (good enough across a single search).
  const latStep = CELL_SIZE_KM / KM_PER_DEG_LAT;
  const cosLat = Math.max(Math.cos((origin.lat * Math.PI) / 180), 0.01);
  const lonStep = CELL_SIZE_KM / (KM_PER_DEG_LAT * cosLat);

  // Best (most-populous) place per cell; ties broken by closeness to origin.
  const best = new Map<string, { place: Place; dist: number }>();
  for (const place of places) {
    const dist = haversineKm(origin, place);
    if (dist > radiusKm) continue;

    const row = Math.floor((place.lat - origin.lat) / latStep);
    const col = Math.floor((place.lon - origin.lon) / lonStep);
    const key = `${row},${col}`;

    const current = best.get(key);
    if (
      !current ||
      place.population > current.place.population ||
      (place.population === current.place.population && dist < current.dist)
    ) {
      best.set(key, { place, dist });
    }
  }

  return [...best.values()].map((e) => e.place);
}
