import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import * as THREE from 'three';
import { LOS_ANGELES, wrap180, type Place } from '../src/ephemeris';
import {
  DEFAULT_VIEW,
  VIEW_PRESETS,
  VIEW_STORAGE_KEY,
  observerParallacticAngleDeg,
  orientScreenOffset,
  parallacticAngleDeg,
  readStoredView,
  viewOrientation,
  wrapHourAngle,
  writeStoredView,
} from '../src/view';

const SYDNEY: Place = { label: 'Sydney', latitude: -33.8688, longitude: 151.2093, heightMeters: 40 };

function memory() {
  let raw: string | null = null;
  return {
    getItem: (key: string) => (key === VIEW_STORAGE_KEY ? raw : null),
    setItem: (key: string, value: string) => {
      if (key === VIEW_STORAGE_KEY) raw = value;
    },
  };
}

function circumstances(date: Date, place: Place) {
  const observer = new A.Observer(place.latitude, place.longitude, place.heightMeters);
  const equ = A.Equator(A.Body.Moon, date, observer, true, true);
  const hor = A.Horizon(date, observer, equ.ra, equ.dec, 'normal');
  return {
    altitudeDeg: hor.altitude,
    azimuthDeg: hor.azimuth,
    hourAngleHours: wrapHourAngle(A.HourAngle(A.Body.Moon, date, observer)),
    q: observerParallacticAngleDeg(date, place),
  };
}

function events(place: Place, start: Date) {
  const observer = new A.Observer(place.latitude, place.longitude, place.heightMeters);
  const rise = A.SearchRiseSet(A.Body.Moon, observer, +1, start, 2);
  const set = A.SearchRiseSet(A.Body.Moon, observer, -1, start, 2);
  const transit = A.SearchHourAngle(A.Body.Moon, observer, 0, start, +1);
  if (!rise || !set) throw new Error(`No rise/set for ${place.label}`);
  return { rise: rise.date, set: set.date, transit: transit.time.date };
}

