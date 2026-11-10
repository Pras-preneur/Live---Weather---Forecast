/**
 * Gentle floating motion. Mark an element with data-float and it bobs on a slow sine path; every element gets its
 * own duration, delay and amplitude so nothing moves in lockstep. Pure CSS animation (GPU transform), so it costs
 * almost nothing; it is switched off by prefers-reduced-motion and in low-power mode (see tokens.css).
 *
 *   <div data-float>            default (about 6px)
 *   <div data-float="soft">     3px, slower
 *   <div data-float="big">      10px
 * Parallax: data-parallax="1|2|3" shifts the element with the pointer (depth 1 = subtle, 3 = strong).
 */
const AMP = { soft: [2, 4], big: [8, 12] };
const seen = new WeakSet();

function setup(el, i) {
  if (seen.has(el)) return;
  seen.add(el);
  const [lo, hi] = AMP[el.dataset.float] || [4, 7];
  const r = (a, b, salt = 0) => a + ((((Math.sin((i + salt) * 12.9898 + 1.7) * 43758.5453) % 1) + 1) % 1) * (b - a);
  el.style.setProperty('--float-amp', `${r(lo, hi).toFixed(1)}px`);
  el.style.setProperty('--float-dur', `${r(6, 10, 3).toFixed(1)}s`);
  el.style.setProperty('--float-delay', `${(-r(0, 8, 7)).toFixed(1)}s`);
}

export function floatify(root = document) {
  root.querySelectorAll?.('[data-float]').forEach(setup);
}

/** Keep new content floating as pages change. Returns a stop function. */
export function watchFloat(root = document.body) {
  floatify(root);
  const mo = new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches?.('[data-float]')) setup(n, 0); floatify(n); } });
  });
  mo.observe(root, { childList: true, subtree: true });
  return () => mo.disconnect();
}
