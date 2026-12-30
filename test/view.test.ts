import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import * as THREE from 'three';
import { LOS_ANGELES, wrap180, type Place } from '../src/ephemeris';
import {
  DEFAULT_VIEW,
  DEFAULT_VIEW_ADJUST,
  VIEW_PRESETS,
  VIEW_STORAGE_KEY,
  flipRollDeg,
  formatRollDeg,
  observerParallacticAngleDeg,
  orientScreenOffset,
  parallacticAngleDeg,
  readStoredView,
  readStoredViewAdjust,
  resetViewAdjust,
  viewFromPreset,
  viewOrientation,
  wrapHourAngle,
  wrapRollDeg,
  writeStoredView,
  writeStoredViewAdjust,
} from '../src/view';

const SYDNEY: Place = { label: 'Sydney', latitude: -33.8688, longitude: 151.2093, heightMeters: 40 };

function memory() {
  let raw: string | null = null;
  return {
    getItem: (key: string) => (key === VIEW_STORAGE_KEY ? raw : null),
    setItem: (key: string, value: string) => {
      if (key === VIEW_STORAGE_KEY) raw = value;
    },
    raw: () => raw,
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
  it('defaults to Sky and lists the two reference frames', () => {
    expect(DEFAULT_VIEW).toBe('sky');
    expect(VIEW_PRESETS.map((item) => item.id)).toEqual(['sky', 'north']);
    expect(VIEW_PRESETS.map((item) => item.label)).toEqual(['Sky (Zenith up)', 'Celestial North Up']);
  });

  it('keeps the closed View pill labeled View and describes the default orientation', () => {
    const html = readFileSync('index.html', 'utf8');
    const button = html.match(/<button\s+id="view-btn"[\s\S]*?<\/button>/);
    expect(button?.[0]).toContain('>\n              View\n            </button>');
    expect(button?.[0]).toContain('aria-label="View orientation: Sky (Zenith up)"');
    expect(button?.[0]).toContain('title="View orientation: Sky (Zenith up)"');
    expect(html).toContain('Sky (Zenith up)');
    expect(html).toContain('Celestial North Up');
    expect(html).toContain('id="view-roll"');
    expect(html).toContain('id="view-roll-reset"');
    expect(html).toContain('id="view-roll-flip"');
    expect(html).toContain('id="view-mirror"');
    expect(html).not.toContain('SCT camera (180°)');
    expect(html).not.toContain('SCT + diagonal (mirror)');
  });

  it('maps each frame onto a zenith-relative roll, then adds the extra camera roll and mirror', () => {
    const q = -54.2;
    expect(viewOrientation({ preset: 'sky', rollDeg: 0, mirror: false }, q)).toEqual({ upPaDeg: q, mirror: false });
    expect(viewOrientation({ preset: 'north', rollDeg: 0, mirror: false }, q)).toEqual({ upPaDeg: 0, mirror: false });
    expect(viewOrientation({ preset: 'sky', rollDeg: 180, mirror: false }, q)).toEqual({
      upPaDeg: q + 180,
      mirror: false,
    });
    expect(viewOrientation({ preset: 'sky', rollDeg: 0, mirror: true }, q)).toEqual({ upPaDeg: q, mirror: true });
    expect(viewOrientation({ preset: 'north', rollDeg: 38, mirror: true }, q)).toEqual({
      upPaDeg: 38,
      mirror: true,
    });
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
    const rolled = orientScreenOffset(0.4, 1.2, 180, false);
    expect(rolled.x).toBeCloseTo(-0.4, 8);
    expect(rolled.y).toBeCloseTo(-1.2, 8);
    const rolledMirror = orientScreenOffset(0.4, 1.2, 38, true);
    const plain = orientScreenOffset(0.4, 1.2, 38, false);
    expect(rolledMirror.x).toBeCloseTo(-plain.x, 8);
    expect(rolledMirror.y).toBeCloseTo(plain.y, 8);
  });

  it('formats the live readout and wraps ±180° onto the slider', () => {
    expect(formatRollDeg(0)).toBe('0°');
    expect(formatRollDeg(38)).toBe('+38°');
    expect(formatRollDeg(180)).toBe('+180°');
    expect(formatRollDeg(-180)).toBe('-180°');
    expect(formatRollDeg(-9)).toBe('-9°');
    expect(wrapRollDeg(181)).toBe(-179);
    expect(wrapRollDeg(-181)).toBe(179);
    expect(wrapRollDeg(360)).toBe(0);
    expect(flipRollDeg(0)).toBe(180);
    expect(flipRollDeg(180)).toBe(0);
    expect(flipRollDeg(-9)).toBe(171);
    expect(flipRollDeg(90)).toBe(-90);
  });

  it('selecting a reference frame clears Roll and Mirror, and Reset does the same', () => {
    expect(viewFromPreset('sky')).toEqual({ preset: 'sky', rollDeg: 0, mirror: false });
    expect(viewFromPreset('north')).toEqual({ preset: 'north', rollDeg: 0, mirror: false });
    expect(resetViewAdjust({ preset: 'north', rollDeg: -9, mirror: true })).toEqual({
      preset: 'north',
      rollDeg: 0,
      mirror: false,
    });
    expect(resetViewAdjust({ preset: 'sky', rollDeg: 180, mirror: true })).toEqual({
      preset: 'sky',
      rollDeg: 0,
      mirror: false,
    });
  });

  it('saves the chosen frame, roll, and mirror, and falls back to Sky', () => {
    const store = memory();
    expect(readStoredView(store)).toBe('sky');
    expect(readStoredViewAdjust(store)).toEqual(DEFAULT_VIEW_ADJUST);
    expect(writeStoredView(store, 'north')).toBe(true);
    expect(readStoredView(store)).toBe('north');
    const saved = { preset: 'north' as const, rollDeg: -9, mirror: true };
    expect(writeStoredViewAdjust(store, saved)).toBe(true);
    expect(readStoredViewAdjust(store)).toEqual(saved);
    store.setItem(VIEW_STORAGE_KEY, 'nope');
    expect(readStoredView(store)).toBe('sky');
    expect(readStoredViewAdjust(store)).toEqual(DEFAULT_VIEW_ADJUST);
  });

  it('migrates legacy SCT presets onto Sky with the matching roll or mirror', () => {
    const store = memory();
    store.setItem(VIEW_STORAGE_KEY, 'sct180');
    expect(readStoredViewAdjust(store)).toEqual({ preset: 'sky', rollDeg: 180, mirror: false });
    store.setItem(VIEW_STORAGE_KEY, 'mirror');
    expect(readStoredViewAdjust(store)).toEqual({ preset: 'sky', rollDeg: 0, mirror: true });
    store.setItem(VIEW_STORAGE_KEY, JSON.stringify({ preset: 'sct180', rollDeg: 12, mirror: true }));
    expect(readStoredViewAdjust(store)).toEqual({ preset: 'sky', rollDeg: -168, mirror: true });
    store.setItem(VIEW_STORAGE_KEY, JSON.stringify({ preset: 'mirror', rollDeg: -9, mirror: true }));
    expect(readStoredViewAdjust(store)).toEqual({ preset: 'sky', rollDeg: -9, mirror: true });
    store.setItem(VIEW_STORAGE_KEY, '{');
    expect(readStoredViewAdjust(store)).toEqual(DEFAULT_VIEW_ADJUST);
  });
});
