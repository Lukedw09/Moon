import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOON_FRAGMENT_SHADER } from '../src/scene';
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
  UMBRAL_SHADE,
  umbralShade,
  type LunarEclipseState,
  type UmbraShade,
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

/** About an hour after the 3 March 2026 total lunar eclipse, near 65% umbral. */
const PARTIAL_65 = new Date('2026-03-03T12:32:40.289Z');

function luminance(rgb: readonly [number, number, number]): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function shadeOnAxis(state: LunarEclipseState, along: number): UmbraShade {
  const axis = Math.hypot(state.shadowX, state.shadowY) || 1;
  const x = (state.shadowX / axis) * along;
  const y = (state.shadowY / axis) * along;
  const distance = Math.hypot(x - state.shadowX, y - state.shadowY);
  return umbralShade(distance, state.umbraRadii, state.penumbraRadii);
}

/** Distance from the shadow axis where the umbra weight crosses `weight`, searching outward. */
function featherCrossing(weight: number, umbra: number, penumbra: number): number {
  let lo = umbra - 1;
  let hi = umbra + 1;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (umbralShade(mid, umbra, penumbra).umbra > weight) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

describe('lunar eclipse shading profile', () => {
  const umbra = 2.7;
  const penumbra = 4.8;

  it('feathers the umbra across roughly 0.12–0.20 Moon radii', () => {
    expect(UMBRAL_SHADE.featherRadii).toBeGreaterThanOrEqual(0.12);
    expect(UMBRAL_SHADE.featherRadii).toBeLessThanOrEqual(0.2);

    const edge = umbralShade(umbra, umbra, penumbra);
    expect(edge.umbra).toBeCloseTo(0.5, 5);
    expect(edge.sunlight).toBeCloseTo(0.5, 5);
    expect(umbralShade(umbra - 0.16, umbra, penumbra).umbra).toBeGreaterThan(0.98);
    expect(umbralShade(umbra + 0.16, umbra, penumbra).umbra).toBeLessThan(0.02);

    const soft = featherCrossing(0.02, umbra, penumbra) - featherCrossing(0.98, umbra, penumbra);
    expect(soft).toBeGreaterThanOrEqual(0.12);
    expect(soft).toBeLessThanOrEqual(0.2);

    let steepest = 0;
    for (let d = umbra - 0.4; d <= umbra + 0.4; d += 0.02) {
      const drop = umbralShade(d, umbra, penumbra).umbra - umbralShade(d + 0.02, umbra, penumbra).umbra;
      steepest = Math.max(steepest, drop);
    }
    expect(steepest).toBeLessThan(0.22);
  });

  it('deepens from bright amber at the umbral rim to dark copper at the shadow center', () => {
    const rim = umbralShade(umbra - 0.22, umbra, penumbra);
    const deep = umbralShade(0.2, umbra, penumbra);
    expect(rim.umbra).toBe(1);
    expect(deep.umbra).toBe(1);
    expect(rim.depth).toBeLessThan(0.15);
    expect(deep.depth).toBeGreaterThan(0.85);
    expect(luminance(rim.rgb)).toBeGreaterThan(luminance(deep.rgb) * 2);
    expect(rim.rgb[0]).toBeGreaterThan(rim.rgb[1]);
    expect(rim.rgb[1] / rim.rgb[0]).toBeGreaterThan(deep.rgb[1] / deep.rgb[0]);
    expect(deep.rgb[0]).toBeGreaterThan(deep.rgb[1] * 3);
    expect(deep.rgb[0]).toBeGreaterThan(deep.rgb[2] * 4);
  });

  it('dusks to a cool neutral just outside the umbra and stays bright farther out', () => {
    const full = umbralShade(penumbra + 0.4, umbra, penumbra);
    const dusk = umbralShade(umbra + 0.16, umbra, penumbra);
    const sun = UMBRAL_SHADE.sunColor.map((channel) => channel * UMBRAL_SHADE.sunGain) as [
      number,
      number,
      number,
    ];
    expect(full.umbra).toBe(0);
    expect(full.rgb[0]).toBeCloseTo(sun[0], 5);
    expect(full.rgb[1]).toBeCloseTo(sun[1], 5);
    expect(full.rgb[2]).toBeCloseTo(sun[2], 5);
    expect(dusk.umbra).toBeLessThan(0.02);
    expect(luminance(dusk.rgb)).toBeLessThan(luminance(full.rgb) * 0.92);
    expect(luminance(dusk.rgb)).toBeGreaterThan(luminance(full.rgb) * 0.65);
    const rim = umbralShade(umbra - 0.22, umbra, penumbra);
    const duskWarmth = dusk.rgb[0] - dusk.rgb[2];
    const rimWarmth = rim.rgb[0] - rim.rgb[2];
    expect(duskWarmth).toBeLessThan(rimWarmth * 0.35);
    expect(dusk.rgb[2] / dusk.rgb[0]).toBeGreaterThan(0.9);
  });

  it('keeps a ~65% partial bright on the sunlit limb and copper inside the umbra', () => {
    const state = lunarEclipseAt(PARTIAL_65, LOS_ANGELES);
    expect(state.kind).toBe('partial');
    expect(state.umbralMagnitude).toBeGreaterThan(0.6);
    expect(state.umbralMagnitude).toBeLessThan(0.7);

    const bright = shadeOnAxis(state, -1);
    const center = shadeOnAxis(state, 0);
    const bitten = shadeOnAxis(state, 1);
    const sun = umbralShade(state.penumbraRadii + 0.5, state.umbraRadii, state.penumbraRadii);

    expect(bright.umbra).toBe(0);
    expect(luminance(bright.rgb)).toBeGreaterThan(luminance(sun.rgb) * 0.97);
    expect(Math.abs(bright.rgb[0] - bright.rgb[2])).toBeLessThan(0.25);
    expect(bitten.umbra).toBe(1);
    expect(bitten.rgb[0]).toBeGreaterThan(bitten.rgb[2] * 3);
    expect(luminance(bitten.rgb)).toBeLessThan(luminance(center.rgb));
    expect(luminance(center.rgb)).toBeLessThan(luminance(bright.rgb) * 0.7);
    expect(luminance(bright.rgb)).toBeGreaterThan(luminance(bitten.rgb) * 3);

    const entered = featherCrossing(0.9, state.umbraRadii, state.penumbraRadii);
    const left = featherCrossing(0.1, state.umbraRadii, state.penumbraRadii);
    expect(left - entered).toBeGreaterThanOrEqual(0.12);
    expect(left - entered).toBeLessThanOrEqual(0.2);
  });

  it('keeps totality copper, brighter on the limb nearest the umbral edge', () => {
    const peak = A.SearchLunarEclipse(new Date('2026-02-01T00:00:00Z')).peak.date;
    const state = lunarEclipseAt(peak, LOS_ANGELES);
    expect(state.kind).toBe('total');
    const edgeLimb = shadeOnAxis(state, -1);
    const center = shadeOnAxis(state, 0);
    const farLimb = shadeOnAxis(state, 1);
    expect(edgeLimb.umbra).toBeGreaterThan(0.95);
    expect(center.umbra).toBe(1);
    expect(farLimb.umbra).toBe(1);
    expect(edgeLimb.depth).toBeLessThan(farLimb.depth);
    expect(luminance(edgeLimb.rgb)).toBeGreaterThan(luminance(farLimb.rgb) * 1.4);
    expect(edgeLimb.rgb[0]).toBeGreaterThan(edgeLimb.rgb[1]);
    expect(farLimb.rgb[0]).toBeGreaterThan(farLimb.rgb[1] * 3);
    expect(luminance(edgeLimb.rgb)).toBeGreaterThan(luminance(center.rgb));
  });

  it('uses the same feather in the Moon shader the orientation dial shares', () => {
    const shader = readFileSync(new URL('../src/scene.ts', import.meta.url), 'utf8');
    expect(shader).toContain('UMBRAL_SHADE.featherRadii');
    expect(shader).toContain('UMBRAL_SHADE.rimColor');
    expect(shader).toContain('UMBRAL_SHADE.coreColor');
    expect(shader).toContain('UMBRAL_SHADE.duskColor');
    expect(shader).not.toContain('smoothstep(-0.01, 0.025');
    const dial = readFileSync(new URL('../src/dial.ts', import.meta.url), 'utf8');
    expect(dial).toContain('source.clone()');
    expect(MOON_FRAGMENT_SHADER).toContain('0.2000');
    expect(MOON_FRAGMENT_SHADER).toContain('1.0000');
    const calls = [...MOON_FRAGMENT_SHADER.matchAll(/smoothstep\(([^)]*)\)/g)].map((match) => match[1]);
    expect(calls.length).toBeGreaterThan(0);
    for (const args of calls) {
      for (const token of args.split(',')) {
        const trimmed = token.trim();
        expect(trimmed, `smoothstep(${args})`).not.toMatch(/^-?\d+$/);
      }
    }
  });
});
