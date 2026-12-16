// Helicorder: 24 rows, one per UTC hour, like a seismograph drum recorder.
// Ported from reference/sketches.html, in the same logical space as Suminagashi.

import { hashString, mulberry32 } from './random.js';
import { LOGICAL_W } from './suminagashi.js';

const BG = '#131418';
const LINE = 'rgba(236,229,214,0.88)';
const HOT = '#e0603f';
const SAMPLES = 320; // samples per hour row

// Layout in logical units (LOGICAL_W wide, H high). Shared with hitmap.js.
export function helicorderLayout(H) {
  const rows = 24, top = 62, bot = 22;
  return { rows, top, gap: (H - top - bot) / rows, x0: 70, w: LOGICAL_W - 140, K: SAMPLES };
}

// One quake's wave packet on the day-long trace (in samples). Shared with hitmap.js.
export function packet(q, gap, K) {
  const dec = 5 + 4 * (q.M - 2.5);
  const lag = 6 + q.d / 35;
  return {
    xs: q.t * K, // start, in samples from 00:00
    amp: Math.min(gap * 5, 0.55 * Math.pow(Math.max(0, q.M - 1.8), 2.2)),
    dec,
    lag,
    len: lag + dec * 1.4 * 12, // beyond this the packet is below 1e-5 of its amplitude
  };
}

export function renderHelicorder(ctx, width, height, day) {
  const W = LOGICAL_W;
  const H = (W * height) / width;
  const scale = width / W;
  const rng = mulberry32(hashString(day.date + ':helicorder'));

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  const { rows, top, gap, x0, w, K } = helicorderLayout(H);

  // One continuous trace for the whole day, cut into 24 hour rows afterwards,
  // like the paper on a drum recorder: a wave packet that starts late in an
  // hour carries on at the start of the next row. Packets still ringing at
  // 24:00 run off the end of the day's sheet.
  const total = rows * K;
  const trace = new Float32Array(total);

  // Background noise, row by row (same sequence as the approved sketch).
  for (let h = 0; h < rows; h++) {
    let nz = 0;
    for (let k = 0; k < K; k++) {
      nz = nz * 0.85 + (rng() - 0.5) * 0.5;
      trace[h * K + k] = nz * 0.6;
    }
  }

  for (const q of day.quakes) {
    const { xs, amp, dec, lag, len } = packet(q, gap, K);
    const end = Math.min(total, Math.ceil(xs + len));
    for (let k = Math.ceil(xs); k < end; k++) {
      const dx = k - xs;
      let s = amp * 0.5 * Math.exp(-dx / dec) * (1 - Math.exp(-dx / 1.5)) * Math.sin(dx * 1.1 + q.phase * 6);
      if (dx > lag) {
        const d2 = dx - lag;
        s += amp * Math.exp(-d2 / (dec * 1.4)) * (1 - Math.exp(-d2 / 2)) * Math.sin(d2 * 0.7);
      }
      trace[k] += s;
    }
  }

  const bigHour = day.big ? Math.floor(day.big.t) : -1;

  for (let h = 0; h < rows; h++) {
    const yb = top + h * gap;
    const v = trace.subarray(h * K, (h + 1) * K);
    const hot = h === bigHour;
    // Occlude what lies below this line (ridgeline look).
    ctx.beginPath();
    ctx.moveTo(x0, yb);
    for (let k = 0; k < K; k++) ctx.lineTo(x0 + (k / (K - 1)) * w, yb - v[k]);
    ctx.lineTo(x0 + w, H);
    ctx.lineTo(x0, H);
    ctx.closePath();
    ctx.fillStyle = BG;
    ctx.fill();

    ctx.beginPath();
    for (let k = 0; k < K; k++) {
      const X = x0 + (k / (K - 1)) * w, Y = yb - v[k];
      if (k) ctx.lineTo(X, Y);
      else ctx.moveTo(X, Y);
    }
    ctx.strokeStyle = hot ? HOT : LINE;
    ctx.lineWidth = hot ? 1.3 : 1;
    ctx.stroke();
  }
  ctx.restore();
}
