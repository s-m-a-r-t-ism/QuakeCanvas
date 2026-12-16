// Daily pipeline. Fetches every completed UTC day from ARCHIVE_START up to
// yesterday that has no day file yet, renders the images that are missing,
// and rebuilds data/index.json.
//
// Days are frozen: an existing day file is never fetched or written again,
// and an existing image is never re-rendered. Missed days (e.g. a failed run)
// are filled in by the next run.
//
// Usage:
//   node scripts/update.mjs              all missing days up to yesterday (UTC)
//   node scripts/update.mjs 2026-11-26   only that day (must be a completed day)

import { readFile, writeFile, mkdir, readdir, access } from 'node:fs/promises';
import { ARCHIVE_START, usgsDayUrl } from '../src/config.js';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { renderPng, VERSIONS } from './render.mjs';
import { buildSite } from './build-site.mjs';
import { prepareDay } from '../src/render/day.js';
import { hitGrid } from '../src/render/hitmap.js';

const DAYS_DIR = 'data/days';
const IMG_DIR = 'public/img';
const INDEX_FILE = 'data/index.json';
const HIT_DIR = 'public/hit';
const DETAIL_DIR = 'public/data';

const DAY_MS = 86400000;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
const todayUtc = () => new Date().toISOString().slice(0, 10);
const exists = (p) => access(p).then(() => true, () => false);

async function fetchJson(url) {
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
        throw new Error('unexpected response shape');
      }
      return json;
    } catch (err) {
      lastErr = err;
      console.warn(`  fetch attempt ${attempt} failed: ${err.message}`);
      await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
  throw lastErr;
}

// Compact day file: id, time, mag, depth, place, lat, lon only.
function toDayFile(date, geo) {
  const quakes = geo.features
    .filter((f) => f.properties.mag != null && f.geometry?.coordinates?.length >= 3)
    .map((f) => ({
      id: f.id,
      time: f.properties.time,
      mag: f.properties.mag,
      depth: f.geometry.coordinates[2],
      place: f.properties.place,
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
    }));
  return { date, fetchedAt: new Date().toISOString(), quakes };
}

async function ensureDayFile(date) {
  const path = `${DAYS_DIR}/${date}.json`;
  if (await exists(path)) return JSON.parse(await readFile(path, 'utf8'));
  console.log(`${date}: fetching from USGS`);
  const dayFile = toDayFile(date, await fetchJson(usgsDayUrl(date, addDays(date, 1))));
  // 'wx' fails if the file appeared meanwhile: a frozen day is never overwritten.
  await writeFile(path, JSON.stringify(dayFile, null, 1) + '\n', { flag: 'wx' });
  console.log(`${date}: ${dayFile.quakes.length} quakes saved`);
  return dayFile;
}

// Lighter copies for the pages, scaled down from the frozen PNG.
// The full PNG stays the download and the social preview image.
export const WEBP_SIZES = [2400, 1200, 600];
const GROUND = { suminagashi: [0xee, 0xe6, 0xd4], helicorder: [0x13, 0x14, 0x18] };

async function ensureImages(dayFile) {
  for (const name of Object.keys(VERSIONS)) {
    const base = `${IMG_DIR}/${dayFile.date}-${name}`;
    if (!(await exists(`${base}.png`))) {
      const t0 = performance.now();
      await writeFile(`${base}.png`, renderPng(name, dayFile), { flag: 'wx' });
      console.log(`${dayFile.date}: rendered ${name} in ${Math.round(performance.now() - t0)} ms`);
    }
    let png = null;
    for (const w of WEBP_SIZES) {
      const path = `${base}-${w}.webp`;
      if (await exists(path)) continue;
      png ??= await loadImage(await readFile(`${base}.png`));
      const h = Math.round((w * png.height) / png.width);
      const canvas = createCanvas(w, h);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(png, 0, 0, w, h);
      // Pixels that are exactly the ground colour become transparent, so the
      // page colour shows through and lossy WebP colour drift leaves no visible box.
      const [r0, g0, b0] = GROUND[name];
      const im = ctx.getImageData(0, 0, w, h);
      const px = im.data;
      for (let i = 0; i < px.length; i += 4) {
        if (Math.abs(px[i] - r0) <= 1 && Math.abs(px[i + 1] - g0) <= 1 && Math.abs(px[i + 2] - b0) <= 1) px[i + 3] = 0;
      }
      ctx.putImageData(im, 0, 0);
      await writeFile(path, canvas.toBuffer('image/webp', w >= 2400 ? 88 : 85), { flag: 'wx' });
    }
  }
}

