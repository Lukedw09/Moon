/** Night fill at full-globe distance, as a fraction of the gray photo. */
export const NIGHT_FILL_FAR = 0.045;
/**
 * Night fill at the deepest zoom, as a multiplier on the photo.
 * Dark mare is only about 0.16 of full scale, so this has to be well above 1
 * for that ground to read near 80/255. A soft ceiling in the shader keeps
 * bright highlands from clipping.
 */
export const NIGHT_FILL_NEAR = 2.5;
/** Altitude where the close-up fill is about half way on. */
const NIGHT_RAMP_KM = 1765;

/**
 * How far the close-up night lighting has come in.
 * 0 at globe distance, about half at 900 km, exactly 1 at the deepest
 * altitude the camera allows. Tile level does not change this.
 */
export function nightZoom(altKm: number, minAltKm: number): number {
  if (altKm <= minAltKm) return 1;
  const t = Math.min(1, Math.max(0, (altKm - minAltKm) / (NIGHT_RAMP_KM - minAltKm)));
  const eased = t * t * (3 - 2 * t);
  return 1 - eased;
}
