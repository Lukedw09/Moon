import { describe, expect, it } from 'vitest';
import { pixelToLatLon, polarPixel, polarTileUrl, polarTilesForView } from '../src/soil/polar';

describe('polar stereographic WAC caps', () => {
  it('builds the north and south WMTS paths', () => {
    expect(polarTileUrl('N', 3, 4, 2)).toBe(
      'https://trek.nasa.gov/tiles/Moon/NP/LRO_WAC_Mosaic_NPole60_100m_v02/1.0.0/default/default028mm/3/2/4.png',
    );
    expect(polarTileUrl('S', 2, 1, 0)).toContain('/SP/LRO_WAC_Mosaic_SPole60_100m_v02/');
  });

  it('puts the pole at the center of the mosaic and reads it back', () => {
    const north = polarPixel(90, 0, 'N', 3);
    expect(north.col).toBeCloseTo(128 * 8);
    expect(north.row).toBeCloseTo(128 * 8);
    const back = pixelToLatLon(north.col, north.row, 'N', 3);
    expect(back.lat).toBeCloseTo(90, 4);
    const south = polarPixel(-89.67, 129.8, 'S', 4);
    const again = pixelToLatLon(south.col, south.row, 'S', 4);
    expect(again.lat).toBeCloseTo(-89.67, 2);
    expect((((again.lon - 129.8 + 180) % 360) + 360) % 360 - 180).toBeCloseTo(0, 1);
  });

  it('covers a close view of the north pole with a handful of tiles', () => {
    const cover = polarTilesForView(
      'N',
      [
        { lat: 88, lon: -5 },
        { lat: 89.5, lon: 10 },
        { lat: 87, lon: 4 },
      ],
      40,
    );
    expect(cover).not.toBeNull();
    expect(cover!.tiles.length).toBeGreaterThan(0);
    expect(cover!.tiles.length).toBeLessThanOrEqual(64);
    expect(cover!.z).toBeGreaterThanOrEqual(3);
  });
});
