import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import { LOS_ANGELES, earthObserver, type EarthVector, type Place } from '../src/ephemeris';
import { diskMark, horizonCone, type DiskMark } from '../src/orbit';

const RADIUS = 24;

function sunAltitude(date: Date, place: Place): number {
  const observer = new A.Observer(place.latitude, place.longitude, place.heightMeters);
  const equ = A.Equator(A.Body.Sun, date, observer, true, true);
  return A.Horizon(date, observer, equ.ra, equ.dec, 'normal').altitude;
}

function sample(ms: number, place: Place = LOS_ANGELES): { obs: EarthVector; mark: DiskMark; sunLon: number } {
  const date = new Date(ms);
  const sunLon = A.SunPosition(date).elon;
  const obs = earthObserver(date, place);
  return { obs, mark: diskMark(obs, sunLon, RADIUS), sunLon };
}

/** Angle at Earth's center between two ground positions, for a sidereal spin. */
function groundSepDeg(latDeg: number, dtMs: number): number {
  const phi = (latDeg * Math.PI) / 180;
  const delta = (dtMs / 3_600_000) * (360 / 23.9344696) * (Math.PI / 180);
  const cosSep = Math.sin(phi) ** 2 + Math.cos(phi) ** 2 * Math.cos(delta);
  return (Math.acos(Math.min(1, Math.max(-1, cosSep))) * 180) / Math.PI;
}

function vectorSepDeg(a: EarthVector, b: EarthVector): number {
  const dot = Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y + a.z * b.z));
  return (Math.acos(dot) * 180) / Math.PI;
}

function angDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function markAngle(mark: DiskMark): number {
  return Math.atan2(-mark.y, mark.x);
}

function relFromSunDeg(mark: DiskMark, sunLon: number): number {
  const rel = markAngle(mark) - (sunLon * Math.PI) / 180;
  return (Math.atan2(Math.sin(rel), Math.cos(rel)) * 180) / Math.PI;
}

function moonAltitude(date: Date, place: Place): number {
  const observer = new A.Observer(place.latitude, place.longitude, place.heightMeters);
  const equ = A.Equator(A.Body.Moon, date, observer, true, true);
  return A.Horizon(date, observer, equ.ra, equ.dec, 'normal').altitude;
}

const EQUATOR: Place = {
  latitude: 0,
  longitude: LOS_ANGELES.longitude,
  heightMeters: 0,
  label: 'Equator',
};

