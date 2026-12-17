import { earthObserver, type EarthVector, type GeoMoonState, type OrbitPath, type Place } from './ephemeris';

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

function viewOf(width: number, height: number, cyBias = 0): View {
  return {
    cx: width / 2,
    cy: height / 2 + 6 + cyBias,
    pxPerKm: (Math.min(width, height) / 2 - 36) / 410000,
  };
}

/** Earth disk on the orbit diagram, large enough for a location dot on a phone. */
export function earthDiskRadius(width: number, height: number): number {
  const span = Math.min(width, height);
  return Math.max(18, Math.min(26, span * 0.082));
}

const OBSERVER_MARKER_R = 4.2;
const OBSERVER_LABEL_OUT = 6;
const OBSERVER_LABEL_SIDE = 22;

export interface DiskMark {
  /** Marker center relative to the Earth center. Canvas axes, y down. */
  x: number;
  y: number;
  /** "You" label center, same axes. A fixed offset from the site, so it cannot snap. */
  labelX: number;
  labelY: number;
  /** Component along the sun arrow. Positive means the marker is on the day side. */
  sunward: number;
}

/**
 * Project the observer onto the Earth disk. Screen axes match projectLon:
 * ecliptic longitude 0 is to the right, 90 is up. The label rides a constant
 * offset from that point so fast-forward cannot make it jump.
 */
