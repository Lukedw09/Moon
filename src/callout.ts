import { explanation } from './explain';

export interface PopupCopy {
  title: string;
  subtitle: string;
  body: string;
}

/** Title is the value on the row. The small line above it is the row's name. */
export function popupCopy(id: string, value: string, placeLabel: string): PopupCopy {
  const text = explanation(id, placeLabel);
  const title = value.trim() || text.title;
  const subtitle = title.toLowerCase() === text.title.toLowerCase() ? '' : text.title;
  return { title, subtitle, body: text.body };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Leader {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function center(box: Box): { x: number; y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** Where a ray from the box center toward a point leaves the box. */
export function edgePoint(box: Box, towardX: number, towardY: number): { x: number; y: number } {
  const c = center(box);
  const dx = towardX - c.x;
  const dy = towardY - c.y;
  if (dx === 0 && dy === 0) return c;
  let t = Infinity;
  if (dx !== 0) t = Math.min(t, (dx > 0 ? box.x + box.w - c.x : box.x - c.x) / dx);
  if (dy !== 0) t = Math.min(t, (dy > 0 ? box.y + box.h - c.y : box.y - c.y) / dy);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function segmentHits(a: { x: number; y: number }, b: { x: number; y: number }, box: Box): boolean {
  const steps = 12;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h) return true;
  }
  return false;
}

/**
 * A callout from the clicked text to the popup.
 * On a narrow layout the line is omitted when it would be long or cross the Moon.
 */
export function leaderLine(from: Box, to: Box, opts?: { compact?: boolean; blocked?: Box | null }): Leader | null {
  if (from.w <= 0 || from.h <= 0 || to.w <= 0 || to.h <= 0) return null;
  if (overlaps(from, to)) return null;
  const a = edgePoint(from, center(to).x, center(to).y);
  const b = edgePoint(to, center(from).x, center(from).y);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 10) return null;
  if (opts?.compact) {
    if (len > 168) return null;
    if (opts.blocked && segmentHits(a, b, opts.blocked)) return null;
  }
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}
