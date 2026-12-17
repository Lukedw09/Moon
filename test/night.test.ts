import { describe, expect, it } from 'vitest';
import { NIGHT_FILL_FAR, NIGHT_FILL_NEAR, nightZoom } from '../src/soil/night';

describe('night fill zoom', () => {
  it('is fully brightened at the deepest zoom and still dark on the whole globe', () => {
    expect(NIGHT_FILL_FAR).toBe(0.045);
    expect(NIGHT_FILL_NEAR).toBeGreaterThan(1);
    expect(nightZoom(35, 35)).toBe(1);
    expect(nightZoom(10, 35)).toBe(1);
    expect(nightZoom(7800, 35)).toBe(0);
    expect(nightZoom(14000, 35)).toBe(0);
    expect(nightZoom(900, 35)).toBeGreaterThan(0.4);
    expect(nightZoom(900, 35)).toBeLessThan(0.6);
    expect(nightZoom(400, 35)).toBeGreaterThan(0.8);
  });
});
