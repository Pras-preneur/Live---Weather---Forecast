/**
 * Gentle floating motion. Mark an element with data-float and it bobs on a slow sine path; every element gets its
 * own duration, delay and amplitude so nothing moves in lockstep. Pure CSS animation (GPU transform), so it costs
 * almost nothing; it is switched off by prefers-reduced-motion and in low-power mode (see tokens.css).
 *
 *   <div data-float>            default (6–10px)
 *   <div data-float="soft">     softer
 *   <div data-float="big">      larger
 * Parallax: data-parallax="1|2|3" shifts the element with the pointer (depth 1 = subtle, 3 = strong).
 */
import { floatParams } from './motion.js';
const seen = new WeakSet();

function setup(el, i) {
  if (seen.has(el)) return;
  seen.add(el);
  const { amp, dur, delay } = floatParams(i, { soft: el.dataset.float === 'soft', big: el.dataset.float === 'big' });
  el.style.setProperty('--float-amp', `${amp.toFixed(1)}px`);
  el.style.setProperty('--float-dur', `${dur.toFixed(1)}s`);
  el.style.setProperty('--float-delay', `${delay.toFixed(1)}s`);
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
