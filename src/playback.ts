/** Simulated seconds advanced per real second. */
export const PLAYBACK_RATES = [
  { id: '1h', label: '1 h/s', perSecond: 3600 },
  { id: '6h', label: '6 h/s', perSecond: 6 * 3600 },
  { id: '1d', label: '1 day/s', perSecond: 86400 },
  { id: '1w', label: '1 week/s', perSecond: 7 * 86400 },
] as const;

export const DEFAULT_PLAYBACK_RATE = 86400;

/** Ignore stalled frames so a background tab does not skip days in one jump. */
export const MAX_FRAME_SECONDS = 0.05;

/**
 * Move the simulated clock by a fractional real-time step.
 * `perSecond` is simulated seconds per real second (1 day/s is 86400).
 */
export function advanceSimTime(ms: number, dtRealSeconds: number, perSecond: number, reverse = false): number {
  const dt = Number.isFinite(dtRealSeconds) ? Math.min(Math.max(dtRealSeconds, 0), MAX_FRAME_SECONDS) : 0;
  const sign = reverse ? -1 : 1;
  return ms + sign * dt * perSecond * 1000;
}

export function playbackLabel(perSecond: number, reverse = false): string {
  const known = PLAYBACK_RATES.find((rate) => rate.perSecond === perSecond);
  const speed = known ? known.label : `${perSecond} s/s`;
  return `${reverse ? 'REWIND' : 'FAST-FORWARD'} × ${speed}`;
}
