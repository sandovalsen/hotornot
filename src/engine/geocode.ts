import type { LatLon } from './types';

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';

export interface GeocodeResult extends LatLon {
  label: string;
}

interface OpenMeteoGeocodeEntry {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
}

function toResult(hit: OpenMeteoGeocodeEntry): GeocodeResult {
  const region = [hit.admin1, hit.country].filter(Boolean).join(', ');
  return {
    lat: hit.latitude,
    lon: hit.longitude,
    label: region ? `${hit.name}, ${region}` : hit.name,
  };
}

/**
 * Forward geocoding (name -> coords) for the manual-origin fallback. Returns up
 * to `count` matches so the UI can let the user disambiguate when a name is
 * shared by several places. Open-Meteo's geocoding is forward-only, which is why
 * result naming uses the bundled dataset instead.
 */
export async function geocode(query: string, count = 5): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({
    name: query,
    count: String(count),
    language: 'en',
  });
  const res = await fetch(`${GEOCODE_URL}?${params.toString()}`);
  if (!res.ok) throw new Error(`Geocoding failed: ${res.status}`);
  const json = (await res.json()) as { results?: OpenMeteoGeocodeEntry[] };
  return (json.results ?? []).map(toResult);
}
