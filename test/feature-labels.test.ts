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

/** Opacity above this counts as a name being on screen. One fade step is 0.12. */
const VISIBLE = 0.11;
const BRIEF = 3;
const LUNATIONS = 4 * 29.530588853 * 86400000;

interface Speed {
  id: string;
  frameMs: number;
  substeps: number;
}

interface Tally {
  line: string;
  jumps: number;
  nightLit: number;
  nightLanding: number;
  dayPops: number;
  midPops: number;
  midBrief: number;
  reversals: number;
}

function midDisk(elev: number, facing: number): boolean {
  return elev > 5 && facing > 0.32;
}

/**
 * One rendered frame may call the layout several times. `substeps` splits
 * `frameMs` into that many internal updates. Pops, brief shows, and
 * reversals are scored on the frame; the 1.5 px cap is scored on each update.
 */
function run(
  name: string,
  width: number,
  height: number,
  table: Record<string, Size>,
  speed: Speed,
): Tally {
  const project = projector(width, height);
  const start = Date.UTC(2026, 0, 1);
  const end = start + LUNATIONS;
  const subMs = speed.frameMs / speed.substeps;
  let state: Map<string, DiscSticky> | null = null;
  let prevStep = new Map<string, { nx: number; ny: number }>();
  let prevFrame = new Map<string, { opacity: number; elev: number; facing: number }>();
  const frameRun = new Map<string, { n: number; mid: boolean }>();
  const trail = new Map<string, number>();
  let frames = 0;
  let jumps = 0;
  let nightLit = 0;
  let nightLanding = 0;
  let dayPops = 0;
  let nightSnaps = 0;
  let midPops = 0;
  let midBrief = 0;
  let reversals = 0;

  const closeRun = (id: string) => {
    const run = frameRun.get(id);
    if (run && run.n > 0 && run.n < BRIEF && run.mid) midBrief += 1;
    frameRun.set(id, { n: 0, mid: false });
  };

  for (let t = start; t <= end; t += speed.frameMs) {
    let stepped: ReturnType<typeof stepFeatureLabels> | null = null;
    let facing = new Map<string, number>();
    for (let s = 0; s < speed.substeps; s++) {
      const geo = geocentricMoon(new Date(t + s * subMs));
      const batch = samples(geo, table, project);
      facing = new Map(batch.map((sample) => [sample.id, sample.facing]));
      const dt = state ? subMs : null;
      stepped = stepFeatureLabels(batch, state, { w: width, h: height }, dt);
      state = stepped.state;
      for (const label of stepped.labels) {
        const old = prevStep.get(label.id);
        if (old && Math.hypot(label.nx - old.nx, label.ny - old.ny) > 2) jumps += 1;
        if (label.kind !== 'landing' && label.elev < 0 && label.opacity > 0) nightLit += 1;
        if (label.kind === 'landing' && label.elev < -5 && label.opacity > 0.5) nightLanding += 1;
        prevStep.set(label.id, { nx: label.nx, ny: label.ny });
      }
    }
    frames += 1;
    for (const label of stepped!.labels) {
      const face = facing.get(label.id) ?? 0;
      const old = prevFrame.get(label.id);
      if (label.kind !== 'landing') {
        const visible = label.opacity > VISIBLE;
        const mid = midDisk(label.elev, face);
        const open = frameRun.get(label.id) ?? { n: 0, mid: false };
        if (visible) frameRun.set(label.id, { n: open.n + 1, mid: open.n === 0 ? mid : open.mid && mid });
        else if (open.n > 0) closeRun(label.id);
        if (old && mid && midDisk(old.elev, old.facing)) {
          const delta = label.opacity - old.opacity;
          const prevDelta = trail.get(label.id) ?? 0;
          if (Math.abs(delta) > 0.05 && Math.abs(prevDelta) > 0.05 && Math.sign(delta) !== Math.sign(prevDelta)) {
            const lo = Math.min(old.opacity, label.opacity);
            const hi = Math.max(old.opacity, label.opacity);
            if (lo > 0.05 && hi < 0.95) reversals += 1;
          }
          if (Math.abs(delta) > 0.05) trail.set(label.id, delta);
          else trail.delete(label.id);
        } else {
          trail.delete(label.id);
        }
      }
      if (old) {
        const up = old.opacity < 0.02 && label.opacity > 0.98;
        const down = old.opacity > 0.98 && label.opacity < 0.02;
        if (up || down) {
          const nightSnap = down && label.elev <= 0;
          if (nightSnap) nightSnaps += 1;
          else dayPops += 1;
          if (midDisk(label.elev, face) && midDisk(old.elev, old.facing)) midPops += 1;
        }
      }
      prevFrame.set(label.id, { opacity: label.opacity, elev: label.elev, facing: face });
    }
  }
  const line = `${name} ${speed.id}: frames ${frames} dayPops ${dayPops} nightSnaps ${nightSnaps} midPops ${midPops} jumps ${jumps} midBrief ${midBrief} reversals ${reversals} nightLit ${nightLit} nightLandings ${nightLanding}`;
  return { line, jumps, nightLit, nightLanding, dayPops, midPops, midBrief, reversals };
}

