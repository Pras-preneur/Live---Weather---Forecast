/** Pure helpers for the sky (kept separate so they can be unit-tested without a canvas). */

/** Choose the starting quality from what the browser tells us. */
export function initialMode({ saved, reducedMotion, saveData, cores, memory }) {
  if (reducedMotion) return 'static';
  if (saved === '1') return 'low';
  if (saved === '0') return 'full';
  if (saveData || (cores && cores <= 4) || (memory && memory <= 4)) return 'low';
  return 'full';
}

/**
 * Frame-time watchdog: feed it each frame's duration (ms). After `limit` slow frames in a row it says
 * the sky should drop to low-power mode. Slow = above `slowMs`.
 */
export function makeWatchdog({ slowMs = 26, limit = 90 } = {}) {
  let strikes = 0;
  return (ms) => {
    strikes = ms > slowMs ? strikes + 1 : Math.max(0, strikes - 2);
    return strikes >= limit;
  };
}

/** Pointer position (px) to -1..1 range, clamped. */
export const normalizePointer = (x, y, w, h) => [
  Math.max(-1, Math.min(1, (x / Math.max(1, w)) * 2 - 1)),
  Math.max(-1, Math.min(1, (y / Math.max(1, h)) * 2 - 1)),
];
