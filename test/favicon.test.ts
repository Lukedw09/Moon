import { describe, expect, it } from 'vitest';
import {
  FAVICON_BUCKET_DEG,
  FAVICON_LIVE_REFRESH_MS,
  FAVICON_MIN_INTERVAL_MS,
  faviconBucket,
  faviconDrawDecision,
} from '../src/favicon';

describe('phase favicon', () => {
  it('keeps a full moon and a new moon on different icons, and waxing opposite waning', () => {
    expect(faviconBucket(0, true)).not.toBe(faviconBucket(180, true));
    expect(faviconBucket(90, true)).not.toBe(faviconBucket(90, false));
    expect(faviconBucket(0, true)).toBe(faviconBucket(360, true));
    expect(faviconBucket(-90, false)).toBe(faviconBucket(270, false));
  });

  it('ignores a phase change smaller than one pixel of terminator', () => {
    const full = faviconBucket(0, true);
    expect(faviconBucket(FAVICON_BUCKET_DEG / 2 - 0.05, true)).toBe(full);
    expect(faviconBucket(FAVICON_BUCKET_DEG / 2 + 0.05, true)).not.toBe(full);
  });

  it('draws immediately, then waits out a fast sweep, then draws again', () => {
    expect(faviconDrawDecision(null, 10, true, 0)).toBe('draw');
    const state = { bucket: faviconBucket(40, true), at: 1_000 };
    expect(faviconDrawDecision(state, 40.4, true, 1_050)).toBe('skip');
    expect(faviconDrawDecision(state, 52, true, 1_000 + 40)).toBe('wait');
    expect(faviconDrawDecision(state, 52, true, 1_000 + FAVICON_MIN_INTERVAL_MS)).toBe('draw');
  });

  it('caps redraws at a few per second and rechecks a live tab every few minutes', () => {
    expect(FAVICON_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(200);
    expect(FAVICON_MIN_INTERVAL_MS).toBeLessThanOrEqual(500);
    expect(1000 / FAVICON_MIN_INTERVAL_MS).toBeLessThanOrEqual(5);
    expect(FAVICON_LIVE_REFRESH_MS).toBeGreaterThanOrEqual(2 * 60 * 1000);
    expect(FAVICON_LIVE_REFRESH_MS).toBeLessThanOrEqual(5 * 60 * 1000);
  });
});
