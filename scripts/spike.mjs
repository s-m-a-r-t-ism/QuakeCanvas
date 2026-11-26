// Spike: fetch one UTC day from USGS (or read a saved day file), render both
// versions to PNG, render again and compare bytes to confirm determinism.
//
// Usage:
//   node scripts/spike.mjs 2026-11-25                 fetch from USGS
//   node scripts/spike.mjs 2026-11-25 path/day.geojson use a saved USGS GeoJSON response

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import { prepareDay } from '../src/render/day.js';
import { renderSuminagashi } from '../src/render/suminagashi.js';
import { renderHelicorder } from '../src/render/helicorder.js';

const PNG_W = 2400;
const PNG_H = 1500; // 16:10

const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
  console.error('Usage: node scripts/spike.mjs YYYY-MM-DD [saved.geojson]');
  process.exit(1);
}

function nextDay(d) {
  return new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
}

async function loadGeoJson() {
  if (process.argv[3]) return JSON.parse(await readFile(process.argv[3], 'utf8'));
  const url =
    'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson' +
    `&starttime=${date}&endtime=${nextDay(date)}` +
    '&minmagnitude=2.5&eventtype=earthquake&orderby=time-asc';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USGS ${res.status}`);
  return res.json();
}

// Compact day file: id, time, mag, depth, place, lat, lon only.
function toDayFile(geo) {
  return {
    date,
    quakes: geo.features.map((f) => ({
      id: f.id,
      time: f.properties.time,
      mag: f.properties.mag,
      depth: f.geometry.coordinates[2],
      place: f.properties.place,
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
    })),
  };
}

function renderPng(renderFn, dayFile) {
  const canvas = createCanvas(PNG_W, PNG_H);
  renderFn(canvas.getContext('2d'), PNG_W, PNG_H, prepareDay(dayFile));
  return canvas.toBuffer('image/png');
}

const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);

const dayFile = toDayFile(await loadGeoJson());
await mkdir('spike-out', { recursive: true });
await writeFile(`spike-out/${date}.json`, JSON.stringify(dayFile));

const day = prepareDay(dayFile);
console.log(`${date}: ${day.quakes.length} quakes, largest M ${day.big?.M} · ${day.big?.place}`);

for (const [name, fn] of [['suminagashi', renderSuminagashi], ['helicorder', renderHelicorder]]) {
  const t0 = performance.now();
  const a = renderPng(fn, dayFile);
  const ms = Math.round(performance.now() - t0);
  const b = renderPng(fn, structuredClone(dayFile));
  await writeFile(`spike-out/${date}-${name}.png`, a);
  const same = a.equals(b);
  console.log(`${name}: ${ms} ms, ${(a.length / 1024).toFixed(0)} KB, sha ${sha(a)}, second render ${same ? 'IDENTICAL' : 'DIFFERENT (' + sha(b) + ')'}`);
  if (!same) process.exitCode = 1;
}
