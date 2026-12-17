/** A pause longer than this, or a change of direction, starts the speed over. */
export const ZOOM_PAUSE_MS = 750;
/** Continuous zooming grows the step up to this multiple of the first one. */
export const ZOOM_BOOST_MAX = 3.2;
/** One event cannot multiply the altitude by more than this. */
export const ZOOM_STEP_CAP = 1.65;

export interface ZoomStreak {
  direction: -1 | 1 | 0;
  startedAt: number;
  lastAt: number;
}

export function freshZoomStreak(): ZoomStreak {
  return { direction: 0, startedAt: 0, lastAt: Number.NEGATIVE_INFINITY };
}

export function nextZoomStreak(prev: ZoomStreak, direction: -1 | 1, now: number): ZoomStreak {
  const continuous = prev.direction === direction && now - prev.lastAt <= ZOOM_PAUSE_MS;
  if (!continuous) return { direction, startedAt: now, lastAt: now };
  return { direction, startedAt: prev.startedAt, lastAt: now };
}

/** 1 at the start of a streak, rising smoothly toward ZOOM_BOOST_MAX. */
export function zoomBoost(streak: ZoomStreak, now: number): number {
  const held = Math.max(0, now - streak.startedAt);
  const t = Math.min(1, held / 1100);
  const eased = t * t * (3 - 2 * t);
  return 1 + eased * (ZOOM_BOOST_MAX - 1);
}

/**
 * `ratio` is an altitude multiplier (above 1 zooms out). The boost raises it
 * to a power, then a cap keeps one event from jumping across the whole range.
 */
export function boostedAltitudeRatio(ratio: number, boost: number, cap = ZOOM_STEP_CAP): number {
  if (!(ratio > 0) || !(boost > 0)) return 1;
  const amplified = Math.pow(ratio, boost);
  return Math.min(cap, Math.max(1 / cap, amplified));
}
