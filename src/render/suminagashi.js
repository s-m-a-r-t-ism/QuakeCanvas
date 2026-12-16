// Suminagashi: each quake is an ink drop on water, dropped in time order.
// Ported from reference/sketches.html. All geometry is computed in a fixed
// logical space (LOGICAL_W wide) so every output size shows the same image.

import { hashString, mulberry32 } from './random.js';

export const LOGICAL_W = 680;
const BG = '#eee6d4';
const INK = '#18181d';
const INDIGO = '#27385f';
const OCHRE = '#b98b3d';
const VERMILION = '#b8432c';
const MAX_VERTS = 3000; // per polygon, in coordinate pairs * 2
const REFINE_DIST2 = 9; // insert midpoints on edges longer than 3 logical px
const MAX_DROP_R = 40; // cap so a M8+ cannot swallow the canvas

function colourFor(q, big) {
  if (q === big) return VERMILION;
  if (q.d < 70) return INK;
  if (q.d < 300) return INDIGO;
  return OCHRE;
}

// The day's polygons in logical units (LOGICAL_W wide, H high), in drawing
// order. Each polygon carries `quake`, the index of its quake in day.quakes,
// so the hit map (hitmap.js) can use exactly the shapes that are painted.
export function suminagashiPolys(day, H) {
  const W = LOGICAL_W;
  const polys = [];
  function drop(cx, cy, rad, col, quake) {
    const r2 = rad * rad;
    for (const p of polys) {
      const a = p.pts;
      // Jaffer's area-preserving ink-drop displacement.
      for (let i = 0; i < a.length; i += 2) {
        const dx = a[i] - cx;
        const dy = a[i + 1] - cy;
        const f = Math.sqrt(1 + r2 / (dx * dx + dy * dy + 1e-6));
        a[i] = cx + dx * f;
        a[i + 1] = cy + dy * f;
      }
      if (a.length < MAX_VERTS) {
        const o = [];
        const n = a.length;
        for (let i = 0; i < n; i += 2) {
          const x = a[i], y = a[i + 1], x2 = a[(i + 2) % n], y2 = a[(i + 3) % n];
          o.push(x, y);
          if ((x2 - x) ** 2 + (y2 - y) ** 2 > REFINE_DIST2) o.push((x + x2) / 2, (y + y2) / 2);
        }
        p.pts = o;
      }
    }
    const n = Math.max(36, Math.round(rad * 3));
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      pts.push(cx + Math.cos(t) * rad, cy + Math.sin(t) * rad);
    }
    polys.push({ pts, col, quake });
  }

  day.quakes.forEach((q, i) => {
    const th = (q.t / 24) * Math.PI * 2 - Math.PI / 2;
    const R = 25 + Math.sqrt(Math.min(q.d, 680) / 680) * H * 0.5 + q.j * 25;
    const cx = W / 2 + Math.cos(th) * R * 1.35;
    const cy = H / 2 + Math.sin(th) * R * 0.8;
    const rad = Math.min(MAX_DROP_R, 3.5 * Math.pow(1.6, q.M - 2.5));
    drop(cx, cy, rad, colourFor(q, day.big), i); // ink
    drop(cx, cy, rad * 0.6, BG, i); // clear water, turns the drop into a ring
  });
  return polys;
}

// ctx: CanvasRenderingContext2D (browser or Node), width/height in device pixels.
export function renderSuminagashi(ctx, width, height, day) {
  const W = LOGICAL_W;
  const H = (W * height) / width;
  const scale = width / W;
  const rng = mulberry32(hashString(day.date + ':suminagashi'));

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  const polys = suminagashiPolys(day, H);

  for (const p of polys) {
    const a = p.pts;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    for (let i = 2; i < a.length; i += 2) ctx.lineTo(a[i], a[i + 1]);
    ctx.closePath();
    ctx.fillStyle = p.col;
    ctx.fill();
  }

  // Paper grain.
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = `rgba(60,40,20,${rng() * 0.07})`;
    ctx.fillRect(rng() * W, rng() * H, 1, 1);
  }
  ctx.restore();
}
