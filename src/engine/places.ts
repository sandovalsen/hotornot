import type { Place } from '../data/places';
import { haversineKm } from './geo';
import type { LatLon, PlaceLabel } from './types';

/**
 * Find the nearest named place to a grid hit (linear scan — fine because we
 * only label the handful of results we display, per SPEC.md Q8). The returned
 * label carries its distance from the hit so a far-away name stays honest.
 */
export function nearestPlace(hit: LatLon, places: Place[]): PlaceLabel {
  let best: Place | null = null;
  let bestKm = Infinity;
  for (const place of places) {
    const km = haversineKm(hit, place);
    if (km < bestKm) {
      bestKm = km;
      best = place;
    }
  }
  return best
    ? { name: best.name, distanceKm: bestKm }
    : { name: 'Unknown area', distanceKm: 0 };
}
