import { separationCos, sunElevationDeg, type GeoMoonState } from './ephemeris';
import { FEATURES, type Feature, type FeatureKind } from './features';
import type { Projected } from './scene';

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelCandidate {
  id: string;
  kind: FeatureKind;
  priority: number;
  /** Preferred box first. Landings only try the first; other names may nudge. */
  boxes: Box[];
  /** Small exclusion around a mission site, kept even when the name is hidden. */
  marker?: Box;
}

export interface LabelPlacement {
  showText: boolean;
  /** Index into `boxes`, or -1 when the name is hidden. */
  boxIndex: number;
}

const GAP = 6;

export function boxesOverlap(a: Box, b: Box, gap = GAP): boolean {
  return !(a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y);
}

function inside(box: Box, bounds: { w: number; h: number }): boolean {
  return box.x >= 1 && box.y >= 1 && box.x + box.w <= bounds.w - 1 && box.y + box.h <= bounds.h - 1;
}

/**
 * Greedy screen-space placement. Higher priority claims space first.
 * Mission sites outrank feature names, so a landing keeps its anchor and a
 * crater or mare nudges aside or hides.
 */
export function placeLabels(
  items: LabelCandidate[],
  bounds: { w: number; h: number },
  limits: { crater: number; maria: number } = { crater: 10, maria: 6 },
): Map<string, LabelPlacement> {
  const placed: Box[] = [];
  const out = new Map<string, LabelPlacement>();
  let craters = 0;
  let regions = 0;
  const ranked = [...items].sort((a, b) => b.priority - a.priority);
  for (const item of ranked) {
    const capped =
      (item.kind === 'crater' && craters >= limits.crater) || (item.kind === 'maria' && regions >= limits.maria);
    const options = item.kind === 'landing' ? item.boxes.slice(0, 1) : item.boxes;
    let chosen = -1;
    if (!capped) {
      for (let i = 0; i < options.length; i++) {
        const box = options[i];
        if (!inside(box, bounds)) continue;
        if (placed.some((other) => boxesOverlap(box, other))) continue;
        chosen = i;
        break;
      }
    }
    if (chosen >= 0) {
      placed.push(item.boxes[chosen]);
      if (item.kind === 'crater') craters += 1;
      if (item.kind === 'maria') regions += 1;
    }
    if (item.marker) placed.push(item.marker);
    out.set(item.id, { showText: chosen >= 0, boxIndex: chosen });
  }
  return out;
}

/** Shifts tried before a lower-priority name is hidden. Kept small so the name stays on its feature. */
const NUDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0, -12],
  [0, 12],
  [-16, 0],
  [16, 0],
  [-14, -12],
  [14, -12],
  [-14, 12],
  [14, 12],
  [0, -24],
  [0, 24],
  [-28, -8],
  [28, -8],
  [-28, 10],
  [28, 10],
  [0, -40],
  [0, 40],
  [-40, 0],
  [40, 0],
  [-32, -28],
  [32, -28],
  [-32, 28],
  [32, 28],
];

function visualBox(anchorX: number, anchorY: number, w: number, h: number, dx: number, dy: number): Box {
  return {
    x: anchorX - w / 2 + dx,
    y: anchorY - h * 1.15 + dy,
    w,
    h,
  };
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function approach(current: number, target: number, maxDelta: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
}

function approachVec(x: number, y: number, tx: number, ty: number, maxDelta: number): { x: number; y: number } {
  const dx = tx - x;
  const dy = ty - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxDelta || dist === 0) return { x: tx, y: ty };
  const scale = maxDelta / dist;
  return { x: x + dx * scale, y: y + dy * scale };
}

/** Scrub or a jump longer than this rebuilds label state instead of easing through it. */
export const DISC_RESET_MS = 18 * 3600 * 1000;
/**
 * How long a collision show/hide sticks, in simulated milliseconds.
 * Coarse playback can lay names out several times inside one rendered frame
 * (about seven updates while the Moon advances 5 h). Counting those updates
 * would let a dropped name back in before the frame is drawn. 18 h is the
 * same window as a scrub reset: a shorter gap is one continuous move, so the
 * layout decision stays put for the whole window. A dropped name waits that
 * long and comes back only after its slot has stayed free for the same
 * stretch. A name that just arrived is not collision-dropped until it has
 * been up that long and the fade has finished. Daylight and the limb still
 * hide a name on the same step.
 */
export const DISC_DWELL_MS = DISC_RESET_MS;
const NUDGE_PX = 1.5;
const FADE = 0.12;
const DAY_LO = 0.5;
const DAY_HI = 3;
const LIMB_LO = 0.08;
const LIMB_HI = 0.24;

