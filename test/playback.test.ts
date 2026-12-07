import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAYBACK_RATE,
  MAX_FRAME_SECONDS,
  PLAYBACK_RATES,
  advanceSimTime,
  playbackLabel,
} from '../src/playback';

describe('time-lapse playback', () => {
  it('offers hour, day, and week speeds', () => {
    expect(PLAYBACK_RATES.map((rate) => rate.perSecond)).toEqual([3600, 6 * 3600, 86400, 7 * 86400]);
    expect(DEFAULT_PLAYBACK_RATE).toBe(86400);
  });

  it('advances a fraction of a frame instead of jumping whole hours', () => {
    const start = Date.UTC(2026, 10, 24, 14, 10, 0);
    const frame = 1 / 60;
    const step = advanceSimTime(start, frame, 86400);
    expect(step - start).toBeCloseTo((86400 * 1000) / 60, 4);
    let t = start;
    for (let i = 0; i < 60; i++) t = advanceSimTime(t, frame, 86400);
    expect(t - start).toBeCloseTo(86400 * 1000, 2);
  });

  it('matches two half-frames to one frame', () => {
    const start = 1_700_000_000_000;
    const once = advanceSimTime(start, 1 / 60, 3600);
    const twice = advanceSimTime(advanceSimTime(start, 1 / 120, 3600), 1 / 120, 3600);
    expect(twice).toBeCloseTo(once, 4);
  });

  it('rewinds at the same rate', () => {
    const start = 10_000_000;
    const forward = advanceSimTime(start, 0.02, 6 * 3600, false);
    const back = advanceSimTime(start, 0.02, 6 * 3600, true);
    expect(forward - start).toBeCloseTo(start - back, 4);
    expect(back).toBeLessThan(start);
  });

  it('clamps a stalled frame so playback does not skip', () => {
    const start = 0;
    const jumped = advanceSimTime(start, 5, 86400);
    expect(jumped).toBeCloseTo(MAX_FRAME_SECONDS * 86400 * 1000, 4);
  });

  it('names the fast-forward and rewind state', () => {
    expect(playbackLabel(86400, false)).toBe('FAST-FORWARD × 1 day/s');
    expect(playbackLabel(7 * 86400, true)).toBe('REWIND × 1 week/s');
    expect(playbackLabel(3600, false)).toBe('FAST-FORWARD × 1 h/s');
  });
});
