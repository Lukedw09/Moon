import type { GeoMoonState, OrbitPath } from './ephemeris';

/**
 * Rebuild the tracked orbit once simulated time has moved this far.
 * A wall-clock delay let fast-forward skip days between shapes.
 */
export const ORBIT_TRACK_MS = 10 * 60 * 1000;

export function orbitTrackStale(centerMs: number | null, timeMs: number): boolean {
  return centerMs == null || Math.abs(timeMs - centerMs) >= ORBIT_TRACK_MS;
}

function resize(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 2 || h < 2) return null;
  const W = Math.round(w * dpr);
  const H = Math.round(h * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

interface View {
  cx: number;
  cy: number;
  pxPerKm: number;
}

interface Harmonic {
  c0: number;
  c1: number;
  s1: number;
}

export interface OrbitLabel {
  id: string;
  lines: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OrbitFrame {
  labels: OrbitLabel[];
  /** Fitted ring radius in pixels at longitudes 0, 10, …, 350. */
  ringRadii: number[];
  ring: { x: number; y: number }[];
}

const HALF_STROKE = 9;
const GAP = 4;
const MARGIN = 3;
const LINE = 11;

function mod360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function viewOf(width: number, height: number): View {
  return {
    cx: width / 2,
    cy: height / 2 + 6,
    pxPerKm: (Math.min(width, height) / 2 - 36) / 410000,
  };
}

/** Distance versus ecliptic longitude, as one smooth ellipse. */
function fitDistance(path: OrbitPath): Harmonic {
  let c0 = 0;
  let c1 = 0;
  let s1 = 0;
  const n = path.samples.length || 1;
  for (const s of path.samples) {
    const a = (s.lon * Math.PI) / 180;
    c0 += s.distKm;
    c1 += s.distKm * Math.cos(a);
    s1 += s.distKm * Math.sin(a);
  }
  return { c0: c0 / n, c1: c1 / n, s1: s1 / n };
}

function radiusKm(h: Harmonic, lonDeg: number): number {
  const a = (lonDeg * Math.PI) / 180;
  return h.c0 + h.c1 * Math.cos(a) + h.s1 * Math.sin(a);
}

function apogeeLon(h: Harmonic): number {
  return mod360((Math.atan2(h.s1, h.c1) * 180) / Math.PI);
}

function projectLon(lonDeg: number, distKm: number, g: View): { x: number; y: number; r: number } {
  const a = (lonDeg * Math.PI) / 180;
  const r = distKm * g.pxPerKm;
  return { x: g.cx + Math.cos(a) * r, y: g.cy - Math.sin(a) * r, r };
}

function radiusLimits(
  ux: number,
  uy: number,
  hw: number,
  hh: number,
  g: View,
  width: number,
  height: number,
): { lo: number; hi: number } {
  let lo = 0;
  let hi = Infinity;
  const axis = (u: number, loC: number, hiC: number) => {
    if (Math.abs(u) < 1e-6) return;
    const a = loC / u;
    const b = hiC / u;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  };
  axis(ux, MARGIN + hw - g.cx, width - MARGIN - hw - g.cx);
  axis(uy, MARGIN + hh - g.cy, height - MARGIN - hh - g.cy);
  return { lo, hi };
}

function placeLabel(
  id: string,
  lines: string[],
  lonDeg: number,
  distKm: number,
  g: View,
  width: number,
  height: number,
  measure: (text: string) => number,
): OrbitLabel {
  const lw = Math.max(...lines.map((line) => measure(line)), 1);
  const lh = (lines.length - 1) * LINE + 10;
  const a = (lonDeg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = -Math.sin(a);
  const ring = projectLon(lonDeg, distKm, g);
  const radialHalf = Math.abs(ux) * (lw / 2) + Math.abs(uy) * (lh / 2);
  const ideal = ring.r + HALF_STROKE + GAP + radialHalf;
  const limits = radiusLimits(ux, uy, lw / 2, lh / 2, g, width, height);
  const hi = Number.isFinite(limits.hi) ? limits.hi : ideal;
  const lo = Math.min(hi, Math.max(limits.lo, 0));
  const radius = Math.min(hi, Math.max(lo, ideal));
  return {
    id,
    lines,
    x: g.cx + ux * radius,
    y: g.cy + uy * radius,
    w: lw,
    h: lh,
  };
}

function separate(labels: OrbitLabel[], width: number, height: number): void {
  for (let iter = 0; iter < 12; iter++) {
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const overlapX = (a.w + b.w) / 2 + GAP - Math.abs(dx);
        const overlapY = (a.h + b.h) / 2 + GAP - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        if (overlapX < overlapY) {
          const s = dx === 0 ? 1 : Math.sign(dx);
          a.x -= (s * overlapX) / 2;
          b.x += (s * overlapX) / 2;
        } else {
          const s = dy === 0 ? 1 : Math.sign(dy);
          a.y -= (s * overlapY) / 2;
          b.y += (s * overlapY) / 2;
        }
      }
    }
    for (const label of labels) {
      label.x = Math.min(width - MARGIN - label.w / 2, Math.max(MARGIN + label.w / 2, label.x));
      label.y = Math.min(height - MARGIN - label.h / 2, Math.max(MARGIN + label.h / 2, label.y));
    }
  }
}

export function orbitFrame(
  path: OrbitPath,
  width: number,
  height: number,
  measure: (text: string) => number,
): OrbitFrame {
  const g = viewOf(width, height);
  const harm = fitDistance(path);
  const apo = apogeeLon(harm);
  const peri = mod360(apo + 180);
  const ring: { x: number; y: number }[] = [];
  const ringRadii: number[] = [];
  for (let i = 0; i < 180; i++) {
    const lon = (i / 180) * 360;
    const p = projectLon(lon, radiusKm(harm, lon), g);
    ring.push({ x: p.x, y: p.y });
  }
  for (let lon = 0; lon < 360; lon += 10) ringRadii.push(projectLon(lon, radiusKm(harm, lon), g).r);

  const labels = [
    placeLabel('perigee', ['PERIGEE'], peri, radiusKm(harm, peri), g, width, height, measure),
    placeLabel('apogee', ['APOGEE'], apo, radiusKm(harm, apo), g, width, height, measure),
    placeLabel('ascending', ['ASCENDING', 'NODE'], path.ascendingLon, radiusKm(harm, path.ascendingLon), g, width, height, measure),
    placeLabel('descending', ['DESCENDING', 'NODE'], path.descendingLon, radiusKm(harm, path.descendingLon), g, width, height, measure),
  ];
  separate(labels, width, height);
  return { labels, ringRadii, ring };
}

function boxesOverlap(a: OrbitLabel, b: OrbitLabel): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + GAP && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + GAP;
}

