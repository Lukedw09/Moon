import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import { LOS_ANGELES, type Place } from '../src/ephemeris';
import {
  diskObscuration,
  lunarEclipseAt,
  lunarStatusLine,
  nextLunarEclipse,
  nextSolarEclipse,
  shadowAngularRadii,
  skyScreenOffset,
  solarCoverageKind,
  solarEclipseAt,
  solarEclipseUnderway,
  solarStatusLine,
} from '../src/eclipse';

const NEW_YORK: Place = {
  latitude: 40.7128,
  longitude: -74.006,
  heightMeters: 10,
  label: 'New York',
};

const PARIS: Place = {
  latitude: 48.8566,
  longitude: 2.3522,
  heightMeters: 35,
  label: 'Paris',
};

function angleDelta(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

describe('eclipse geometry', () => {
  it('hides surface markers only while a solar eclipse is underway', () => {
    expect(solarEclipseUnderway('partial')).toBe(true);
    expect(solarEclipseUnderway('annular')).toBe(true);
    expect(solarEclipseUnderway('total')).toBe(true);
    expect(solarEclipseUnderway('none')).toBe(false);
  });

  it('keeps the screen frame celestial: north up, east to the left', () => {
    const origin = { x: 1, y: 0, z: 0 };
    const east = skyScreenOffset(origin, { x: 1, y: 0.02, z: 0 }, 0.02);
    const north = skyScreenOffset(origin, { x: 1, y: 0, z: 0.02 }, 0.02);
    expect(east.x).toBeLessThan(0);
    expect(Math.abs(east.y)).toBeLessThan(Math.abs(east.x));
    expect(north.y).toBeGreaterThan(0);
    expect(Math.abs(north.x)).toBeLessThan(Math.abs(north.y));
    expect(east.positionAngleDeg).toBeGreaterThan(80);
    expect(east.positionAngleDeg).toBeLessThan(100);
  });

  it('sizes the umbra inside the penumbra and covers a disk only where the circles overlap', () => {
    const shadow = shadowAngularRadii(384400, 149_597_870);
    expect(shadow.umbraRad).toBeGreaterThan(0);
    expect(shadow.penumbraRad).toBeGreaterThan(shadow.umbraRad);
    expect(diskObscuration(1, 1.2, 0)).toBe(1);
    expect(diskObscuration(1, 0.5, 0)).toBeCloseTo(0.25, 5);
    expect(diskObscuration(1, 1, 3)).toBe(0);
    expect(solarCoverageKind(0, 1.05, 1)).toBe('total');
    expect(solarCoverageKind(0, 0.95, 1)).toBe('annular');
    expect(solarCoverageKind(0.4, 1, 1)).toBe('partial');
    expect(solarCoverageKind(2.2, 1, 1)).toBe('none');
  });

  it('immerses the Moon in the umbra for the total lunar eclipses of March 2025 and March 2026', () => {
    for (const iso of ['2025-03-01T00:00:00Z', '2026-02-01T00:00:00Z']) {
      const info = A.SearchLunarEclipse(new Date(iso));
      expect(info.kind).toBe(A.EclipseKind.Total);
      const state = lunarEclipseAt(info.peak.date, LOS_ANGELES);
      expect(state.kind).toBe('total');
      expect(state.umbralMagnitude).toBeGreaterThanOrEqual(1);
      expect(state.umbralMagnitude).toBeLessThan(1.4);
      expect(state.obscuration).toBe(1);
      expect(state.separationRad + state.moonRadiusRad).toBeLessThanOrEqual(state.umbraRad * 1.002);
      expect(Math.hypot(state.shadowX, state.shadowY) * state.moonRadiusRad).toBeCloseTo(state.separationRad, 5);
      const pa = (Math.atan2(-state.shadowX, state.shadowY) * 180) / Math.PI;
      const wrapped = pa < 0 ? pa + 360 : pa;
      expect(angleDelta(wrapped, state.positionAngleDeg)).toBeLessThan(0.05);
      const moon = A.GeoMoon(info.peak.date);
      const sun = A.GeoVector(A.Body.Sun, info.peak.date, true);
      const anti = new A.Vector(-sun.x, -sun.y, -sun.z, sun.t);
      expect(A.AngleBetween(moon, anti)).toBeCloseTo(state.separationDeg, 3);
    }
    const march2026 = lunarEclipseAt(A.SearchLunarEclipse(new Date('2026-02-01T00:00:00Z')).peak.date, LOS_ANGELES);
    expect(lunarStatusLine(march2026)).toBe('Total Lunar Eclipse — 100% umbral');
    expect(march2026.aboveHorizon).toBe(true);
  });

  it('keeps the 28 August 2026 lunar eclipse partial, not total', () => {
    const info = A.SearchLunarEclipse(new Date('2026-08-01T00:00:00Z'));
    expect(info.kind).toBe(A.EclipseKind.Partial);
    expect(info.peak.date.toISOString().startsWith('2026-08-28')).toBe(true);
    const state = lunarEclipseAt(info.peak.date, LOS_ANGELES);
    expect(state.kind).toBe('partial');
    expect(state.kind).not.toBe('total');
    expect(state.umbralMagnitude).toBeGreaterThan(0.8);
    expect(state.umbralMagnitude).toBeLessThan(1);
    expect(state.obscuration).toBeGreaterThan(0.5);
    expect(state.obscuration).toBeLessThan(1);
    expect(state.separationRad + state.moonRadiusRad).toBeGreaterThan(state.umbraRad);
    expect(lunarStatusLine(state)).toMatch(/^Partial Lunar Eclipse — \d+% umbral$/);
    expect(state.aboveHorizon).toBe(true);
  });

  it('reports the March 2026 total lunar eclipse below the horizon in Paris', () => {
    const peak = A.SearchLunarEclipse(new Date('2026-02-01T00:00:00Z')).peak.date;
    const state = lunarEclipseAt(peak, PARIS);
    expect(state.kind).toBe('total');
    expect(state.aboveHorizon).toBe(false);
    expect(state.altitudeDeg).toBeLessThan(0);
    expect(lunarStatusLine(state)).toBe('Total Lunar Eclipse — 100% umbral · below the horizon');
  });

  it('covers the Sun completely on the 8 April 2024 centerline and only partly from Los Angeles and New York', () => {
    const global = A.SearchGlobalSolarEclipse(new Date('2024-04-08T12:00:00Z'));
    expect(global.kind).toBe(A.EclipseKind.Total);
    expect(global.latitude).toBeGreaterThan(20);
    expect(global.latitude).toBeLessThan(30);
    expect(global.longitude).toBeLessThan(-90);
    expect(global.longitude).toBeGreaterThan(-120);
    const path: Place = {
      latitude: global.latitude ?? 0,
      longitude: global.longitude ?? 0,
      heightMeters: 0,
      label: 'Path of totality',
    };
    const total = solarEclipseAt(global.peak.date, path);
    expect(total.kind).toBe('total');
    expect(total.obscuration).toBe(1);
    expect(total.corona).toBeGreaterThan(0.9);
    expect(total.separationRad + total.sunRadiusRad).toBeLessThanOrEqual(total.moonRadiusRad);
    expect(solarStatusLine(total)).toBe('Total Solar Eclipse — Totality');

    const laInfo = A.SearchLocalSolarEclipse(
      new Date('2024-04-08T12:00:00Z'),
      new A.Observer(LOS_ANGELES.latitude, LOS_ANGELES.longitude, LOS_ANGELES.heightMeters),
    );
    expect(laInfo.kind).toBe(A.EclipseKind.Partial);
    const la = solarEclipseAt(laInfo.peak.time.date, LOS_ANGELES);
    expect(la.kind).toBe('partial');
    expect(la.kind).not.toBe('total');
    expect(la.corona).toBe(0);
    expect(la.obscuration).toBeGreaterThan(0.35);
    expect(la.obscuration).toBeLessThan(0.7);
    expect(la.separationRad + la.sunRadiusRad).toBeGreaterThan(la.moonRadiusRad);
    expect(la.aboveHorizon).toBe(true);
    expect(solarStatusLine(la)).toMatch(/^Partial Solar Eclipse — \d+% obscured$/);
    expect(Math.hypot(la.sunX, la.sunY) * la.moonRadiusRad).toBeCloseTo(la.separationRad, 5);

    const nyInfo = A.SearchLocalSolarEclipse(
      new Date('2024-04-08T12:00:00Z'),
      new A.Observer(NEW_YORK.latitude, NEW_YORK.longitude, NEW_YORK.heightMeters),
    );
    const ny = solarEclipseAt(nyInfo.peak.time.date, NEW_YORK);
    expect(nyInfo.kind).toBe(A.EclipseKind.Partial);
    expect(ny.kind).toBe('partial');
    expect(ny.kind).not.toBe('total');
    expect(ny.corona).toBe(0);
    expect(ny.obscuration).toBeGreaterThan(0.8);
    expect(ny.obscuration).toBeLessThan(0.98);
    expect(ny.separationRad + ny.sunRadiusRad).toBeGreaterThan(ny.moonRadiusRad);
  });

  it('draws an annular eclipse as a ring, not totality', () => {
    const global = A.SearchGlobalSolarEclipse(new Date('2023-10-14T12:00:00Z'));
    expect(global.kind).toBe(A.EclipseKind.Annular);
    const place: Place = {
      latitude: global.latitude ?? 0,
      longitude: global.longitude ?? 0,
      heightMeters: 0,
      label: 'Annular path',
    };
    const state = solarEclipseAt(global.peak.date, place);
    expect(state.kind).toBe('annular');
    expect(state.kind).not.toBe('total');
    expect(state.corona).toBe(0);
    expect(state.radiusRatio).toBeGreaterThan(1);
    expect(state.obscuration).toBeGreaterThan(0.85);
    expect(state.obscuration).toBeLessThan(1);
  });

  it('is quiet away from syzygy', () => {
    const date = new Date('2026-06-01T00:00:00Z');
    expect(lunarEclipseAt(date, LOS_ANGELES).kind).toBe('none');
    expect(solarEclipseAt(date, LOS_ANGELES).kind).toBe('none');
    expect(lunarStatusLine(lunarEclipseAt(date, LOS_ANGELES))).toBeNull();
    expect(solarStatusLine(solarEclipseAt(date, LOS_ANGELES))).toBeNull();
  });
});

describe('upcoming eclipses', () => {
  it('finds the next lunar eclipse and whether Los Angeles can see it', () => {
    const march = nextLunarEclipse(new Date('2026-01-01T00:00:00Z'), LOS_ANGELES);
    expect(march.kind).toBe('total');
    expect(march.peak.toISOString().startsWith('2026-03-03')).toBe(true);
    expect(march.aboveHorizon).toBe(true);
    expect(march.visible).toBe(true);
    expect(march.umbralMagnitude).toBeGreaterThanOrEqual(1);

    const during = nextLunarEclipse(new Date('2026-03-03T11:00:00Z'), LOS_ANGELES);
    expect(during.peak.toISOString().startsWith('2026-03-03')).toBe(true);

    const august = nextLunarEclipse(new Date('2026-03-04T00:00:00Z'), LOS_ANGELES);
    expect(august.kind).toBe('partial');
    expect(august.kind).not.toBe('total');
    expect(august.peak.toISOString().startsWith('2026-08-28')).toBe(true);
    expect(august.umbralMagnitude).toBeGreaterThan(0);
    expect(august.umbralMagnitude).toBeLessThan(1);
    expect(august.visible).toBe(true);

    const paris = nextLunarEclipse(new Date('2026-02-01T00:00:00Z'), PARIS);
    expect(paris.kind).toBe('total');
    expect(paris.aboveHorizon).toBe(false);
  });

  it('finds the next solar eclipse for the observer, with obscuration and horizon', () => {
    const la = nextSolarEclipse(new Date('2024-04-07T00:00:00Z'), LOS_ANGELES);
    expect(la.kind).toBe('partial');
    expect(la.kind).not.toBe('total');
    expect(la.peak.toISOString().startsWith('2024-04-08')).toBe(true);
    expect(la.obscuration).toBeGreaterThan(0.35);
    expect(la.obscuration).toBeLessThan(0.7);
    expect(la.aboveHorizon).toBe(true);
    expect(la.sunAltitudeDeg).toBeGreaterThan(40);

    const ny = nextSolarEclipse(new Date('2024-04-07T00:00:00Z'), NEW_YORK);
    expect(ny.kind).toBe('partial');
    expect(ny.obscuration).toBeGreaterThan(0.8);
    expect(ny.obscuration).toBeLessThan(0.98);
    expect(ny.aboveHorizon).toBe(true);
  });
});
