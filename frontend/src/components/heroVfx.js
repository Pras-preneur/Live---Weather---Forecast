/** Light effects over the home hero: a warm sun flare with a lens streak, drifting dust and the odd meteor. */
export function startHeroVfx(host) {
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;mix-blend-mode:screen';
  host.append(cv);
  const g = cv.getContext('2d');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const dust = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(0.3, 1), s: rnd(0.4, 1.8) }));
  let W = 0, H = 0, raf = 0, last = 0, t = 0, mx = 0, my = 0, meteor = null, wait = 2.5, visible = true;
  const off = () => ['static', 'low'].includes(document.documentElement.dataset.fx) || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const glow = (x, y, r, stops) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; t += dt;
    if (cv.clientWidth !== W || cv.clientHeight !== H) { W = cv.width = cv.clientWidth; H = cv.height = cv.clientHeight; }
    g.clearRect(0, 0, W, H);
    if (off() || !W) return;
    g.globalCompositeOperation = 'lighter';
    const sx = W * 0.9 - mx * 26, sy = H * 0.12 - my * 18, pulse = 1 + Math.sin(t * 0.8) * 0.05;
    glow(sx, sy, W * 0.3 * pulse, [[0, 'rgba(255,244,220,.75)'], [0.05, 'rgba(255,200,120,.34)'], [0.35, 'rgba(255,130,60,.08)'], [1, 'rgba(255,110,40,0)']]);
    g.save(); g.translate(sx, sy); g.scale(1, 0.018); glow(0, 0, W * 0.6, [[0, 'rgba(190,215,255,.75)'], [1, 'rgba(80,130,255,0)']]); g.restore();
    for (const [k, r, a] of [[0.45, 26, 0.09], [0.8, 58, 0.05], [1.3, 16, 0.12], [1.65, 90, 0.035]]) {   // lens ghosts on the line through the centre
      glow(sx + (W / 2 - sx) * k, sy + (H / 2 - sy) * k, r, [[0, `rgba(120,180,255,${a * 0.4})`], [0.8, `rgba(120,180,255,${a})`], [1, 'rgba(120,180,255,0)']]);
    }
    for (const d of dust) {
      d.x = (d.x + dt * 0.006 * d.z) % 1; d.y = (d.y - dt * 0.004 * d.z + 1) % 1;
      g.fillStyle = `rgba(210,228,255,${0.18 + 0.3 * d.z * Math.abs(Math.sin(t * 0.7 + d.x * 40))})`;
      g.beginPath(); g.arc(d.x * W - mx * 30 * d.z, d.y * H - my * 20 * d.z, d.s * d.z, 0, 6.2832); g.fill();
    }
    wait -= dt;
    if (!meteor && wait <= 0) { meteor = { x: rnd(0.25, 0.85) * W, y: rnd(0.02, 0.3) * H, vx: -rnd(500, 850), vy: rnd(200, 360), life: 0 }; wait = rnd(4, 9); }
    if (meteor) {
      meteor.life += dt; meteor.x += meteor.vx * dt; meteor.y += meteor.vy * dt;
      const a = Math.sin(Math.min(1, meteor.life / 0.9) * Math.PI), tx = meteor.x - meteor.vx * 0.16, ty = meteor.y - meteor.vy * 0.16;
      const tail = g.createLinearGradient(meteor.x, meteor.y, tx, ty); tail.addColorStop(0, `rgba(255,255,255,${a})`); tail.addColorStop(1, 'rgba(120,170,255,0)');
      g.strokeStyle = tail; g.lineWidth = 1.6; g.beginPath(); g.moveTo(meteor.x, meteor.y); g.lineTo(tx, ty); g.stroke();
      if (meteor.life > 0.9) meteor = null;
    }
  }
  const run = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };
  const move = (e) => { mx = (e.clientX / innerWidth - 0.5) * 2; my = (e.clientY / innerHeight - 0.5) * 2; };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) run(); else stop(); }) : null;
  io?.observe(host); addEventListener('pointermove', move, { passive: true }); run();
  return { destroy() { stop(); io?.disconnect(); removeEventListener('pointermove', move); cv.remove(); } };
}
