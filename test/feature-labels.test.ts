import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MEAN_DIAMETER_ARCSEC, geocentricMoon, sunElevationDeg, type GeoMoonState } from '../src/ephemeris';
import { FEATURES } from '../src/features';
import { stepFeatureLabels, type DiscSample, type DiscSticky } from '../src/labels';
import { bodyVector, orientationQuaternion } from '../src/orient';

interface Size {
  w: number;
  h: number;
  kind: string;
}

const sizes = JSON.parse(readFileSync(new URL('./fixtures/label-sizes.json', import.meta.url), 'utf8')) as {
  desktop: Record<string, Size>;
  short: Record<string, Size>;
};

function projector(width: number, height: number) {
  const camera = new THREE.PerspectiveCamera(28, width / height, 0.05, 30);
  const quaternion = new THREE.Quaternion();
  const body = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const half = THREE.MathUtils.degToRad(camera.fov / 2) * 0.9;
  camera.position.set(0, 0, 1 / Math.tan(half));
  camera.aspect = width / height;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  return (geo: GeoMoonState, lat: number, lon: number) => {
    orientationQuaternion(quaternion, geo.subearth.lat, geo.subearth.lon, geo.positionAngleDeg);
    bodyVector(lat, lon, body).applyQuaternion(quaternion);
    const facing = body.z;
    if (facing <= 0.02) return null;
    body.multiplyScalar(geo.diameterArcsec / MEAN_DIAMETER_ARCSEC);
    camera.updateMatrixWorld();
    projected.copy(body).project(camera);
    return {
      x: (projected.x * 0.5 + 0.5) * width,
      y: (-projected.y * 0.5 + 0.5) * height,
      facing,
    };
  };
}

function samples(geo: GeoMoonState, table: Record<string, Size>, project: ReturnType<typeof projector>): DiscSample[] {
  return FEATURES.map((feature) => {
    const size = table[feature.name];
    const point = project(geo, feature.lat, feature.lon);
    return {
      id: feature.name,
      kind: feature.kind,
      x: point?.x ?? 0,
      y: point?.y ?? 0,
      facing: point?.facing ?? 0,
      elev: sunElevationDeg(feature.lat, feature.lon, geo.subsolar),
      w: size.w,
      h: size.h,
      priority: feature.kind === 'landing' ? 1000 + feature.rank : feature.size,
    };
  });
}

function run(name: string, width: number, height: number, table: Record<string, Size>, stepMs: number) {
  const project = projector(width, height);
  const start = Date.UTC(2026, 0, 1);
  const end = start + 4 * 29.530588853 * 86400000;
  let state: Map<string, DiscSticky> | null = null;
  let prev = new Map<string, { opacity: number; nx: number; ny: number }>();
  let pops = 0;
  let jumps = 0;
  let nightLit = 0;
  let nightLanding = 0;
  for (let t = start; t <= end; t += stepMs) {
    const geo = geocentricMoon(new Date(t));
    const stepped = stepFeatureLabels(samples(geo, table, project), state, { w: width, h: height }, state ? stepMs : null);
    state = stepped.state;
    for (const label of stepped.labels) {
      const old = prev.get(label.id);
      if (old && old.opacity < 0.02 && label.opacity > 0.98) pops += 1;
      if (old && Math.hypot(label.nx - old.nx, label.ny - old.ny) > 2) jumps += 1;
      if (label.kind !== 'landing' && label.elev < 0 && label.opacity > 0) nightLit += 1;
      if (label.kind === 'landing' && label.elev < -5 && label.opacity > 0.5) nightLanding += 1;
      prev.set(label.id, { opacity: label.opacity, nx: label.nx, ny: label.ny });
    }
  }
  console.log(`${name} ${Math.round(stepMs / 60000)} min/frame: pops ${pops}, jumps ${jumps}, night labels ${nightLit}, night landings ${nightLanding}`);
  expect(pops).toBe(0);
  expect(jumps).toBe(0);
  expect(nightLit).toBe(0);
  expect(nightLanding).toBeGreaterThan(0);
}

describe('feature labels', () => {
  const steps = [48 * 60 * 1000, (4 * 86400 * 1000) / 60];

  it('stays put and fades on the desktop disc', () => {
    for (const step of steps) run('desktop', 558, 558, sizes.desktop, step);
  });

  it('stays put and fades in the short capture layout', () => {
    for (const step of steps) run('short', 400, 400, sizes.short, step);
  });
});