function ringRadiusAt(frame: OrbitFrame, lonDeg: number): number {
  const lon = mod360(lonDeg);
  const f = lon / 10;
  const i = Math.floor(f) % 36;
  const t = f - Math.floor(f);
  const a = frame.ringRadii[i] ?? 0;
  const b = frame.ringRadii[(i + 1) % 36] ?? a;
  return a + (b - a) * t;
}

export function orbitLabelsClear(frame: OrbitFrame, width: number, height: number): boolean {
  const g = viewOf(width, height);
  for (const label of frame.labels) {
    if (label.x - label.w / 2 < MARGIN - 0.5 || label.y - label.h / 2 < MARGIN - 0.5) return false;
    if (label.x + label.w / 2 > width - MARGIN + 0.5 || label.y + label.h / 2 > height - MARGIN + 0.5) return false;
    const dx = label.x - g.cx;
    const dy = label.y - g.cy;
    const lon = mod360((Math.atan2(-dy, dx) * 180) / Math.PI);
    if (Math.hypot(dx, dy) < ringRadiusAt(frame, lon) + HALF_STROKE - 0.5) return false;
  }
  for (let i = 0; i < frame.labels.length; i++) {
    for (let j = i + 1; j < frame.labels.length; j++) {
      if (boxesOverlap(frame.labels[i], frame.labels[j])) return false;
    }
  }
  return true;
}

