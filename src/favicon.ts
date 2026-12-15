import { paintPhase } from './phase-disk';

/** Tab-icon bitmap. Browsers scale this to 16px and 32px. */
export const FAVICON_PX = 32;
/**
 * Phase-angle step that moves the terminator by about one pixel at FAVICON_PX.
 * phaseAngleDeg is 0 at full moon and 180 at new moon, matching paintPhase.
 */
export const FAVICON_BUCKET_DEG = 4;
/** Cap redraws so playback and scrubbing do not rewrite the icon every frame. */
export const FAVICON_MIN_INTERVAL_MS = 300;
/** Re-check the live clock while a tab sits in the background. */
export const FAVICON_LIVE_REFRESH_MS = 3 * 60 * 1000;

export interface FaviconDrawState {
  bucket: string;
  at: number;
}

export type FaviconDrawDecision = 'draw' | 'wait' | 'skip';

export function faviconBucket(phaseAngleDeg: number, waxing: boolean): string {
  const turns = ((phaseAngleDeg % 360) + 360) % 360;
  const steps = Math.round(360 / FAVICON_BUCKET_DEG);
  const bucket = Math.round(turns / FAVICON_BUCKET_DEG) % steps;
  return `${waxing ? 'wax' : 'wan'}:${bucket}`;
}

/** Draw when the icon would change, but not more than a few times a second. */
export function faviconDrawDecision(
  state: FaviconDrawState | null,
  phaseAngleDeg: number,
  waxing: boolean,
  now: number,
): FaviconDrawDecision {
  const bucket = faviconBucket(phaseAngleDeg, waxing);
  if (state && state.bucket === bucket) return 'skip';
  if (state && now - state.at < FAVICON_MIN_INTERVAL_MS) return 'wait';
  return 'draw';
}

const SHADOW_LIFT = { r: 62, g: 56, b: 92 };
const RIM_PALE = { r: 168, g: 164, b: 152 };
const RIM_DARK = { r: 18, g: 16, b: 34 };

function blend(data: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number): void {
  if (a <= 0) return;
  const dstA = data[i + 3] / 255;
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;
  data[i] = Math.round((r * a + data[i] * dstA * (1 - a)) / outA);
  data[i + 1] = Math.round((g * a + data[i + 1] * dstA * (1 - a)) / outA);
  data[i + 2] = Math.round((b * a + data[i + 2] * dstA * (1 - a)) / outA);
  data[i + 3] = Math.round(outA * 255);
}

/**
 * Phase disk from paintPhase, inset enough for a hairline.
 * The shadow side is lifted just enough to read at 16px, and a new moon keeps a pale limb.
 */
