/**
 * Animated background used on every page: a planet's limb seen from orbit with a thin blue atmosphere, warm cloud decks
 * drifting past, glowing city lights on the night side and a moving glint, a small distant world, a faint Milky Way,
 * and over it all a star-chart of orbit rings and a gold sun whose small worlds travel their orbits.
 * Pure Canvas 2D (no WebGL needed). Static art is painted once per resize; only light things move each frame.
 *
 * Quality modes: 'full', 'low' (30 fps, no distant parallax) and 'static' (one frame, for prefers-reduced-motion).
 * It starts in 'low' on weak devices, drops to 'low' by itself if frames get slow, pauses when the tab is hidden,
 * and publishes the smoothed pointer as CSS variables --mx / --my (-1..1) for parallax elsewhere.
 */
import { initialMode, makeWatchdog, normalizePointer } from './skyMath.js';
import { rng, bandNoise, planetGeometry, chartLayout, ellipsePoint, orbitAngle, deckColour, glint } from './skyArt.js';

const TAU = Math.PI * 2;
const GOLD = '255,190,95', BLUE = '120,190,255', PALE = '225,235,255';
const HUE = { gold: GOLD, blue: BLUE, pale: PALE };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

export function startSky(host, { saved = null, onModeChange = () => {} } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'sky__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) { canvas.remove(); return { destroy() {}, setMode() {}, setEnabled() {}, mode: () => 'none' }; }

  const rmQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const conn = navigator.connection;
  let mode = initialMode({
    saved, reducedMotion: !!rmQuery?.matches, saveData: !!conn?.saveData,
    cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory,
  });
  let enabled = true, destroyed = false, raf = 0, last = 0, t = 0, skip = false;
  let W = 0, H = 0, dpr = 1;
  const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  const watchdog = makeWatchdog();
  const low = () => mode !== 'full';

  // painted once per resize
  let back = null, deck = null, top = null, geo = null, lights = [], chart = null;

  /** Space: deep blue-black, a soft Milky Way band with dust, a small distant world. */
  function paintBack() {
    const c = mk(W * 1.04, H * 1.04), g = c.getContext('2d'), r = rng(11), w = c.width, h = c.height;
    const bg = g.createLinearGradient(0, 0, w * 0.4, h);
    bg.addColorStop(0, '#02050d'); bg.addColorStop(0.55, '#030811'); bg.addColorStop(1, '#010206');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // a nebular wash behind the planet's glint and one at the top right
    const wash = (x, y, rad, col, a) => { const q = g.createRadialGradient(x, y, 0, x, y, rad); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
    wash(w * 0.78, h * 0.12, w * 0.4, '40,70,140', 0.2); wash(w * 0.2, h * 0.3, w * 0.34, '30,50,100', 0.14); wash(w * 0.12, h * 0.42, w * 0.2, '120,70,30', 0.07);
    // Milky Way: a tilted band of faint grains
    g.save(); g.translate(w * 0.62, h * 0.3); g.rotate(-0.62);
    const bandLen = Math.hypot(w, h) * 0.62, bandW = Math.min(w, h) * 0.14;
    const core = g.createLinearGradient(0, -bandW, 0, bandW); core.addColorStop(0, 'rgba(110,140,200,0)'); core.addColorStop(0.5, 'rgba(150,170,215,0.11)'); core.addColorStop(1, 'rgba(110,140,200,0)');
    g.fillStyle = core; g.fillRect(-bandLen, -bandW, bandLen * 2, bandW * 2);
    const n = low() ? 2600 : 6200;
    for (let i = 0; i < n; i++) {
      const u = (r() + r() + r() - 1.5) * bandLen * 0.7, v = (r() + r() + r() - 1.5) * bandW * 0.8, a = 0.05 + r() * 0.5 * (1 - Math.min(1, Math.abs(v) / bandW));
      g.fillStyle = r() < 0.12 ? `rgba(255,214,170,${a})` : `rgba(215,228,255,${a})`;
      const s = r() < 0.04 ? 1.4 : 0.8; g.fillRect(u, v, s, s);
    }
    // dark dust lanes inside the band
    for (let i = 0; i < 26; i++) { const u = (r() - 0.5) * bandLen, v = (r() - 0.5) * bandW * 0.7, rad = 14 + r() * 40; const q = g.createRadialGradient(u, v, 0, u, v, rad); q.addColorStop(0, 'rgba(2,5,12,0.5)'); q.addColorStop(1, 'rgba(2,5,12,0)'); g.fillStyle = q; g.fillRect(u - rad, v - rad, rad * 2, rad * 2); }
    g.restore();
    // very faint, still pin-points so the dark never looks flat (they do not move or twinkle)
    for (let i = 0; i < (low() ? 140 : 320); i++) { g.fillStyle = `rgba(235,242,255,${0.1 + r() * 0.35})`; g.fillRect(r() * w, r() * h * 0.72, 1, 1); }
    // the distant world, lit from the planet's side
    const mr = Math.max(34, Math.min(W, H) * 0.085), mx = w * 0.84, my = h * 0.2;
    const halo = g.createRadialGradient(mx, my, mr * 0.9, mx, my, mr * 1.8); halo.addColorStop(0, 'rgba(120,170,255,0.16)'); halo.addColorStop(1, 'rgba(120,170,255,0)'); g.fillStyle = halo; g.fillRect(mx - mr * 2, my - mr * 2, mr * 4, mr * 4);
    const mm = mk(mr * 2 + 2, mr * 2 + 2), mg = mm.getContext('2d'), id = mg.createImageData(mm.width, mm.height), mn = bandNoise(128, 128, 9);
    for (let y = 0; y < mm.height; y++) for (let x = 0; x < mm.width; x++) {
      const nx = (x - mr - 1) / mr, ny = (y - mr - 1) / mr, d2 = nx * nx + ny * ny, i = (y * mm.width + x) * 4;
      if (d2 > 1) continue;
      const nz = Math.sqrt(1 - d2), lx = -0.5, ly = 0.5, lz = 0.7, dif = Math.max(0, nx * lx + ny * ly + nz * lz);
      // sample the cloud noise on the sphere (wraps with longitude), so swirls bend around the globe instead of banding
      const lon = Math.asin(Math.max(-1, Math.min(1, nx / Math.max(0.2, Math.sqrt(1 - ny * ny))))), u = Math.floor(((lon / Math.PI + 0.5) * 127 + ny * 18 + 128) % 128), v = Math.floor((ny * 0.5 + 0.5) * 127);
      const cl = mn[v * 128 + u], swirl = Math.max(0, Math.min(1, (cl - 0.44) * 3.2));
      const k = 0.1 + 1.0 * dif, rim = Math.pow(1 - nz, 3) * 0.8;
      id.data[i] = Math.min(255, (40 + 205 * swirl) * k + rim * 80); id.data[i + 1] = Math.min(255, (58 + 205 * swirl) * k + rim * 150); id.data[i + 2] = Math.min(255, (92 + 195 * swirl) * k + rim * 255);
      id.data[i + 3] = 255 * Math.min(1, (1 - Math.sqrt(d2)) * mr * 0.6);
    }
    mg.putImageData(id, 0, 0); g.drawImage(mm, mx - mr - 1, my - mr - 1);
    return c;
  }

  /** A tiling tile of warm cloud bands, drawn sliding sideways inside the planet. */
  function paintDeck() {
    const w = 1024, h = 360, c = mk(w, h), g = c.getContext('2d'), id = g.createImageData(w, h), n = bandNoise(w, h, 21);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, band = 0.5 + 0.5 * Math.sin(y * 0.085 + n[i] * 7), v = Math.max(0, Math.min(1, (n[i] * 0.8 + band * 0.4 - 0.22) * 2.1));
      const [r, gg, b] = deckColour(v, y / h);
      id.data[i * 4] = r; id.data[i * 4 + 1] = gg; id.data[i * 4 + 2] = b; id.data[i * 4 + 3] = 255 * Math.min(1, v * 1.7);
    }
    g.putImageData(id, 0, 0);
    return c;
  }

  /** Shading over the planet (the night side deepens away from the limb), the atmosphere and the outer glow. */
  function paintTop() {
    const c = mk(W, H), g = c.getContext('2d'), { cx, cy, R, top: yTop } = geo;
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
    const sh = g.createLinearGradient(0, yTop, 0, H);
    sh.addColorStop(0, 'rgba(2,4,9,0)'); sh.addColorStop(0.3, 'rgba(2,4,9,0.34)'); sh.addColorStop(0.7, 'rgba(1,2,6,0.82)'); sh.addColorStop(1, 'rgba(1,2,5,0.94)');
    g.fillStyle = sh; g.fillRect(0, yTop - 4, W, H);
    // inner limb glow: pale blue-white at the edge fading inward
    const inner = g.createRadialGradient(cx, cy, R * 0.955, cx, cy, R);
    inner.addColorStop(0, 'rgba(70,130,220,0)'); inner.addColorStop(0.6, 'rgba(90,160,255,0.22)'); inner.addColorStop(1, 'rgba(200,230,255,0.75)');
    g.fillStyle = inner; g.fillRect(0, yTop - 4, W, H);
    g.restore();
    // outer atmosphere: layered halos just beyond the edge (white -> blue -> violet -> nothing), like the thin band seen from orbit
    const halo = g.createRadialGradient(cx, cy, R * 0.998, cx, cy, R * 1.075);
    halo.addColorStop(0, 'rgba(235,245,255,0.95)'); halo.addColorStop(0.06, 'rgba(150,205,255,0.7)'); halo.addColorStop(0.2, 'rgba(70,130,235,0.34)'); halo.addColorStop(0.5, 'rgba(60,70,190,0.12)'); halo.addColorStop(1, 'rgba(40,40,140,0)');
    g.save(); g.globalCompositeOperation = 'screen'; g.beginPath(); g.rect(0, 0, W, H); g.arc(cx, cy, R * 0.998, 0, TAU, true); g.clip('evenodd');
    g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 1.075, 0, TAU); g.fill(); g.restore();
    // a thin warm line right on the rim, the last of the sunlight
    g.save(); g.globalCompositeOperation = 'screen'; g.strokeStyle = 'rgba(255,214,160,0.35)'; g.lineWidth = 1.4; g.beginPath(); g.arc(cx, cy, R * 0.9995, 0, TAU); g.stroke(); g.restore();
    return c;
  }

  function paintLights() {
    const r = rng(33), { cx, cy, R, top: yTop } = geo, list = [], n = low() ? 220 : 520;
    for (let i = 0; i < n; i++) {
      const x = r() * W, depth = Math.pow(r(), 0.7), y = yTop + 18 + depth * (H - yTop - 18);
      if ((x - cx) ** 2 + (y - cy) ** 2 > R * R * 0.995) continue;
      list.push({ x, y, a: 0.15 + r() * 0.6, s: r() < 0.08 ? 2 : 1, ph: r() * TAU, f: 0.4 + r() * 1.6, warm: r() < 0.8 });
    }
    // long streaks like arterial roads / towers, converging toward the limb
    for (let i = 0; i < (low() ? 14 : 34); i++) { const x = r() * W, y = yTop + 30 + r() * (H - yTop - 60); list.push({ x, y, a: 0.2 + r() * 0.35, s: 1, ph: r() * TAU, f: 0.2 + r(), warm: r() < 0.7, len: 10 + r() * 50 }); }
    return list;
  }

  function rebuild() {
    geo = planetGeometry(W, H);
    back = paintBack(); deck = paintDeck(); top = paintTop(); lights = paintLights();
    chart = chartLayout(7);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, low() ? 1 : 1.5);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    rebuild();
    if (mode === 'static' || !raf) draw(0);
  }

  function drawChart(px, py, tt) {
    const S = Math.min(W, H), C = chart;
    const X = (f) => f * W + px, Y = (f) => f * H + py;
    ctx.save(); ctx.lineCap = 'round';
    // crosshair guides and frame ticks
    ctx.strokeStyle = `rgba(${GOLD},0.13)`; ctx.lineWidth = 1;
    ctx.beginPath(); for (const gx of C.guides.vx) { ctx.moveTo(X(gx), 0); ctx.lineTo(X(gx), H * 0.8); } for (const gy of C.guides.hy) { ctx.moveTo(0, Y(gy)); ctx.lineTo(W, Y(gy)); } ctx.stroke();
    ctx.strokeStyle = `rgba(${PALE},0.16)`; ctx.beginPath();
    for (const k of C.ticks) { const x = k.at * W; ctx.moveTo(x, 10); ctx.lineTo(x, k.long ? 20 : 15); }
    ctx.moveTo(0, 10); ctx.lineTo(W, 10); ctx.stroke();
    // radiating lines from the central star
    const cx = X(C.centre.x), cy = Y(C.centre.y), spin = tt * 0.004;
    ctx.beginPath(); ctx.strokeStyle = `rgba(${GOLD},0.12)`;
    for (const r of C.rays) { const a = r.a + spin, l = r.len * S; ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14); ctx.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.6); }
    ctx.stroke();
    // orbit rings
    for (const o of C.orbits) { ctx.beginPath(); ctx.ellipse(cx, cy, o.rx * S * 1.6, o.ry * S * 1.6, o.tilt, 0, TAU); ctx.strokeStyle = `rgba(${GOLD},${Math.max(0.05, o.alpha)})`; ctx.stroke(); }
    // central star
    const pulse = 0.85 + 0.15 * Math.sin(tt * 1.3), gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, 34 * pulse);
    gr.addColorStop(0, 'rgba(255,236,190,0.95)'); gr.addColorStop(0.25, `rgba(${GOLD},0.55)`); gr.addColorStop(1, `rgba(${GOLD},0)`);
    ctx.fillStyle = gr; ctx.fillRect(cx - 40, cy - 40, 80, 80);
    // small worlds travelling their orbits
    for (const b of C.bodies) {
      const o = C.orbits[b.orbit], [x, y] = ellipsePoint(cx, cy, o.rx * S * 1.6, o.ry * S * 1.6, o.tilt, orbitAngle(b, tt));
      const col = HUE[b.hue], rad = b.size;
      const halo = ctx.createRadialGradient(x, y, 0, x, y, rad * 4); halo.addColorStop(0, `rgba(${col},0.5)`); halo.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = halo; ctx.fillRect(x - rad * 4, y - rad * 4, rad * 8, rad * 8);
      ctx.fillStyle = `rgba(${col},0.95)`; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill();
      if (b.ring) { ctx.strokeStyle = `rgba(${col},0.55)`; ctx.beginPath(); ctx.ellipse(x, y, rad * 2.3, rad * 0.8, -0.4, 0, TAU); ctx.stroke(); }
    }
    // the large gold sun with concentric rings (left)
    const sx = X(C.sun.x), sy = Y(C.sun.y), sr = C.sun.r * S;
    const sg = ctx.createRadialGradient(sx, sy, sr * 0.1, sx, sy, sr * 2.2);
    sg.addColorStop(0, 'rgba(255,230,160,0.9)'); sg.addColorStop(0.45, 'rgba(255,170,70,0.55)'); sg.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, sr * 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(255,196,110,${0.62 + 0.06 * Math.sin(tt * 0.9)})`; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
    ctx.lineWidth = 1;
    C.sun.rings.forEach((k, i) => { ctx.beginPath(); ctx.arc(sx, sy, sr * k + 2 * Math.sin(tt * 0.5 + i), 0, TAU); ctx.strokeStyle = `rgba(${GOLD},${0.2 - i * 0.027})`; ctx.stroke(); });
    // annotation blocks: short dashes that suggest labels (decorative, no text)
    ctx.strokeStyle = `rgba(${PALE},0.1)`;
    ctx.beginPath(); for (const b of C.blocks) { const x = X(b.x), y = Y(b.y), w = b.w * W; for (let i = 0; i < b.rows; i++) { ctx.moveTo(x, y + i * 5); ctx.lineTo(x + w * (0.45 + 0.55 * ((i * 7 + b.rows) % 5) / 5), y + i * 5); } ctx.rect(x - 4, y - 5, w + 8, b.rows * 5 + 6); }
    ctx.stroke();
    ctx.restore();
  }

  function draw(dt) {
    t += dt;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.2);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.2);
    const far = low() ? 0 : 1, { cx, cy, R, glint: gl } = geo;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    // space
    ctx.drawImage(back, -W * 0.02 - pointer.x * 7 * far, -H * 0.02 - pointer.y * 5 * far, back.width, back.height);

    // the planet: cloud decks slide sideways inside the disc
    ctx.save(); ctx.translate(-pointer.x * 12 * far, -pointer.y * 6 * far);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = '#05070c'; ctx.fill(); ctx.clip();
    const sw = deck.width * 1.2, scroll = (t * 7) % sw, dh = deck.height * 1.2, y0 = geo.top - 6;
    ctx.globalAlpha = 0.95;
    for (let k = -1; k < Math.ceil((W + 40) / sw) + 1; k++) ctx.drawImage(deck, k * sw - scroll, y0, sw, dh);
    // a second, finer layer moving faster for depth
    ctx.globalAlpha = 0.5; ctx.globalCompositeOperation = 'screen';
    const sc2 = (t * 13) % deck.width, w2 = deck.width * 0.8;
    for (let k = -1; k < Math.ceil((W + 40) / w2) + 1; k++) ctx.drawImage(deck, k * w2 - sc2 * 0.8, y0 + 22, w2, deck.height * 0.8);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    // city lights on the dark side
    ctx.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      const tw = 0.6 + 0.4 * Math.sin(t * L.f + L.ph);
      ctx.fillStyle = L.warm ? `rgba(255,200,130,${L.a * tw})` : `rgba(160,210,255,${L.a * tw})`;
      if (L.len) ctx.fillRect(L.x, L.y, L.len, 1); else ctx.fillRect(L.x, L.y, L.s, L.s);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    ctx.save(); ctx.translate(-pointer.x * 12 * far, -pointer.y * 6 * far);
    ctx.drawImage(top, 0, 0, W, H);     // shading, limb glow and atmosphere
    // the glint: a bright flare that breathes on the limb
    const g = glint(t), fr = Math.min(W, H) * 0.5, fg = ctx.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, fr);
    fg.addColorStop(0, `rgba(255,250,235,${0.7 * g})`); fg.addColorStop(0.08, `rgba(190,225,255,${0.34 * g})`); fg.addColorStop(0.35, `rgba(80,140,255,${0.1 * g})`); fg.addColorStop(1, 'rgba(60,100,255,0)');
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = fg; ctx.fillRect(gl.x - fr, gl.y - fr, fr * 2, fr * 2);
    ctx.strokeStyle = `rgba(230,245,255,${0.35 * g})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(gl.x - fr * 0.7, gl.y); ctx.lineTo(gl.x + fr * 0.7, gl.y); ctx.stroke();
    ctx.restore();

    // the star chart on top, gently parallaxed
    drawChart(-pointer.x * 16 * far, -pointer.y * 9 * far, t);

    // a veil so text always reads: darker at the top and where the cards sit
    const v = ctx.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, 'rgba(0,0,0,0.38)'); v.addColorStop(0.5, 'rgba(0,0,0,0.3)'); v.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  function publishPointer() {
    const r = document.documentElement.style;
    r.setProperty('--mx', pointer.x.toFixed(3));
    r.setProperty('--my', pointer.y.toFixed(3));
  }

  function frame(now) {
    raf = 0;
    if (destroyed || !enabled || document.hidden || mode === 'static') return;
    raf = requestAnimationFrame(frame);
    if (low()) { skip = !skip; if (skip) return; } // 30 fps in low-power mode
    const ms = last ? now - last : 16.7;
    last = now;
    draw(Math.min(ms, 50) / 1000);
    publishPointer();
    if (mode === 'full' && watchdog(ms)) setMode('low', false);
  }

  function run() {
    if (raf || destroyed || !enabled || document.hidden) return;
    if (mode === 'static') { draw(0); return; }
    last = 0; raf = requestAnimationFrame(frame);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  function setMode(next, remember = true) {
    if (next === mode) return;
    mode = next; stop(); resize(); run();
    onModeChange(mode, remember);
  }

  const onMove = (e) => { [pointer.tx, pointer.ty] = normalizePointer(e.clientX, e.clientY, window.innerWidth, window.innerHeight); };
  const onTilt = (e) => {
    if (e.gamma == null) return;
    pointer.tx = Math.max(-1, Math.min(1, e.gamma / 30)); pointer.ty = Math.max(-1, Math.min(1, (e.beta - 40) / 30));
  };
  const onVis = () => (document.hidden ? stop() : run());
  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(resize, 150); };
  const onRm = () => setMode(rmQuery.matches ? 'static' : (saved === '1' ? 'low' : 'full'), false);

  window.addEventListener('pointermove', onMove, { passive: true });
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    window.addEventListener('deviceorientation', onTilt, { passive: true });
  }
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  rmQuery?.addEventListener?.('change', onRm);
  resize();
  run();

  return {
    mode: () => mode,
    setMode: (m) => setMode(m, true),
    /** Pause everything (used in the light theme, where the sky is hidden). */
    setEnabled(on) { enabled = on; canvas.style.display = on ? '' : 'none'; on ? run() : stop(); },
    destroy() {
      destroyed = true; stop();
      window.removeEventListener('pointermove', onMove); window.removeEventListener('deviceorientation', onTilt);
      window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis);
      rmQuery?.removeEventListener?.('change', onRm); canvas.remove();
    },
  };
}
