import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import * as THREE from 'three';
import {
  absAngDiff,
  absHourDiff,
  geocentricMoon,
  orbitPath,
  phaseName,
  sunElevationDeg,
} from '../src/ephemeris';
import { explanation } from '../src/explain';
import { formatAge, formatDec, formatLocalClock, formatRA, formatUT, timeZoneAbbrev } from '../src/format';
import { bodyVector, orientationQuaternion } from '../src/orient';

interface SvsRow {
  time: string;
  phase: number;
  age: number;
  diameter: number;
  distance: number;
  j2000: { ra: number; dec: number };
  subsolar: { lon: number; lat: number };
  subearth: { lon: number; lat: number };
  posangle: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseSvs(time: string): Date {
  const [dd, mon, yyyy, hm] = time.split(' ');
  const [hh, mm] = hm.split(':').map(Number);
  return new Date(Date.UTC(Number(yyyy), MONTHS.indexOf(mon), Number(dd), hh, mm));
}

function track(stat: { max: number; at: string; got: number; exp: number }, err: number, at: string, got: number, exp: number) {
  if (err > stat.max) {
    stat.max = err;
    stat.at = at;
    stat.got = got;
    stat.exp = exp;
  }
}

describe('format', () => {
  it('matches the SVS readout wording for the reference instant', () => {
    expect(formatAge(2.733)).toBe('2d 17h 36m');
    expect(formatRA(21.4518)).toBe('21h 27m 06s');
    expect(formatDec(-15.1077)).toBe('15° 06\' 28"S');
    const sample = new Date(Date.UTC(2027, 0, 10, 14, 0, 0));
    expect(formatUT(sample)).toBe('10 Jan 2027 14:00:00 UT');
    expect(formatLocalClock(sample)).toContain(timeZoneAbbrev(sample));
    expect(formatLocalClock(sample)).toMatch(/\d{2}:\d{2}:\d{2}/);
  });
});

describe('phase name', () => {
  const QUARTERS = ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'] as const;

  it('uses a ±5.5° elongation window, then the waxing and waning quadrants', () => {
    expect(phaseName(0)).toBe('New Moon');
    expect(phaseName(5.49)).toBe('New Moon');
    expect(phaseName(354.51)).toBe('New Moon');
    expect(phaseName(-0.1)).toBe('New Moon');
    expect(phaseName(360)).toBe('New Moon');
    expect(phaseName(5.51)).toBe('Waxing Crescent');
    expect(phaseName(45)).toBe('Waxing Crescent');
    expect(phaseName(84.49)).toBe('Waxing Crescent');
    expect(phaseName(84.51)).toBe('First Quarter');
    expect(phaseName(90)).toBe('First Quarter');
    expect(phaseName(95.49)).toBe('First Quarter');
    expect(phaseName(95.51)).toBe('Waxing Gibbous');
    expect(phaseName(135)).toBe('Waxing Gibbous');
    expect(phaseName(174.49)).toBe('Waxing Gibbous');
    expect(phaseName(174.51)).toBe('Full Moon');
    expect(phaseName(180)).toBe('Full Moon');
    expect(phaseName(185.49)).toBe('Full Moon');
    expect(phaseName(185.51)).toBe('Waning Gibbous');
    expect(phaseName(225)).toBe('Waning Gibbous');
    expect(phaseName(264.49)).toBe('Waning Gibbous');
    expect(phaseName(264.51)).toBe('Last Quarter');
    expect(phaseName(270)).toBe('Last Quarter');
    expect(phaseName(275.49)).toBe('Last Quarter');
    expect(phaseName(275.51)).toBe('Waning Crescent');
    expect(phaseName(315)).toBe('Waning Crescent');
    expect(phaseName(354.49)).toBe('Waning Crescent');
  });

  it('names every principal phase in 2026-2028 at that instant', () => {
    const cited: Array<[string, string]> = [
      ['2026-02-01T22:09:00Z', 'Full Moon'],
      ['2026-09-26T16:49:00Z', 'Full Moon'],
      ['2026-10-18T16:12:00Z', 'First Quarter'],
      ['2028-10-11T11:56:00Z', 'Last Quarter'],
    ];
    for (const [iso, name] of cited) {
      expect(geocentricMoon(new Date(iso)).phaseName).toBe(name);
    }

    const startMs = Date.UTC(2026, 0, 1);
    const endMs = Date.UTC(2029, 0, 1);
    let q = A.SearchMoonQuarter(new Date(startMs - 40 * 86400000));
    const misses: string[] = [];
    let count = 0;
    while (q.time.date.getTime() < endMs) {
      const t = q.time.date.getTime();
      if (t >= startMs) {
        count += 1;
        const got = geocentricMoon(q.time.date);
        const expected = QUARTERS[q.quarter];
        if (got.phaseName !== expected) {
          misses.push(`${q.time.date.toISOString()} expected ${expected}, got ${got.phaseName}`);
        }
        if (q.quarter === 1 && !got.waxing) {
          misses.push(`${q.time.date.toISOString()} first quarter should be waxing`);
        }
        if (q.quarter === 3 && got.waxing) {
          misses.push(`${q.time.date.toISOString()} last quarter should be waning`);
        }
      }
      q = A.NextMoonQuarter(q);
    }
    expect(count).toBe(149);
    expect(misses).toEqual([]);
  });

  it('keeps the quarter name for about half a day on either side of the instant', () => {
    expect(explanation('phase', 'Los Angeles').body).toContain(
      'The name stays on the quarter for about half a day on either side of the exact instant.',
    );
    const startMs = Date.UTC(2026, 0, 1);
    const endMs = Date.UTC(2029, 0, 1);
    let q = A.SearchMoonQuarter(new Date(startMs - 40 * 86400000));
    let count = 0;
    let minSide = Infinity;
    let maxSide = 0;
    while (q.time.date.getTime() < endMs) {
      const t = q.time.date.getTime();
      if (t >= startMs) {
        count += 1;
        const expected = QUARTERS[q.quarter];
        for (const sign of [-1, 1]) {
          const still = geocentricMoon(new Date(t + sign * 9 * 3600000)).phaseName;
          const gone = geocentricMoon(new Date(t + sign * 13 * 3600000)).phaseName;
          expect(still).toBe(expected);
          expect(gone).not.toBe(expected);
          let lo = 9;
          let hi = 13;
          for (let i = 0; i < 12; i++) {
            const mid = (lo + hi) / 2;
            const name = phaseName(A.MoonPhase(new Date(t + sign * mid * 3600000)));
            if (name === expected) lo = mid;
            else hi = mid;
          }
          minSide = Math.min(minSide, lo);
          maxSide = Math.max(maxSide, hi);
        }
      }
      q = A.NextMoonQuarter(q);
    }
    expect(count).toBe(149);
    expect(minSide).toBeGreaterThan(9);
    expect(maxSide).toBeLessThan(13);
  });
});

describe('orientation', () => {
  it('puts east on the right, north up, and tips the pole by position angle', () => {
    const q = new THREE.Quaternion();
    orientationQuaternion(q, 0, 0, 0);
    const face = bodyVector(0, 0).applyQuaternion(q);
    const east = bodyVector(0, 90).applyQuaternion(q);
    const north = bodyVector(90, 0).applyQuaternion(q);
    expect(face.z).toBeCloseTo(1, 5);
    expect(east.x).toBeCloseTo(1, 5);
    expect(north.y).toBeCloseTo(1, 5);

    orientationQuaternion(q, 0, 0, 90);
    const northEast = bodyVector(90, 0).applyQuaternion(q);
    expect(northEast.x).toBeLessThan(-0.99);
    expect(Math.abs(northEast.y)).toBeLessThan(0.02);

    orientationQuaternion(q, 0.186, -3.938, 343.347);
    const sub = bodyVector(0.186, -3.938).applyQuaternion(q);
    expect(sub.z).toBeGreaterThan(0.999);
    const tipped = bodyVector(90, 0).applyQuaternion(q);
    expect(tipped.x).toBeGreaterThan(0.2);
    expect(tipped.y).toBeGreaterThan(0.9);
  });
});

describe('NASA SVS 2027 hourly table', () => {
  const rows = JSON.parse(
    readFileSync(new URL('./fixtures/mooninfo_2027.json', import.meta.url), 'utf8'),
  ) as SvsRow[];

  it('reports maximum errors against every hour of 2027', () => {
    expect(rows.length).toBe(8760);
    const blank = () => ({ max: 0, at: '', got: 0, exp: 0 });
    const stats = {
      phase: blank(),
      age: blank(),
      diameter: blank(),
      distance: blank(),
      ra: blank(),
      dec: blank(),
      subsolarLon: blank(),
      subsolarLat: blank(),
      subearthLon: blank(),
      subearthLat: blank(),
      posangle: blank(),
    };
    for (const row of rows) {
      const date = parseSvs(row.time);
      const got = geocentricMoon(date);
      track(stats.phase, Math.abs(got.phasePercent - row.phase), row.time, got.phasePercent, row.phase);
      track(stats.age, Math.abs(got.ageDays - row.age), row.time, got.ageDays, row.age);
      track(stats.diameter, Math.abs(got.diameterArcsec - row.diameter), row.time, got.diameterArcsec, row.diameter);
      track(stats.distance, Math.abs(got.distanceKm - row.distance), row.time, got.distanceKm, row.distance);
      track(stats.ra, absHourDiff(got.raHours, row.j2000.ra), row.time, got.raHours, row.j2000.ra);
      track(stats.dec, Math.abs(got.decDeg - row.j2000.dec), row.time, got.decDeg, row.j2000.dec);
      track(stats.subsolarLon, absAngDiff(got.subsolar.lon, row.subsolar.lon), row.time, got.subsolar.lon, row.subsolar.lon);
      track(stats.subsolarLat, Math.abs(got.subsolar.lat - row.subsolar.lat), row.time, got.subsolar.lat, row.subsolar.lat);
      track(stats.subearthLon, absAngDiff(got.subearth.lon, row.subearth.lon), row.time, got.subearth.lon, row.subearth.lon);
      track(stats.subearthLat, Math.abs(got.subearth.lat - row.subearth.lat), row.time, got.subearth.lat, row.subearth.lat);
      track(stats.posangle, absAngDiff(got.positionAngleDeg, row.posangle), row.time, got.positionAngleDeg, row.posangle);
    }
    const lines = Object.entries(stats).map(([name, s]) => {
      return `${name.padEnd(12)} max ${s.max.toFixed(5)}  at ${s.at}  got ${s.got.toFixed(4)}  nasa ${s.exp.toFixed(4)}`;
    });
    console.log(['NASA SVS 2027 hourly comparison (8760 hours)', ...lines].join('\n'));

    // Headroom above the measured astronomy-engine vs SVS difference for 2027.
    // A swapped sign or a degree-scale frame error still fails.
    expect(stats.phase.max).toBeLessThanOrEqual(0.03);
    expect(stats.age.max).toBeLessThanOrEqual(0.003);
    expect(stats.diameter.max).toBeLessThanOrEqual(0.8);
    expect(stats.distance.max).toBeLessThanOrEqual(80);
    expect(stats.ra.max).toBeLessThanOrEqual(0.001);
    expect(stats.dec.max).toBeLessThanOrEqual(0.005);
    expect(stats.subsolarLon.max).toBeLessThanOrEqual(0.03);
    expect(stats.subsolarLat.max).toBeLessThanOrEqual(0.01);
    expect(stats.subearthLon.max).toBeLessThanOrEqual(0.015);
    expect(stats.subearthLat.max).toBeLessThanOrEqual(0.01);
    expect(stats.posangle.max).toBeLessThanOrEqual(0.02);
  });

  it('matches the 10 Jan 2027 14:00 UT frame used by the reference still', () => {
    const g = geocentricMoon(new Date(Date.UTC(2027, 0, 10, 14, 0, 0)));
    expect(g.phasePercent).toBeCloseTo(6.57, 1);
    expect(g.phaseName).toBe('Waxing Crescent');
    expect(g.waxing).toBe(true);
    expect(g.distanceKm).toBeGreaterThan(403000);
    expect(g.distanceKm).toBeLessThan(403400);
    expect(absAngDiff(g.subearth.lon, -3.938)).toBeLessThan(0.02);
    expect(Math.abs(g.subearth.lat - 0.186)).toBeLessThan(0.02);
    expect(absAngDiff(g.subsolar.lon, 146.372)).toBeLessThan(0.02);
    expect(absAngDiff(g.positionAngleDeg, 343.347)).toBeLessThan(0.02);
    expect(absHourDiff(g.raHours, 21.4518)).toBeLessThan(0.0002);
    expect(sunElevationDeg(-8.86, 60.91, g.subsolar)).toBeGreaterThan(0);
    expect(sunElevationDeg(9.62, -20.08, g.subsolar)).toBeLessThan(0);
  });

  it('builds an orbit diagram for that instant', () => {
    const path = orbitPath(new Date(Date.UTC(2027, 0, 10, 14, 0, 0)));
    expect(path.samples.length).toBeGreaterThan(40);
    expect(path.perigee.distKm).toBeLessThan(path.apogee.distKm);
    expect(path.perigee.distKm).toBeGreaterThan(350000);
    expect(path.apogee.distKm).toBeLessThan(420000);
    expect(Number.isFinite(path.sunLon)).toBe(true);
    expect(Number.isFinite(path.ascendingLon)).toBe(true);
  });
});
