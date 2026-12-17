/**
 * LRO WAC polar stereographic mosaics on NASA Moon Trek.
 * North: https://trek.nasa.gov/tiles/Moon/NP/LRO_WAC_Mosaic_NPole60_100m_v02/1.0.0/WMTSCapabilities.xml
 * South: https://trek.nasa.gov/tiles/Moon/SP/LRO_WAC_Mosaic_SPole60_100m_v02/1.0.0/WMTSCapabilities.xml
 * Matrix default028mm, 256 px tiles. The imagery sits in the left half of the
 * declared matrix, a square centered on the pole. Checked: CORS * on the PNG tiles.
 * In the decoded image, +X is east and +Y points down the image.
 */

export type Pole = 'N' | 'S';

export const POLE_RADIUS_M = 1_737_400;
/** Ground meters per pixel of matrix level 0, from the WMTS scale denominator. */
export const POLE_MPP0 = 3.0578404017857101e7 * 0.00028;
export const POLE_MAX_Z = 5;
/** Polar tiles take over completely poleward of this. The fade starts at FADE_LO. */
export const POLE_FADE_LO = 76;
export const POLE_FADE_HI = 84;

export function poleMetersPerPixel(z: number): number {
  return POLE_MPP0 / 2 ** z;
}

/** Pixel column and row of the pole in the full matrix image at this level. */
export function poleCenterPixel(z: number): number {
  return 128 * 2 ** z;
}

export function polarTileUrl(pole: Pole, z: number, x: number, y: number): string {
  const face = pole === 'N' ? 'NP' : 'SP';
  const name = pole === 'N' ? 'NPole' : 'SPole';
  return `https://trek.nasa.gov/tiles/Moon/${face}/LRO_WAC_Mosaic_${name}60_100m_v02/1.0.0/default/default028mm/${z}/${y}/${x}.png`;
}

/** Projected meters. +X is east. For the north cap +Y is longitude 0; the south cap flips Y. */
export function polarMeters(lat: number, lon: number, pole: Pole): { x: number; y: number } {
  const latR = (Math.abs(lat) * Math.PI) / 180;
  const lonR = (lon * Math.PI) / 180;
  const rho = 2 * POLE_RADIUS_M * Math.tan(Math.PI / 4 - latR / 2);
  return {
    x: rho * Math.sin(lonR),
    y: (pole === 'N' ? 1 : -1) * rho * Math.cos(lonR),
  };
}

export function polarPixel(lat: number, lon: number, pole: Pole, z: number): { col: number; row: number } {
  const m = polarMeters(lat, lon, pole);
  const mpp = poleMetersPerPixel(z);
  const center = poleCenterPixel(z);
  return { col: center + m.x / mpp, row: center + m.y / mpp };
}

export function pixelToLatLon(col: number, row: number, pole: Pole, z: number): { lat: number; lon: number } {
  const mpp = poleMetersPerPixel(z);
  const center = poleCenterPixel(z);
  const x = (col - center) * mpp;
  const y = (row - center) * mpp;
  const rho = Math.hypot(x, y);
  const ang = 2 * Math.atan(rho / (2 * POLE_RADIUS_M));
  const latAbs = 90 - (ang * 180) / Math.PI;
  const lon = (Math.atan2(x, (pole === 'N' ? 1 : -1) * y) * 180) / Math.PI;
  return { lat: pole === 'N' ? latAbs : -latAbs, lon };
}

function inCap(lat: number, pole: Pole): boolean {
  return pole === 'N' ? lat > 70 : lat < -70;
}

/**
 * Tiles of one polar mosaic covering the samples. The finest level whose
 * tile count fits is used. Null when nothing in view is inside that cap.
 */
export function polarTilesForView(
  pole: Pole,
  samples: { lat: number; lon: number }[],
  metersPerPixel: number,
  limit = 64,
): { z: number; tiles: { x: number; y: number }[] } | null {
  const capped = samples.filter((sample) => inCap(sample.lat, pole));
  if (!capped.length || !(metersPerPixel > 0) || !(limit > 0)) return null;
  // A close view of the pole shows every longitude. Sample the whole ring so
  // one missing sector is not left as a hard edge against the flat mosaic.
  const surrounds = capped.some((sample) => Math.abs(sample.lat) > 87);
  const around = surrounds
    ? [0, 45, 90, 135, 180, 225, 270, 315].flatMap((lon) => [
        { lat: pole === 'N' ? 88.5 : -88.5, lon },
        { lat: pole === 'N' ? 82 : -82, lon },
      ])
    : [];
  const covered = [...capped, ...around];
  const ideal = Math.max(
    0,
    Math.min(POLE_MAX_Z, Math.round(POLE_MAX_Z - Math.log2(metersPerPixel / (POLE_MPP0 / 2 ** POLE_MAX_Z)))),
  );
  for (let z = ideal; z >= 0; z -= 1) {
    let col0 = Infinity;
    let col1 = -Infinity;
    let row0 = Infinity;
    let row1 = -Infinity;
    for (const sample of covered) {
      const pixel = polarPixel(sample.lat, sample.lon, pole, z);
      col0 = Math.min(col0, pixel.col);
      col1 = Math.max(col1, pixel.col);
      row0 = Math.min(row0, pixel.row);
      row1 = Math.max(row1, pixel.row);
    }
    if (surrounds) {
      const center = poleCenterPixel(z);
      col0 = Math.min(col0, center - 1);
      col1 = Math.max(col1, center + 1);
      row0 = Math.min(row0, center - 1);
      row1 = Math.max(row1, center + 1);
    }
    const edge = 256 * 2 ** z;
    const x0 = Math.max(0, Math.floor((col0 - 256) / 256));
    const x1 = Math.min(2 ** z - 1, Math.floor((col1 + 256) / 256));
    const y0 = Math.max(0, Math.floor((row0 - 256) / 256));
    const y1 = Math.min(edge / 256 - 1, Math.floor((row1 + 256) / 256));
    if (x1 < x0 || y1 < y0) continue;
    const tiles: { x: number; y: number }[] = [];
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) tiles.push({ x, y });
    }
    if (tiles.length > 0 && tiles.length <= limit) return { z, tiles };
  }
  return null;
}
