import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import { LOS_ANGELES, localCircumstances } from '../src/ephemeris';
import { solarEclipseAt } from '../src/eclipse';
import { formatEclipseLocal, formatEclipseUT, formatLocal, formatUTShort } from '../src/format';
import {
  PRESET_PLACES,
  parseDegrees,
  parseGeocodeResponse,
  placeFromCoordinates,
  placeFromGeocode,
  readStoredPlace,
  searchCities,
  writeStoredPlace,
  type GeocodeFetch,
} from '../src/place';

describe('eclipse dates', () => {
  it('includes the 4-digit year on lunar and solar eclipse lines', () => {
    const peak = new Date('2028-01-26T14:15:00Z');
    expect(formatEclipseUT(peak)).toBe('26 Jan 2028 14:15 UT');
    const local = formatEclipseLocal(peak);
    expect(local).toContain('2028');
    expect(local).toMatch(/^\d{1,2} [A-Z][a-z]{2} 2028 \d{2}:\d{2}( .+)?$/);
    expect(formatLocal(peak)).not.toContain('2028');
    expect(formatUTShort(peak)).not.toContain('2028');
    const readout = readFileSync(new URL('../src/readout.ts', import.meta.url), 'utf8');
    expect(readout).toContain('formatEclipseLocal(when)');
    expect(readout).toContain('formatEclipseUT(when)');
  });
});

describe('custom location', () => {
  function memory() {
    let raw: string | null = null;
    return {
      getItem: () => raw,
      setItem: (_key: string, value: string) => {
        raw = value;
      },
    };
  }

  it('offers Los Angeles first, plus world cities and eclipse sites', () => {
    expect(PRESET_PLACES.map((place) => place.label)).toEqual([
      'Los Angeles',
      'New York',
      'London',
      'Tokyo',
      'Sydney',
      'Mazatlán',
      'Luxor',
    ]);
    expect(PRESET_PLACES[0]).toBe(LOS_ANGELES);
  });

  it('parses a city search and manual coordinates, and saves the place on this device', async () => {
    const hits = parseGeocodeResponse({
      results: [
        {
          name: 'Tokyo',
          country: 'Japan',
          admin1: 'Tokyo',
          latitude: 35.6895,
          longitude: 139.6917,
          elevation: 40,
        },
        { name: 'Broken' },
        { name: 'Too far', latitude: 120, longitude: 0 },
      ],
    });
    expect(hits).toHaveLength(1);
    const tokyo = placeFromGeocode(hits[0]);
    expect(tokyo.label).toBe('Tokyo, Japan');
    expect(tokyo.heightMeters).toBe(40);

    const fetchImpl: GeocodeFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        results: [{ name: 'London', country: 'United Kingdom', admin1: 'England', latitude: 51.5085, longitude: -0.1257 }],
      }),
    });
    const found = await searchCities('London', fetchImpl);
    expect(found.map((hit) => placeFromGeocode(hit, found).label)).toEqual(['London, United Kingdom']);
    const springs = [
      { name: 'Springfield', country: 'United States', admin1: 'Illinois', latitude: 39.78, longitude: -89.65 },
      { name: 'Springfield', country: 'United States', admin1: 'Massachusetts', latitude: 42.1, longitude: -72.58 },
    ];
    expect(springs.map((hit) => placeFromGeocode(hit, springs).label)).toEqual([
      'Springfield, Illinois, United States',
      'Springfield, Massachusetts, United States',
    ]);
    await expect(searchCities('  a ', fetchImpl)).resolves.toEqual([]);
    const down: GeocodeFetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
    await expect(searchCities('Sydney', down)).rejects.toThrow(/503/);

    expect(parseDegrees('33.8688 S', 90)).toBeCloseTo(-33.8688, 4);
    expect(parseDegrees('151.2093 E', 180)).toBeCloseTo(151.2093, 4);
    expect(parseDegrees('91', 90)).toBeNull();
    expect(placeFromCoordinates(95, 10)).toBeNull();
    const manual = placeFromCoordinates(-33.8688, 151.2093, 40);
    expect(manual?.label).toBe('33.869°S  151.209°E');

    const store = memory();
    expect(writeStoredPlace(store, tokyo)).toBe(true);
    expect(readStoredPlace(store)).toEqual(tokyo);
    expect(readStoredPlace({ getItem: () => '{oops' })).toBeNull();
    expect(readStoredPlace({ getItem: () => JSON.stringify({ latitude: 100, longitude: 0, label: 'Nope' }) })).toBeNull();
  });

  it('updates local circumstances and topocentric solar obscuration for the chosen place', () => {
    const tokyo = PRESET_PLACES.find((place) => place.label === 'Tokyo');
    const mazatlan = PRESET_PLACES.find((place) => place.label === 'Mazatlán');
    const luxor = PRESET_PLACES.find((place) => place.label === 'Luxor');
    expect(tokyo && mazatlan && luxor).toBeTruthy();
    if (!tokyo || !mazatlan || !luxor) return;

    const evening = new Date('2026-12-21T03:00:00Z');
    const losAngeles = localCircumstances(evening, LOS_ANGELES);
    const fromTokyo = localCircumstances(evening, tokyo);
    expect(losAngeles.altitudeDeg).toBeGreaterThan(50);
    expect(fromTokyo.altitudeDeg).toBeLessThan(0);
    expect(Math.abs(losAngeles.altitudeDeg - fromTokyo.altitudeDeg)).toBeGreaterThan(40);

    const mazInfo = A.SearchLocalSolarEclipse(
      new Date('2024-04-08T12:00:00Z'),
      new A.Observer(mazatlan.latitude, mazatlan.longitude, mazatlan.heightMeters),
    );
    const onPath = solarEclipseAt(mazInfo.peak.time.date, mazatlan);
    const fromHome = solarEclipseAt(mazInfo.peak.time.date, LOS_ANGELES);
    expect(onPath.kind).toBe('total');
    expect(onPath.obscuration).toBe(1);
    expect(fromHome.kind).toBe('partial');
    expect(fromHome.obscuration).toBeGreaterThan(0.3);
    expect(fromHome.obscuration).toBeLessThan(onPath.obscuration);

    const luxInfo = A.SearchLocalSolarEclipse(
      new Date('2027-08-02T08:00:00Z'),
      new A.Observer(luxor.latitude, luxor.longitude, luxor.heightMeters),
    );
    const luxorSun = solarEclipseAt(luxInfo.peak.time.date, luxor);
    const losAngelesLater = solarEclipseAt(luxInfo.peak.time.date, LOS_ANGELES);
    expect(luxorSun.kind).toBe('total');
    expect(luxorSun.obscuration).toBe(1);
    expect(losAngelesLater.obscuration).toBeLessThan(luxorSun.obscuration);
  });
});
