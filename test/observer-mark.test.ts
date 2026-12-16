import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import { LOS_ANGELES, earthObserver, type EarthVector, type Place } from '../src/ephemeris';
import { diskMark, type DiskMark } from '../src/orbit';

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

  it('keeps the marker inside the disk and the label on a fixed offset from the site', () => {
    const { obs, mark } = sample(Date.UTC(2026, 11, 15, 20, 0, 0));
    expect(Math.hypot(mark.x, mark.y)).toBeLessThan(RADIUS - 1);
    expect(Math.hypot(mark.labelX, mark.labelY)).toBeGreaterThan(RADIUS + 4);
    expect(Math.hypot(mark.labelX - mark.x, mark.labelY - mark.y)).toBeGreaterThan(14);
    const site = Math.atan2(obs.y, obs.x);
    const marker = Math.atan2(-mark.y, mark.x);
    expect(Math.abs(angDiff(site, marker))).toBeLessThan(1e-6);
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
