import { separationCos, sunElevationDeg, type GeoMoonState } from './ephemeris';
import { FEATURES, type Feature, type FeatureKind } from './features';
import type { Projected } from './scene';

interface Drawn {
  feature: Feature;
  opacity: number;
  priority: number;
  text: boolean;
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function choose(geo: GeoMoonState): Drawn[] {
  const ranked: Drawn[] = [];
  for (const f of FEATURES) {
    const facing = separationCos(f.lat, f.lon, geo.subearth.lat, geo.subearth.lon);
    if (facing < 0.05) continue;
    const elev = sunElevationDeg(f.lat, f.lon, geo.subsolar);
    if (f.kind === 'landing') {
      const opacity = facing > 0.28 ? 1 : clamp((facing - 0.05) / 0.23, 0, 1);
      ranked.push({ feature: f, opacity, priority: 1000 + f.rank, text: true });
    } else if (f.kind === 'crater') {
      if (elev < 0.2 || elev > 17) continue;
      const g = Math.exp(-((elev - 4.2) ** 2) / (2 * 4.8 ** 2));
      const opacity = g * clamp((facing - 0.08) / 0.4, 0, 1);
      if (opacity < 0.16) continue;
      ranked.push({ feature: f, opacity, priority: 80 + opacity * 30 + Math.sqrt(f.size), text: true });
    } else if (elev >= 15 && facing >= 0.3) {
      const opacity = clamp((elev - 15) / 28, 0, 1) * clamp((facing - 0.3) / 0.35, 0, 1) * 0.8;
      if (opacity < 0.2) continue;
      ranked.push({ feature: f, opacity, priority: f.size / 100, text: true });
    }
  }
  ranked.sort((a, b) => b.priority - a.priority);
  return ranked;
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

export function createLabels(layer: HTMLElement, project: (lat: number, lon: number) => Projected | null) {
  const pool = new Map<string, HTMLElement>();
  const sizes = new Map<string, { w: number; h: number }>();
  let last: GeoMoonState | null = null;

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
    layer.append(el);
    pool.set(f.name, el);
    return el;
  }

  function layout(geo = last): void {
    if (!geo) return;
    last = geo;
    const width = layer.clientWidth;
    const height = layer.clientHeight;
    if (width < 2 || height < 2) return;

    const pending: Array<{ item: Drawn; el: HTMLElement; p: Projected }> = [];
    const seen = new Set<string>();
    for (const item of choose(geo)) {
      const p = project(item.feature.lat, item.feature.lon);
      if (!p) continue;
      const el = element(item.feature);
      seen.add(item.feature.name);
      pending.push({ item, el, p });
    }

    const uncached = pending.filter(({ item }) => !sizes.has(item.feature.name));
    if (uncached.length) {
      const measured = uncached.map(({ el }) => ({ w: el.offsetWidth, h: el.offsetHeight }));
      uncached.forEach(({ item }, i) => {
        if (measured[i].w > 0 && measured[i].h > 0) sizes.set(item.feature.name, measured[i]);
      });
    }

    const candidates: LabelCandidate[] = [];
    for (const { item, p } of pending) {
      const size = sizes.get(item.feature.name) ?? { w: 8, h: 14 };
      const boxes = NUDGES.map(([dx, dy]) => visualBox(p.x, p.y, size.w, size.h, dx, dy));
      const marker =
        item.feature.kind === 'landing' ? { x: p.x - 6, y: p.y - 6, w: 12, h: 12 } : undefined;
      candidates.push({
        id: item.feature.name,
        kind: item.feature.kind,
        priority: item.priority,
        boxes,
        marker,
      });
    }

    const placed = placeLabels(candidates, { w: width, h: height });
    for (const { item, el, p } of pending) {
      const decision = placed.get(item.feature.name);
      const showText = Boolean(decision?.showText);
      const nudge = showText ? NUDGES[decision?.boxIndex ?? 0] ?? NUDGES[0] : NUDGES[0];
      const visible = showText || item.feature.kind === 'landing';
      el.classList.toggle('dot-only', !showText && item.feature.kind === 'landing');
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.style.setProperty('--nudge-x', `${nudge[0]}px`);
      el.style.setProperty('--nudge-y', `${nudge[1]}px`);
      el.style.opacity = visible ? String(showText ? item.opacity : Math.min(item.opacity, 0.95)) : '0';
    }
    for (const [name, el] of pool) {
      if (!seen.has(name)) el.style.opacity = '0';
    }
  }

  return { update: layout, layout: () => layout() };
}
