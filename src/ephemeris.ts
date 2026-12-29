import * as A from 'astronomy-engine';

/** Mean lunar radius used by the CGI Moon Kit and by astronomy-engine, in km. */
export const MOON_RADIUS_KM = 1737.4;
/** Mean Earth diameter used to express Earth–Moon distance. 2 × 6371 km. */
export const EARTH_DIAMETER_KM = 12742;
export const MEAN_DISTANCE_KM = 384400;
/** Mean length of the synodic month, in days. */
export const SYNODIC_DAYS = 29.530588853;

const DEG = A.DEG2RAD;
const RAD = A.RAD2DEG;

export interface LonLat {
  lon: number;
  lat: number;
}

export interface GeoMoonState {
  date: Date;
  phaseFraction: number;
  phasePercent: number;
  phaseAngleDeg: number;
  phaseName: string;
  ageDays: number;
  waxing: boolean;
  distanceKm: number;
  distanceEarths: number;
  diameterArcsec: number;
  raHours: number;
  decDeg: number;
  subsolar: LonLat;
  subearth: LonLat;
  positionAngleDeg: number;
  eclipticLonDeg: number;
  eclipticLatDeg: number;
  sunEclipticLonDeg: number;
}

export interface Place {
  latitude: number;
  longitude: number;
  heightMeters: number;
  label: string;
}

/** Public-city fallback. Not a personal address. */
export const LOS_ANGELES: Place = {
  latitude: 34.0522,
  longitude: -118.2437,
  heightMeters: 89,
  label: 'Los Angeles',
};

export interface QuarterEvent {
  name: string;
  time: Date;
}

export interface LocalMoon {
  altitudeDeg: number;
  azimuthDeg: number;
  compass: string;
  moonrise: Date | null;
  moonset: Date | null;
  transit: Date | null;
}

export interface OrbitPoint {
  lon: number;
  lat: number;
  distKm: number;
}

export interface OrbitPath {
  centerMs: number;
  samples: OrbitPoint[];
  perigee: OrbitPoint;
  apogee: OrbitPoint;
  ascendingLon: number;
  descendingLon: number;
  moon: OrbitPoint;
  sunLon: number;
}

/** Osculating lunar ellipse in the ecliptic plane, Earth at one focus. */
export interface LunarEllipse {
  eccentricity: number;
  semiMajorKm: number;
  periLonDeg: number;
}

const ECLIPTIC_DEG = Math.PI / 180;

/** Distance from Earth to the ellipse at this ecliptic longitude. */
export function ellipseRadiusKm(ellipse: LunarEllipse, lonDeg: number): number {
  const e = ellipse.eccentricity;
  const nu = (lonDeg - ellipse.periLonDeg) * ECLIPTIC_DEG;
  return (ellipse.semiMajorKm * (1 - e * e)) / (1 + e * Math.cos(nu));
}

/** Ecliptic-plane distance used by the top-down orbit diagram. */
export function moonPlotDistanceKm(moon: OrbitPoint): number {
  return moon.distKm * Math.cos(moon.lat * ECLIPTIC_DEG);
}

function rotateEqjToEct(date: Date, x: number, y: number, z: number, t: A.AstroTime): { x: number; y: number; z: number } {
  const v = A.RotateVector(A.Rotation_EQJ_ECT(date), new A.Vector(x, y, z, t));
  return { x: v.x, y: v.y, z: v.z };
}

/**
 * Live osculating eccentricity and periapsis longitude, scaled so the
 * ellipse passes through the Moon's current ecliptic-plane position.
 */
export function lunarEllipse(date: Date, moon: OrbitPoint): LunarEllipse {
  const st = A.GeoMoonState(date);
  const r = rotateEqjToEct(date, st.x, st.y, st.z, st.t);
  const vel = rotateEqjToEct(date, st.vx, st.vy, st.vz, st.t);
  const hx = r.y * vel.z - r.z * vel.y;
  const hy = r.z * vel.x - r.x * vel.z;
  const hz = r.x * vel.y - r.y * vel.x;
  const mu = A.MassProduct(A.Body.Earth) + A.MassProduct(A.Body.Moon);
  const rmag = Math.hypot(r.x, r.y, r.z) || 1;
  const ex = (vel.y * hz - vel.z * hy) / mu - r.x / rmag;
  const ey = (vel.z * hx - vel.x * hz) / mu - r.y / rmag;
  const ez = (vel.x * hy - vel.y * hx) / mu - r.z / rmag;
  const eccentricity = Math.min(0.25, Math.max(1e-4, Math.hypot(ex, ey, ez)));
  const periLonDeg = mod360((Math.atan2(ey, ex) * 180) / Math.PI);
  const projKm = moonPlotDistanceKm(moon);
  const nu = (moon.lon - periLonDeg) * ECLIPTIC_DEG;
  const semiMajorKm = (projKm * (1 + eccentricity * Math.cos(nu))) / (1 - eccentricity * eccentricity);
  return { eccentricity, semiMajorKm, periLonDeg };
}

