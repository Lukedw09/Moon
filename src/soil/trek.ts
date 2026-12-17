/**
 * LRO WAC global mosaic on NASA Moon Trek (Solar System Treks, JPL).
 * Checked against the layer WMTS capabilities:
 * https://trek.nasa.gov/tiles/Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0/WMTSCapabilities.xml
 * Tile matrix default028mm, top-left −180°, 90°, 256 px tiles, row then column.
 * Level 8 is 512×256 tiles, about 83 m per pixel at the equator.
 * The source mosaic is 303 pixels per degree, about 100 m per pixel.
 */

export const TREK_LAYER = 'LRO_WAC_Mosaic_Global_303ppd_v02';
export const TREK_STYLE = 'default';
export const TREK_MATRIX = 'default028mm';
export const TREK_MIN_Z = 5;
export const TREK_MAX_Z = 8;
const RADIUS_M = 1737.4e3;
/** Equatorial meters per pixel at the finest published matrix level. */
export const TREK_LEVEL8_M_PER_PX = (2 * Math.PI * RADIUS_M) / (512 * 256);

export function trekTileUrl(z: number, x: number, y: number): string {
  return `https://trek.nasa.gov/tiles/Moon/EQ/${TREK_LAYER}/1.0.0/${TREK_STYLE}/${TREK_MATRIX}/${z}/${y}/${x}.jpg`;
}

/** The tiles that cover `core`, plus the adjacent ring used while panning. Core tiles stay first. */
export function tilesWithMargin(
  core: { x: number; y: number }[],
  z: number,
  limit = 80,
): { x: number; y: number }[] {
  const nx = 2 << z;
  const ny = 1 << z;
  const seen = new Set<string>();
  const kept: { x: number; y: number }[] = [];
  for (const tile of core) {
    const key = `${tile.x},${tile.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(tile);
  }
  const ring: { x: number; y: number }[] = [];
  for (const tile of kept) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const x = (((tile.x + dx) % nx) + nx) % nx;
        const y = tile.y + dy;
        if (y < 0 || y >= ny) continue;
        const neighbor = `${x},${y}`;
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        ring.push({ x, y });
      }
    }
  }
  return [...kept, ...ring].slice(0, limit);
}

/** Column and row in the WMTS matrix. Row 0 is the north edge. */
export function trekIndex(z: number, lat: number, lon: number): { x: number; y: number } | null {
  const nx = 2 << z;
  const ny = 1 << z;
  const lonN = ((lon + 180) % 360 + 360) % 360 - 180;
  const x = Math.floor(((lonN + 180) / 360) * nx);
  const y = Math.floor(((90 - lat) / 180) * ny);
  if (y < 0 || y >= ny) return null;
  return { x: ((x % nx) + nx) % nx, y };
}

/**
 * Matrix level whose pixels are about as fine as the screen.
 * Null when the local 8k mosaic is already fine enough (coarser than level 5).
 */
export function trekLevel(metersPerPixel: number): number | null {
  if (!(metersPerPixel > 0)) return null;
  const z = Math.round(TREK_MAX_Z - Math.log2(metersPerPixel / TREK_LEVEL8_M_PER_PX));
  if (z < TREK_MIN_Z) return null;
  return Math.min(TREK_MAX_Z, z);
}
