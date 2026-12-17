import { describe, expect, it } from 'vitest';
import {
  DATELINE_FADE_PX,
  EQ_CAP_LAT,
  TREK_LEVEL8_M_PER_PX,
  datelineBlend,
  datelineFade,
  tilesWithMargin,
  trekIndex,
  trekLevel,
  trekTileUrl,
  trekTilesForSpan,
  trekTilesForView,
} from '../src/soil/trek';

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

  it('keeps every viewed tile and adds one ring around it', () => {
    const covered = tilesWithMargin(
      [
        { x: 10, y: 4 },
        { x: 11, y: 4 },
      ],
      5,
    );
    expect(covered.slice(0, 2)).toEqual([
      { x: 10, y: 4 },
      { x: 11, y: 4 },
    ]);
    expect(covered).toContainEqual({ x: 9, y: 3 });
    expect(covered).toContainEqual({ x: 12, y: 5 });
    expect(covered.length).toBeGreaterThan(2);
  });

  it('stays on the local mosaic until the view is finer than about a kilometer', () => {
    expect(TREK_LEVEL8_M_PER_PX).toBeGreaterThan(80);
    expect(TREK_LEVEL8_M_PER_PX).toBeLessThan(90);
    expect(trekLevel(1300)).toBeNull();
    expect(trekLevel(660)).toBe(5);
    expect(trekLevel(80)).toBe(8);
    expect(trekLevel(30)).toBe(8);
  });

  it('covers a date-line view with one solid block, including both edges', () => {
    const tiles = trekTilesForSpan(5, -2, 2, 180, 12);
    const xs = new Set(tiles.map((tile) => tile.x));
    expect(xs.has(0)).toBe(true);
    expect(xs.has((2 << 5) - 1)).toBe(true);
    expect(tiles.length).toBeLessThan(40);
  });

  it('covers a wide polar view with one solid block, and gives up rather than clipping', () => {
    const cover = trekTilesForView(400, 80, 89.9, 0, 220);
    expect(cover).not.toBeNull();
    expect(cover!.tiles.length).toBeLessThanOrEqual(192);
    expect(cover!.tiles.length).toBeGreaterThan(40);
    expect(trekTilesForView(400, 80, 89.9, 0, 220, 8)).toBeNull();
  });

  it('leaves the polar cap to the stereographic mosaic instead of drawing gores', () => {
    expect(trekTilesForView(80, 86, 89.9, 0, 20)).toBeNull();
    const cover = trekTilesForView(80, 70, 89, 0, 12);
    expect(cover).not.toBeNull();
    for (const tile of cover!.tiles) {
      const span = 180 / (1 << cover!.z);
      const south = 90 - (tile.y + 1) * span;
      expect(south).toBeLessThan(EQ_CAP_LAT);
    }
  });

  it('ramps the antimeridian so both edges meet in the middle', () => {
    expect(datelineFade(0, DATELINE_FADE_PX)).toBe(1);
    expect(datelineFade(DATELINE_FADE_PX, DATELINE_FADE_PX)).toBe(0);
    const own = 40;
    const other = 120;
    expect(datelineBlend(own, other, 1)).toBeCloseTo((own + other) / 2);
    expect(datelineBlend(other, own, 1)).toBeCloseTo((own + other) / 2);
    expect(datelineBlend(own, other, 0)).toBe(own);
  });

  it('still covers a high-latitude view that fits in one block', () => {
    const cover = trekTilesForView(80, 72, 73.5, 10, 6, 64);
    expect(cover).not.toBeNull();
    expect(cover!.z).toBe(8);
    expect(cover!.tiles.length).toBeLessThanOrEqual(64);
    const xs = [...new Set(cover!.tiles.map((tile) => tile.x))].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i] - xs[i - 1]).toBe(1);
  });

  it('does not ask Trek for a view the local mosaic already resolves', () => {
    expect(trekTilesForView(2000, -20, 20, 0, 40)).toBeNull();
  });
});
