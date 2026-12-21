import * as A from 'astronomy-engine';
import {
  EARTH_DIAMETER_KM,
  MOON_RADIUS_KM,
  absAngDiff,
  wrap180,
  type Place,
} from './ephemeris';

/** Mean Earth radius consistent with EARTH_DIAMETER_KM. */
export const EARTH_RADIUS_KM = EARTH_DIAMETER_KM / 2;
/** IAU nominal solar radius. */
export const SUN_RADIUS_KM = 695700;
/**
 * Danjon's atmospheric enlargement. Earth's umbra and penumbra are about 2%
 * larger than the geometric cones because the atmosphere refracts sunlight.
 */
export const DANJON = 1.02;
/** Show the Sun once it is this close to the Moon on the sky. */
export const SUN_APPROACH_DEG = 5;

/**
 * Umbra shading shared by `umbralShade` and the Moon fragment shader.
 * Distances are Moon radii. The feather is the full smoothstep width across
 * the geometric umbra edge: wide enough to read as atmosphere and the Sun's
 * disk, narrow enough that a partial eclipse stays obviously partial.
 */
export const UMBRAL_SHADE = {
  /** Full soft-edge width. 0.20 radii is 10% of the Moon's apparent diameter. */
  featherRadii: 0.2,
  /** How far outside the umbra the cool penumbral dusk is still visible. */
  penumbraDuskRadii: 0.5,
  /** Sunlight scale where the penumbra meets the umbra. */
  duskFloor: 0.78,
  /** How far the inner penumbra shifts from sunlight toward a cool gray. */
  duskTint: 0.62,
  sunGain: 1.35,
  sunColor: [1.08, 1.02, 0.94] as const,
  /** Cool-neutral penumbra, just outside the copper. */
  duskColor: [0.74, 0.78, 0.86] as const,
  /** Warm amber at the outer rim of the umbra. */
  rimColor: [1.62, 0.58, 0.22] as const,
  /** Deep copper toward the center of Earth's shadow. */
  coreColor: [0.78, 0.13, 0.05] as const,
  rimAmp: 0.86,
  coreAmp: 0.44,
  /** Depth (0 at the rim, 1 on the shadow axis) at which the core color is reached. */
  colorDepth: 0.55,
  /** Depth at which the umbra has fallen to its core brightness. */
  ampDepth: 0.72,
  geoFadeLo: 0.85,
  geoFadeHi: 1,
  minUmbra: 0.25,
  minPenumbraSpan: 0.3,
  /** Residual earthshine once direct sunlight is gone. */
  umbraEarthshine: 0.12,
} as const;

const RAD = A.RAD2DEG;

export type LunarKind = 'none' | 'penumbral' | 'partial' | 'total';
export type SolarKind = 'none' | 'partial' | 'annular' | 'total';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SkyOffset {
  /** Moon radii. Screen right is celestial west, screen up is celestial north. */
  x: number;
  y: number;
  separationRad: number;
  /** From celestial north toward celestial east, degrees. */
  positionAngleDeg: number;
}

export interface LunarEclipseState {
  kind: LunarKind;
  separationRad: number;
  separationDeg: number;
  positionAngleDeg: number;
  /** Center of Earth's shadow in the Moon's screen frame, in Moon radii. */
  shadowX: number;
  shadowY: number;
  umbraRad: number;
  penumbraRad: number;
  moonRadiusRad: number;
  /** Shadow radii divided by the Moon's angular radius. */
  umbraRadii: number;
  penumbraRadii: number;
  /** Fraction of the Moon's diameter immersed in the umbra. May exceed 1 in totality. */
  umbralMagnitude: number;
  penumbralMagnitude: number;
  /** Fraction of the Moon's disk area covered by the umbra. */
  obscuration: number;
  aboveHorizon: boolean;
  altitudeDeg: number;
}

export interface SolarEclipseState {
  kind: SolarKind;
  separationRad: number;
  separationDeg: number;
  positionAngleDeg: number;
  /** Sun center relative to the Moon, in Moon radii, same screen frame as the shadow. */
  sunX: number;
  sunY: number;
  moonRadiusRad: number;
  sunRadiusRad: number;
  /** sunRadius / moonRadius. */
  radiusRatio: number;
  /** Fraction of the Sun's disk area covered by the Moon. */
  obscuration: number;
  /** 0 outside totality, 1 once the Moon fully covers the Sun. */
  totality: number;
  /** Corona strength. Stays 0 for partial and annular eclipses. */
  corona: number;
  /** Localized bead where the photosphere is about to disappear. */
  diamond: number;
  moonAltitudeDeg: number;
  sunAltitudeDeg: number;
  moonAzimuthDeg: number;
  sunAzimuthDeg: number;
  moonRaHours: number;
  moonDecDeg: number;
  sunRaHours: number;
  sunDecDeg: number;
  /** Sun above the horizon at this instant. */
  aboveHorizon: boolean;
}

