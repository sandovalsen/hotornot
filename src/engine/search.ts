import { loadPlaces } from '../data/places';
import { generateGrid, haversineKm } from './geo';
import { fetchForecasts } from './openMeteo';
import { nearestPlace } from './places';
import type {
  CellForecast,
  SearchParams,
  SearchResponse,
  SearchResult,
} from './types';

/** Top-N results returned to the UI (SPEC.md: 10–20). */
const MAX_RESULTS = 20;

const mean = (xs: number[]): number =>
  xs.reduce((sum, x) => sum + x, 0) / xs.length;

/**
 * Signed distance from the desired band:
 * 0 in range, negative below tempMin, positive above tempMax.
 */
function bandDelta(value: number, min: number, max: number): number {
  if (value < min) return value - min;
  if (value > max) return value - max;
  return 0;
}

/** Build a display result for one cell (label attached lazily by the caller). */
function toResult(forecast: CellForecast, params: SearchParams): SearchResult {
  const avgDaytimeHigh = mean(forecast.days.map((d) => d.high));
  const delta = bandDelta(avgDaytimeHigh, params.tempMin, params.tempMax);
  return {
    location: forecast.location,
    distanceKm: haversineKm(params.origin, forecast.location),
    avgDaytimeHigh,
    days: forecast.days,
    label: { name: '', distanceKm: 0 }, // filled in for returned results only
    inRange: delta === 0,
    bandDelta: delta,
  };
}

/**
 * Run a search: build the grid, fetch & cache forecasts, then rank.
 * Matches are in-range cells sorted by distance. If there are none, we fall
 * back to near-misses sorted by how close their temperature is to the band
 * (SPEC.md Q7) so the screen is never empty.
 */
export async function runSearch(params: SearchParams): Promise<SearchResponse> {
  const cells = generateGrid(params.origin, params.radiusKm);
  const forecasts = await fetchForecasts(cells);
  const evaluated = forecasts.map((f) => toResult(f, params));

  const matches = evaluated
    .filter((r) => r.inRange)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, MAX_RESULTS);

  let nearMisses: SearchResult[] = [];
  if (matches.length === 0) {
    nearMisses = evaluated
      .slice()
      .sort((a, b) => Math.abs(a.bandDelta) - Math.abs(b.bandDelta))
      .slice(0, MAX_RESULTS);
  }

  // Attach place labels only to the results we actually return.
  const places = await loadPlaces();
  for (const r of [...matches, ...nearMisses]) {
    r.label = nearestPlace(r.location, places);
  }

  return { matches, nearMisses, cellsEvaluated: evaluated.length };
}
