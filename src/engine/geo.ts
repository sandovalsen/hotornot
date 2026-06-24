import type { LatLon } from './types';

const EARTH_RADIUS_KM = 6371;
const DEG_PER_KM_LAT = 1 / 111; // ~111 km per degree of latitude

const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Great-circle distance between two points, in km. */
export function haversineKm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Grid resolution in degrees (~50 km). See SPEC.md Q9b. */
export const GRID_STEP_DEG = 0.5;

/** Snap a coordinate value down to the nearest grid-step multiple. */
const snapDown = (value: number, step: number): number =>
  Math.floor(value / step) * step;

/**
 * Generate the set of grid points (snapped to a fixed lattice) that fall
 * within `radiusKm` of `origin`. Uniform spatial coverage, no city bias.
 */
export function generateGrid(
  origin: LatLon,
  radiusKm: number,
  stepDeg: number = GRID_STEP_DEG,
): LatLon[] {
  // Bounding box in degrees. Longitude degrees shrink with latitude, so widen
  // the lon span by 1/cos(lat) and clamp near the poles to stay finite.
  const latSpan = radiusKm * DEG_PER_KM_LAT;
  const cosLat = Math.max(Math.cos(toRad(origin.lat)), 0.01);
  const lonSpan = radiusKm * DEG_PER_KM_LAT / cosLat;

  const latStart = snapDown(origin.lat - latSpan, stepDeg);
  const latEnd = origin.lat + latSpan;
  const lonStart = snapDown(origin.lon - lonSpan, stepDeg);
  const lonEnd = origin.lon + lonSpan;

  const cells: LatLon[] = [];
  for (let lat = latStart; lat <= latEnd + 1e-9; lat += stepDeg) {
    for (let lon = lonStart; lon <= lonEnd + 1e-9; lon += stepDeg) {
      // Round to avoid floating-point drift accumulating in the lattice.
      const cell: LatLon = {
        lat: Math.round(lat * 1e6) / 1e6,
        lon: Math.round(lon * 1e6) / 1e6,
      };
      if (haversineKm(origin, cell) <= radiusKm) {
        cells.push(cell);
      }
    }
  }
  return cells;
}
