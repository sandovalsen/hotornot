import { loadPlaces, type Place } from '../data/places';
import { generateGrid, haversineKm } from './geo';
import { filterToLand } from './landmask';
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
  const cells = await filterToLand(generateGrid(params.origin, params.radiusKm));
  const forecasts = await fetchForecasts(cells);
  const evaluated = forecasts.map((f) => toResult(f, params));
  const places = await loadPlaces();

  const inRange = evaluated
    .filter((r) => r.inRange)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  const matches = labelAndDedupe(inRange, places, MAX_RESULTS);

  let nearMisses: SearchResult[] = [];
  if (matches.length === 0) {
    const sorted = evaluated
      .slice()
      .sort((a, b) => Math.abs(a.bandDelta) - Math.abs(b.bandDelta));
    nearMisses = labelAndDedupe(sorted, places, MAX_RESULTS);
  }

  return { matches, nearMisses, cellsEvaluated: evaluated.length };
}

/**
 * Label candidates (in priority order) with their nearest place, keeping only
 * the first result for each place name — so several grid cells that resolve to
 * the same town collapse to a single, closest result. Labels lazily, stopping
 * once `max` unique-named results are collected.
 */
function labelAndDedupe(
  sorted: SearchResult[],
  places: Place[],
  max: number,
): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const r of sorted) {
    if (out.length >= max) break;
    r.label = nearestPlace(r.location, places);
    if (seen.has(r.label.name)) continue;
    seen.add(r.label.name);
    out.push(r);
  }
  return out;
}