// Hover / tap details. For each version a hit map (which quake is visible at
// each pixel) as a lossless PNG, plus a small public list of the day's quakes
// in the same order as the hit map ids. Both are derived from the frozen day
// file with the same geometry as the images, so they always line up.
// The id of a quake is stored as red * 256 + green; alpha 0 means no quake.
const HIT_W = 1200;
const HIT_H = 750;

async function ensureDetails(dayFile) {
  let day = null;
  for (const name of Object.keys(VERSIONS)) {
    const path = `${HIT_DIR}/${dayFile.date}-${name}.png`;
    if (await exists(path)) continue;
    day ??= prepareDay(dayFile);
    const grid = hitGrid(name, day, HIT_W, HIT_H);
    const canvas = createCanvas(HIT_W, HIT_H);
    const ctx = canvas.getContext('2d');
    const im = ctx.createImageData(HIT_W, HIT_H);
    for (let i = 0; i < grid.length; i++) {
      const id = grid[i];
      if (!id) continue;
      im.data[i * 4] = id >> 8;
      im.data[i * 4 + 1] = id & 255;
      im.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    await writeFile(path, canvas.toBuffer('image/png'), { flag: 'wx' });
  }
  const dataPath = `${DETAIL_DIR}/${dayFile.date}.json`;
  if (!(await exists(dataPath))) {
    day ??= prepareDay(dayFile);
    const byId = new Map(dayFile.quakes.map((q) => [q.id, q]));
    const quakes = day.quakes.map((q) => {
      const raw = byId.get(q.id);
      const t = new Date(raw.time).toISOString().slice(11, 16); // HH:MM UTC
      return [t, Math.round(raw.mag * 10) / 10, Math.round(Math.max(0, raw.depth)), raw.place ?? ''];
    });
    await writeFile(dataPath, JSON.stringify({ date: dayFile.date, fields: ['timeUtc', 'mag', 'depthKm', 'place'], quakes }) + '\n', { flag: 'wx' });
  }
}

async function rebuildIndex() {
  const files = (await readdir(DAYS_DIR)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  const days = [];
  for (const f of files) {
    const d = JSON.parse(await readFile(`${DAYS_DIR}/${f}`, 'utf8'));
    let big = null;
    for (const q of [...d.quakes].sort((a, b) => a.time - b.time)) if (!big || q.mag > big.mag) big = q;
    days.push({
      date: d.date,
      count: d.quakes.length,
      largest: big ? { mag: big.mag, place: big.place } : null,
    });
  }
  days.reverse(); // newest first
  await writeFile(INDEX_FILE, JSON.stringify({ days }, null, 1) + '\n');
  console.log(`index: ${days.length} days`);
}

const yesterday = addDays(todayUtc(), -1);
const arg = process.argv[2];
let dates;
if (arg) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(arg)) throw new Error(`Bad date: ${arg}`);
  if (arg > yesterday) throw new Error(`${arg} is not a completed UTC day yet`);
  if (arg < ARCHIVE_START) throw new Error(`${arg} is before ARCHIVE_START (${ARCHIVE_START})`);
  dates = [arg];
} else {
  dates = [];
  for (let d = ARCHIVE_START; d <= yesterday; d = addDays(d, 1)) dates.push(d);
}

await mkdir(DAYS_DIR, { recursive: true });
await mkdir(IMG_DIR, { recursive: true });
await mkdir(HIT_DIR, { recursive: true });
await mkdir(DETAIL_DIR, { recursive: true });
for (const date of dates) {
  const dayFile = await ensureDayFile(date);
  await ensureImages(dayFile);
  await ensureDetails(dayFile);
}
await rebuildIndex();
await buildSite();