export interface DiscSample {
  id: string;
  kind: FeatureKind;
  x: number;
  y: number;
  facing: number;
  elev: number;
  w: number;
  h: number;
  priority: number;
}

export interface DiscSticky {
  opacity: number;
  nx: number;
  ny: number;
  /** Placement wants the name shown, even while the fade has not caught up. */
  admitted: boolean;
  text: boolean;
  /** Sim-ms this admission has lasted. Collision cannot end it early. */
  tenureMs: number;
  /** Sim-ms left before a collision dropout may try to return. */
  exileMs: number;
  /** Collision dropout waiting for a slot that stays free. */
  reentry: boolean;
  /** Sim-ms that free slot has lasted during re-entry. */
  clearMs: number;
}

export interface DiscLabelFrame {
  id: string;
  kind: FeatureKind;
  opacity: number;
  nx: number;
  ny: number;
  elev: number;
  text: boolean;
}

type FeatureWork = {
  exileMs: number;
  tenureMs: number;
  /** Opacity coming into this step, used to avoid dropping a half-finished fade. */
  opacity: number;
  incumbent: boolean;
  reentry: boolean;
  clearMs: number;
  show: boolean;
  nx: number;
  ny: number;
};

type Placement =
  | { kind: 'fit'; nx: number; ny: number; box: Box }
  | { kind: 'blocked' | 'out' };

/** Current offset if it is free, otherwise the first nudge that is. */
function resolveFeature(
  sample: DiscSample,
  nx: number,
  ny: number,
  occupied: Box[],
  bounds: { w: number; h: number },
): Placement {
  const at = (dx: number, dy: number) => visualBox(sample.x, sample.y, sample.w, sample.h, dx, dy);
  const overlaps = (box: Box) => occupied.some((other) => boxesOverlap(box, other));
  const current = at(nx, ny);
  if (inside(current, bounds) && !overlaps(current)) return { kind: 'fit', nx, ny, box: current };
  let sawInside = inside(current, bounds);
  for (const [dx, dy] of NUDGES) {
    const box = at(dx, dy);
    if (!inside(box, bounds)) continue;
    sawInside = true;
    if (overlaps(box)) continue;
    return { kind: 'fit', nx: dx, ny: dy, box };
  }
  return { kind: sawInside ? 'blocked' : 'out' };
}

/**
 * One frame of disc labels. Craters and maria are daytime-only, with a smooth
 * ramp across the terminator. Offsets stay sticky and move at most 1.5 px per
 * frame. A collision dropout stays out for `DISC_DWELL_MS` of Moon time, and
 * a name that just got in cannot be collision-dropped before that either.
 * A large time jump snaps instead of gliding across the gap.
 * `conceal` hides every name and landing dot for this frame, which is how a
 * solar eclipse keeps the silhouette clear. The remembered opacity stays, so
 * the same names return on the next frame. A lunar eclipse does not conceal.
 */
