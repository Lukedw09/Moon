/** Night fill at full-globe distance, as a fraction of the gray photo. */
export const NIGHT_FILL_FAR = 0.045;
/**
 * Night fill at the deepest zoom, still a fraction of the photo.
 * Sunlight at full noon is about 1.35 times the photo, so this stays well below day.
 */
export const NIGHT_FILL_NEAR = 0.3;

/**
 * How far the close-up night lighting has come in.
 * 0 at globe distance, exactly 1 at the deepest altitude the camera allows
 * and at anything closer. Tile level does not change this.
 */
export function nightZoom(altKm: number, minAltKm: number): number {
  if (altKm <= minAltKm) return 1;
  const farKm = 3200;
  const t = Math.min(1, Math.max(0, (altKm - minAltKm) / (farKm - minAltKm)));
  const eased = t * t * (3 - 2 * t);
  return 1 - eased;
}
