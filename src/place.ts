import { LOS_ANGELES, type Place } from './ephemeris';
import { formatLatLon } from './format';

/** Cities offered beside search. Mazatlán and Luxor sit on paths of totality. */
export const PRESET_PLACES: Place[] = [
  LOS_ANGELES,
  { label: 'New York', latitude: 40.7128, longitude: -74.006, heightMeters: 10 },
  { label: 'London', latitude: 51.5072, longitude: -0.1276, heightMeters: 11 },
  { label: 'Tokyo', latitude: 35.6762, longitude: 139.6503, heightMeters: 40 },
  { label: 'Sydney', latitude: -33.8688, longitude: 151.2093, heightMeters: 40 },
  { label: 'Mazatlán', latitude: 23.2494, longitude: -106.4111, heightMeters: 10 },
  { label: 'Luxor', latitude: 25.6872, longitude: 32.6396, heightMeters: 76 },
];

export const PLACE_STORAGE_KEY = 'moonwatch.place';

export interface GeocodeHit {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  elevation?: number;
}

export type GeocodeFetch = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

function clampHeight(meters: number): number {
  if (!Number.isFinite(meters)) return 0;
  return Math.max(-500, Math.min(9000, meters));
}

/** `33.87 S` or `-118.24`. `limit` is 90 for latitude and 180 for longitude. */
export function parseDegrees(text: string, limit: number): number | null {
  const match = text.trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:\s*°)?(?:\s*([nsew]))?$/i);
  if (!match) return null;
  let value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const hemi = match[2]?.toLowerCase();
  if (hemi === 's' || hemi === 'w') value = -Math.abs(value);
  if (hemi === 'n' || hemi === 'e') value = Math.abs(value);
  if (value < -limit || value > limit) return null;
  return value;
}

export function placeFromCoordinates(latitude: number, longitude: number, heightMeters = 0): Place | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(heightMeters)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return {
    latitude,
    longitude,
    heightMeters: clampHeight(heightMeters),
    label: formatLatLon(latitude, longitude),
  };
}

/** Short menu label. A repeated city name keeps the region so the choices stay distinct. */
export function geocodeChoiceLabel(hit: GeocodeHit, hits: GeocodeHit[] = [hit]): string {
  const twins = hits.filter((other) => other.name === hit.name && other.country === hit.country);
  if (twins.length > 1 && hit.admin1 && hit.admin1 !== hit.name) {
    return hit.country ? `${hit.name}, ${hit.admin1}, ${hit.country}` : `${hit.name}, ${hit.admin1}`;
  }
  if (hit.country && hit.country !== hit.name) return `${hit.name}, ${hit.country}`;
  return hit.name;
}

export function placeFromGeocode(hit: GeocodeHit, hits: GeocodeHit[] = [hit]): Place {
  return {
    label: geocodeChoiceLabel(hit, hits),
    latitude: hit.latitude,
    longitude: hit.longitude,
    heightMeters: clampHeight(hit.elevation ?? 0),
  };
}

export function parseGeocodeResponse(body: unknown): GeocodeHit[] {
  if (!body || typeof body !== 'object') return [];
  const results = (body as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const hits: GeocodeHit[] = [];
  for (const row of results) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    if (typeof item.name !== 'string' || item.name.trim() === '') continue;
    if (typeof item.latitude !== 'number' || typeof item.longitude !== 'number') continue;
    if (item.latitude < -90 || item.latitude > 90 || item.longitude < -180 || item.longitude > 180) continue;
    hits.push({
      name: item.name.trim(),
      country: typeof item.country === 'string' ? item.country : undefined,
      admin1: typeof item.admin1 === 'string' ? item.admin1 : undefined,
      latitude: item.latitude,
      longitude: item.longitude,
      elevation: typeof item.elevation === 'number' ? item.elevation : undefined,
    });
    if (hits.length >= 6) break;
  }
  return hits;
}

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';

/** City search. Throws when the network or the service is unavailable. */
export async function searchCities(query: string, fetchImpl: GeocodeFetch = fetch, signal?: AbortSignal): Promise<GeocodeHit[]> {
  const name = query.trim();
  if (name.length < 2) return [];
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(name)}&count=6&language=en&format=json`;
  const response = await fetchImpl(url, signal ? { signal } : undefined);
  if (!response.ok) throw new Error(`Geocoding failed (${response.status})`);
  return parseGeocodeResponse(await response.json());
}

export function readStoredPlace(storage: Pick<Storage, 'getItem'>): Place | null {
  try {
    const raw = storage.getItem(PLACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const row = parsed as Record<string, unknown>;
    if (typeof row.latitude !== 'number' || typeof row.longitude !== 'number') return null;
    if (typeof row.label !== 'string' || row.label.trim() === '') return null;
    const height = typeof row.heightMeters === 'number' ? row.heightMeters : 0;
    const place = placeFromCoordinates(row.latitude, row.longitude, height);
    if (!place) return null;
    place.label = row.label.trim().slice(0, 80);
    return place;
  } catch {
    return null;
  }
}

export function writeStoredPlace(storage: Pick<Storage, 'setItem'>, place: Place): boolean {
  try {
    storage.setItem(
      PLACE_STORAGE_KEY,
      JSON.stringify({
        latitude: place.latitude,
        longitude: place.longitude,
        heightMeters: place.heightMeters,
        label: place.label,
      }),
    );
    return true;
  } catch {
    return false;
  }
}
