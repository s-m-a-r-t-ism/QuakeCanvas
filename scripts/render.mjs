// Render both versions of one or more compact day files to PNG.
// Usage: node scripts/render.mjs <outDir> <day.json> [more day.json ...]

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { prepareDay } from '../src/render/day.js';
import { renderSuminagashi } from '../src/render/suminagashi.js';
import { renderHelicorder } from '../src/render/helicorder.js';

export const PNG_W = 2400;
export const PNG_H = 1500; // 16:10

export const VERSIONS = { suminagashi: renderSuminagashi, helicorder: renderHelicorder };

export function renderPng(name, dayFile, width = PNG_W, height = PNG_H) {
  const canvas = createCanvas(width, height);
  VERSIONS[name](canvas.getContext('2d'), width, height, prepareDay(dayFile));
  return canvas.toBuffer('image/png');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [outDir, ...files] = process.argv.slice(2);
  if (!outDir || !files.length) {
    console.error('Usage: node scripts/render.mjs <outDir> <day.json> [...]');
    process.exit(1);
  }
  await mkdir(outDir, { recursive: true });
  for (const f of files) {
    const dayFile = JSON.parse(await readFile(f, 'utf8'));
    for (const name of Object.keys(VERSIONS)) {
      const t0 = performance.now();
      const png = renderPng(name, dayFile);
      const ms = Math.round(performance.now() - t0);
      await writeFile(`${outDir}/${dayFile.date}-${name}.png`, png);
      console.log(`${basename(f)} ${name}: ${dayFile.quakes.length} quakes, ${ms} ms`);
    }
  }
}
