import type { MapLabel, MapLabelKind, MapLabelTier } from './map-catalog';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelCandidate {
  id: string;
  priority: number;
  box: Box;
}

export interface PlacedLabel {
  id: string;
  box: Box;
}

const GAP = 5;

export function boxesOverlap(a: Box, b: Box, gap = GAP): boolean {
  return !(a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y);
}

function inside(box: Box, bounds: { w: number; h: number }): boolean {
  return box.x >= 2 && box.y >= 2 && box.x + box.w <= bounds.w - 2 && box.y + box.h <= bounds.h - 2;
}

/** Higher priority keeps its box. Later labels that still overlap are dropped. */
export function cullLabels(items: LabelCandidate[], bounds: { w: number; h: number }): PlacedLabel[] {
  const ranked = [...items].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const placed: PlacedLabel[] = [];
  const cap = Math.max(10, Math.round((bounds.w * bounds.h) / 28000));
  for (const item of ranked) {
    if (placed.length >= cap) break;
    if (!inside(item.box, bounds)) continue;
    if (placed.some((other) => boxesOverlap(item.box, other.box))) continue;
    placed.push({ id: item.id, box: item.box });
  }
  return placed;
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface TierWindow {
  /** Altitude where the tier starts to fade in while zooming closer. */
  showFar: number;
  /** Altitude where the tier is fully on. */
  fullFar: number;
  /** Altitude where a coarse tier starts to fade out. 0 keeps it. */
  fadeClose: number;
  hideClose: number;
}

export const TIER_WINDOW: Record<MapLabelTier, TierWindow> = {
  1: { showFar: 16000, fullFar: 8200, fadeClose: 780, hideClose: 280 },
  2: { showFar: 5000, fullFar: 2500, fadeClose: 160, hideClose: 55 },
  3: { showFar: 1900, fullFar: 720, fadeClose: 0, hideClose: 0 },
  4: { showFar: 560, fullFar: 210, fadeClose: 0, hideClose: 0 },
};

/** Larger features in a tier appear a little earlier than the tier floor. */
function diameterLead(diameterKm: number): number {
  return 1 + Math.min(0.28, Math.max(0, diameterKm) / 5000);
}

export function labelOpacity(altKm: number, tier: MapLabelTier, diameterKm: number): number {
  const window = TIER_WINDOW[tier];
  const lead = diameterLead(diameterKm);
  const showFar = window.showFar * lead;
  const fullFar = window.fullFar * lead;
  let opacity = 1;
  if (altKm >= showFar) opacity = 0;
  else if (altKm > fullFar) opacity = 1 - smoothstep(fullFar, showFar, altKm);
  if (window.fadeClose > 0) {
    if (altKm <= window.hideClose) opacity = 0;
    else if (altKm < window.fadeClose) opacity *= smoothstep(window.hideClose, window.fadeClose, altKm);
  }
  return opacity;
}

/** Finest tier whose opacity can be above zero at this altitude. */
export function finestTier(altKm: number): MapLabelTier {
  if (labelOpacity(altKm, 4, 20) > 0.02) return 4;
  if (labelOpacity(altKm, 3, 40) > 0.02) return 3;
  if (labelOpacity(altKm, 2, 90) > 0.02) return 2;
  return 1;
}

export function estimateBox(name: string, kind: MapLabelKind, x: number, y: number): Box {
  const tracking = kind === 'mare' || kind === 'basin' ? 8.4 : 6.6;
  const w = Math.max(28, name.length * tracking + 10);
  const h = kind === 'mare' || kind === 'basin' ? 16 : 15;
  return { x: x - w / 2, y: y - h - 7, w, h };
}

export interface ProjectedLabel {
  label: MapLabel;
  x: number;
  y: number;
  visible: boolean;
  opacity: number;
}

export function visibleCandidates(
  labels: MapLabel[],
  altKm: number,
  project: (lat: number, lon: number) => { x: number; y: number; visible: boolean },
): ProjectedLabel[] {
  const out: ProjectedLabel[] = [];
  for (const label of labels) {
    const opacity = labelOpacity(altKm, label.tier, label.diameterKm);
    if (opacity < 0.04) continue;
    const point = project(label.lat, label.lon);
    if (!point.visible) continue;
    out.push({ label, x: point.x, y: point.y, visible: true, opacity });
  }
  return out;
}

export function layoutLabels(
  labels: MapLabel[],
  altKm: number,
  bounds: { w: number; h: number },
  project: (lat: number, lon: number) => { x: number; y: number; visible: boolean },
): Array<ProjectedLabel & { show: boolean }> {
  const candidates = visibleCandidates(labels, altKm, project);
  const placed = cullLabels(
    candidates.map((item) => ({
      id: item.label.id,
      priority: item.label.priority,
      box: estimateBox(item.label.name, item.label.kind, item.x, item.y),
    })),
    bounds,
  );
  const keep = new Set(placed.map((item) => item.id));
  return candidates.map((item) => ({ ...item, show: keep.has(item.label.id) }));
}

export interface MapLabelLayer {
  setCatalog(labels: MapLabel[]): void;
  setEnabled(on: boolean): void;
  enabled(): boolean;
  layout(altKm: number, project: (lat: number, lon: number) => { x: number; y: number; visible: boolean }): void;
}

export function createMapLabels(layer: HTMLElement): MapLabelLayer {
  const pool = new Map<string, HTMLElement>();
  let catalog: MapLabel[] = [];
  let on = true;

  function element(label: MapLabel): HTMLElement {
    let el = pool.get(label.id);
    if (el) return el;
    el = document.createElement('div');
    el.className = `map-label ${label.kind}`;
    el.dataset.tier = String(label.tier);
    const mark = document.createElement('span');
    mark.className = 'mark';
    mark.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = label.kind === 'mare' || label.kind === 'basin' ? label.name.toUpperCase() : label.name;
    el.append(mark, text);
    el.style.opacity = '0';
    layer.append(el);
    pool.set(label.id, el);
    return el;
  }

  return {
    setCatalog(labels) {
      catalog = labels;
    },
    setEnabled(next) {
      on = next;
      layer.hidden = !next;
      layer.setAttribute('aria-hidden', String(!next));
    },
    enabled: () => on,
    layout(altKm, project) {
      if (!on) {
        for (const el of pool.values()) el.style.opacity = '0';
        return;
      }
      const width = layer.clientWidth;
      const height = layer.clientHeight;
      if (width < 2 || height < 2) return;
      const candidates = visibleCandidates(catalog, altKm, project);
      const measured: LabelCandidate[] = [];
      for (const item of candidates) {
        const el = element(item.label);
        el.style.left = `${item.x}px`;
        el.style.top = `${item.y}px`;
        el.style.opacity = '0';
        const w = Math.max(el.offsetWidth, 24);
        const h = Math.max(el.offsetHeight, 14);
        measured.push({
          id: item.label.id,
          priority: item.label.priority,
          box: { x: item.x - w / 2, y: item.y - h - 6, w, h },
        });
      }
      const placed = cullLabels(measured, { w: width, h: height });
      const shown = new Map(placed.map((item) => [item.id, item]));
      for (const item of candidates) {
        const el = element(item.label);
        if (!shown.has(item.label.id)) {
          el.style.opacity = '0';
          continue;
        }
        el.style.opacity = String(item.opacity);
      }
      const keep = new Set(candidates.map((item) => item.label.id));
      for (const [id, el] of pool) {
        if (!keep.has(id) || !shown.has(id)) el.style.opacity = '0';
      }
    },
  };
}
