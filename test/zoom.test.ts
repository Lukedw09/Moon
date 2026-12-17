import { describe, expect, it } from 'vitest';
import {
  ZOOM_PAUSE_MS,
  boostedAltitudeRatio,
  freshZoomStreak,
  nextZoomStreak,
  zoomBoost,
} from '../src/soil/zoom';

describe('zoom acceleration', () => {
  it('starts at normal speed and grows while the same direction continues', () => {
    let streak = freshZoomStreak();
    streak = nextZoomStreak(streak, -1, 1000);
    expect(zoomBoost(streak, 1000)).toBe(1);
    streak = nextZoomStreak(streak, -1, 1600);
    const later = zoomBoost(streak, 1600);
    expect(later).toBeGreaterThan(1.4);
    expect(later).toBeLessThan(3.2);
  });

  it('resets after a pause and when the direction reverses', () => {
    let streak = nextZoomStreak(freshZoomStreak(), -1, 1000);
    streak = nextZoomStreak(streak, -1, 1800);
    streak = nextZoomStreak(streak, -1, 1800 + ZOOM_PAUSE_MS + 50);
    expect(zoomBoost(streak, 1800 + ZOOM_PAUSE_MS + 50)).toBe(1);
    streak = nextZoomStreak(streak, 1, 1800 + ZOOM_PAUSE_MS + 80);
    expect(streak.direction).toBe(1);
    expect(zoomBoost(streak, 1800 + ZOOM_PAUSE_MS + 80)).toBe(1);
  });

  it('speeds up zooming out the same way, and one step stays capped', () => {
    let streak = nextZoomStreak(freshZoomStreak(), 1, 0);
    streak = nextZoomStreak(streak, 1, 700);
    streak = nextZoomStreak(streak, 1, 1100);
    const boost = zoomBoost(streak, 1100);
    expect(boost).toBeCloseTo(3.2, 5);
    const zoomIn = boostedAltitudeRatio(Math.exp(-0.115), boost);
    const zoomOut = boostedAltitudeRatio(Math.exp(0.115), boost);
    expect(zoomIn).toBeGreaterThan(1 / 1.65);
    expect(zoomIn).toBeLessThan(1);
    expect(zoomOut).toBeLessThanOrEqual(1.65);
    expect(zoomOut).toBeGreaterThan(1.3);
  });
});
