import { WORLD_LAND, INDIA_RINGS, SRI_LANKA, WATER } from '../data/landData.js';
import { nearestItem, clamp } from '../utils/geo.js';

/**
 * 2D canvas map of South Asia. Used for the 2D toggle and as the no-WebGL fallback.
 * Same controller shape as the 3D globe. Illustrative outline, not an official map.
 */
export function createFlatMap(container, { locations = [], onPick } = {}) {
  const canvas = document.createElement('canvas');
  const BASE_LABEL = 'Map of India. Click a place to select it. Use the search box or the state menu for keyboard access.';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', BASE_LABEL);
  const wrap = document.createElement('div');
  wrap.className = 'flatmap';
  wrap.append(canvas);
  container.append(wrap);
  const ctx = canvas.getContext('2d');

  let items = locations.filter((l) => Number.isFinite(l.lat));
  let picked = null;
  let overlay = [];
  let view = { lon0: 66, lon1: 99.5, lat0: 5, lat1: 38.5 }; // visible window
  let size = { w: 0, h: 0, dpr: 1 };

  // Equirectangular with cos(lat) correction at the map's mid latitude keeps India's shape sensible.
  const kx = Math.cos(22 * Math.PI / 180);
  function layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = wrap.clientWidth || 640, ch = wrap.clientHeight || 480;
    const spanX = (view.lon1 - view.lon0) * kx, spanY = view.lat1 - view.lat0;
    const s = Math.min(cw / spanX, ch / spanY);
    const w = Math.round(spanX * s), h = Math.round(spanY * s);
    canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    size = { w, h, dpr, s };
  }
  const toXY = (lon, lat) => [(lon - view.lon0) * kx * size.s, (view.lat1 - lat) * size.s];
  const fromXY = (x, y) => [x / (kx * size.s) + view.lon0, view.lat1 - y / size.s];

  function poly(ring) { ring.forEach(([lo, la], i) => { const [x, y] = toXY(lo, la); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); }
  function draw() {
    const { w, h, dpr } = size;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(canvas);
    const sea = css.getPropertyValue('--bg-2').trim() || '#101c38';
    const grid = css.getPropertyValue('--border').trim() || 'rgba(130,170,255,.2)';
    ctx.fillStyle = sea; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath();
    for (let lo = Math.ceil(view.lon0 / 5) * 5; lo <= view.lon1; lo += 5) { const [x] = toXY(lo, 0); ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let la = Math.ceil(view.lat0 / 5) * 5; la <= view.lat1; la += 5) { const [, y] = toXY(0, la); ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    // neighbouring land
    ctx.beginPath(); for (const r of [WORLD_LAND.eurasia, WORLD_LAND.srilanka, WORLD_LAND.sumatra].filter(Boolean)) poly(r);
    ctx.fillStyle = css.getPropertyValue('--surface-2').trim() || '#132244'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,190,255,.35)'; ctx.stroke();
    ctx.fillStyle = sea; for (const r of Object.values(WATER)) { ctx.beginPath(); poly(r); ctx.fill(); }
    // India
    ctx.beginPath(); for (const r of INDIA_RINGS) poly(r);
    ctx.fillStyle = 'rgba(34,211,238,.22)'; ctx.fill(); ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); poly(SRI_LANKA); ctx.strokeStyle = 'rgba(150,190,255,.5)'; ctx.lineWidth = 1; ctx.stroke();
    // markers (hidden when a data overlay is shown, except districts as faint dots)
    for (const it of items) {
      if (overlay.length && it.type !== 'district') continue;
      if (it.lon < view.lon0 || it.lon > view.lon1 || it.lat < view.lat0 || it.lat > view.lat1) continue;
      const [x, y] = toXY(it.lon, it.lat);
      ctx.beginPath(); ctx.arc(x, y, it.type === 'district' ? 2 : 3.6, 0, 6.283);
      ctx.fillStyle = it.type === 'district' ? '#7fd0ff' : '#ffd54a'; ctx.fill();
    }
    for (const o of overlay) {
      const [x, y] = toXY(o.lon, o.lat);
      ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.283); ctx.fillStyle = o.color; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = o.textColor || '#fff'; ctx.font = '600 9px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.text, x, y + 0.5);
    }
    if (picked && Number.isFinite(picked.lat)) {
      const [x, y] = toXY(picked.lon, picked.lat);
      ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.283); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 4, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill();
    }
  }
  function render() { layout(); draw(); }

  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const [lon, lat] = fromXY(((e.clientX - r.left) / r.width) * size.w, ((e.clientY - r.top) / r.height) * size.h);
    const { item, distanceKm } = nearestItem(items, lat, lon);
    onPick?.({ lat, lon, item: item && distanceKm <= 220 ? item : null, distanceKm });
  });
  const ro = new ResizeObserver(render); ro.observe(wrap); render();

  return {
    kind: '2d', canvas,
    setPicked(p) { picked = p; draw(); },
    setOverlay(list) { overlay = list; canvas.setAttribute('aria-label', list.length ? `Map of India with current weather values for ${list.length} states and union territories. ${list.map((o) => o.label).join('; ')}` : BASE_LABEL); draw(); },
    setLocations(list) { items = list.filter((l) => Number.isFinite(l.lat)); draw(); },
    focus() {}, setAutoRotate() {}, redraw: draw,
    destroy() { ro.disconnect(); wrap.remove(); },
    // exposed for tests
    _project: (lon, lat) => toXY(lon, lat), _clamp: clamp,
  };
}