/** Screen-up after rolling a north-up camera so `upPaDeg` is at the top. */
function rolledUp(upPaDeg: number): THREE.Vector3 {
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
  const rad = THREE.MathUtils.degToRad(upPaDeg);
  camera.position.set(0, 0, 4);
  camera.up.set(-Math.sin(rad), Math.cos(rad), 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
}

describe('parallactic angle', () => {
  it('matches the tangent formula away from the poles', () => {
    const q = parallacticAngleDeg(34.0522, 18.4, -3.2);
    const phi = (34.0522 * Math.PI) / 180;
    const dec = (18.4 * Math.PI) / 180;
    const hour = (-3.2 * 15 * Math.PI) / 180;
    const tanQ =
      (Math.atan2(Math.sin(hour), Math.tan(phi) * Math.cos(dec) - Math.sin(dec) * Math.cos(hour)) * 180) / Math.PI;
    expect(q).toBeCloseTo(tanQ, 10);
  });

  it('wraps astronomy-engine hour angles into (−12, 12]', () => {
    expect(wrapHourAngle(0)).toBe(0);
    expect(wrapHourAngle(6.5)).toBe(6.5);
    expect(wrapHourAngle(18)).toBe(-6);
    expect(wrapHourAngle(24)).toBe(0);
  });

  it('is near 0° when the Moon transits due south from Los Angeles', () => {
    const { transit } = events(LOS_ANGELES, new Date('2026-12-26T08:00:00Z'));
    const sky = circumstances(transit, LOS_ANGELES);
    expect(sky.azimuthDeg).toBeGreaterThan(179);
    expect(sky.azimuthDeg).toBeLessThan(181);
    expect(Math.abs(sky.hourAngleHours)).toBeLessThan(0.02);
    expect(Math.abs(sky.q)).toBeLessThan(0.5);
  });

  it('is negative while the Moon rises in the east from Los Angeles', () => {
    const { rise } = events(LOS_ANGELES, new Date('2026-12-26T08:00:00Z'));
    const sky = circumstances(new Date(rise.getTime() + 30 * 60000), LOS_ANGELES);
    expect(sky.azimuthDeg).toBeGreaterThan(45);
    expect(sky.azimuthDeg).toBeLessThan(135);
    expect(sky.hourAngleHours).toBeLessThan(0);
    expect(sky.q).toBeLessThan(-20);
    expect(sky.q).toBeGreaterThan(-90);
  });

  it('is positive while the Moon sets in the west from Los Angeles', () => {
    const { set } = events(LOS_ANGELES, new Date('2026-12-26T08:00:00Z'));
    const sky = circumstances(new Date(set.getTime() - 30 * 60000), LOS_ANGELES);
    expect(sky.azimuthDeg).toBeGreaterThan(225);
    expect(sky.azimuthDeg).toBeLessThan(315);
    expect(sky.hourAngleHours).toBeGreaterThan(0);
    expect(sky.q).toBeGreaterThan(20);
    expect(sky.q).toBeLessThan(90);
  });

  it('flips sign of the transit angle in the southern hemisphere', () => {
    const north = circumstances(events(LOS_ANGELES, new Date('2026-12-26T08:00:00Z')).transit, LOS_ANGELES);
    const southTransit = events(SYDNEY, new Date('2026-12-26T08:00:00Z')).transit;
    const south = circumstances(southTransit, SYDNEY);
    expect(Math.abs(wrap180(south.azimuthDeg))).toBeLessThan(1);
    expect(Math.abs(north.q)).toBeLessThan(0.5);
    expect(Math.abs(Math.abs(south.q) - 180)).toBeLessThan(0.5);

    const southRise = circumstances(
      new Date(events(SYDNEY, new Date('2026-12-26T08:00:00Z')).rise.getTime() + 30 * 60000),
      SYDNEY,
    );
    const southSet = circumstances(
      new Date(events(SYDNEY, new Date('2026-12-26T08:00:00Z')).set.getTime() - 30 * 60000),
      SYDNEY,
    );
    expect(southRise.azimuthDeg).toBeGreaterThan(45);
    expect(southRise.azimuthDeg).toBeLessThan(135);
    expect(southRise.q).toBeLessThan(-90);
    expect(southSet.azimuthDeg).toBeGreaterThan(225);
    expect(southSet.azimuthDeg).toBeLessThan(315);
    expect(southSet.q).toBeGreaterThan(90);
  });
});

describe('view presets', () => {
  it('defaults to Sky and lists the four compact choices', () => {
    expect(DEFAULT_VIEW).toBe('sky');
    expect(VIEW_PRESETS.map((item) => item.id)).toEqual(['sky', 'north', 'sct180', 'mirror']);
    expect(VIEW_PRESETS.map((item) => item.label)).toEqual([
      'Sky (Zenith up)',
      'Celestial North Up',
      'SCT camera (180°)',
      'SCT + diagonal (mirror)',
    ]);
  });

  it('keeps the closed View pill labeled View and describes the default orientation', () => {
    const html = readFileSync('index.html', 'utf8');
    const button = html.match(/<button\s+id="view-btn"[\s\S]*?<\/button>/);
    expect(button?.[0]).toContain('>\n              View\n            </button>');
    expect(button?.[0]).toContain('aria-label="View orientation: Sky (Zenith up)"');
    expect(button?.[0]).toContain('title="View orientation: Sky (Zenith up)"');
  });

  it('maps each preset onto a zenith-relative roll, with a mirror only for the diagonal', () => {
    const q = -54.2;
    expect(viewOrientation('sky', q)).toEqual({ upPaDeg: q, mirror: false });
    expect(viewOrientation('north', q)).toEqual({ upPaDeg: 0, mirror: false });
    expect(viewOrientation('sct180', q)).toEqual({ upPaDeg: q + 180, mirror: false });
    expect(viewOrientation('mirror', q)).toEqual({ upPaDeg: q, mirror: true });
  });

  it('rolls the camera so the chosen position angle is screen-up', () => {
    const north = rolledUp(0);
    expect(north.x).toBeCloseTo(0, 5);
    expect(north.y).toBeCloseTo(1, 5);

    const sky = rolledUp(-54.2);
    const rad = THREE.MathUtils.degToRad(-54.2);
    expect(sky.x).toBeCloseTo(-Math.sin(rad), 5);
    expect(sky.y).toBeCloseTo(Math.cos(rad), 5);

    const flipped = rolledUp(-54.2 + 180);
    expect(flipped.x).toBeCloseTo(-sky.x, 5);
    expect(flipped.y).toBeCloseTo(-sky.y, 5);
  });

  it('rotates and mirrors a north-up screen offset', () => {
    expect(orientScreenOffset(0.4, 1.2, 0, false)).toEqual({ x: 0.4, y: 1.2 });
    const east = orientScreenOffset(-1.5, 0, 90, false);
    expect(east.x).toBeCloseTo(0, 8);
    expect(east.y).toBeCloseTo(1.5, 8);
    const mirrored = orientScreenOffset(0.4, 1.2, 0, true);
    expect(mirrored.x).toBeCloseTo(-0.4, 8);
    expect(mirrored.y).toBeCloseTo(1.2, 8);
  });

  it('saves the chosen preset and falls back to Sky', () => {
    const store = memory();
    expect(readStoredView(store)).toBe('sky');
    expect(writeStoredView(store, 'mirror')).toBe(true);
    expect(readStoredView(store)).toBe('mirror');
    store.setItem(VIEW_STORAGE_KEY, 'nope');
    expect(readStoredView(store)).toBe('sky');
  });
});
