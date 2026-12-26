import * as A from 'astronomy-engine';
import type { Place } from './ephemeris';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export type ViewPreset = 'sky' | 'north' | 'sct180' | 'mirror';

export const VIEW_STORAGE_KEY = 'moonwatch.view';
export const DEFAULT_VIEW: ViewPreset = 'sky';

export const VIEW_PRESETS: ReadonlyArray<{ id: ViewPreset; pill: string; label: string }> = [
  { id: 'sky', pill: 'Sky', label: 'Sky (Zenith up)' },
  { id: 'north', pill: 'North', label: 'Celestial North Up' },
  { id: 'sct180', pill: '180°', label: 'SCT camera (180°)' },
  { id: 'mirror', pill: 'Mirror', label: 'SCT + diagonal (mirror)' },
];

export interface ViewOrientation {
  /** Position angle of screen-up, from celestial north toward celestial east. */
  upPaDeg: number;
  mirror: boolean;
}

export function isViewPreset(value: unknown): value is ViewPreset {
  return value === 'sky' || value === 'north' || value === 'sct180' || value === 'mirror';
}

export function viewPresetInfo(preset: ViewPreset): { id: ViewPreset; pill: string; label: string } {
  return VIEW_PRESETS.find((item) => item.id === preset) ?? VIEW_PRESETS[0];
}

/** Hour angle in (−12, 12], negative before transit. astronomy-engine returns [0, 24). */
export function wrapHourAngle(hours: number): number {
  let wrapped = ((hours % 24) + 24) % 24;
  if (wrapped >= 12) wrapped -= 24;
  return wrapped;
}

/**
 * Parallactic angle q: position angle of the zenith at the Moon, from celestial
 * north toward celestial east. Equivalent to
 * atan2(sin H, tan φ cos δ − sin δ cos H), rewritten to stay defined at the poles.
 */
export function parallacticAngleDeg(latitudeDeg: number, decDeg: number, hourAngleHours: number): number {
  const phi = latitudeDeg * DEG;
  const dec = decDeg * DEG;
  const hour = wrapHourAngle(hourAngleHours) * 15 * DEG;
  const y = Math.cos(phi) * Math.sin(hour);
  const x = Math.sin(phi) * Math.cos(dec) - Math.cos(phi) * Math.sin(dec) * Math.cos(hour);
  return Math.atan2(y, x) * RAD;
}

/** Topocentric parallactic angle for this observer, Moon, and time. */
export function observerParallacticAngleDeg(date: Date, place: Place): number {
  const lat = Math.min(90, Math.max(-90, place.latitude));
  const lon = ((place.longitude + 180) % 360 + 360) % 360 - 180;
  const height = Number.isFinite(place.heightMeters) ? place.heightMeters : 0;
  const observer = new A.Observer(lat, lon, height);
  const equ = A.Equator(A.Body.Moon, date, observer, true, true);
  const hour = A.HourAngle(A.Body.Moon, date, observer);
  return parallacticAngleDeg(lat, equ.dec, hour);
}

export function viewOrientation(preset: ViewPreset, parallacticDeg: number): ViewOrientation {
  if (preset === 'north') return { upPaDeg: 0, mirror: false };
  if (preset === 'sct180') return { upPaDeg: parallacticDeg + 180, mirror: false };
  if (preset === 'mirror') return { upPaDeg: parallacticDeg, mirror: true };
  return { upPaDeg: parallacticDeg, mirror: false };
}

/**
 * Rotate a north-up screen offset into the active view.
 * `x` is screen-right and `y` is screen-up, matching skyScreenOffset.
 */
export function orientScreenOffset(
  x: number,
  y: number,
  upPaDeg: number,
  mirror: boolean,
): { x: number; y: number } {
  const rad = upPaDeg * DEG;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const rx = x * c + y * s;
  const ry = y * c - x * s;
  return { x: mirror ? -rx : rx, y: ry };
}

export function readStoredView(storage: Pick<Storage, 'getItem'>): ViewPreset {
  try {
    const raw = storage.getItem(VIEW_STORAGE_KEY);
    return isViewPreset(raw) ? raw : DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}

export function writeStoredView(storage: Pick<Storage, 'setItem'>, preset: ViewPreset): boolean {
  try {
    storage.setItem(VIEW_STORAGE_KEY, preset);
    return true;
  } catch {
    return false;
  }
}
