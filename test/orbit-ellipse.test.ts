import { describe, expect, it } from 'vitest';
import {
  ellipseRadiusKm,
  lunarEllipse,
  moonPlotDistanceKm,
  orbitPath,
} from '../src/ephemeris';
import { ellipseOf, orbitFrame } from '../src/orbit';

const WIDTH = 340;
const HEIGHT = 300;
const measure = (line: string) => line.length * 6.4;

function focusOffsetKm(ellipse: { eccentricity: number; semiMajorKm: number }): number {
  return ellipse.semiMajorKm * ellipse.eccentricity;
}

describe('elliptical Moon orbit', () => {
  it('uses a live eccentricity with Earth at the focus', () => {
    const date = new Date(Date.UTC(2026, 11, 15, 20, 0, 0));
    const path = orbitPath(date);
    const ellipse = lunarEllipse(date, path.moon);
    expect(ellipse.eccentricity).toBeGreaterThan(0.03);
    expect(ellipse.eccentricity).toBeLessThan(0.09);

    const peri = ellipseRadiusKm(ellipse, ellipse.periLonDeg);
    const apo = ellipseRadiusKm(ellipse, ellipse.periLonDeg + 180);
    expect(peri).toBeLessThan(apo);
    expect(peri).toBeCloseTo(ellipse.semiMajorKm * (1 - ellipse.eccentricity), 6);
    expect(apo).toBeCloseTo(ellipse.semiMajorKm * (1 + ellipse.eccentricity), 6);
    expect((apo - peri) / (apo + peri)).toBeCloseTo(ellipse.eccentricity, 8);

    const c = focusOffsetKm(ellipse);
    expect(apo - peri).toBeCloseTo(2 * c, 6);
    expect((peri + apo) / 2).toBeCloseTo(ellipse.semiMajorKm, 6);
  });

  it('keeps the live Moon marker on the rendered ellipse', () => {
    const dates = [
      Date.UTC(2026, 0, 10, 14, 0, 0),
      Date.UTC(2026, 5, 21, 20, 0, 0),
      Date.UTC(2026, 11, 15, 20, 0, 0),
      Date.UTC(2027, 0, 10, 14, 0, 0),
    ];
    for (const ms of dates) {
      const path = orbitPath(new Date(ms));
      const frame = orbitFrame(path, WIDTH, HEIGHT, measure);
      const ellipse = ellipseOf(path);
      const plotKm = moonPlotDistanceKm(path.moon);
      expect(ellipseRadiusKm(ellipse, path.moon.lon)).toBeCloseTo(plotKm, 6);

      const moonR = Math.hypot(frame.moon.x - frame.earth.cx, frame.moon.y - frame.earth.cy);
      const moonLon = (Math.atan2(-(frame.moon.y - frame.earth.cy), frame.moon.x - frame.earth.cx) * 180) / Math.PI;
      const ringR = (() => {
        let best = Infinity;
        for (const p of frame.ring) {
          best = Math.min(best, Math.hypot(p.x - frame.moon.x, p.y - frame.moon.y));
        }
        return best;
      })();
      expect(ringR).toBeLessThan(1.2);
      expect(moonR).toBeGreaterThan(40);

      const periPx = (() => {
        const lon = ellipse.periLonDeg;
        let best = frame.ring[0];
        let bestDiff = Infinity;
        for (const p of frame.ring) {
          const plon = (Math.atan2(-(p.y - frame.earth.cy), p.x - frame.earth.cx) * 180) / Math.PI;
          const diff = Math.abs((((plon - lon) % 360) + 540) % 360 - 180);
          if (diff < bestDiff) {
            bestDiff = diff;
            best = p;
          }
        }
        return Math.hypot(best.x - frame.earth.cx, best.y - frame.earth.cy);
      })();
      const apoPx = (() => {
        const lon = ellipse.periLonDeg + 180;
        let best = frame.ring[0];
        let bestDiff = Infinity;
        for (const p of frame.ring) {
          const plon = (Math.atan2(-(p.y - frame.earth.cy), p.x - frame.earth.cx) * 180) / Math.PI;
          const diff = Math.abs((((plon - lon) % 360) + 540) % 360 - 180);
          if (diff < bestDiff) {
            bestDiff = diff;
            best = p;
          }
        }
        return Math.hypot(best.x - frame.earth.cx, best.y - frame.earth.cy);
      })();
      expect(periPx).toBeLessThan(apoPx);
      expect(Math.abs(moonLon - path.moon.lon) % 360).toBeLessThan(3);
    }
  });

  it('places perigee closer to Earth than apogee on the drawn ring', () => {
    const path = orbitPath(new Date(Date.UTC(2026, 8, 1)));
    const frame = orbitFrame(path, WIDTH, HEIGHT, measure);
    const peri = frame.labels.find((label) => label.id === 'perigee');
    const apo = frame.labels.find((label) => label.id === 'apogee');
    expect(peri).toBeTruthy();
    expect(apo).toBeTruthy();
    const periRing = ellipseRadiusKm(frame.ellipse, frame.ellipse.periLonDeg);
    const apoRing = ellipseRadiusKm(frame.ellipse, frame.ellipse.periLonDeg + 180);
    expect(periRing).toBeLessThan(apoRing);
    expect(frame.ellipse.eccentricity).toBeGreaterThan(0.03);
  });
});
