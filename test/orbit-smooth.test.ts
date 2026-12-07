import { describe, expect, it } from 'vitest';
import { orbitPath } from '../src/ephemeris';
import { advanceSimTime } from '../src/playback';
import {
  ORBIT_TRACK_MS,
  orbitFrame,
  orbitLabelsClear,
  orbitTrackStale,
  type OrbitFrame,
} from '../src/orbit';

const WIDTH = 340;
const HEIGHT = 300;
const measure = (line: string) => {
  const widths: Record<string, number> = {
    PERIGEE: 48,
    APOGEE: 46,
    ASCENDING: 66,
    DESCENDING: 72,
    NODE: 36,
  };
  return widths[line] ?? line.length * 6.4;
};

function frameAt(ms: number): OrbitFrame {
  return orbitFrame(orbitPath(new Date(ms)), WIDTH, HEIGHT, measure);
}

function stepOf(a: OrbitFrame, b: OrbitFrame): { label: number; ring: number } {
  let label = 0;
  for (let i = 0; i < a.labels.length; i++) {
    label = Math.max(label, Math.hypot(a.labels[i].x - b.labels[i].x, a.labels[i].y - b.labels[i].y));
  }
  let ring = 0;
  for (let i = 0; i < a.ringRadii.length; i++) ring = Math.max(ring, Math.abs(a.ringRadii[i] - b.ringRadii[i]));
  return { label, ring };
}

describe('orbit diagram motion', () => {
  it('refreshes from simulated time, not a wall-clock gap', () => {
    const t = Date.UTC(2026, 1, 1);
    expect(orbitTrackStale(null, t)).toBe(true);
    expect(orbitTrackStale(t, t + ORBIT_TRACK_MS - 1)).toBe(false);
    expect(orbitTrackStale(t, t + ORBIT_TRACK_MS)).toBe(true);

    let center: number | null = null;
    let sim = t;
    const frameMs = (7 * 86400 * 1000) / 60;
    let maxLag = 0;
    for (let i = 0; i < 400; i++) {
      sim = advanceSimTime(sim, 1 / 60, 7 * 86400);
      if (orbitTrackStale(center, sim)) {
        if (center != null) maxLag = Math.max(maxLag, Math.abs(sim - center));
        center = sim;
      }
    }
    expect(maxLag).toBeLessThanOrEqual(frameMs + 1);
    expect(Math.abs(frameMs - 168 * 60 * 1000)).toBeLessThan(1);
  });

  it('keeps labels and the ring continuous at one-minute and fast-forward steps', () => {
    const start = Date.UTC(2026, 1, 1, 22, 9, 0);
    const minute = 60 * 1000;
    const rates: Array<{ name: string; step: number; limitLabel: number; limitRing: number }> = [
      { name: '1 min', step: minute, limitLabel: 1.5, limitRing: 0.2 },
      { name: '6 h/s frame', step: (6 * 3600 * 1000) / 60, limitLabel: 2, limitRing: 0.35 },
      { name: '1 day/s frame', step: (86400 * 1000) / 60, limitLabel: 2, limitRing: 0.5 },
      { name: '1 week/s frame', step: (7 * 86400 * 1000) / 60, limitLabel: 2.5, limitRing: 1 },
    ];

    for (const rate of rates) {
      const span = rate.step === minute ? 2 * 24 * 60 * minute : 12 * 24 * 60 * minute;
      let prev = frameAt(start);
      expect(orbitLabelsClear(prev, WIDTH, HEIGHT)).toBe(true);
      let maxLabel = 0;
      let maxRing = 0;
      for (let t = start + rate.step; t <= start + span; t += rate.step) {
        const next = frameAt(t);
        const step = stepOf(prev, next);
        maxLabel = Math.max(maxLabel, step.label);
        maxRing = Math.max(maxRing, step.ring);
        expect(orbitLabelsClear(next, WIDTH, HEIGHT)).toBe(true);
        prev = next;
      }
      console.log(
        `orbit ${rate.name}: max label ${maxLabel.toFixed(3)} px, max ring radius ${maxRing.toFixed(3)} px`,
      );
      expect(maxLabel).toBeLessThan(rate.limitLabel);
      expect(maxRing).toBeLessThan(rate.limitRing);
    }
  });
});
