import { WORLD_LAND, INDIA_RINGS, SRI_LANKA, WATER, CITIES } from '../data/landData.js';
import { mulberry32 } from '../utils/geo.js';

/**
 * Procedural equirectangular Earth (no network, no external assets).
 * Illustrative only: not a survey-grade or official boundary map.
 * Drop a real texture at /textures/earth-day.jpg and /textures/earth-night.jpg to replace it (see globe.js).
 */
const xy = (lon, lat, w, h) => [((lon + 180) / 360) * w, ((90 - lat) / 180) * h];

function path(ctx, ring, w, h) {
  ring.forEach(([lon, lat], i) => {
    const [x, y] = xy(lon, lat, w, h);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
}

function landPath(ctx, w, h) {
  ctx.beginPath();
  for (const ring of Object.values(WORLD_LAND)) path(ctx, ring, w, h);
}

export function paintDay(canvas) {
  const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
  const sea = ctx.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, '#0b2a5c'); sea.addColorStop(0.5, '#0a3f86'); sea.addColorStop(1, '#0b2a5c');
  ctx.fillStyle = sea; ctx.fillRect(0, 0, w, h);

  // land
  ctx.save();
  landPath(ctx, w, h);
  const land = ctx.createLinearGradient(0, 0, 0, h);
  land.addColorStop(0, '#d9e6ef'); land.addColorStop(0.2, '#5d8a5a'); land.addColorStop(0.5, '#7d9a55'); land.addColorStop(0.8, '#4f7d56'); land.addColorStop(1, '#eef4f8');
  ctx.fillStyle = land; ctx.fill();
  ctx.clip();
  const rnd = mulberry32(42);
  for (let i = 0; i < 14000; i++) {
    const x = rnd() * w, y = rnd() * h;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(20,50,30,.10)' : 'rgba(230,220,170,.09)';
    ctx.fillRect(x, y, 2 + rnd() * 5, 1 + rnd() * 3);
  }
  ctx.restore();
  landPath(ctx, w, h);
  ctx.strokeStyle = 'rgba(180,225,255,.55)'; ctx.lineWidth = 1.2; ctx.stroke();

  // inland water
  ctx.fillStyle = '#0a3f86';
  for (const ring of Object.values(WATER)) { ctx.beginPath(); path(ctx, ring, w, h); ctx.fill(); }

  // India highlight
  ctx.beginPath();
  for (const ring of INDIA_RINGS) path(ctx, ring, w, h);
  ctx.fillStyle = 'rgba(34,211,238,.28)'; ctx.fill();
  ctx.strokeStyle = 'rgba(120,235,255,.95)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); path(ctx, SRI_LANKA, w, h); ctx.strokeStyle = 'rgba(180,225,255,.7)'; ctx.lineWidth = 1; ctx.stroke();
  return canvas;
}

export function paintNight(canvas) {
  const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
  ctx.fillStyle = '#02050f'; ctx.fillRect(0, 0, w, h);
  landPath(ctx, w, h);
  ctx.fillStyle = 'rgba(20,32,60,.9)'; ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  const rnd = mulberry32(7);
  for (const [, lat, lon, weight] of CITIES) {
    const [x, y] = xy(lon, lat, w, h);
    const r = 5 + weight * 5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, 'rgba(255,225,150,.95)'); g.addColorStop(0.3, 'rgba(255,190,90,.45)'); g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 6 + weight * 6; i++) { // satellite towns
      const a = rnd() * 6.28, d = rnd() * r * 5;
      ctx.fillStyle = 'rgba(255,215,140,.6)'; ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.6, 1.6);
    }
  }
  return canvas;
}

/** Land/sea mask (white land on black), softly blurred so the shader can add fractal coastline detail. */
export function paintMask(canvas, blur = 2) {
  const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  if ('filter' in ctx) ctx.filter = `blur(${blur}px)`;
  ctx.fillStyle = '#fff';
  landPath(ctx, w, h); ctx.fill();
  for (const ring of [...INDIA_RINGS, SRI_LANKA]) { ctx.beginPath(); path(ctx, ring, w, h); ctx.fill(); }
  ctx.fillStyle = '#000';
  for (const ring of Object.values(WATER)) { ctx.beginPath(); path(ctx, ring, w, h); ctx.fill(); }
  if ('filter' in ctx) ctx.filter = 'none';
  return canvas;
}