describe('observer on the orbit diagram', () => {
  it('puts Los Angeles on the day side at noon and the night side at midnight', () => {
    const winterNoon = Date.UTC(2026, 11, 15, 20, 0, 0);
    const winterNight = Date.UTC(2026, 11, 15, 8, 0, 0);
    const summerNoon = Date.UTC(2026, 5, 21, 20, 0, 0);
    const summerNight = Date.UTC(2026, 5, 22, 7, 0, 0);

    for (const ms of [winterNoon, summerNoon]) {
      const { mark } = sample(ms);
      expect(sunAltitude(new Date(ms), LOS_ANGELES)).toBeGreaterThan(20);
      expect(mark.sunward).toBeGreaterThan(0.2);
    }
    for (const ms of [winterNight, summerNight]) {
      const { mark } = sample(ms);
      expect(sunAltitude(new Date(ms), LOS_ANGELES)).toBeLessThan(-20);
      expect(mark.sunward).toBeLessThan(-0.2);
    }
  });

  it('matches the sun arrow half of the disk whenever the Sun is clearly up or down', () => {
    const t0 = Date.UTC(2026, 11, 15);
    for (let minute = 0; minute < 24 * 60; minute += 30) {
      const ms = t0 + minute * 60_000;
      const alt = sunAltitude(new Date(ms), LOS_ANGELES);
      if (Math.abs(alt) < 2) continue;
      const { mark, sunLon } = sample(ms);
      const sun = (sunLon * Math.PI) / 180;
      const alongArrow = mark.x * Math.cos(sun) + mark.y * -Math.sin(sun);
      if (alt > 0) {
        expect(mark.sunward).toBeGreaterThan(0);
        expect(alongArrow).toBeGreaterThan(0);
      } else {
        expect(mark.sunward).toBeLessThan(0);
        expect(alongArrow).toBeLessThan(0);
      }
    }
  });

  it('keeps the marker on the rim and the label on a fixed offset from the site', () => {
    const { obs, mark } = sample(Date.UTC(2026, 11, 15, 20, 0, 0));
    expect(Math.hypot(mark.x, mark.y)).toBeCloseTo(RADIUS, 6);
    expect(Math.hypot(mark.labelX, mark.labelY)).toBeGreaterThan(RADIUS + 4);
    expect(Math.hypot(mark.labelX - mark.x, mark.labelY - mark.y)).toBeGreaterThan(14);
    const site = Math.atan2(obs.y, obs.x);
    const marker = Math.atan2(-mark.y, mark.x);
    expect(Math.abs(angDiff(site, marker))).toBeLessThan(1e-6);
  });

  it('faces the Sun at solar noon, then sunset, midnight, and sunrise around the disk', () => {
    const start = new Date(Date.UTC(2026, 11, 15, 0, 0, 0));
    for (const place of [EQUATOR, LOS_ANGELES]) {
      const observer = new A.Observer(place.latitude, place.longitude, place.heightMeters);
      const noon = A.SearchHourAngle(A.Body.Sun, observer, 0, start, +1).time.date;
      const midnight = A.SearchHourAngle(A.Body.Sun, observer, 12, start, +1).time.date;
      const sunrise = A.SearchRiseSet(A.Body.Sun, observer, +1, start, 2);
      const sunset = A.SearchRiseSet(A.Body.Sun, observer, -1, start, 2);
      expect(sunrise).not.toBeNull();
      expect(sunset).not.toBeNull();

      const noonSample = sample(noon.getTime(), place);
      const setSample = sample(sunset!.date.getTime(), place);
      const midnightSample = sample(midnight.getTime(), place);
      const riseSample = sample(sunrise!.date.getTime(), place);

      const noonRel = relFromSunDeg(noonSample.mark, noonSample.sunLon);
      const setRel = relFromSunDeg(setSample.mark, setSample.sunLon);
      const midnightRel = relFromSunDeg(midnightSample.mark, midnightSample.sunLon);
      const riseRel = relFromSunDeg(riseSample.mark, riseSample.sunLon);

      expect(noonSample.mark.sunward).toBeGreaterThan(0.4);
      expect(Math.abs(noonRel)).toBeLessThan(place.latitude === 0 ? 3 : 20);
      expect(setRel).toBeGreaterThan(85);
      expect(setRel).toBeLessThan(96);
      expect(Math.abs(Math.abs(midnightRel) - 180)).toBeLessThan(place.latitude === 0 ? 3 : 20);
      expect(midnightSample.mark.sunward).toBeLessThan(-0.4);
      expect(riseRel).toBeLessThan(-85);
      expect(riseRel).toBeGreaterThan(-96);

      const noonAng = markAngle(noonSample.mark);
      const setFromNoon = (angDiff(markAngle(setSample.mark), noonAng) * 180) / Math.PI;
      const riseFromNoon = (angDiff(markAngle(riseSample.mark), noonAng) * 180) / Math.PI;
      expect(setFromNoon).toBeGreaterThan(70);
      expect(riseFromNoon).toBeLessThan(-70);
    }
  });

  it('puts the Moon in the above-horizon half-space whenever it is above the horizon', () => {
    const t0 = Date.UTC(2026, 11, 15);
    let checked = 0;
    for (let minute = 0; minute < 48 * 60; minute += 20) {
      const ms = t0 + minute * 60_000;
      const date = new Date(ms);
      const alt = moonAltitude(date, LOS_ANGELES);
      if (Math.abs(alt) < 6) continue;
      const { mark } = sample(ms);
      const moon = A.EclipticGeoMoon(date);
      const moonX = Math.cos((moon.lon * Math.PI) / 180) * 220;
      const moonY = -Math.sin((moon.lon * Math.PI) / 180) * 220;
      const zenithLen = Math.hypot(mark.zenithX, mark.zenithY) || 1;
      const above = (moonX - mark.x) * (mark.zenithX / zenithLen) + (moonY - mark.y) * (mark.zenithY / zenithLen) > 0;
      expect(above).toBe(alt > 0);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(80);
  });

  it('opens a 180° horizon cone along local zenith', () => {
    const { mark } = sample(Date.UTC(2026, 11, 15, 20, 0, 0));
    const cone = horizonCone(mark, RADIUS);
    expect(cone.apexX).toBeCloseTo(mark.x, 8);
    expect(cone.apexY).toBeCloseTo(mark.y, 8);
    expect(Math.hypot(cone.apexX, cone.apexY)).toBeCloseTo(RADIUS, 6);
    expect(cone.zenithX * mark.x + cone.zenithY * mark.y).toBeGreaterThan(0);
    expect(cone.tangentX * cone.zenithX + cone.tangentY * cone.zenithY).toBeCloseTo(0, 8);
    const leftX = cone.apexX + cone.tangentX * cone.radius;
    const leftY = cone.apexY + cone.tangentY * cone.radius;
    const rightX = cone.apexX - cone.tangentX * cone.radius;
    const rightY = cone.apexY - cone.tangentY * cone.radius;
    const midX = (leftX + rightX) / 2;
    const midY = (leftY + rightY) / 2;
    expect(midX).toBeCloseTo(cone.apexX, 8);
    expect(midY).toBeCloseTo(cone.apexY, 8);
    const farX = cone.apexX + cone.zenithX * cone.radius;
    const farY = cone.apexY + cone.zenithY * cone.radius;
    expect(Math.hypot(farX, farY)).toBeGreaterThan(RADIUS + cone.radius * 0.9);
  });

  it('tracks Los Angeles through fast-forward without a label jump', () => {
    const start = Date.UTC(2026, 11, 15, 18, 0, 0);
    const steps = [(6 * 3600 * 1000) / 60, (86400 * 1000) / 60, (7 * 86400 * 1000) / 60];
    for (const step of steps) {
      let prev = sample(start);
      for (let i = 1; i <= 240; i++) {
        const t = start + i * step;
        const mid = sample(t - step / 2);
        const next = sample(t);
        const spun = vectorSepDeg(prev.obs, next.obs);
        expect(Math.abs(spun - groundSepDeg(LOS_ANGELES.latitude, step))).toBeLessThan(0.2);

        const full = Math.hypot(next.mark.labelX - prev.mark.labelX, next.mark.labelY - prev.mark.labelY);
        const half = Math.hypot(mid.mark.labelX - prev.mark.labelX, mid.mark.labelY - prev.mark.labelY);
        expect(full).toBeGreaterThan(0.4);
        expect(half).toBeGreaterThan(full * 0.35);
        expect(half).toBeLessThan(full * 0.65);

        const site = Math.atan2(next.obs.y, next.obs.x);
        const label = Math.atan2(-next.mark.labelY, next.mark.labelX);
        const lead = angDiff(label, site);
        const prevLead = angDiff(Math.atan2(-prev.mark.labelY, prev.mark.labelX), Math.atan2(prev.obs.y, prev.obs.x));
        expect(Math.abs(angDiff(lead, prevLead))).toBeLessThan(1e-6);
        prev = next;
      }
    }
  });
});
