// Hit maps: for each pixel of an artwork, which quake is visible there.
// Used by the pages for hover / tap details and the highlight.
//
// hitGrid() returns a Uint16Array (width × height, row by row) holding
// 1 + the quake's index in day.quakes (as ordered by prepareDay), or 0 for
// no quake. It uses exactly the same geometry as the renderers, so the map
// always lines up with the published image.

import { LOGICAL_W, suminagashiPolys } from './suminagashi.js';
import { helicorderLayout, packet } from './helicorder.js';

// Suminagashi: fill every polygon in drawing order (later on top), the ink
// and the clear-water circle of a quake both under that quake's id, so the
// ring and its hole belong to it. Even-odd scanline fill at pixel centres.
function suminagashiHits(day, width, height) {
  const H = (LOGICAL_W * height) / width;
  const s = width / LOGICAL_W;
  const grid = new Uint16Array(width * height);

  for (const p of suminagashiPolys(day, H)) {
    const a = p.pts;
    const n = a.length;
    let ymin = Infinity, ymax = -Infinity;
    for (let i = 1; i < n; i += 2) {
      if (a[i] < ymin) ymin = a[i];
      if (a[i] > ymax) ymax = a[i];
    }
    const r0 = Math.max(0, Math.ceil(ymin * s - 0.5));
    const r1 = Math.min(height - 1, Math.ceil(ymax * s - 0.5) - 1);
    if (r1 < r0) continue;
    const rows = Array.from({ length: r1 - r0 + 1 }, () => []);

    for (let i = 0; i < n; i += 2) {
      const x1 = a[i] * s, y1 = a[i + 1] * s;
      const x2 = a[(i + 2) % n] * s, y2 = a[(i + 3) % n] * s;
      if (y1 === y2) continue;
      const lo = Math.min(y1, y2), hi = Math.max(y1, y2);
      // Rows whose centre line (r + 0.5) lies in [lo, hi).
      const ra = Math.max(r0, Math.ceil(lo - 0.5));
      const rb = Math.min(r1, Math.ceil(hi - 0.5) - 1);
      for (let r = ra; r <= rb; r++) {
        const yc = r + 0.5;
        rows[r - r0].push(x1 + ((yc - y1) * (x2 - x1)) / (y2 - y1));
      }
    }

    const id = p.quake + 1;
    for (let r = r0; r <= r1; r++) {
      const xs = rows[r - r0].sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil(xs[k] - 0.5));
        const c1 = Math.min(width - 1, Math.ceil(xs[k + 1] - 0.5) - 1);
        grid.fill(id, r * width + c0, c1 >= c0 ? r * width + c1 + 1 : r * width + c0);
      }
    }
  }
  return grid;
}

// Helicorder: along the day-long trace, each sample belongs to the quake whose
// packet is strongest there (if it rises clearly above the background noise).
// A pixel maps to the hour row whose baseline is nearest and to the sample
// under it, so a packet's strip includes where it carries on into the next row.
// A packet counts from its start to the last sample where its envelope is
// above this (logical px), so even the smallest quakes can be found. Inside
// that span the strongest packet wins; where a packet is quiet (between its
// two arrivals) it still holds the sample at this minimum strength.
const HELI_MIN_ENVELOPE = 0.12;

function helicorderHits(day, width, height) {
  const H = (LOGICAL_W * height) / width;
  const s = width / LOGICAL_W;
  const { rows, top, gap, x0, w, K } = helicorderLayout(H);
  const total = rows * K;
  const best = new Uint16Array(total);
  const bestEnv = new Float32Array(total);

  day.quakes.forEach((q, i) => {
    const { xs, amp, dec, lag, len } = packet(q, gap, K);
    const start = Math.ceil(xs);
    const end = Math.min(total, Math.ceil(xs + len));
    const envs = [];
    let last = -1;
    for (let k = start; k < end; k++) {
      const dx = k - xs;
      let env = amp * 0.5 * Math.exp(-dx / dec) * (1 - Math.exp(-dx / 1.5));
      if (dx > lag) {
        const d2 = dx - lag;
        env = Math.max(env, amp * Math.exp(-d2 / (dec * 1.4)) * (1 - Math.exp(-d2 / 2)));
      }
      envs.push(env);
      if (env > HELI_MIN_ENVELOPE) last = k;
    }
    // The first sample or two can be below the minimum while the packet rises.
    for (let k = start; k <= last; k++) {
      const env = Math.max(envs[k - start], HELI_MIN_ENVELOPE);
      if (env > bestEnv[k]) {
        bestEnv[k] = env;
        best[k] = i + 1;
      }
    }
  });

  const grid = new Uint16Array(width * height);
  for (let py = 0; py < height; py++) {
    const h = Math.round(((py + 0.5) / s - top) / gap);
    if (h < 0 || h >= rows) continue;
    for (let px = 0; px < width; px++) {
      const k = Math.round((((px + 0.5) / s - x0) / w) * (K - 1));
      if (k < 0 || k >= K) continue;
      grid[py * width + px] = best[h * K + k];
    }
  }
  return grid;
}

export function hitGrid(version, day, width, height) {
  if (version === 'suminagashi') return suminagashiHits(day, width, height);
  if (version === 'helicorder') return helicorderHits(day, width, height);
  throw new Error(`Unknown version: ${version}`);
}