function mod360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function diameterArcsecFromKm(distanceKm: number): number {
  const r = MOON_RADIUS_KM;
  return 2 * Math.atan(r / Math.sqrt(distanceKm * distanceKm - r * r)) * RAD * 3600;
}

export const MEAN_DIAMETER_ARCSEC = diameterArcsecFromKm(MEAN_DISTANCE_KM);

export function wrap180(deg: number): number {
  return ((deg + 180) % 360 + 360) % 360 - 180;
}

export function absAngDiff(a: number, b: number): number {
  return Math.abs(wrap180(a - b));
}

export function absHourDiff(a: number, b: number): number {
  let d = a - b;
  d = ((d + 12) % 24 + 24) % 24 - 12;
  return Math.abs(d);
}

/** Cosine of the angular separation between two selenographic points. */
export function separationCos(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = lat1 * DEG;
  const b = lat2 * DEG;
  const d = (lon1 - lon2) * DEG;
  return Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d);
}

/** Solar elevation at a lunar site. Positive means sunlit. */
export function sunElevationDeg(lat: number, lon: number, subsolar: LonLat): number {
  const c = Math.min(1, Math.max(-1, separationCos(lat, lon, subsolar.lat, subsolar.lon)));
  return 90 - Math.acos(c) * RAD;
}

/** Half-width of a principal phase. 5.5° is about 0.45 d × 12.19°/d, half a day either side of the instant. */
const QUARTER_WINDOW_DEG = 5.5;

/**
 * Name the phase from the Sun–Moon ecliptic elongation in degrees (0–360).
 * 0 new, 90 first quarter, 180 full, 270 last quarter, each within ±5.5°.
 * Otherwise the quadrant: waxing while elongation is under 180°.
 */
export function phaseName(elongationDeg: number): string {
  const e = ((elongationDeg % 360) + 360) % 360;
  if (absAngDiff(e, 0) < QUARTER_WINDOW_DEG) return 'New Moon';
  if (absAngDiff(e, 90) < QUARTER_WINDOW_DEG) return 'First Quarter';
  if (absAngDiff(e, 180) < QUARTER_WINDOW_DEG) return 'Full Moon';
  if (absAngDiff(e, 270) < QUARTER_WINDOW_DEG) return 'Last Quarter';
  if (e < 90) return 'Waxing Crescent';
  if (e < 180) return 'Waxing Gibbous';
  if (e < 270) return 'Waning Gibbous';
  return 'Waning Crescent';
}

