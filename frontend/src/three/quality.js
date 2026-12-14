/**
 * Adaptive quality tiers.
 *
 *   ultra  8K textures (KTX2), bloom + volumetrics, only on capable desktop GPUs
 *   high   4K textures, bloom
 *   medium 2K textures, fewer particles, no post-processing
 *   low    1K textures, no post-processing, static-leaning visuals
 *
 * `detectEnv` reads the device once; `pickTier` is a pure function of that reading. A frame-time monitor
 * (fed by whatever is rendering) steps the tier DOWN when the average stays under 45 fps. It never steps up
 * on its own, so the picture cannot flicker between tiers. The manual setting is Auto / High / Low.
 * Honest limit: true 8K textures are only requested where the device passes the "ultra" checks below.
 */
export const ORDER = ['low', 'medium', 'high', 'ultra'];
export const TIERS = {
  ultra: { rank: 3, texture: 8192, ktx2: true, post: true, volumetrics: true, particles: 1, dprCap: 2, stars: 900 },
  high: { rank: 2, texture: 4096, ktx2: true, post: true, volumetrics: false, particles: 0.7, dprCap: 2, stars: 600 },
  medium: { rank: 1, texture: 2048, ktx2: false, post: false, volumetrics: false, particles: 0.4, dprCap: 1.5, stars: 360 },
  low: { rank: 0, texture: 1024, ktx2: false, post: false, volumetrics: false, particles: 0.15, dprCap: 1, stars: 160 },
};

/** Rate a GPU from its renderer string and max texture size → 'high' | 'mid' | 'low' | 'none'. */
export function classifyGpu(renderer = '', maxTexture = 0) {
  if (!renderer && !maxTexture) return 'none';
  const r = String(renderer).toLowerCase();
  if (/swiftshader|llvmpipe|software|microsoft basic|softpipe/.test(r)) return 'low';
  if (/rtx|geforce (gtx )?(16|20|30|40|50)|radeon (rx )?(6|7|9)\d{3}|radeon pro|apple m\d|apple gpu|arc a\d|quadro|rx \d{4}/.test(r)) return maxTexture && maxTexture < 8192 ? 'mid' : 'high';
  if (/mali|adreno[^0-9]*[1-5]\d\d\b|powervr|videocore|intel.*(hd|uhd|iris)|gtx (6|7|9|10)\d\d/.test(r)) return 'low';
  if (/adreno|intel|radeon|geforce|nvidia|amd/.test(r)) return 'mid';
  return maxTexture >= 16384 ? 'mid' : 'low';
}

/** Choose the best tier this device should START on. */
export function pickTier({ gpu = 'mid', memory, cores, width = 1280, dpr = 1, saveData = false, effectiveType, maxTexture = 0 } = {}) {
  if (gpu === 'none' || gpu === 'low') return 'low';
  if (saveData || effectiveType === 'slow-2g' || effectiveType === '2g') return 'low';
  if (memory && memory <= 2) return 'low';
  let tier = gpu === 'high' ? 'high' : 'medium';
  if (gpu === 'high' && (memory == null || memory >= 8) && (cores == null || cores >= 8) && width * dpr >= 1920 && width >= 1100 && (!maxTexture || maxTexture >= 16384) && effectiveType !== '3g') tier = 'ultra';
  // caps: small screens, modest memory/CPU or slow networks never get the heaviest tiers
  const cap = (t, max) => (ORDER.indexOf(t) > ORDER.indexOf(max) ? max : t);
  if (width < 820) tier = cap(tier, 'medium');
  if (memory && memory <= 4) tier = cap(tier, 'medium');
  if (cores && cores <= 4) tier = cap(tier, 'medium');
  if (effectiveType === '3g') tier = cap(tier, 'medium');
  return tier;
}

/**
 * Frame-time monitor. Feed it each frame's duration (ms) and the current time (ms).
 * Returns true when the recent average is below `fps` for a full window (and the cooldown has passed).
 */
export function makeFpsMonitor({ fps = 45, windowMs = 2500, cooldownMs = 3000, warmupMs = 1500 } = {}) {
  let sum = 0, n = 0, winStart = -1, lastTrip = -Infinity, first = -1;
  return (ms, now) => {
    if (!(ms > 0) || ms > 1000) return false;                 // tab switches and long stalls are not frame rate
    if (first < 0) first = now;
    if (now - first < warmupMs) return false;                 // shader compile / texture upload at start-up
    if (winStart < 0) winStart = now;
    sum += ms; n++;
    if (now - winStart < windowMs) return false;
    const avg = sum / n, slow = avg > 1000 / fps;
    sum = 0; n = 0; winStart = now;
    if (slow && now - lastTrip >= cooldownMs) { lastTrip = now; return true; }
    return false;
  };
}

/** Read the device once. Never throws. */
export function detectEnv() {
  const env = { gpu: 'none', maxTexture: 0, renderer: '', memory: navigator.deviceMemory, cores: navigator.hardwareConcurrency, width: window.innerWidth, dpr: window.devicePixelRatio || 1,
    saveData: !!navigator.connection?.saveData, effectiveType: navigator.connection?.effectiveType };
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      env.renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      env.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      env.gpu = classifyGpu(env.renderer, env.maxTexture);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* no WebGL */ }
  return env;
}

/**
 * The live quality controller.
 *  - setting: 'auto' (detect + auto step-down), 'high' (best this device offers, at least "high", locked) or 'low' (locked)
 *  - tier(): the tier in force right now; onChange(fn) fires whenever it changes
 *  - report(ms, now): feed frame durations from any renderer
 */
export function createQuality({ setting = 'auto', env = detectEnv(), onChange } = {}) {
  const detected = pickTier(env);
  let current = detected, mode = setting;
  const monitor = makeFpsMonitor();
  const subs = new Set(onChange ? [onChange] : []);
  const resolve = () => (mode === 'low' ? 'low' : mode === 'high' ? (ORDER.indexOf(detected) < ORDER.indexOf('high') ? 'high' : detected) : current);
  let shown = resolve();
  const emit = () => { const t = resolve(); if (t !== shown) { shown = t; subs.forEach((fn) => fn(t, TIERS[t])); } };
  const api = {
    tier: () => shown,
    params: () => TIERS[shown],
    detected: () => detected,
    setting: () => mode,
    env,
    setSetting(next) {
      if (!['auto', 'high', 'low'].includes(next) || next === mode) return;
      mode = next;
      if (mode === 'auto') current = detected;                // back to the detected tier; the monitor may lower it again
      emit();
    },
    report(ms, now = performance.now()) {
      if (mode !== 'auto') return;
      if (monitor(ms, now) && ORDER.indexOf(current) > 0) { current = ORDER[ORDER.indexOf(current) - 1]; emit(); }
    },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
  return api;
}
