import { loadPlaces, type Place } from '../data/places';
import { selectCandidates } from './binning';
import { haversineKm } from './geo';
import { fetchForecasts } from './openMeteo';
import type {
  CellForecast,
  SearchParams,
  SearchResponse,
  SearchResult,
} from './types';

/** Top-N results returned to the UI. */
const MAX_RESULTS = 20;

/** A day counts as dry below this much precipitation (mm). Tunable. */
const DRY_MAX_MM_PER_DAY = 2;

/** A day counts as sunny below this mean cloud cover (%). Tunable. */
const SUNNY_MAX_CLOUD_PCT = 40;

/**
 * The dry/sunny filters only consider the near term (today + tomorrow), not the
 * whole window. Near-term forecasts are more reliable and are what a camper acts
 * on, and it stops a distant day-3/4 storm from excluding otherwise-perfect
 * spots. Temperature still matches over the full window.
 */
const FILTER_DAYS = 2;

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

const coordKey = (lat: number, lon: number): string =>
  `${lat.toFixed(4)},${lon.toFixed(4)}`;

/** Build a display result by joining a forecast back to its town. */
function toResult(forecast: CellForecast, place: Place, params: SearchParams): SearchResult {
  const avgDaytimeHigh = mean(forecast.days.map((d) => d.high));
  const delta = bandDelta(avgDaytimeHigh, params.tempMin, params.tempMax);
  return {
    location: { lat: place.lat, lon: place.lon },
    name: place.name,
    country: place.country,
    distanceKm: haversineKm(params.origin, place),
    avgDaytimeHigh,
    days: forecast.days,
    inRange: delta === 0,
    bandDelta: delta,
  };
}

/**
 * Run a search: pick one representative town per spatial cell within the
 * radius, fetch & cache their forecasts, then rank. Matches are in-range towns
 * sorted by distance. If there are none, fall back to near-misses sorted by how
 * close their temperature is to the band so the screen is never empty.
 */
export async function runSearch(params: SearchParams): Promise<SearchResponse> {
  const places = await loadPlaces();
  const candidates = selectCandidates(params.origin, params.radiusKm, places);
  const byCoord = new Map(candidates.map((p) => [coordKey(p.lat, p.lon), p]));

  const forecasts = await fetchForecasts(
    candidates.map((p) => ({ lat: p.lat, lon: p.lon })),
  );

  const evaluated: SearchResult[] = [];
  for (const f of forecasts) {
    const place = byCoord.get(coordKey(f.location.lat, f.location.lon));
    if (place) evaluated.push(toResult(f, place, params));
  }

  // The weather filters (when enabled) form the working pool: temperature
  // matching and near-miss ranking both happen within the filtered places.
  const passes = (r: SearchResult): boolean => {
    const days = r.days.slice(0, FILTER_DAYS);
    return (
      (!params.dryOnly || days.every((d) => d.precip < DRY_MAX_MM_PER_DAY)) &&
      (!params.sunnyOnly || days.every((d) => d.cloud < SUNNY_MAX_CLOUD_PCT))
    );
  };
  const pool = evaluated.filter(passes);

  const matches = pool
    .filter((r) => r.inRange)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, MAX_RESULTS);

  let nearMisses: SearchResult[] = [];
  if (matches.length === 0) {
    nearMisses = pool
      .slice()
      .sort((a, b) => Math.abs(a.bandDelta) - Math.abs(b.bandDelta))
      .slice(0, MAX_RESULTS);
  }

  return { matches, nearMisses, cellsEvaluated: evaluated.length };
}
