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

/**
 * Forward geocoding (name -> coords) for the manual-origin fallback (SPEC.md Q6).
 * Open-Meteo's geocoding is forward-only, which is why result naming uses the
 * bundled dataset instead.
 */
export async function geocode(query: string): Promise<GeocodeResult | null> {
  const params = new URLSearchParams({ name: query, count: '1', language: 'en' });
  const res = await fetch(`${GEOCODE_URL}?${params.toString()}`);
  if (!res.ok) throw new Error(`Geocoding failed: ${res.status}`);
  const json = (await res.json()) as { results?: OpenMeteoGeocodeEntry[] };
  const hit = json.results?.[0];
  if (!hit) return null;
  const region = [hit.admin1, hit.country].filter(Boolean).join(', ');
  return {
    lat: hit.latitude,
    lon: hit.longitude,
    label: region ? `${hit.name}, ${region}` : hit.name,
  };
}