export function stepFeatureLabels(
  samples: DiscSample[],
  prev: Map<string, DiscSticky> | null,
  bounds: { w: number; h: number },
  dtMs: number | null,
  options?: { conceal?: boolean },
): { labels: DiscLabelFrame[]; state: Map<string, DiscSticky> } {
  const reset = prev == null || dtMs == null || Math.abs(dtMs) > DISC_RESET_MS;
  const dt = reset || dtMs == null ? 0 : Math.abs(dtMs);
  const ranked = [...samples].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const work = new Map<string, FeatureWork>();
  for (const sample of ranked) {
    const old = reset ? undefined : prev?.get(sample.id);
    const day = smoothstep(DAY_LO, DAY_HI, sample.elev);
    const limb = smoothstep(LIMB_LO, LIMB_HI, sample.facing);
    const forced =
      sample.kind !== 'landing' && (sample.elev <= 0 || day < 0.04 || limb < 0.12 || sample.facing <= 0.02);
    const wasIn = !!old?.admitted && !forced;
    work.set(sample.id, {
      exileMs: old ? Math.max(0, old.exileMs - dt) : 0,
      tenureMs: wasIn && old ? old.tenureMs + dt : 0,
      opacity: old?.opacity ?? 0,
      incumbent: wasIn,
      reentry: !!old?.reentry,
      clearMs: old?.reentry && !forced ? old.clearMs : 0,
      show: false,
      nx: old ? old.nx : 0,
      ny: old ? old.ny : 0,
    });
  }

  const occupied: Box[] = [];
  const nudge = new Map<string, { nx: number; ny: number; text: boolean }>();
  for (const sample of ranked) {
    if (sample.kind !== 'landing') continue;
    const limb = smoothstep(LIMB_LO, LIMB_HI, sample.facing);
    if (limb < 0.08 || sample.facing <= 0.02) {
      nudge.set(sample.id, { nx: 0, ny: 0, text: false });
      continue;
    }
    const box = visualBox(sample.x, sample.y, sample.w, sample.h, 0, 0);
    const marker = { x: sample.x - 6, y: sample.y - 6, w: 12, h: 12 };
    const text = inside(box, bounds) && !occupied.some((other) => boxesOverlap(box, other));
    if (text) occupied.push(box);
    occupied.push(marker);
    nudge.set(sample.id, { nx: 0, ny: 0, text });
  }

  const shown: Record<'crater' | 'maria', number> = { crater: 0, maria: 0 };
  const take = (row: FeatureWork, nx: number, ny: number, box: Box, kind: 'crater' | 'maria', fresh: boolean) => {
    occupied.push(box);
    row.nx = nx;
    row.ny = ny;
    row.show = true;
    row.exileMs = 0;
    row.reentry = false;
    row.clearMs = 0;
    if (fresh) row.tenureMs = 0;
    shown[kind] += 1;
  };
  for (const sample of ranked) {
    if (sample.kind !== 'crater' && sample.kind !== 'maria') continue;
    const row = work.get(sample.id)!;
    const day = smoothstep(DAY_LO, DAY_HI, sample.elev);
    const limb = smoothstep(LIMB_LO, LIMB_HI, sample.facing);
    const entering = day >= 0.72 && limb >= 0.45 && sample.facing > 0.02;
    const cap = sample.kind === 'crater' ? 10 : 6;
    if (row.incumbent) {
      const placed = resolveFeature(sample, row.nx, row.ny, occupied, bounds);
      if (placed.kind === 'fit') {
        take(row, placed.nx, placed.ny, placed.box, sample.kind, false);
        continue;
      }
      const box = visualBox(sample.x, sample.y, sample.w, sample.h, row.nx, row.ny);
      const settled = row.tenureMs >= DISC_DWELL_MS && row.opacity >= 0.98;
      if (!settled) {
        row.show = true;
        row.exileMs = 0;
        row.reentry = false;
        row.clearMs = 0;
        if (inside(box, bounds)) occupied.push(box);
        shown[sample.kind] += 1;
        continue;
      }
      row.show = false;
      row.tenureMs = 0;
      row.exileMs = DISC_DWELL_MS;
      row.reentry = true;
      row.clearMs = 0;
      continue;
    }
    if (!entering || shown[sample.kind] >= cap) {
      row.clearMs = 0;
      continue;
    }
    const placed = resolveFeature(sample, row.nx, row.ny, occupied, bounds);
    if (row.reentry) {
      row.clearMs = placed.kind === 'fit' ? row.clearMs + dt : 0;
      // Finish the fade-out before coming back, and only after the slot has stayed free.
      if (row.exileMs > 0 || placed.kind !== 'fit' || row.clearMs < DISC_DWELL_MS || row.opacity > 0.02) continue;
    } else if (placed.kind !== 'fit') {
      continue;
    }
    if (placed.kind !== 'fit') continue;
    take(row, placed.nx, placed.ny, placed.box, sample.kind, true);
  }

  const state = new Map<string, DiscSticky>();
  const labels: DiscLabelFrame[] = [];
  for (const sample of samples) {
    const old = prev?.get(sample.id);
    const row = work.get(sample.id)!;
    const pick =
      sample.kind === 'landing' ? (nudge.get(sample.id) ?? { nx: 0, ny: 0, text: false }) : { nx: row.nx, ny: row.ny, text: row.show };
    const day = sample.kind === 'landing' ? 1 : smoothstep(DAY_LO, DAY_HI, sample.elev);
    const limb = smoothstep(LIMB_LO, LIMB_HI, sample.facing);
    const target = sample.kind === 'landing' ? limb : pick.text && sample.elev > 0 ? day * limb : 0;
    const opacity =
      reset || !old
        ? sample.kind !== 'landing' && sample.elev <= 0
          ? 0
          : target
        : sample.kind !== 'landing' && sample.elev <= 0
          ? 0
          : approach(old.opacity, target, FADE);
    const moved = reset || !old ? { x: pick.nx, y: pick.ny } : approachVec(old.nx, old.ny, pick.nx, pick.ny, NUDGE_PX);
    const nx = moved.x;
    const ny = moved.y;
    const text = sample.kind === 'landing' ? pick.text : opacity > 0.02 && pick.text;
    const shown = options?.conceal ? 0 : opacity;
    state.set(sample.id, {
      opacity,
      nx,
      ny,
      admitted: sample.kind === 'landing' ? pick.text : row.show,
      text,
      tenureMs: sample.kind === 'landing' ? 0 : row.tenureMs,
      exileMs: sample.kind === 'landing' ? 0 : row.exileMs,
      reentry: sample.kind === 'landing' ? false : row.reentry,
      clearMs: sample.kind === 'landing' ? 0 : row.clearMs,
    });
    labels.push({
      id: sample.id,
      kind: sample.kind,
      opacity: shown,
      nx,
      ny,
      elev: sample.elev,
      text: options?.conceal ? false : text,
    });
  }
  return { labels, state };
}

