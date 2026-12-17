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

/** One tile covers this many degrees of latitude and of longitude. */
export function trekTileDegrees(z: number): number {
  return 180 / (1 << z);
}

function wrap180(value: number): number {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

/**
 * Every matrix cell covering a latitude band and a longitude span around `centerLon`.
 * The longitude span may cross the antimeridian. Cells come out as one solid block.
 */
export function trekTilesForSpan(
  z: number,
  south: number,
  north: number,
  centerLon: number,
  lonSpanDeg: number,
): { x: number; y: number }[] {
  const nx = 2 << z;
  const tile = trekTileDegrees(z);
  const southC = Math.max(-89.999, Math.min(89.999, Math.min(south, north)));
  const northC = Math.max(-89.999, Math.min(89.999, Math.max(south, north)));
  const yNorth = trekIndex(z, northC, 0);
  const ySouth = trekIndex(z, southC, 0);
  if (!yNorth || !ySouth) return [];
  const span = Math.max(tile, Math.min(360, lonSpanDeg));
  const cols = Math.min(nx, Math.ceil(span / tile) + 1);
  const x0 = trekIndex(z, 0, wrap180(centerLon - span / 2));
  if (!x0) return [];
  const tiles: { x: number; y: number }[] = [];
  for (let y = yNorth.y; y <= ySouth.y; y += 1) {
    for (let i = 0; i < cols; i += 1) tiles.push({ x: (x0.x + i) % nx, y });
  }
  return tiles;
}

/**
 * Finest Trek level that covers the whole view with one solid block of tiles.
 * A partial block becomes a triangle or a fan of wedges, so this returns null
 * instead of clipping. The limit is high enough for one full ring of level-5
 * tiles around a pole (the coarser mosaic stays continuous there).
 */
function polarRow(z: number, y: number): boolean {
  const tile = trekTileDegrees(z);
  const north = 90 - y * tile;
  const south = north - tile;
  return north > 88.5 || south < -88.5;
}

export function trekTilesForView(
  metersPerPixel: number,
  south: number,
  north: number,
  centerLon: number,
  lonSpanDeg: number,
  limit = 192,
): { z: number; tiles: { x: number; y: number }[] } | null {
  const ideal = trekLevel(metersPerPixel);
  if (ideal === null || !(limit > 0)) return null;
  const pole = north > 88.5 || south < -88.5;
  let withoutPole: { z: number; tiles: { x: number; y: number }[] } | null = null;
  for (let z = ideal; z >= TREK_MIN_Z; z -= 1) {
    const tiles = trekTilesForSpan(z, south, north, centerLon, lonSpanDeg);
    if (!pole) {
      if (tiles.length > 0 && tiles.length <= limit) return { z, tiles };
      continue;
    }
    // A partial ring of tiles around the pole is a fan of wedges. Use the whole
    // ring, or leave that row to the continuous local mosaic.
    const nx = 2 << z;
    const rows = new Set(tiles.map((tile) => tile.y));
    const polar = [...rows].filter((y) => polarRow(z, y));
    const rest = tiles.filter((tile) => !polar.includes(tile.y));
    const ring = polar.length * nx;
    if (ring > 0 && rest.length + ring <= limit) {
      const all = rest.slice();
      for (const y of polar) {
        for (let x = 0; x < nx; x += 1) all.push({ x, y });
      }
      return { z, tiles: all };
    }
    if (!withoutPole && rest.length > 0 && rest.length <= limit) withoutPole = { z, tiles: rest };
  }
  return withoutPole;
}
