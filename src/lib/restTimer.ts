export interface RestState {
  startedAt: number;
  endsAt: number;
  durationSec: number;
}

/**
 * Start a rest timer with a given duration in seconds.
 * The state is based on timestamps, so it survives backgrounding.
 */
export function startRest(nowMs: number, durationSec: number): RestState {
  const endsAt = nowMs + durationSec * 1000;
  return {
    startedAt: nowMs,
    endsAt,
    durationSec,
  };
}

/**
 * Calculate remaining seconds (ceiling) from the current time.
 * Returns 0 when done, never above durationSec.
 * If clock moved backwards (nowMs < startedAt), returns full durationSec.
 */
export function remainingSec(s: RestState, nowMs: number): number {
  if (nowMs < s.startedAt) return s.durationSec;
  const remainingMs = s.endsAt - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 1000);
}

/**
 * Check if the rest timer is done at the given time.
 */
export function isRestDone(s: RestState, nowMs: number): boolean {
  return remainingSec(s, nowMs) === 0;
}

/**
 * Add or subtract seconds from a rest state (e.g., +15s button).
 * The endsAt timestamp is adjusted but never set before the current time.
 */
export function addTime(s: RestState, deltaSec: number, nowMs: number): RestState {
  const newEndsAt = Math.max(nowMs, s.endsAt + deltaSec * 1000);
  return {
    startedAt: s.startedAt,
    endsAt: newEndsAt,
    durationSec: Math.ceil((newEndsAt - nowMs) / 1000),
  };
}

/**
 * Format seconds into MM:SS (e.g., 65 -> "1:05").
 */
export function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