export function createOrbit(canvas: HTMLCanvasElement) {
  let path: OrbitPath | null = null;
  let geo: GeoMoonState | null = null;

  function draw(): void {
    if (!path || !geo) return;
    const box = resize(canvas);
    if (!box) return;
    const { ctx, w, h } = box;
    const g = viewOf(w, h);
    const { cx, cy, pxPerKm } = g;

    ctx.strokeStyle = 'rgba(84, 108, 132, 0.55)';
    ctx.lineWidth = 1;
    const gridR = 384400 * pxPerKm;
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (i / 4) * gridR * 1.08, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * gridR * 1.08, cy - Math.sin(ang) * gridR * 1.08);
      ctx.stroke();
    }

    ctx.font = '600 11px "Segoe UI", Helvetica, sans-serif';
    ctx.fillStyle = '#fcfcfc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Ecliptic Plane', 8, 16);

    const ariesLon = 0;
    const aries = projectLon(ariesLon, 430000, g);
    ctx.font = '15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#d7d7d7';
    ctx.fillText('♈', aries.x, aries.y);

    ctx.font = '600 10px "Segoe UI", Helvetica, sans-serif';
    const frame = orbitFrame(path, w, h, (line) => ctx.measureText(line).width);

    const strokeRing = (width: number, color: string) => {
      ctx.beginPath();
      frame.ring.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    strokeRing(18, '#305460');
    strokeRing(11, '#549ca8');

    ctx.font = '600 12px "Segoe UI", Helvetica, sans-serif';
    ctx.fillStyle = '#8ec5cf';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Moon Orbit Plane', cx, cy - gridR * 0.62);

    const nodeLine = (lon: number) => {
      const s = projectLon(lon, 300000, g);
      ctx.strokeStyle = 'rgba(120, 200, 248, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    };
    nodeLine(path.ascendingLon);
    nodeLine(path.descendingLon);

    ctx.fillStyle = '#fcfcfc';
    ctx.font = '600 10px "Segoe UI", Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const label of frame.labels) {
      label.lines.forEach((line, i) => {
        ctx.fillText(line, label.x, label.y + (i - (label.lines.length - 1) / 2) * LINE);
      });
    }

    const sunAng = (path.sunLon * Math.PI) / 180;
    const sx = Math.cos(sunAng);
    const sy = -Math.sin(sunAng);
    ctx.strokeStyle = '#f8f090';
    ctx.fillStyle = '#f8f090';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + sx * 16, cy + sy * 16);
    ctx.lineTo(cx + sx * 48, cy + sy * 48);
    ctx.stroke();
    const ax = cx + sx * 48;
    const ay = cy + sy * 48;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - sx * 7 - sy * 3.5, ay - sy * 7 + sx * 3.5);
    ctx.lineTo(ax - sx * 7 + sy * 3.5, ay - sy * 7 - sx * 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + sx * 30, cy + sy * 30, 4.2, 0, Math.PI * 2);
    ctx.fill();

    const earth = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, 12);
    earth.addColorStop(0, '#c5e2ff');
    earth.addColorStop(0.42, '#60a0e0');
    earth.addColorStop(1, '#4070a0');
    ctx.fillStyle = earth;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fill();

    const moon = projectLon(path.moon.lon, path.moon.distKm * Math.cos((path.moon.lat * Math.PI) / 180), g);
    const mr = 7;
    ctx.save();
    ctx.beginPath();
    ctx.arc(moon.x, moon.y, mr, 0, Math.PI * 2);
    ctx.clip();
    const grd = ctx.createLinearGradient(moon.x - sx * mr, moon.y - sy * mr, moon.x + sx * mr, moon.y + sy * mr);
    grd.addColorStop(0, '#141820');
    grd.addColorStop(0.42, '#1a2030');
    grd.addColorStop(0.58, '#e6decc');
    grd.addColorStop(1, '#f4f0e4');
    ctx.fillStyle = grd;
    ctx.fillRect(moon.x - mr, moon.y - mr, mr * 2, mr * 2);
    ctx.restore();
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(moon.x, moon.y, mr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textBaseline = 'alphabetic';
  }

  return {
    set(next: OrbitPath, state: GeoMoonState) {
      path = next;
      geo = state;
      draw();
    },
    redraw: draw,
  };
}
