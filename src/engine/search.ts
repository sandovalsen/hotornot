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

/** A day counts as sunny when at least this share of daylight is sunshine (%). Tunable. */
const SUNNY_MIN_SUN_PCT = 40;

/**
 * All matching rules — temperature, dry, and sunny — consider only the near term
 * (today + tomorrow). Near-term forecasts are more reliable and are what a camper
 * acts on, and it stops a distant day-3/4 storm or cold snap from excluding
 * otherwise-perfect spots. Later days are still fetched and shown for context.
 */
const FILTER_DAYS = 2;

const coordKey = (lat: number, lon: number): string =>
  `${lat.toFixed(4)},${lon.toFixed(4)}`;

interface TempEval {
  highMin: number;
  highMax: number;
  inRange: boolean;
  bandDelta: number;
}

/**
 * Evaluate the near-term (FILTER_DAYS) daily highs against the band. A location
 * is in range only when EVERY near-term day's high sits inside [tempMin, tempMax].
 * bandDelta is the worst single-day breach (signed), used to rank/label near-misses.
 */
function evalHighs(days: CellForecast['days'], params: SearchParams): TempEval {
  const highs = days.slice(0, FILTER_DAYS).map((d) => d.high);
  const highMin = Math.min(...highs);
  const highMax = Math.max(...highs);
  const belowAmt = Math.max(0, params.tempMin - highMin); // coldest day below min
  const aboveAmt = Math.max(0, highMax - params.tempMax); // hottest day above max
  return {
    highMin,
    highMax,
    inRange: belowAmt === 0 && aboveAmt === 0,
    bandDelta: aboveAmt >= belowAmt ? aboveAmt : -belowAmt,
  };
}

/** Build a display result by joining a forecast back to its town. */
function toResult(forecast: CellForecast, place: Place, params: SearchParams): SearchResult {
  const t = evalHighs(forecast.days, params);
  return {
    location: { lat: place.lat, lon: place.lon },
    name: place.name,
    country: place.country,
    distanceKm: haversineKm(params.origin, place),
    highMin: t.highMin,
    highMax: t.highMax,
    days: forecast.days,
    inRange: t.inRange,
    bandDelta: t.bandDelta,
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

  // Fetch the origin's own forecast alongside the candidates so we can tell the
  // user when they're already in their ideal weather (no need to travel).
  const forecasts = await fetchForecasts([
    params.origin,
    ...candidates.map((p) => ({ lat: p.lat, lon: p.lon })),
  ]);

  const evaluated: SearchResult[] = [];
  for (const f of forecasts) {
    const place = byCoord.get(coordKey(f.location.lat, f.location.lon));
    if (place) evaluated.push(toResult(f, place, params));
  }

  // Does a day pass the (enabled) weather filters? Only the near term counts.
  const daysPass = (days: SearchResult['days']): boolean => {
    const near = days.slice(0, FILTER_DAYS);
    return (
      (!params.dryOnly || near.every((d) => d.precip < DRY_MAX_MM_PER_DAY)) &&
      (!params.sunnyOnly || near.every((d) => d.sun >= SUNNY_MIN_SUN_PCT))
    );
  };

  // Evaluate the origin itself.
  const originFc = forecasts.find(
    (f) => coordKey(f.location.lat, f.location.lon) === coordKey(params.origin.lat, params.origin.lon),
  );
  let originResult: SearchResult | null = null;
  if (originFc) {
    const t = evalHighs(originFc.days, params);
    originResult = {
      location: params.origin,
      name: '',
      country: '',
      distanceKm: 0,
      highMin: t.highMin,
      highMax: t.highMax,
      days: originFc.days,
      inRange: t.inRange,
      bandDelta: t.bandDelta,
    };
  }
  const originMatches = originResult !== null && originResult.inRange && daysPass(originResult.days);

  // The weather filters (when enabled) form the working pool: temperature
  // matching and near-miss ranking both happen within the filtered places.
  const pool = evaluated.filter((r) => daysPass(r.days));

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

  return {
    matches,
    nearMisses,
    cellsEvaluated: evaluated.length,
    originMatches,
    originResult,
  };
}
