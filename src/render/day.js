// Turns a compact day file into the values the renderers need.
// Day file shape: { date: "YYYY-MM-DD", quakes: [{ id, time, mag, depth, place, lat, lon }] }
// `time` is epoch milliseconds (UTC), `depth` in km.

import { hashUnit } from './random.js';

const HOUR_MS = 3600 * 1000;

export function prepareDay(dayFile) {
  const dayStart = Date.parse(dayFile.date + 'T00:00:00Z');
  const quakes = dayFile.quakes
    .map((q) => ({
      id: q.id,
      t: Math.min(23.9999, Math.max(0, (q.time - dayStart) / HOUR_MS)), // hours into the UTC day
      M: q.mag,
      d: Math.max(0, q.depth), // USGS can report small negative depths (above sea level)
      j: hashUnit(q.id + ':jitter'),
      phase: hashUnit(q.id + ':phase'),
      place: q.place,
    }))
    // Chronological, with the event id as a stable tie-breaker.
    .sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // Largest quake: highest magnitude, earliest wins a tie.
  let big = null;
  for (const q of quakes) if (!big || q.M > big.M) big = q;

  return { date: dayFile.date, quakes, big };
}
