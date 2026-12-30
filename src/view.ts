import * as A from 'astronomy-engine';
import type { Place } from './ephemeris';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export type ViewPreset = 'sky' | 'north';

/** Older saved presets that now map onto Sky plus roll or mirror. */
type LegacyViewPreset = 'sct180' | 'sct' | 'mirror';

export const VIEW_STORAGE_KEY = 'moonwatch.view';
export const DEFAULT_VIEW: ViewPreset = 'sky';
export const DEFAULT_ROLL_DEG = 0;
export const ROLL_MIN_DEG = -180;
export const ROLL_MAX_DEG = 180;

/** Preset plus the extra camera roll and left-right mirror layered on top of it. */
export interface ViewAdjust {
  preset: ViewPreset;
  rollDeg: number;
  mirror: boolean;
}

export const DEFAULT_VIEW_ADJUST: ViewAdjust = {
  preset: DEFAULT_VIEW,
  rollDeg: DEFAULT_ROLL_DEG,
  mirror: false,
};

export const VIEW_PRESETS: ReadonlyArray<{ id: ViewPreset; label: string }> = [
  { id: 'sky', label: 'Sky (Zenith up)' },
  { id: 'north', label: 'Celestial North Up' },
];

/** Closed View pill label. The active preset stays in the open menu and aria-label. */
export const VIEW_PILL = 'View';

export interface ViewOrientation {
  /** Position angle of screen-up, from celestial north toward celestial east. */
  upPaDeg: number;
  mirror: boolean;
}

export function isViewPreset(value: unknown): value is ViewPreset {
  return value === 'sky' || value === 'north';
}

function isLegacyViewPreset(value: unknown): value is LegacyViewPreset {
  return value === 'sct180' || value === 'sct' || value === 'mirror';
}

export function viewPill(): string {
  return VIEW_PILL;
}

export function viewPresetInfo(preset: ViewPreset): { id: ViewPreset; label: string } {
  return VIEW_PRESETS.find((item) => item.id === preset) ?? VIEW_PRESETS[0];
}

export function viewOrientationLabel(preset: ViewPreset): string {
  return `View orientation: ${viewPresetInfo(preset).label}`;
}

export function viewAdjustLabel(view: ViewAdjust): string {
  const base = viewOrientationLabel(view.preset);
  const bits: string[] = [];
  if (view.rollDeg !== 0) bits.push(`roll ${formatRollDeg(view.rollDeg)}`);
  if (view.mirror) bits.push('mirrored');
  return bits.length ? `${base}, ${bits.join(', ')}` : base;
}

/** Clamp and snap a roll angle onto the −180°…+180° slider, wrapping past the ends. */
export function wrapRollDeg(deg: number): number {
  if (!Number.isFinite(deg)) return DEFAULT_ROLL_DEG;
  let x = Math.round(deg);
  while (x > ROLL_MAX_DEG) x -= 360;
  while (x < ROLL_MIN_DEG) x += 360;
  return x;
}

export function formatRollDeg(deg: number): string {
  const roll = wrapRollDeg(deg);
  if (roll === 0) return '0°';
  return roll > 0 ? `+${roll}°` : `${roll}°`;
}

/** Opposite roll, used by the one-tap 180° flip. +180° and −180° are the same pose. */
export function flipRollDeg(deg: number): number {
  const rolled = wrapRollDeg(wrapRollDeg(deg) + 180);
  return rolled === -180 ? 180 : rolled;
}

/** Selecting a reference frame restores that frame with no extra roll or mirror. */
export function viewFromPreset(preset: ViewPreset): ViewAdjust {
  return { preset, rollDeg: DEFAULT_ROLL_DEG, mirror: false };
}

/** Reset keeps the current reference frame and clears roll and mirror. */
export function resetViewAdjust(view: ViewAdjust): ViewAdjust {
  return { preset: view.preset, rollDeg: DEFAULT_ROLL_DEG, mirror: false };
}

function migrateLegacyPreset(preset: LegacyViewPreset, rollDeg: number, mirror: boolean | undefined): ViewAdjust {
  if (preset === 'sct180' || preset === 'sct') {
    return {
      preset: 'sky',
      rollDeg: wrapRollDeg(rollDeg + 180),
      mirror: mirror ?? false,
    };
  }
  return {
    preset: 'sky',
    rollDeg,
    mirror: mirror ?? true,
  };
}

export function normalizeViewAdjust(value: unknown): ViewAdjust {
  if (value === 'sct180' || value === 'sct' || value === 'mirror') {
    return migrateLegacyPreset(value, DEFAULT_ROLL_DEG, undefined);
  }
  if (isViewPreset(value)) return viewFromPreset(value);
  if (!value || typeof value !== 'object') return { ...DEFAULT_VIEW_ADJUST };
  const row = value as { preset?: unknown; rollDeg?: unknown; mirror?: unknown };
  const rollDeg = typeof row.rollDeg === 'number' ? wrapRollDeg(row.rollDeg) : DEFAULT_ROLL_DEG;
  const mirror = typeof row.mirror === 'boolean' ? row.mirror : undefined;
  if (isLegacyViewPreset(row.preset)) return migrateLegacyPreset(row.preset, rollDeg, mirror);
  const preset = isViewPreset(row.preset) ? row.preset : DEFAULT_VIEW;
  return { preset, rollDeg, mirror: mirror ?? false };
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

export function viewOrientation(view: ViewAdjust, parallacticDeg: number): ViewOrientation {
  const base = view.preset === 'north' ? 0 : parallacticDeg;
  return { upPaDeg: base + wrapRollDeg(view.rollDeg), mirror: view.mirror };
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

export function readStoredViewAdjust(storage: Pick<Storage, 'getItem'> | null): ViewAdjust {
  if (!storage) return { ...DEFAULT_VIEW_ADJUST };
  try {
    const raw = storage.getItem(VIEW_STORAGE_KEY);
    if (raw == null || raw === '') return { ...DEFAULT_VIEW_ADJUST };
    if (isViewPreset(raw) || isLegacyViewPreset(raw)) return normalizeViewAdjust(raw);
    try {
      return normalizeViewAdjust(JSON.parse(raw) as unknown);
    } catch {
      return { ...DEFAULT_VIEW_ADJUST };
    }
  } catch {
    return { ...DEFAULT_VIEW_ADJUST };
  }
}

export function readStoredView(storage: Pick<Storage, 'getItem'>): ViewPreset {
  return readStoredViewAdjust(storage).preset;
}

export function writeStoredViewAdjust(storage: Pick<Storage, 'setItem'>, view: ViewAdjust): boolean {
  try {
    storage.setItem(VIEW_STORAGE_KEY, JSON.stringify(normalizeViewAdjust(view)));
    return true;
  } catch {
    return false;
  }
}

export function writeStoredView(storage: Pick<Storage, 'setItem'>, preset: ViewPreset): boolean {
  return writeStoredViewAdjust(storage, viewFromPreset(preset));
}

/** Rewrite a migrated legacy value so later loads see the new shape. */
export function persistMigratedView(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  view: ViewAdjust,
): void {
  if (!storage) return;
  try {
    const raw = storage.getItem(VIEW_STORAGE_KEY);
    if (raw != null && raw !== '' && raw !== JSON.stringify(view)) writeStoredViewAdjust(storage, view);
  } catch {
    /* Keep the migrated in-memory view if rewriting storage fails. */
  }
}