export interface UpcomingLunarEclipse {
  kind: Exclude<LunarKind, 'none'>;
  peak: Date;
  umbralMagnitude: number;
  penumbralMagnitude: number;
  obscuration: number;
  /** Moon above the horizon at the peak. */
  aboveHorizon: boolean;
  /** Moon above the horizon at some point during the penumbral phase. */
  visible: boolean;
  semiPenumbralMinutes: number;
}

export interface UpcomingSolarEclipse {
  kind: Exclude<SolarKind, 'none'>;
  peak: Date;
  obscuration: number;
  sunAltitudeDeg: number;
  /** Sun above the horizon at the peak. */
  aboveHorizon: boolean;
  /** Sun above the horizon at the beginning or the end. */
  visible: boolean;
}

export interface EclipseListing {
  live: string | null;
  liveKind: 'none' | 'lunar' | 'solar';
  lunarTitle: string;
  lunarPeak: Date;
  lunarVisibility: string;
  solarTitle: string;
  solarPeak: Date;
  solarVisibility: string;
}

export const EMPTY_LUNAR: LunarEclipseState = {
  kind: 'none',
  separationRad: Math.PI,
  separationDeg: 180,
  positionAngleDeg: 0,
  shadowX: 0,
  shadowY: 0,
  umbraRad: 0,
  penumbraRad: 0,
  moonRadiusRad: 0,
  umbraRadii: 0,
  penumbraRadii: 0,
  umbralMagnitude: 0,
  penumbralMagnitude: 0,
  obscuration: 0,
  aboveHorizon: false,
  altitudeDeg: 0,
};

