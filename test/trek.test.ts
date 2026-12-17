import { describe, expect, it } from 'vitest';
import { TREK_LEVEL8_M_PER_PX, trekIndex, trekLevel, trekTileUrl } from '../src/soil/trek';

describe('Moon Trek WAC tiles', () => {
  it('builds the WMTS path with row then column', () => {
    expect(trekTileUrl(8, 240, 189)).toBe(
      'https://trek.nasa.gov/tiles/Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0/default/default028mm/8/189/240.jpg',
    );
  });

  it('maps Tycho onto the level-8 tile that covers its center', () => {
    const tile = trekIndex(8, -43.2958, -11.2153);
    expect(tile).toEqual({ x: 240, y: 189 });
  });

  it('stays on the local mosaic until the view is finer than about a kilometer', () => {
    expect(TREK_LEVEL8_M_PER_PX).toBeGreaterThan(80);
    expect(TREK_LEVEL8_M_PER_PX).toBeLessThan(90);
    expect(trekLevel(1300)).toBeNull();
    expect(trekLevel(660)).toBe(5);
    expect(trekLevel(80)).toBe(8);
    expect(trekLevel(30)).toBe(8);
  });
});