function expectSteady(rows: Tally[]): void {
  for (const row of rows) console.log(row.line);
  for (const row of rows) {
    expect(row.jumps, row.line).toBe(0);
    expect(row.nightLit, row.line).toBe(0);
    expect(row.nightLanding, row.line).toBeGreaterThan(0);
    expect(row.dayPops, row.line).toBe(0);
    expect(row.midPops, row.line).toBe(0);
    expect(row.midBrief, row.line).toBe(0);
    expect(row.reversals, row.line).toBe(0);
  }
}

describe('feature labels', () => {
  // 4 d/s is one 60 fps update. 5 h ×7 is the coarse capture: one rendered
  // frame advances 5 h and lays the names out about seven times inside it.
  // Short sizes are the injected capture rules: #stage 400×400, crater 14px,
  // maria 13px, landing 13px. Desktop sizes are the default stylesheet.
  const speeds: Speed[] = [
    { id: '48 min/frame', frameMs: 48 * 60 * 1000, substeps: 1 },
    { id: '5 h/frame', frameMs: 5 * 60 * 60 * 1000, substeps: 1 },
    { id: '5 h/frame x7', frameMs: 5 * 60 * 60 * 1000, substeps: 7 },
    { id: '4 d/s', frameMs: (4 * 86400 * 1000) / 60, substeps: 1 },
  ];

  it('stays put and fades on the desktop disc', () => {
    expectSteady(speeds.map((speed) => run('desktop', 558, 558, sizes.desktop, speed)));
  });

  it('stays put and fades in the short capture layout', () => {
    expectSteady(speeds.map((speed) => run('short', 400, 400, sizes.short, speed)));
  });
});

