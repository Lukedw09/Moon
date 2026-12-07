import { separationCos, sunElevationDeg, type GeoMoonState } from './ephemeris';
import { FEATURES, type Feature } from './features';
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

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlaps(a: Box, b: Box): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}

export function createLabels(layer: HTMLElement, project: (lat: number, lon: number) => Projected | null) {
  const pool = new Map<string, HTMLElement>();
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
    const boxes: Box[] = [];
    let craters = 0;
    let regions = 0;
    const seen = new Set<string>();
    for (const item of choose(geo)) {
      const p = project(item.feature.lat, item.feature.lon);
      if (!p) continue;
      const el = element(item.feature);
      seen.add(item.feature.name);
      const chars = item.feature.name.length;
      const w = chars * (item.feature.kind === 'maria' ? 7.4 : 6.5) + 6;
      const h = 14;
      const box: Box = { x: p.x - w / 2, y: p.y - 16, w, h };
      const inside = box.x > 1 && box.y > 1 && box.x + box.w < width - 1 && box.y + h < height - 1;
      let showText = item.text && inside && !boxes.some((b) => overlaps(b, box));
      if (showText && item.feature.kind === 'crater') {
        if (craters >= 10) showText = false;
        else craters += 1;
      }
      if (showText && item.feature.kind === 'maria') {
        if (regions >= 6) showText = false;
        else regions += 1;
      }
      if (showText) boxes.push(box);
      const visible = showText || item.feature.kind === 'landing';
      el.classList.toggle('dot-only', !showText && item.feature.kind === 'landing');
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.style.opacity = visible ? String(showText ? item.opacity : Math.min(item.opacity, 0.95)) : '0';
    }
    for (const [name, el] of pool) {
      if (!seen.has(name)) el.style.opacity = '0';
    }
  }

  return { update: layout, layout: () => layout() };
}