type M3 = number[];
interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function rotZ(deg: number): M3 {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

function rotX(deg: number): M3 {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

function mul3(a: M3, b: M3): M3 {
  const o = new Array<number>(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return o;
}

function applyTranspose(m: M3, v: Vec3): Vec3 {
  return {
    x: m[0] * v.x + m[3] * v.y + m[6] * v.z,
    y: m[1] * v.x + m[4] * v.y + m[7] * v.z,
    z: m[2] * v.x + m[5] * v.y + m[8] * v.z,
  };
}

function normalize(v: Vec3): Vec3 {
  const n = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / n, y: v.y / n, z: v.z / n };
}

/**
 * Selenographic coordinates of the point where `dir` (J2000, Moon-centered) is overhead.
 * The matrix is the IAU body-to-equatorial rotation from WGCCRE α0, δ0, and W,
 * which astronomy-engine exposes as RotationAxis. This form matches NASA SVS
 * sub-Earth and sub-solar points.
 */
function subPoint(dir: Vec3, axis: A.AxisInfo): LonLat {
  const alpha = axis.ra * 15;
  const delta = axis.dec;
  const bodyToEq = mul3(mul3(rotZ(alpha + 90), rotX(90 - delta)), rotZ(axis.spin));
  const b = applyTranspose(bodyToEq, dir);
  const lat = Math.asin(Math.min(1, Math.max(-1, b.z))) * RAD;
  const lon = wrap180(Math.atan2(b.y, b.x) * RAD);
  return { lat, lon };
}

/** Position angle of the lunar north pole, from celestial north toward celestial east. */
function polePositionAngle(moonRaHours: number, moonDecDeg: number, poleRaHours: number, poleDecDeg: number): number {
  const dRA = (poleRaHours - moonRaHours) * 15 * DEG;
  const dec = moonDecDeg * DEG;
  const decP = poleDecDeg * DEG;
  const y = Math.sin(dRA);
  const x = Math.cos(dec) * Math.tan(decP) - Math.sin(dec) * Math.cos(dRA);
  let pa = Math.atan2(y, x) * RAD;
  if (pa < 0) pa += 360;
  return pa;
}

let newMoonStart = Number.NaN;
let newMoonEnd = Number.NaN;

function ageDays(date: Date): number {
  const t = date.getTime();
  if (!(t >= newMoonStart && t < newMoonEnd)) {
    let q = A.SearchMoonQuarter(new Date(t - 40 * 86400000));
    let prevNew: A.MoonQuarter | null = null;
    for (let i = 0; i < 10; i++) {
      if (q.time.date.getTime() > t) break;
      if (q.quarter === 0) prevNew = q;
      q = A.NextMoonQuarter(q);
    }
    if (!prevNew) throw new Error('Could not find the previous new moon');
    let nextNew = q;
    for (let i = 0; i < 6; i++) {
      if (nextNew.quarter === 0 && nextNew.time.date.getTime() > prevNew.time.date.getTime()) break;
      nextNew = A.NextMoonQuarter(nextNew);
    }
    newMoonStart = prevNew.time.date.getTime();
    newMoonEnd = nextNew.time.date.getTime();
  }
  return (t - newMoonStart) / 86400000;
}

const QUARTER_NAMES = ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'] as const;

export function upcomingQuarters(date: Date): QuarterEvent[] {
  let q = A.SearchMoonQuarter(date);
  const out: QuarterEvent[] = [];
  for (let i = 0; i < 4; i++) {
    out.push({ name: QUARTER_NAMES[q.quarter] ?? 'Quarter', time: q.time.date });
    q = A.NextMoonQuarter(q);
  }
  return out;
}

export function geocentricMoon(date: Date): GeoMoonState {
  const lib = A.Libration(date);
  const ill = A.Illumination(A.Body.Moon, date);
  const moon = A.GeoMoon(date);
  const equ = A.EquatorFromVector(moon);
  const axis = A.RotationAxis(A.Body.Moon, date);
  const sun = A.GeoVector(A.Body.Sun, date, false);
  const earthDir = normalize({ x: -moon.x, y: -moon.y, z: -moon.z });
  const sunDir = normalize({ x: sun.x - moon.x, y: sun.y - moon.y, z: sun.z - moon.z });
  const subearth = subPoint(earthDir, axis);
  const subsolar = subPoint(sunDir, axis);
  const age = ageDays(date);
  const elongation = ((A.MoonPhase(date) % 360) + 360) % 360;
  const phaseFraction = Math.min(1, Math.max(0, ill.phase_fraction));
  const sunPos = A.SunPosition(date);
  return {
    date,
    phaseFraction,
    phasePercent: phaseFraction * 100,
    phaseAngleDeg: ill.phase_angle,
    phaseName: phaseName(elongation),
    ageDays: age,
    waxing: elongation < 180,
    distanceKm: lib.dist_km,
    distanceEarths: lib.dist_km / EARTH_DIAMETER_KM,
    diameterArcsec: lib.diam_deg * 3600,
    raHours: equ.ra,
    decDeg: equ.dec,
    subsolar,
    subearth,
    positionAngleDeg: polePositionAngle(equ.ra, equ.dec, axis.ra, axis.dec),
    eclipticLonDeg: lib.mlon,
    eclipticLatDeg: lib.mlat,
    sunEclipticLonDeg: sunPos.elon,
  };
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function compass(azimuthDeg: number): string {
  const a = ((azimuthDeg % 360) + 360) % 360;
  return COMPASS[Math.round(a / 22.5) % 16];
}

export interface EarthVector {
  /** True ecliptic of date. +X is the March equinox, +Y the June solstice, +Z ecliptic north. */
  x: number;
  y: number;
  z: number;
}

/**
 * Unit vector from the Earth's center to the observer, in the true ecliptic
 * of date. That is the frame SunPosition uses for the orbit diagram's sun
 * arrow, so the day side of this vector is the same direction as the arrow.
 * ObserverVector already rotates the site by Greenwich sidereal time.
 */
export function earthObserver(date: Date, place: Place): EarthVector {
  const lat = Math.min(90, Math.max(-90, place.latitude));
  const lon = wrap180(place.longitude);
  const height = Number.isFinite(place.heightMeters) ? place.heightMeters : 0;
  const observer = new A.Observer(lat, lon, height);
  const eqd = A.ObserverVector(date, observer, true);
  const ect = A.RotateVector(A.Rotation_EQD_ECT(date), eqd);
  const n = Math.hypot(ect.x, ect.y, ect.z) || 1;
  return { x: ect.x / n, y: ect.y / n, z: ect.z / n };
}

export function localCircumstances(date: Date, place: Place): LocalMoon {
  const lat = Math.min(90, Math.max(-90, place.latitude));
  const lon = wrap180(place.longitude);
  const height = Number.isFinite(place.heightMeters) ? place.heightMeters : 0;
  const observer = new A.Observer(lat, lon, height);
  const equ = A.Equator(A.Body.Moon, date, observer, true, true);
  const hor = A.Horizon(date, observer, equ.ra, equ.dec, 'normal');
  const rise = A.SearchRiseSet(A.Body.Moon, observer, +1, date, 14);
  const set = A.SearchRiseSet(A.Body.Moon, observer, -1, date, 14);
  let transit: Date | null = null;
  try {
    transit = A.SearchHourAngle(A.Body.Moon, observer, 0, date, +1).time.date;
  } catch {
    transit = null;
  }
  return {
    altitudeDeg: hor.altitude,
    azimuthDeg: hor.azimuth,
    compass: compass(hor.azimuth),
    moonrise: rise ? rise.date : null,
    moonset: set ? set.date : null,
    transit,
  };
}

function moonEcliptic(date: Date): OrbitPoint {
  const e = A.EclipticGeoMoon(date);
  return { lon: e.lon, lat: e.lat, distKm: e.dist * A.KM_PER_AU };
}

function lerpLon(a: number, b: number, f: number): number {
  return a + f * wrap180(b - a);
}

export function orbitPath(date: Date): OrbitPath {
  const t0 = date.getTime();
  const coarse = 6 * 3600000;
  const span = 18 * 86400000;
  let periT = t0;
  let apoT = t0;
  let periD = Infinity;
  let apoD = -Infinity;
  for (let t = t0 - span; t <= t0 + span; t += coarse) {
    const p = moonEcliptic(new Date(t));
    if (p.distKm < periD) {
      periD = p.distKm;
      periT = t;
    }
    if (p.distKm > apoD) {
      apoD = p.distKm;
      apoT = t;
    }
  }
  const refine = (center: number, pickMin: boolean): OrbitPoint => {
    let bestT = center;
    let bestD = pickMin ? Infinity : -Infinity;
    for (let t = center - 8 * 3600000; t <= center + 8 * 3600000; t += 20 * 60 * 1000) {
      const d = moonEcliptic(new Date(t)).distKm;
      if (pickMin ? d < bestD : d > bestD) {
        bestD = d;
        bestT = t;
      }
    }
    return moonEcliptic(new Date(bestT));
  };

  const samples: OrbitPoint[] = [];
  const rev = 27.321661 * 86400000;
  const n = 90;
  for (let i = 0; i < n; i++) samples.push(moonEcliptic(new Date(t0 - rev / 2 + (rev * i) / n)));

  let ascendingLon = 0;
  let descendingLon = 0;
  let foundA = false;
  let foundD = false;
  let prev = moonEcliptic(new Date(t0 - 16 * 86400000));
  for (let t = t0 - 16 * 86400000 + coarse; t <= t0 + 16 * 86400000; t += coarse) {
    const s = moonEcliptic(new Date(t));
    if (!foundA && prev.lat <= 0 && s.lat > 0) {
      const f = prev.lat / (prev.lat - s.lat);
      ascendingLon = lerpLon(prev.lon, s.lon, f);
      foundA = true;
    }
    if (!foundD && prev.lat >= 0 && s.lat < 0) {
      const f = prev.lat / (prev.lat - s.lat);
      descendingLon = lerpLon(prev.lon, s.lon, f);
      foundD = true;
    }
    prev = s;
    if (foundA && foundD) break;
  }

  return {
    centerMs: t0,
    samples,
    perigee: refine(periT, true),
    apogee: refine(apoT, false),
    ascendingLon,
    descendingLon,
    moon: moonEcliptic(date),
    sunLon: A.SunPosition(date).elon,
  };
}
