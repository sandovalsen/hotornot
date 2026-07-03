// Core domain types for the Hotornot matching engine.
// See SPEC.md for the decisions these encode.

export interface LatLon {
  lat: number;
  lon: number;
}

/** A single day's forecast extremes for a location. */
export interface DayForecast {
  /** ISO date (local to the location, since we request timezone=auto). */
  date: string;
  /** Daytime high (°C). */
  high: number;
  /** Overnight low (°C). */
  low: number;
  /** Total precipitation (mm). */
  precip: number;
  /** Share of daylight that is sunshine (%). */
  sun: number;
}

/** Forecast for one grid cell over the now+3 window. */
export interface CellForecast {
  location: LatLon;
  days: DayForecast[];
  /** When we fetched this (epoch ms) — used for cache invalidation. */
  fetchedAt: number;
}

export interface SearchParams {
  origin: LatLon;
  radiusKm: number;
  /** Desired temperature band, inclusive, in °C. */
  tempMin: number;
  tempMax: number;
  /** When true, keep only places that stay dry every day of the window. */
  dryOnly: boolean;
  /** When true, keep only places that stay sunny (low cloud) every day. */
  sunnyOnly: boolean;
}

/** A place label attached to a result for display (see Q8). */
export interface PlaceLabel {
  name: string;
  /** Straight-line distance from the grid hit to this named place (km). */
  distanceKm: number;
}

export interface SearchResult {
  location: LatLon;
  /** Name of the town this result represents. */
  name: string;
  /** ISO-3166 alpha-2 country code, for the tourist-info search link. */
  country: string;
  /** Straight-line distance from the user's origin (km) — the primary sort key. */
  distanceKm: number;
  /** Lowest daytime high across the window (°C). */
  highMin: number;
  /** Highest daytime high across the window (°C). */
  highMax: number;
  days: DayForecast[];
  /** True when EVERY day's daytime high falls within the band. */
  inRange: boolean;
  /**
   * Signed °C of the worst single-day breach (for near-miss ranking/display):
   * 0 when in range, positive when the hottest day is above tempMax, negative
   * when the coldest day is below tempMin.
   */
  bandDelta: number;
}

export interface SearchResponse {
  /** In-range matches, sorted by distance from origin. */
  matches: SearchResult[];
  /** Near-misses (only populated when there are no matches), sorted by band closeness. */
  nearMisses: SearchResult[];
  /** Number of grid cells evaluated — useful for diagnostics/UI. */
  cellsEvaluated: number;
  /** True when the origin itself satisfies the temperature band and filters. */
  originMatches: boolean;
  /** The origin's own evaluation (null if its forecast couldn't be fetched). */
  originResult: SearchResult | null;
}