export function diskMark(place: EarthVector, sunLonDeg: number, radius: number): DiskMark {
  const sun = (sunLonDeg * Math.PI) / 180;
  const sx = Math.cos(sun);
  const sy = Math.sin(sun);
  const sunward = place.x * sx + place.y * sy;
  const horiz = Math.hypot(place.x, place.y);
  const ux = horiz > 1e-6 ? place.x / horiz : 1;
  const uy = horiz > 1e-6 ? place.y / horiz : 0;
  let x = place.x * radius;
  let y = -place.y * radius;
  const keep = Math.max(OBSERVER_MARKER_R, radius - OBSERVER_MARKER_R - 1);
  const dist = Math.hypot(x, y);
  if (dist > keep) {
    const scale = keep / dist;
    x *= scale;
    y *= scale;
  }
  const out = radius + OBSERVER_LABEL_OUT;
  return {
    x,
    y,
    labelX: ux * out + uy * OBSERVER_LABEL_SIDE,
    labelY: -uy * out + ux * OBSERVER_LABEL_SIDE,
    sunward,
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

function repel(labels: OrbitLabel[]): void {
  for (let iter = 0; iter < 24; iter++) {
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist < 1e-3) {
          const bias = a.id < b.id ? 0.4 : 0.4 + Math.PI;
          dx = Math.cos(bias) * 1e-3;
          dy = Math.sin(bias) * 1e-3;
          dist = 1e-3;
        }
        const nx = dx / dist;
        const ny = dy / dist;
        const span = (a.w / 2 + b.w / 2) * Math.abs(nx) + (a.h / 2 + b.h / 2) * Math.abs(ny) + GAP;
        const overlap = span - dist;
        if (overlap <= 0) continue;
        const push = overlap / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

function ringRadiusPx(harm: Harmonic, g: View, lonDeg: number): number {
  return radiusKm(harm, lonDeg) * g.pxPerKm;
}

function containLabels(labels: OrbitLabel[], width: number, height: number, g: View, harm: Harmonic): void {
  for (let pass = 0; pass < 4; pass++) {
    repel(labels);
    for (const label of labels) {
      const dx = label.x - g.cx;
      const dy = label.y - g.cy;
      const r = Math.hypot(dx, dy) || 1;
      const lon = mod360((Math.atan2(-dy, dx) * 180) / Math.PI);
      const minR = ringRadiusPx(harm, g, lon) + HALF_STROKE + 2;
      if (r < minR) {
        label.x = g.cx + (dx / r) * minR;
        label.y = g.cy + (dy / r) * minR;
      }
      label.x = Math.min(width - MARGIN - label.w / 2, Math.max(MARGIN + label.w / 2, label.x));
      label.y = Math.min(height - MARGIN - label.h / 2, Math.max(MARGIN + label.h / 2, label.y));
    }
  }
}

/** Largest label motion per 6 h of simulated time. Stops a separation flip from jumping in one step. */
export const ORBIT_LABEL_PX_PER_6H = 1.6;
export const ORBIT_LABEL_RESET_MS = 36 * 3600 * 1000;

export interface OrbitMotion {
  labels: OrbitLabel[];
  ideals: OrbitLabel[];
}

function cloneLabel(label: OrbitLabel): OrbitLabel {
  return { ...label, lines: [...label.lines] };
}

/**
 * Carry each label's separation offset into the next frame, then repel along
 * the line between centers. A large time jump snaps to the settled layout.
 * Otherwise the move is capped so a side swap cannot happen in one step.
 */
export function advanceOrbitLabels(
  ideals: OrbitLabel[],
  width: number,
  height: number,
  g: View,
  harm: Harmonic,
  prev: OrbitMotion | null,
  dtMs: number | null,
): OrbitMotion {
  const reset = !prev || dtMs == null || Math.abs(dtMs) > ORBIT_LABEL_RESET_MS;
  const start = ideals.map((ideal) => {
    if (reset || !prev) return cloneLabel(ideal);
    const was = prev.labels.find((item) => item.id === ideal.id);
    const wasIdeal = prev.ideals.find((item) => item.id === ideal.id);
    if (!was || !wasIdeal) return cloneLabel(ideal);
    return { ...cloneLabel(ideal), x: ideal.x + (was.x - wasIdeal.x), y: ideal.y + (was.y - wasIdeal.y) };
  });
  containLabels(start, width, height, g, harm);
  if (reset || !prev) return { labels: start, ideals: ideals.map(cloneLabel) };
  const maxStep = ORBIT_LABEL_PX_PER_6H * (Math.abs(dtMs) / (6 * 3600 * 1000));
  const labels = start.map((label) => {
    const old = prev.labels.find((item) => item.id === label.id);
    if (!old) return label;
    const dx = label.x - old.x;
    const dy = label.y - old.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxStep || dist === 0) return label;
    const scale = maxStep / dist;
    return { ...label, x: old.x + dx * scale, y: old.y + dy * scale };
  });
  return { labels, ideals: ideals.map(cloneLabel) };
}

function buildOrbit(
  path: OrbitPath,
  width: number,
  height: number,
  measure: (text: string) => number,
  cyBias = 0,
) {
  const g = viewOf(width, height, cyBias);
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
  const ideals = [
    placeLabel('perigee', ['PERIGEE'], peri, radiusKm(harm, peri), g, width, height, measure),
    placeLabel('apogee', ['APOGEE'], apo, radiusKm(harm, apo), g, width, height, measure),
    placeLabel('ascending', ['ASCENDING', 'NODE'], path.ascendingLon, radiusKm(harm, path.ascendingLon), g, width, height, measure),
    placeLabel('descending', ['DESCENDING', 'NODE'], path.descendingLon, radiusKm(harm, path.descendingLon), g, width, height, measure),
  ];
  return { g, harm, ideals, ring, ringRadii, width, height };
}

export function orbitFrame(
  path: OrbitPath,
  width: number,
  height: number,
  measure: (text: string) => number,
  cyBias = 0,
): OrbitFrame {
  const built = buildOrbit(path, width, height, measure, cyBias);
  const labels = built.ideals.map(cloneLabel);
  containLabels(labels, width, height, built.g, built.harm);
  return { labels, ringRadii: built.ringRadii, ring: built.ring };
}

export function stepOrbitFrame(
  path: OrbitPath,
  width: number,
  height: number,
  measure: (text: string) => number,
  prev: OrbitMotion | null,
  dtMs: number | null,
  cyBias = 0,
): { frame: OrbitFrame; motion: OrbitMotion } {
  const built = buildOrbit(path, width, height, measure, cyBias);
  const motion = advanceOrbitLabels(built.ideals, width, height, built.g, built.harm, prev, dtMs);
  return { frame: { labels: motion.labels, ringRadii: built.ringRadii, ring: built.ring }, motion };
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

function fillChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fill();
}

export function createOrbit(canvas: HTMLCanvasElement) {
  let path: OrbitPath | null = null;
  let geo: GeoMoonState | null = null;
  let where: Place | null = null;
  let motion: OrbitMotion | null = null;
  let shownMs: number | null = null;
  let shownSize = '';

  function draw(): void {
    if (!path || !geo) return;
    const box = resize(canvas);
    if (!box) return;
    const { ctx, w, h } = box;
    const desktop = window.matchMedia('(min-width: 861px)').matches;
    const g = viewOf(w, h, desktop ? -36 : 0);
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

    const ariesLon = 0;
    const aries = projectLon(ariesLon, 430000, g);
    ctx.font = '15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#d7d7d7';
    ctx.fillText('♈', aries.x, aries.y);

    ctx.font = '600 10px "Segoe UI", Helvetica, sans-serif';
    const sizeKey = `${w}x${h}`;
    const now = geo.date.getTime();
    const dt = shownMs == null || sizeKey !== shownSize ? null : now - shownMs;
    const stepped = stepOrbitFrame(path, w, h, (line) => ctx.measureText(line).width, motion, dt, desktop ? -36 : 0);
    const frame = stepped.frame;
    motion = stepped.motion;
    shownMs = now;
    shownSize = sizeKey;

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

    ctx.font = '600 11px "Segoe UI", Helvetica, sans-serif';
    ctx.fillStyle = '#fcfcfc';
    if (desktop) {
      const lowest = frame.labels.reduce((maxY, label) => Math.max(maxY, label.y + label.h / 2), cy + gridR);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('Ecliptic Plane', cx, Math.min(h - 14, lowest + 6));
    } else {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('Ecliptic Plane', 8, 16);
    }

    const sunAng = (path.sunLon * Math.PI) / 180;
    const sx = Math.cos(sunAng);
    const sy = -Math.sin(sunAng);
    const earthR = earthDiskRadius(w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, earthR, 0, Math.PI * 2);
    ctx.clip();
    const day = ctx.createLinearGradient(cx - sx * earthR, cy - sy * earthR, cx + sx * earthR, cy + sy * earthR);
    day.addColorStop(0, '#141228');
    day.addColorStop(0.36, '#241e48');
    day.addColorStop(0.48, '#3a5080');
    day.addColorStop(0.56, '#7eacd4');
    day.addColorStop(0.78, '#c5daf0');
    day.addColorStop(1, '#eef4fb');
    ctx.fillStyle = day;
    ctx.fillRect(cx - earthR, cy - earthR, earthR * 2, earthR * 2);
    const gloss = ctx.createRadialGradient(
      cx - sx * earthR * 0.28,
      cy - sy * earthR * 0.28,
      earthR * 0.15,
      cx,
      cy,
      earthR,
    );
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    gloss.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    gloss.addColorStop(1, 'rgba(6, 8, 24, 0.38)');
    ctx.fillStyle = gloss;
    ctx.fillRect(cx - earthR, cy - earthR, earthR * 2, earthR * 2);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, earthR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(214, 228, 244, 0.9)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const sunNear = earthR + 5;
    const sunFar = sunNear + 32;
    ctx.strokeStyle = '#f8f090';
    ctx.fillStyle = '#f8f090';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + sx * sunNear, cy + sy * sunNear);
    ctx.lineTo(cx + sx * sunFar, cy + sy * sunFar);
    ctx.stroke();
    const ax = cx + sx * sunFar;
    const ay = cy + sy * sunFar;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - sx * 7 - sy * 3.5, ay - sy * 7 + sx * 3.5);
    ctx.lineTo(ax - sx * 7 + sy * 3.5, ay - sy * 7 - sx * 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + sx * (sunNear + 14), cy + sy * (sunNear + 14), 4.2, 0, Math.PI * 2);
    ctx.fill();

    if (where && geo) {
      const mark = diskMark(earthObserver(geo.date, where), path.sunLon, earthR);
      const mx = cx + mark.x;
      const my = cy + mark.y;
      ctx.beginPath();
      ctx.arc(mx, my, OBSERVER_MARKER_R, 0, Math.PI * 2);
      ctx.fillStyle = '#fcfcfc';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#141228';
      ctx.stroke();

      const lx = cx + mark.labelX;
      const ly = cy + mark.labelY;
      ctx.font = '600 10px "Segoe UI", Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const you = 'You';
      const tw = ctx.measureText(you).width;
      ctx.fillStyle = 'rgba(10, 12, 28, 0.84)';
      fillChip(ctx, lx - tw / 2 - 4, ly - 7, tw + 8, 14, 4);
      ctx.fillStyle = '#fcfcfc';
      ctx.fillText(you, lx, ly);
    }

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
    set(next: OrbitPath, state: GeoMoonState, place: Place) {
      path = next;
      geo = state;
      where = place;
      draw();
    },
    redraw: draw,
  };
}
