import type { CellForecast, DayForecast, LatLon } from './types';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

/** now + next 3 days = 4 days. See SPEC.md. */
const FORECAST_DAYS = 4;

/**
 * Max coordinates per request. FLAG (SPEC.md): confirm Open-Meteo's exact
 * per-request coordinate limit; this is a conservative value, not architecture.
 */
const BATCH_SIZE = 100;

/**
 * Cell forecasts are cached and reused (radius expansion, repeat searches).
 * Forecasts refresh a few times a day; a 1-hour TTL keeps us well within
 * Open-Meteo's quota without serving stale data.
 */
const CACHE_TTL_MS = 60 * 60 * 1000;
// Bump the version suffix when the cached shape changes (v4: sunshine fraction).
const CACHE_PREFIX = 'hotornot.cell.v4.';

interface OpenMeteoDaily {
  time: string[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_sum: number[];
  sunshine_duration: number[];
  daylight_duration: number[];
}

interface OpenMeteoEntry {
  latitude: number;
  longitude: number;
  daily: OpenMeteoDaily;
}

const cacheKey = (c: LatLon): string =>
  `${CACHE_PREFIX}${c.lat.toFixed(4)},${c.lon.toFixed(4)}`;

function readCache(cell: LatLon): CellForecast | null {
  try {
    const raw = localStorage.getItem(cacheKey(cell));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CellForecast;
    if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(forecast: CellForecast): void {
  try {
    localStorage.setItem(cacheKey(forecast.location), JSON.stringify(forecast));
  } catch {
    // Storage full or unavailable — caching is best-effort.
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function toDays(daily: OpenMeteoDaily): DayForecast[] {
  return daily.time.map((date, i) => ({
    date,
    high: daily.temperature_2m_max[i],
    low: daily.temperature_2m_min[i],
    precip: daily.precipitation_sum[i],
    sun:
      daily.daylight_duration[i] > 0
        ? Math.round((daily.sunshine_duration[i] / daily.daylight_duration[i]) * 100)
        : 0,
  }));
}

/** Max retries when Open-Meteo rate-limits us (HTTP 429). */
const MAX_RETRIES = 3;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Friendly message shown when we're still throttled after retries. */
const RATE_LIMIT_MESSAGE =
  'Open-Meteo is rate-limiting requests right now. Please wait a minute and try again.';

async function fetchBatch(
  cells: LatLon[],
  attempt = 0,
): Promise<CellForecast[]> {
  const params = new URLSearchParams({
    latitude: cells.map((c) => c.lat).join(','),
    longitude: cells.map((c) => c.lon).join(','),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration,daylight_duration',
    forecast_days: String(FORECAST_DAYS),
    timezone: 'auto',
  });

  const res = await fetch(`${FORECAST_URL}?${params.toString()}`);

  if (res.status === 429) {
    if (attempt >= MAX_RETRIES) throw new Error(RATE_LIMIT_MESSAGE);
    // Honour Retry-After when present, else exponential backoff with jitter.
    const retryAfter = Number(res.headers.get('Retry-After'));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : 1000 * 2 ** attempt + Math.random() * 500;
    await sleep(waitMs);
    return fetchBatch(cells, attempt + 1);
  }

  if (!res.ok) {
    throw new Error(`Open-Meteo request failed: ${res.status} ${res.statusText}`);
  }
  const json: unknown = await res.json();
  // Multi-coordinate requests return an array; a single coordinate returns an object.
  const entries = (Array.isArray(json) ? json : [json]) as OpenMeteoEntry[];
  const fetchedAt = Date.now();

  // Map results back to the requested cells by index (preserve our cell coords
  // for distance ranking rather than the model-snapped coords Open-Meteo returns).
  return entries.map((entry, i) => ({
    location: cells[i] ?? { lat: entry.latitude, lon: entry.longitude },
    days: toDays(entry.daily),
    fetchedAt,
  }));
}

/**
 * Fetch forecasts for every cell, serving cached cells where possible and
 * batching the rest into multi-coordinate requests.
 */
export async function fetchForecasts(cells: LatLon[]): Promise<CellForecast[]> {
  const results: CellForecast[] = [];
  const toFetch: LatLon[] = [];

  for (const cell of cells) {
    const cached = readCache(cell);
    if (cached) results.push(cached);
    else toFetch.push(cell);
  }

  // Sequential, not Promise.all: avoids bursting every batch at once (which
  // trips Open-Meteo's per-minute limit) and lets a 429 backoff on one batch
  // naturally throttle the rest.
  for (const batch of chunk(toFetch, BATCH_SIZE)) {
    const forecasts = await fetchBatch(batch);
    for (const forecast of forecasts) {
      writeCache(forecast);
      results.push(forecast);
    }
  }

  return results;
}