export function createLabels(layer: HTMLElement, project: (lat: number, lon: number) => Projected | null) {
  const pool = new Map<string, HTMLElement>();
  const sizes = new Map<string, { w: number; h: number }>();
  let last: GeoMoonState | null = null;
  let sticky: Map<string, DiscSticky> | null = null;
  let stickyMs: number | null = null;
  let conceal = false;

  function element(f: Feature): HTMLElement {
    let el = pool.get(f.name);
    if (el) return el;
    el = document.createElement('div');
    el.className = `label ${f.kind}`;
    el.textContent = f.name;
    if (f.kind === 'landing') {
      const dot = document.createElement('span');
      dot.className = 'dot';
      el.append(dot);
    }
    el.style.opacity = '0';
    layer.append(el);
    pool.set(f.name, el);
    return el;
  }

  function layout(geo: GeoMoonState | null = last, options?: { conceal?: boolean }): void {
    if (options && typeof options.conceal === 'boolean') conceal = options.conceal;
    layer.classList.toggle('solar-clear', conceal);
    if (!geo) return;
    last = geo;
    const width = layer.clientWidth;
    const height = layer.clientHeight;
    if (width < 2 || height < 2) return;

    const pending: Array<{ feature: Feature; el: HTMLElement; p: Projected | null; facing: number; elev: number }> = [];
    for (const feature of FEATURES) {
      const el = element(feature);
      const p = project(feature.lat, feature.lon);
      const facing = p ? p.facing : separationCos(feature.lat, feature.lon, geo.subearth.lat, geo.subearth.lon);
      const elev = sunElevationDeg(feature.lat, feature.lon, geo.subsolar);
      pending.push({ feature, el, p, facing: p ? p.facing : Math.max(0, facing), elev });
    }
    const uncached = pending.filter(({ feature }) => !sizes.has(feature.name));
    if (uncached.length) {
      const measured = uncached.map(({ el }) => ({ w: el.offsetWidth, h: el.offsetHeight }));
      uncached.forEach(({ feature }, i) => {
        if (measured[i].w > 0 && measured[i].h > 0) sizes.set(feature.name, measured[i]);
      });
    }

    const samples: DiscSample[] = pending.map(({ feature, p, facing, elev }) => {
      const size = sizes.get(feature.name) ?? { w: 8, h: 14 };
      return {
        id: feature.name,
        kind: feature.kind,
        x: p ? p.x : 0,
        y: p ? p.y : 0,
        facing: p ? facing : 0,
        elev,
        w: size.w,
        h: size.h,
        priority: feature.kind === 'landing' ? 1000 + feature.rank : feature.size,
      };
    });
    const now = geo.date.getTime();
    const dt = stickyMs == null ? null : now - stickyMs;
    const stepped = stepFeatureLabels(samples, sticky, { w: width, h: height }, dt, { conceal });
    sticky = stepped.state;
    stickyMs = now;
    const byId = new Map(stepped.labels.map((label) => [label.id, label]));
    for (const { feature, el, p } of pending) {
      const label = byId.get(feature.name);
      if (!label || !p) {
        el.style.opacity = '0';
        continue;
      }
      el.classList.toggle('dot-only', feature.kind === 'landing' && !label.text);
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.style.setProperty('--nudge-x', `${label.nx}px`);
      el.style.setProperty('--nudge-y', `${label.ny}px`);
      el.style.opacity = String(label.opacity);
    }
  }

  return {
    update(geo: GeoMoonState, options?: { conceal?: boolean }) {
      layout(geo, options);
    },
    layout: () => layout(),
    reset() {
      sticky = null;
      stickyMs = null;
    },
  };
}