export const EMPTY_SOLAR: SolarEclipseState = {
  kind: 'none',
  separationRad: Math.PI,
  separationDeg: 180,
  positionAngleDeg: 0,
  sunX: 0,
  sunY: 0,
  moonRadiusRad: 0,
  sunRadiusRad: 0,
  radiusRatio: 1,
  obscuration: 0,
  totality: 0,
  corona: 0,
  diamond: 0,
  moonAltitudeDeg: 0,
  sunAltitudeDeg: 0,
  moonAzimuthDeg: 0,
  sunAzimuthDeg: 0,
  moonRaHours: 0,
  moonDecDeg: 0,
  sunRaHours: 0,
  sunDecDeg: 0,
  aboveHorizon: false,
};

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function lengthOf(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function normalize(a: Vec3): Vec3 {
  const n = lengthOf(a) || 1;
  return scale(a, 1 / n);
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

type Rgb = readonly [number, number, number];

function mixRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

function scaleRgb(c: Rgb, s: number): [number, number, number] {
  return [c[0] * s, c[1] * s, c[2] * s];
}

export interface UmbraShade {
  /** Direct-sun weight. 1 in full sunlight, 0 deep in the umbra. */
  sunlight: number;
  /** Refracted-umbra weight. 0 outside the feather, 1 inside it. */
  umbra: number;
  /** 0 on the umbral rim, 1 on the axis of Earth's shadow. */
  depth: number;
  /**
   * Linear RGB for a neutral albedo facing the Sun.
   * The shader multiplies sunlight by the lunar Lambert term and the umbra by
   * a milder relief term; those are not folded into `rgb`.
   */
  rgb: [number, number, number];
}

/**
 * Color of Earth's shadow on the Moon at `distanceRadii` from the shadow axis.
 * `umbralShade` and the fragment shader in `scene.ts` use `UMBRAL_SHADE` and
 * the same curve, so the main Moon and the orientation dial feather together.
 */
export function umbralShade(distanceRadii: number, umbraRadii: number, penumbraRadii: number): UmbraShade {
  const edge = distanceRadii - umbraRadii;
  const half = UMBRAL_SHADE.featherRadii * 0.5;
  const umbra = 1 - smoothstep(-half, half, edge);
  const sunlight = 1 - umbra;
  const geoSpan = Math.max(penumbraRadii - umbraRadii, UMBRAL_SHADE.minPenumbraSpan);
  const geo = clamp01(Math.max(edge, 0) / geoSpan);
  const penT = clamp01(edge / UMBRAL_SHADE.penumbraDuskRadii);
  const dusk =
    (1 - smoothstep(0, 1, penT)) * (1 - smoothstep(UMBRAL_SHADE.geoFadeLo, UMBRAL_SHADE.geoFadeHi, geo));
  const sunScale = mix(1, UMBRAL_SHADE.duskFloor, dusk);
  const sunTint = mixRgb(UMBRAL_SHADE.sunColor, UMBRAL_SHADE.duskColor, dusk * UMBRAL_SHADE.duskTint);
  const sunRgb = scaleRgb(sunTint, UMBRAL_SHADE.sunGain * sunScale);
  const depth = clamp01((umbraRadii - distanceRadii) / Math.max(umbraRadii, UMBRAL_SHADE.minUmbra));
  const bloodCol = mixRgb(
    UMBRAL_SHADE.rimColor,
    UMBRAL_SHADE.coreColor,
    smoothstep(0, UMBRAL_SHADE.colorDepth, depth),
  );
  const bloodAmp = mix(
    UMBRAL_SHADE.rimAmp,
    UMBRAL_SHADE.coreAmp,
    smoothstep(0, UMBRAL_SHADE.ampDepth, depth),
  );
  const bloodRgb = scaleRgb(bloodCol, bloodAmp);
  return {
    sunlight,
    umbra,
    depth,
    rgb: [
      sunRgb[0] * sunlight + bloodRgb[0] * umbra,
      sunRgb[1] * sunlight + bloodRgb[1] * umbra,
      sunRgb[2] * sunlight + bloodRgb[2] * umbra,
    ],
  };
}

function observerOf(place: Place): A.Observer {
  const lat = Math.min(90, Math.max(-90, place.latitude));
  const lon = wrap180(place.longitude);
  const height = Number.isFinite(place.heightMeters) ? place.heightMeters : 0;
  return new A.Observer(lat, lon, height);
}

function asVec(v: { x: number; y: number; z: number }): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

/** Angular radius of a sphere of `radiusKm` at `distanceKm`. */
export function angularRadiusRad(radiusKm: number, distanceKm: number): number {
  if (!(distanceKm > radiusKm) || !(radiusKm > 0)) return 0;
  return Math.asin(radiusKm / distanceKm);
}

/**
 * Geocentric angular radii of Earth's umbra and penumbra at the Moon.
 * α_umbra = 1.02 × (π_moon + π_sun − s_sun), and the penumbra uses the sum.
 */
export function shadowAngularRadii(moonDistKm: number, sunDistKm: number): { umbraRad: number; penumbraRad: number } {
  const piMoon = EARTH_RADIUS_KM / moonDistKm;
  const piSun = EARTH_RADIUS_KM / sunDistKm;
  const sunAng = SUN_RADIUS_KM / sunDistKm;
  return {
    umbraRad: DANJON * (piMoon + piSun - sunAng),
    penumbraRad: DANJON * (piMoon + piSun + sunAng),
  };
}

/** Fraction of disk A covered by disk B. Radii and separation share one unit. */
export function diskObscuration(radiusA: number, radiusB: number, separation: number): number {
  const a = radiusA;
  const b = radiusB;
  const c = Math.max(0, separation);
  if (!(a > 0) || !(b > 0)) return 0;
  if (c >= a + b) return 0;
  if (c <= Math.abs(a - b)) return a <= b ? 1 : (b * b) / (a * a);
  const x = (a * a - b * b + c * c) / (2 * c);
  const y2 = a * a - x * x;
  if (y2 <= 0) return a <= b ? 1 : (b * b) / (a * a);
  const y = Math.sqrt(y2);
  const lens1 = a * a * Math.acos(Math.min(1, Math.max(-1, x / a))) - x * y;
  const lens2 = b * b * Math.acos(Math.min(1, Math.max(-1, (c - x) / b))) - (c - x) * y;
  return Math.min(1, Math.max(0, (lens1 + lens2) / (Math.PI * a * a)));
}

/** Diameter fraction of the Moon inside a shadow of the given angular radius. */
export function eclipseMagnitude(shadowRad: number, moonRad: number, separationRad: number): number {
  if (!(moonRad > 0)) return 0;
  return (shadowRad + moonRad - separationRad) / (2 * moonRad);
}

export function lunarKindFromMagnitudes(umbral: number, penumbral: number): LunarKind {
  if (umbral >= 1) return 'total';
  if (umbral > 0) return 'partial';
  if (penumbral > 0) return 'penumbral';
  return 'none';
}

/**
 * How the Moon's disk sits on the Sun.
 * Totality only when the Moon's disk actually covers the Sun.
 * A smaller Moon centered on the Sun is annular, never total.
 */
/** True only while this observer's solar eclipse is in progress. A lunar eclipse is not. */
export function solarEclipseUnderway(kind: SolarKind): boolean {
  return kind !== 'none';
}

export function solarCoverageKind(separation: number, moonRadius: number, sunRadius: number): SolarKind {
  if (!(moonRadius > 0) || !(sunRadius > 0)) return 'none';
  if (separation >= moonRadius + sunRadius) return 'none';
  if (separation + sunRadius <= moonRadius) return 'total';
  if (separation + moonRadius <= sunRadius) return 'annular';
  return 'partial';
}

/**
 * Offset of `target` from `origin` in MoonWatch's screen frame.
 * The rendered Moon keeps celestial north up the screen and celestial east to the left,
 * matching orientationQuaternion's position-angle spin.
 * `x` and `y` are in units of `unitRad` (pass the Moon's angular radius for Moon radii).
 */
export function skyScreenOffset(origin: Vec3, target: Vec3, unitRad: number): SkyOffset {
  const o = normalize(origin);
  const t = normalize(target);
  const cosSep = Math.min(1, Math.max(-1, dot(o, t)));
  const separationRad = Math.acos(cosSep);
  const tangent = sub(t, scale(o, cosSep));
  const tLen = lengthOf(tangent);
  const northPole: Vec3 = { x: 0, y: 0, z: 1 };
  let north = sub(northPole, scale(o, dot(northPole, o)));
  const nLen = lengthOf(north);
  north = nLen < 1e-8 ? { x: 1, y: 0, z: 0 } : scale(north, 1 / nLen);
  const east = normalize(cross(northPole, o));
  let x = 0;
  let y = 0;
  let pa = 0;
  if (tLen > 1e-12 && unitRad > 0) {
    const dir = scale(tangent, 1 / tLen);
    pa = Math.atan2(dot(dir, east), dot(dir, north));
    const radii = separationRad / unitRad;
    x = -Math.sin(pa) * radii;
    y = Math.cos(pa) * radii;
  }
  let positionAngleDeg = pa * RAD;
  if (positionAngleDeg < 0) positionAngleDeg += 360;
  return { x, y, separationRad, positionAngleDeg };
}

function percentClamped(fraction: number, cap: number): number {
  const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return Math.min(cap, Math.max(0, pct));
}

function horizonNote(above: boolean): string {
  return above ? '' : ' · below the horizon';
}

export function lunarStatusLine(state: LunarEclipseState): string | null {
  const note = horizonNote(state.aboveHorizon);
  if (state.kind === 'total') return `Total Lunar Eclipse — 100% umbral${note}`;
  if (state.kind === 'partial') {
    const pct = Math.min(99, Math.max(1, percentClamped(state.umbralMagnitude, 100)));
    return `Partial Lunar Eclipse — ${pct}% umbral${note}`;
  }
  if (state.kind === 'penumbral') {
    const pct = Math.min(99, Math.max(1, percentClamped(state.penumbralMagnitude, 100)));
    return `Penumbral Lunar Eclipse — ${pct}% penumbral${note}`;
  }
  return null;
}

export function solarStatusLine(state: SolarEclipseState): string | null {
  const note = horizonNote(state.aboveHorizon);
  if (state.kind === 'total') return `Total Solar Eclipse — Totality${note}`;
  if (state.kind === 'annular') {
    const pct = Math.min(99, Math.max(1, percentClamped(state.obscuration, 99)));
    return `Annular Solar Eclipse — ${pct}% obscured${note}`;
  }
  if (state.kind === 'partial') {
    const pct = Math.min(99, Math.max(1, percentClamped(state.obscuration, 99)));
    return `Partial Solar Eclipse — ${pct}% obscured${note}`;
  }
  return null;
}

export function liveEclipseLabel(lunar: LunarEclipseState, solar: SolarEclipseState): { text: string; kind: 'lunar' | 'solar' } | null {
  const solarLine = solarStatusLine(solar);
  if (solarLine) return { text: solarLine, kind: 'solar' };
  const lunarLine = lunarStatusLine(lunar);
  if (lunarLine) return { text: lunarLine, kind: 'lunar' };
  return null;
}

function placePhrase(label: string): string {
  if (label === 'Your location') return 'your location';
  return label;
}

function visibilityPhrase(place: Place, above: boolean, partial: boolean): string {
  const where = placePhrase(place.label);
  if (above) return `Visible from ${where}`;
  if (partial) return `Partly visible from ${where}`;
  return `Below the horizon at ${where}`;
}

export function lunarEventTitle(kind: Exclude<LunarKind, 'none'>, umbral: number, penumbral: number): string {
  if (kind === 'total') return 'Total lunar eclipse';
  if (kind === 'partial') {
    const pct = Math.min(99, Math.max(1, percentClamped(umbral, 100)));
    return `Partial lunar eclipse · ${pct}% umbral`;
  }
  const pct = Math.min(99, Math.max(1, percentClamped(penumbral, 100)));
  return `Penumbral lunar eclipse · ${pct}% penumbral`;
}

export function solarEventTitle(kind: Exclude<SolarKind, 'none'>, obscuration: number): string {
  if (kind === 'total') return 'Total solar eclipse · Totality';
  if (kind === 'annular') {
    const pct = Math.min(99, Math.max(1, percentClamped(obscuration, 99)));
    return `Annular solar eclipse · ${pct}% obscured`;
  }
  const pct = Math.min(99, Math.max(1, percentClamped(obscuration, 99)));
  return `Partial solar eclipse · ${pct}% obscured`;
}

function moonAltitude(date: Date, place: Place): number {
  const observer = observerOf(place);
  const equ = A.Equator(A.Body.Moon, date, observer, true, true);
  return A.Horizon(date, observer, equ.ra, equ.dec, 'normal').altitude;
}

/**
 * Earth's shadow on the Moon at `date`, in the same screen frame as the 3D Moon.
 * Far from full moon this returns a none state without walking the shadow cone.
 */
export function lunarEclipseAt(date: Date, place: Place): LunarEclipseState {
  const elongation = ((A.MoonPhase(date) % 360) + 360) % 360;
  if (absAngDiff(elongation, 180) > 15) return EMPTY_LUNAR;

  const moon = asVec(A.GeoMoon(date));
  const sun = asVec(A.GeoVector(A.Body.Sun, date, true));
  const moonDistKm = lengthOf(moon) * A.KM_PER_AU;
  const sunDistKm = lengthOf(sun) * A.KM_PER_AU;
  const moonRadiusRad = angularRadiusRad(MOON_RADIUS_KM, moonDistKm);
  const { umbraRad, penumbraRad } = shadowAngularRadii(moonDistKm, sunDistKm);
  const antiSun = scale(sun, -1);
  const offset = skyScreenOffset(moon, antiSun, moonRadiusRad);
  const umbralMagnitude = eclipseMagnitude(umbraRad, moonRadiusRad, offset.separationRad);
  const penumbralMagnitude = eclipseMagnitude(penumbraRad, moonRadiusRad, offset.separationRad);
  const kind = lunarKindFromMagnitudes(umbralMagnitude, penumbralMagnitude);
  const obscuration = umbraRad > 0 ? diskObscuration(moonRadiusRad, umbraRad, offset.separationRad) : 0;
  const altitudeDeg = moonAltitude(date, place);
  return {
    kind,
    separationRad: offset.separationRad,
    separationDeg: offset.separationRad * RAD,
    positionAngleDeg: offset.positionAngleDeg,
    shadowX: offset.x,
    shadowY: offset.y,
    umbraRad,
    penumbraRad,
    moonRadiusRad,
    umbraRadii: moonRadiusRad > 0 ? umbraRad / moonRadiusRad : 0,
    penumbraRadii: moonRadiusRad > 0 ? penumbraRad / moonRadiusRad : 0,
    umbralMagnitude,
    penumbralMagnitude,
    obscuration,
    aboveHorizon: altitudeDeg > 0,
    altitudeDeg,
  };
}

function solarEffects(separation: number, moonRadius: number, sunRadius: number, obscuration: number): Pick<SolarEclipseState, 'totality' | 'corona' | 'diamond'> {
  const margin = sunRadius > 0 ? (moonRadius - sunRadius - separation) / sunRadius : -1;
  return {
    totality: smoothstep(-0.004, 0.02, margin),
    corona: smoothstep(0, 0.025, margin),
    diamond: smoothstep(0.9, 0.997, obscuration) * (1 - smoothstep(0, 0.03, margin)),
  };
}

/**
 * Topocentric Sun and Moon at `date` for `place`.
 * The Sun's screen offset is in the Moon's celestial frame, so a partial eclipse
 * covers only the overlapping portion and totality appears only when the Moon's
 * disk actually hides the Sun.
 */
export function solarEclipseAt(date: Date, place: Place): SolarEclipseState {
  const elongation = ((A.MoonPhase(date) % 360) + 360) % 360;
  if (absAngDiff(elongation, 0) > 15) return EMPTY_SOLAR;

  const observer = observerOf(place);
  const moonJ = A.Equator(A.Body.Moon, date, observer, false, true);
  const sunJ = A.Equator(A.Body.Sun, date, observer, false, true);
  const moonD = A.Equator(A.Body.Moon, date, observer, true, true);
  const sunD = A.Equator(A.Body.Sun, date, observer, true, true);
  const moonHor = A.Horizon(date, observer, moonD.ra, moonD.dec, 'normal');
  const sunHor = A.Horizon(date, observer, sunD.ra, sunD.dec, 'normal');
  const moonDistKm = moonJ.dist * A.KM_PER_AU;
  const sunDistKm = sunJ.dist * A.KM_PER_AU;
  const moonRadiusRad = angularRadiusRad(MOON_RADIUS_KM, moonDistKm);
  const sunRadiusRad = angularRadiusRad(SUN_RADIUS_KM, sunDistKm);
  const offset = skyScreenOffset(asVec(moonJ.vec), asVec(sunJ.vec), moonRadiusRad);
  const kind = solarCoverageKind(offset.separationRad, moonRadiusRad, sunRadiusRad);
  const obscuration = kind === 'none' ? 0 : diskObscuration(sunRadiusRad, moonRadiusRad, offset.separationRad);
  const effects = solarEffects(offset.separationRad, moonRadiusRad, sunRadiusRad, obscuration);
  return {
    kind,
    separationRad: offset.separationRad,
    separationDeg: offset.separationRad * RAD,
    positionAngleDeg: offset.positionAngleDeg,
    sunX: offset.x,
    sunY: offset.y,
    moonRadiusRad,
    sunRadiusRad,
    radiusRatio: moonRadiusRad > 0 ? sunRadiusRad / moonRadiusRad : 1,
    obscuration: kind === 'total' ? 1 : obscuration,
    ...effects,
    moonAltitudeDeg: moonHor.altitude,
    sunAltitudeDeg: sunHor.altitude,
    moonAzimuthDeg: moonHor.azimuth,
    sunAzimuthDeg: sunHor.azimuth,
    moonRaHours: moonD.ra,
    moonDecDeg: moonD.dec,
    sunRaHours: sunD.ra,
    sunDecDeg: sunD.dec,
    aboveHorizon: sunHor.altitude > 0,
  };
}

interface LunarCache {
  key: string;
  validFrom: number;
  validTo: number;
  event: UpcomingLunarEclipse;
}

interface SolarCache {
  key: string;
  validFrom: number;
  validTo: number;
  event: UpcomingSolarEclipse;
}

let lunarCache: LunarCache | null = null;
let solarCache: SolarCache | null = null;

function placeKey(place: Place): string {
  const height = Number.isFinite(place.heightMeters) ? place.heightMeters : 0;
  return `${place.latitude.toFixed(4)}:${wrap180(place.longitude).toFixed(4)}:${Math.round(height)}`;
}

function describeLunar(info: A.LunarEclipseInfo, place: Place): UpcomingLunarEclipse {
  const peak = info.peak.date;
  const state = lunarEclipseAt(peak, place);
  const kind = state.kind === 'none' ? engineLunarKind(info.kind) : state.kind;
  const span = Math.max(info.sd_penum, 1) * 60 * 1000;
  let visible = state.aboveHorizon;
  if (!visible) {
    for (const f of [-1, -0.5, 0.5, 1]) {
      if (moonAltitude(new Date(peak.getTime() + f * span), place) > 0) {
        visible = true;
        break;
      }
    }
  }
  return {
    kind,
    peak,
    umbralMagnitude: state.umbralMagnitude,
    penumbralMagnitude: state.penumbralMagnitude,
    obscuration: state.kind === 'total' ? 1 : state.obscuration,
    aboveHorizon: state.aboveHorizon,
    visible,
    semiPenumbralMinutes: info.sd_penum,
  };
}

function engineLunarKind(kind: A.EclipseKind): Exclude<LunarKind, 'none'> {
  if (kind === A.EclipseKind.Total) return 'total';
  if (kind === A.EclipseKind.Partial) return 'partial';
  return 'penumbral';
}

function engineSolarKind(kind: A.EclipseKind): Exclude<SolarKind, 'none'> {
  if (kind === A.EclipseKind.Total) return 'total';
  if (kind === A.EclipseKind.Annular) return 'annular';
  return 'partial';
}

/** Next lunar eclipse at or after `date`, including one already underway. */
export function nextLunarEclipse(date: Date, place: Place): UpcomingLunarEclipse {
  const key = placeKey(place);
  const t = date.getTime();
  if (lunarCache && lunarCache.key === key && t >= lunarCache.validFrom && t <= lunarCache.validTo) {
    return lunarCache.event;
  }
  let info = A.SearchLunarEclipse(new Date(t - 20 * 3600000));
  const ended = info.peak.date.getTime() + info.sd_penum * 60000;
  if (ended < t) info = A.NextLunarEclipse(info.peak);
  const event = describeLunar(info, place);
  const validTo = event.peak.getTime() + event.semiPenumbralMinutes * 60000;
  lunarCache = { key, validFrom: t, validTo, event };
  return event;
}

function describeSolar(info: A.LocalSolarEclipseInfo, place: Place): UpcomingSolarEclipse {
  const peak = info.peak.time.date;
  const state = solarEclipseAt(peak, place);
  const kind = state.kind === 'none' ? engineSolarKind(info.kind) : state.kind;
  const aboveHorizon = state.kind === 'none' ? info.peak.altitude > 0 : state.aboveHorizon;
  const edgeUp = info.partial_begin.altitude > 0 || info.partial_end.altitude > 0;
  return {
    kind,
    peak,
    obscuration: kind === 'total' ? 1 : state.kind === 'none' ? info.obscuration : state.obscuration,
    sunAltitudeDeg: state.kind === 'none' ? info.peak.altitude : state.sunAltitudeDeg,
    aboveHorizon,
    visible: aboveHorizon || edgeUp,
  };
}

/** Next solar eclipse for this observer, skipping events that happen fully at night. */
export function nextSolarEclipse(date: Date, place: Place): UpcomingSolarEclipse {
  const key = placeKey(place);
  const t = date.getTime();
  if (solarCache && solarCache.key === key && t >= solarCache.validFrom && t <= solarCache.validTo) {
    return solarCache.event;
  }
  const observer = observerOf(place);
  let info = A.SearchLocalSolarEclipse(new Date(t - 2 * 86400000), observer);
  if (info.partial_end.time.date.getTime() < t) info = A.NextLocalSolarEclipse(info.peak.time, observer);
  const event = describeSolar(info, place);
  solarCache = { key, validFrom: t, validTo: info.partial_end.time.date.getTime(), event };
  return event;
}

export function eclipseListing(
  lunar: LunarEclipseState,
  solar: SolarEclipseState,
  nextLunar: UpcomingLunarEclipse,
  nextSolar: UpcomingSolarEclipse,
  place: Place,
): EclipseListing {
  const live = liveEclipseLabel(lunar, solar);
  return {
    live: live?.text ?? null,
    liveKind: live?.kind ?? 'none',
    lunarTitle: lunarEventTitle(nextLunar.kind, nextLunar.umbralMagnitude, nextLunar.penumbralMagnitude),
    lunarPeak: nextLunar.peak,
    lunarVisibility: visibilityPhrase(place, nextLunar.aboveHorizon, nextLunar.visible && !nextLunar.aboveHorizon),
    solarTitle: solarEventTitle(nextSolar.kind, nextSolar.obscuration),
    solarPeak: nextSolar.peak,
    solarVisibility: visibilityPhrase(place, nextSolar.aboveHorizon, nextSolar.visible && !nextSolar.aboveHorizon),
  };
}