describe('collision dwell', () => {
  const bounds = { w: 400, h: 400 };
  const hour = 3600 * 1000;

  function crater(id: string, priority: number, elev = 30): DiscSample {
    return { id, kind: 'crater', x: 200, y: 200, facing: 0.9, elev, w: 80, h: 48, priority };
  }

  it('keeps the larger name and does not readmit the loser inside one coarse frame', () => {
    const big = crater('Big', 300);
    const small = crater('Small', 40);
    const fresh = stepFeatureLabels([small, big], null, bounds, null);
    expect(fresh.state.get('Big')!.admitted).toBe(true);
    expect(fresh.state.get('Small')!.admitted).toBe(false);

    let stepped = stepFeatureLabels([small], null, bounds, null);
    expect(stepped.state.get('Small')!.opacity).toBeGreaterThan(0.98);
    for (let h = 0; h < 17; h++) {
      stepped = stepFeatureLabels([big, small], stepped.state, bounds, hour);
      expect(stepped.state.get('Small')!.admitted).toBe(true);
      expect(stepped.state.get('Big')!.admitted).toBe(true);
    }
    stepped = stepFeatureLabels([big, small], stepped.state, bounds, hour);
    expect(stepped.state.get('Small')!.admitted).toBe(false);
    expect(stepped.state.get('Big')!.admitted).toBe(true);

    let opacity = stepped.labels.find((label) => label.id === 'Small')!.opacity;
    for (let s = 0; s < 7; s++) {
      stepped = stepFeatureLabels([small], stepped.state, bounds, (5 * hour) / 7);
      const next = stepped.labels.find((label) => label.id === 'Small')!.opacity;
      expect(next).toBeLessThanOrEqual(opacity + 1e-9);
      expect(stepped.state.get('Small')!.admitted).toBe(false);
      opacity = next;
    }
  });

  it('breaks equal-size ties by name', () => {
    const alpha = crater('Alpha', 50);
    const beta = crater('Beta', 50);
    const first = stepFeatureLabels([beta, alpha], null, bounds, null);
    expect(first.state.get('Alpha')!.admitted).toBe(true);
    expect(first.state.get('Beta')!.admitted).toBe(false);
    const second = stepFeatureLabels([alpha, beta], first.state, bounds, hour);
    expect(second.state.get('Alpha')!.admitted).toBe(true);
    expect(second.state.get('Beta')!.admitted).toBe(false);
  });

  it('drops a crater at night and leaves the landing up', () => {
    const craterNight = crater('Small', 40, -4);
    const landing: DiscSample = {
      id: 'Apollo 11',
      kind: 'landing',
      x: 40,
      y: 40,
      facing: 0.9,
      elev: -20,
      w: 60,
      h: 14,
      priority: 1100,
    };
    const stepped = stepFeatureLabels([craterNight, landing], null, bounds, null);
    expect(stepped.labels.find((label) => label.id === 'Small')!.opacity).toBe(0);
    expect(stepped.labels.find((label) => label.id === 'Apollo 11')!.opacity).toBeGreaterThan(0.9);
  });

  it('hides landings and surface names for a solar eclipse, then restores them', () => {
    const apollo: DiscSample = {
      id: 'Apollo 11',
      kind: 'landing',
      x: 50,
      y: 50,
      facing: 0.9,
      elev: -20,
      w: 64,
      h: 14,
      priority: 1100,
    };
    const change: DiscSample = {
      id: "Chang'e 3",
      kind: 'landing',
      x: 170,
      y: 90,
      facing: 0.9,
      elev: 10,
      w: 70,
      h: 14,
      priority: 1074,
    };
    const copernicus = crater('Copernicus', 93);
    const shown = stepFeatureLabels([apollo, change, copernicus], null, bounds, null);
    expect(shown.labels.find((label) => label.id === 'Apollo 11')!.opacity).toBeGreaterThan(0.9);
    expect(shown.labels.find((label) => label.id === "Chang'e 3")!.opacity).toBeGreaterThan(0.9);
    expect(shown.labels.find((label) => label.id === 'Copernicus')!.opacity).toBeGreaterThan(0.9);

    const hidden = stepFeatureLabels([apollo, change, copernicus], shown.state, bounds, 1000, { conceal: true });
    expect(hidden.labels.every((label) => label.opacity === 0 && label.text === false)).toBe(true);
    expect(hidden.state.get('Apollo 11')!.opacity).toBeGreaterThan(0.9);
    expect(hidden.state.get('Copernicus')!.opacity).toBeGreaterThan(0.9);

    const restored = stepFeatureLabels([apollo, change, copernicus], hidden.state, bounds, 1000);
    expect(restored.labels.find((label) => label.id === 'Apollo 11')!.opacity).toBeGreaterThan(0.9);
    expect(restored.labels.find((label) => label.id === "Chang'e 3")!.opacity).toBeGreaterThan(0.9);
    expect(restored.labels.find((label) => label.id === 'Copernicus')!.opacity).toBeGreaterThan(0.9);
  });
});
