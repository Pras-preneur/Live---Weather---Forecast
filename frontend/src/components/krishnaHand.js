const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };

/** Where the thumb and index tips meet when the fingers are pinched, in the hand's own 320 x 420 drawing space. */
export const PINCH = { x: 190, y: 143 };
export const HAND_BOX = { w: 320, h: 420 };
/** Finger angles in degrees (rotation about each finger's base): pinched together, and spread apart. */
export const POSE = { closed: { index: 24, thumb: 24 }, open: { index: 3, thumb: -22 } };

/**
 * A stylised hand in Krishna-blue with a gold bangle, drawn in SVG (an illustration, not a photograph).
 * The index finger and thumb are separate groups so the intro can pinch them apart to "zoom".
 * Returns { el, index, thumb } where index/thumb are the <g> groups whose rotation is animated.
 */
export function createKrishnaHand() {
  const defs = s('defs', {},
    s('linearGradient', { id: 'kh-skin', x1: '0', y1: '0', x2: '1', y2: '1' }, s('stop', { offset: '0', 'stop-color': '#6f9bff' }), s('stop', { offset: '0.55', 'stop-color': '#3b66d6' }), s('stop', { offset: '1', 'stop-color': '#1b348a' })),
    s('linearGradient', { id: 'kh-gold', x1: '0', y1: '0', x2: '1', y2: '0' }, s('stop', { offset: '0', 'stop-color': '#a8741c' }), s('stop', { offset: '0.5', 'stop-color': '#ffe08a' }), s('stop', { offset: '1', 'stop-color': '#b7821f' })),
    s('filter', { id: 'kh-glow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, s('feGaussianBlur', { stdDeviation: '6' })));
  const skin = { fill: 'url(#kh-skin)', stroke: '#e9c46a', 'stroke-opacity': '0.75', 'stroke-width': '1.5' };
  const nail = (x, y, w, rot = 0) => s('rect', { x: x - w / 2, y, width: w, height: 16, rx: w / 2, fill: '#9fc0ff', 'fill-opacity': '0.55', transform: `rotate(${rot} ${x} ${y})` });

  const palm = s('path', { d: 'M104 420 L216 420 L224 318 Q226 252 190 246 L132 246 Q96 252 98 318 Z', ...skin });
  const curled = [[166, 256, 21], [190, 266, 20], [210, 284, 18]].map(([x, y, r]) => s('circle', { cx: x, cy: y, r, ...skin }));
  const lines = s('path', { d: 'M120 330 Q150 345 190 330 M122 360 Q152 372 196 358', fill: 'none', stroke: '#14327f', 'stroke-opacity': '0.35', 'stroke-width': '2', 'stroke-linecap': 'round' });

  // index finger: base at (150, 262), length 125, pointing up before rotation
  const index = s('g', { class: 'kh-index', transform: `rotate(${POSE.closed.index} 150 262)` },
    s('rect', { x: 134, y: 137, width: 32, height: 135, rx: 16, ...skin }), nail(150, 141, 20));
  // thumb: base at (115, 285), length 160
  const thumb = s('g', { class: 'kh-thumb', transform: `rotate(${POSE.closed.thumb} 115 285)` },
    s('rect', { x: 96, y: 125, width: 38, height: 170, rx: 19, ...skin }), nail(115, 130, 24));

  const bangles = [404, 392].map((y, i) => s('rect', { x: 98 - i * 1, y, width: 126 + i * 2, height: 9, rx: 4.5, fill: 'url(#kh-gold)', stroke: '#7a520f', 'stroke-opacity': '0.5' }));
  const glow = s('ellipse', { cx: 160, cy: 280, rx: 120, ry: 150, fill: '#4d7cff', 'fill-opacity': '0.12', filter: 'url(#kh-glow)' });

  const el = s('svg', { viewBox: `0 0 ${HAND_BOX.w} ${HAND_BOX.h}`, class: 'khand', role: 'img', 'aria-label': 'A blue hand pinching two fingers apart to zoom in', focusable: 'false' }, defs, glow, palm, lines, ...curled, index, thumb, ...bangles);
  return { el, index, thumb };
}

/** Set the finger angles: k = 0 pinched ... 1 spread apart. */
export function setPinch(hand, k) {
  const a = (POSE.closed.index + (POSE.open.index - POSE.closed.index) * k).toFixed(2), b = (POSE.closed.thumb + (POSE.open.thumb - POSE.closed.thumb) * k).toFixed(2);
  hand.index.setAttribute('transform', `rotate(${a} 150 262)`); hand.thumb.setAttribute('transform', `rotate(${b} 115 285)`);
}
