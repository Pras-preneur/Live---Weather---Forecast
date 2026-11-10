/** Pure helpers for the sky (kept separate so they can be unit-tested without a canvas). */

export const LAYERS = [
  { density: 0.0004, speed: 0.012, parallax: 6, size: [0.4, 0.9], alpha: [0.25, 0.6] }, // far
  { density: 0.00022, speed: 0.025, parallax: 14, size: [0.7, 1.3], alpha: [0.4, 0.8] }, // mid
  { density: 0.0001, speed: 0.05, parallax: 28, size: [1.0, 2.0], alpha: [0.6, 1.0] }, // near
];

/** Number of stars for a layer: density per CSS pixel, halved in low-power mode, capped for huge screens. */
export function starCount(width, height, density, low = false) {
  const n = Math.round(width * height * density * (low ? 0.5 : 1));
  return Math.max(8, Math.min(n, low ? 320 : 900));
}

/** Seconds until the next shooting star. rand is a 0..1 number. */
export function shootingDelay(rand, low = false) {
  const [min, max] = low ? [16, 30] : [6, 14];
  return min + (max - min) * rand;
}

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