export function paintFavicon(ctx: CanvasRenderingContext2D, phaseAngleDeg: number, waxing: boolean): void {
  const canvas = ctx.canvas;
  const w = canvas.width;
  const h = canvas.height;
  const margin = Math.max(1, Math.round(Math.min(w, h) * 0.0625));
  const moon = Math.min(w, h) - margin * 2;
  const scratch = canvas.ownerDocument.createElement('canvas');
  scratch.width = moon;
  scratch.height = moon;
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!sctx) return;
  paintPhase(sctx, moon, moon, phaseAngleDeg, waxing);
  const src = sctx.getImageData(0, 0, moon, moon).data;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const ox = Math.floor((w - moon) / 2);
  const oy = Math.floor((h - moon) / 2);
  const cx = ox + (moon - 1) / 2;
  const cy = oy + (moon - 1) / 2;
  const diskR = moon / 2 - 0.35;

  for (let y = 0; y < moon; y++) {
    for (let x = 0; x < moon; x++) {
      const si = (y * moon + x) * 4;
      const dx = ox + x;
      const dy = oy + y;
      if (dx < 0 || dy < 0 || dx >= w || dy >= h) continue;
      const a = src[si + 3];
      if (a === 0) continue;
      let r = src[si];
      let g = src[si + 1];
      let b = src[si + 2];
      const lum = (r + g + b) / 3;
      if (lum < 56) {
        const lift = (1 - lum / 56) * 0.82;
        r = Math.round(r + (SHADOW_LIFT.r - r) * lift);
        g = Math.round(g + (SHADOW_LIFT.g - g) * lift);
        b = Math.round(b + (SHADOW_LIFT.b - b) * lift);
      }
      const i = (dy * w + dx) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      const i = (y * w + x) * 4;
      const norm = diskR > 0 ? dist / diskR : 0;
      const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
      // Pale limb only on the shadow side, so a thin crescent stays brighter than the outline.
      const lit = lum > 120 && data[i + 3] > 28;
      if (!lit && norm > 0.91 && norm < 1.012) {
        const peak = 1 - Math.abs(norm - 0.972) / 0.05;
        blend(data, i, RIM_PALE.r, RIM_PALE.g, RIM_PALE.b, Math.max(0, Math.min(1, peak)) * 0.8);
      }
      const outside = dist - diskR;
      if (outside > 0.12 && outside < 1.25) {
        const cover = Math.min((outside - 0.12) / 0.28, (1.25 - outside) / 0.4, 1);
        blend(data, i, RIM_DARK.r, RIM_DARK.g, RIM_DARK.b, Math.max(0, cover) * 0.88);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function setIconHref(href: string): void {
  const current = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  const link = document.createElement('link');
  link.rel = 'icon';
  link.type = 'image/png';
  link.setAttribute('sizes', `${FAVICON_PX}x${FAVICON_PX}`);
  link.href = href;
  if (current) current.replaceWith(link);
  else document.head.append(link);
}

export function createFavicon(options: {
  /** True when the on-screen clock is the live clock. */
  live: () => boolean;
  /** Phase at the app's displayed time, for a tab left in the background. */
  phase: () => { phaseAngleDeg: number; waxing: boolean };
}): { sync(phaseAngleDeg: number, waxing: boolean): void } {
  const canvas = document.createElement('canvas');
  canvas.width = FAVICON_PX;
  canvas.height = FAVICON_PX;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { sync() {} };

  let state: FaviconDrawState | null = null;
  let pending: { phaseAngleDeg: number; waxing: boolean } | null = null;
  let timer = 0;
  let lastHref = '';

  function draw(phaseAngleDeg: number, waxing: boolean, now: number): void {
    paintFavicon(ctx!, phaseAngleDeg, waxing);
    const href = canvas.toDataURL('image/png');
    if (href !== lastHref) setIconHref(href);
    lastHref = href;
    state = { bucket: faviconBucket(phaseAngleDeg, waxing), at: now };
    pending = null;
    if (timer) {
      window.clearTimeout(timer);
      timer = 0;
    }
  }

  function schedule(wait: number): void {
    if (timer) return;
    timer = window.setTimeout(flush, Math.max(0, wait));
  }

  function flush(): void {
    timer = 0;
    if (!pending) return;
    const now = performance.now();
    const decision = faviconDrawDecision(state, pending.phaseAngleDeg, pending.waxing, now);
    if (decision === 'skip') {
      pending = null;
      return;
    }
    if (decision === 'wait') {
      schedule(FAVICON_MIN_INTERVAL_MS - (now - (state?.at ?? now)));
      return;
    }
    draw(pending.phaseAngleDeg, pending.waxing, now);
  }

  function sync(phaseAngleDeg: number, waxing: boolean): void {
    try {
      const now = performance.now();
      const decision = faviconDrawDecision(state, phaseAngleDeg, waxing, now);
      if (decision === 'skip') {
        pending = null;
        return;
      }
      if (decision === 'wait') {
        pending = { phaseAngleDeg, waxing };
        schedule(FAVICON_MIN_INTERVAL_MS - (now - (state?.at ?? 0)));
        return;
      }
      draw(phaseAngleDeg, waxing, now);
    } catch (err) {
      console.error(err);
    }
  }

  window.setInterval(() => {
    if (!options.live()) return;
    try {
      const phase = options.phase();
      sync(phase.phaseAngleDeg, phase.waxing);
    } catch (err) {
      console.error(err);
    }
  }, FAVICON_LIVE_REFRESH_MS);

  return { sync };
}
