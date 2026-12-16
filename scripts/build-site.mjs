// Builds the static pages into public/ from data/index.json.
// Pages are regenerated on every run (prev/next links change when a day is
// added); the day data and images they point to are frozen.
//
// Usage: node scripts/build-site.mjs

import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { SITE_URL, MIN_MAGNITUDE } from '../src/config.js';

const OUT = 'public';
const USGS_URL = 'https://earthquake.usgs.gov/';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function longDate(d) {
  const [y, m, day] = d.split('-').map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}`;
}

const fmtMag = (m) => Number(m).toFixed(1);
const img = (date, v, ext) => `/img/${date}-${v}${ext}`;

function summary(day) {
  if (!day.count) return `No earthquakes of magnitude ${MIN_MAGNITUDE} or more`;
  const n = `${day.count} earthquake${day.count === 1 ? '' : 's'}`;
  // Non-breaking space keeps "M 6.4" together on narrow screens.
  return day.largest ? `${n}\u00a0· largest M ${fmtMag(day.largest.mag)}\u00a0· ${day.largest.place ?? 'unknown place'}` : n;
}

// Runs before first paint, so the remembered version shows without a flash.
const HEAD_SCRIPT =
  "<script>try{if(localStorage.getItem('qc-version')==='helicorder')" +
  "document.documentElement.className='v-helicorder'}catch(e){}</script>";

function page({ title, description, path, ogImage, body, extraHead = '', footerLinks = '' }) {
  const url = SITE_URL + path;
  return `<!doctype html>
<html lang="en" class="v-suminagashi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css">
<meta property="og:site_name" content="Quake Canvas">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${ogImage ? `<meta property="og:image" content="${esc(SITE_URL + ogImage)}">
<meta property="og:image:width" content="2400">
<meta property="og:image:height" content="1500">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(SITE_URL + ogImage)}">` : '<meta name="twitter:card" content="summary">'}
${extraHead}${HEAD_SCRIPT}
</head>
<body>
${body}
<footer class="foot">
  <nav><a href="/">Latest</a><a href="/gallery/">Gallery</a><a href="/about/">About</a>${footerLinks}</nav>
  <p>Earthquake data: <a href="${USGS_URL}">U.S. Geological Survey</a></p>
  <p class="visits" title="Visits"></p>
</footer>
<button class="toggle" type="button" aria-label="Switch between Suminagashi and Helicorder" title="Switch artwork">
  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor"/><path d="M8 1.5a6.5 6.5 0 0 1 0 13z" fill="currentColor"/></svg>
</button>
<script src="/site.js" type="module"></script>
</body>
</html>
`;
}

function artImg(date, v, alt) {
  return `<img class="only-${v}" src="${img(date, v, '-1200.webp')}"
    srcset="${img(date, v, '-1200.webp')} 1200w, ${img(date, v, '-2400.webp')} 2400w"
    sizes="(min-width: 700px) 86vw, 100vw" width="2400" height="1500" loading="lazy" decoding="async"
    alt="${esc(alt)}">`;
}

function dayBody(day, prev, next) {
  const when = longDate(day.date);
  const n = day.count;
  const nav = (d, rel, label, glyph) =>
    d ? `<a class="step" rel="${rel}" href="/day/${d}/" aria-label="${label}: ${longDate(d)}">${glyph}</a>`
      : `<span class="step" aria-hidden="true"></span>`;
  return `<main class="day">
  <figure class="art">
    <div class="frame" data-date="${day.date}">
    ${artImg(day.date, 'suminagashi', `Suminagashi for ${when}: ${n} earthquakes as ink drops on water`)}
    ${artImg(day.date, 'helicorder', `Helicorder for ${when}: ${n} earthquakes as wave packets in 24 hourly rows`)}
    </div>
  </figure>
  <div class="caption">
    ${nav(prev, 'prev', 'Previous day', '←')}
    <p aria-live="polite"><time datetime="${day.date}">${when}</time>&nbsp;<span class="facts">${esc(summary(day))}</span></p>
    ${nav(next, 'next', 'Next day', '→')}
  </div>
</main>`;
}

// Quiet download link for the footer, next to About.
function downloadLinks(date) {
  return ['suminagashi', 'helicorder']
    .map((v) => `<a class="only-${v}" href="${img(date, v, '.png')}" download>Download PNG</a>`)
    .join('');
}

function galleryBody(days) {
  // Phones show one full-width column, so they need the 1200 px copy;
  // wider screens show several columns of about 15-19rem.
  const thumb = (date, v) => `<img class="only-${v}" src="${img(date, v, '-600.webp')}"
      srcset="${img(date, v, '-600.webp')} 600w, ${img(date, v, '-1200.webp')} 1200w"
      sizes="(max-width: 699px) calc(100vw - 32px), (max-width: 1100px) 44vw, 19rem"
      width="600" height="375" loading="lazy" decoding="async" alt="">`;
  const items = days.map((d) => `  <li><a href="/day/${d.date}/">
    ${thumb(d.date, 'suminagashi')}
    ${thumb(d.date, 'helicorder')}
    <span>${longDate(d.date)}</span></a></li>`).join('\n');
  return `<main class="gallery">
<h1>Gallery</h1>
<ul>
${items}
</ul>
</main>`;
}

const ABOUT_BODY = `<main class="about">
<h1>About</h1>
<p>Quake Canvas turns each day's earthquakes into two abstract artworks. Every completed UTC day, all earthquakes worldwide of magnitude ${MIN_MAGNITUDE} or more are drawn, once, and then left as they are.</p>
<h2>Suminagashi</h2>
<p>Each earthquake is a drop of ink on water, dropped in the order the earthquakes happened. Every new drop pushes the ink already there aside, so the day's earliest earthquakes end up stretched into thin bands and the latest stay nearly round. As in rock layers, what is most intact is youngest.</p>
<p>The angle around the centre is the time of day, with midnight at the top, running clockwise. Distance from the centre grows with depth. Larger magnitudes make larger drops. Colour shows depth: black for shallow earthquakes (less than 70 km), indigo for intermediate ones (70 to 300 km), ochre for deep ones (more than 300 km). The day's largest earthquake is vermilion.</p>
<h2>Helicorder</h2>
<p>Twenty-four rows, one for each UTC hour, from midnight at the top, like the paper drum of an old seismograph. Each earthquake is a wave packet that starts at its minute in its hour and carries on into the next row if it is still ringing. Larger earthquakes swing wider and ring longer; the deeper the earthquake, the later its second wave arrives. The row with the day's largest earthquake is drawn in red.</p>
<h2>Data</h2>
<p>Earthquake data: <a href="${USGS_URL}">U.S. Geological Survey</a>, from its public FDSN event service. Each day is fetched shortly after it ends in UTC and is never updated afterwards, so later revisions by the USGS do not change an artwork.</p>
<p>The artworks are not maps: positions show time and depth, not geography.</p>
</main>`;

export async function buildSite() {
  const { days } = JSON.parse(await readFile('data/index.json', 'utf8')); // newest first
  await rm(`${OUT}/day`, { recursive: true, force: true });

  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    const next = days[i - 1]?.date ?? null;
    const prev = days[i + 1]?.date ?? null;
    const html = page({
      title: `Quake Canvas · ${longDate(day.date)}`,
      description: summary(day),
      path: `/day/${day.date}/`,
      ogImage: img(day.date, 'suminagashi', '.png'),
      body: dayBody(day, prev, next),
      footerLinks: downloadLinks(day.date),
    });
    await mkdir(`${OUT}/day/${day.date}`, { recursive: true });
    await writeFile(`${OUT}/day/${day.date}/index.html`, html);
    if (i === 0) {
      // Home shows the latest completed day; its canonical URL is that day's page.
      await writeFile(`${OUT}/index.html`, html);
    }
  }

  await mkdir(`${OUT}/gallery`, { recursive: true });
  await writeFile(`${OUT}/gallery/index.html`, page({
    title: 'Quake Canvas · Gallery',
    description: 'Every day of earthquakes, as an artwork.',
    path: '/gallery/',
    ogImage: days[0] ? img(days[0].date, 'suminagashi', '.png') : null,
    body: galleryBody(days),
  }));

  await mkdir(`${OUT}/about`, { recursive: true });
  await writeFile(`${OUT}/about/index.html`, page({
    title: 'Quake Canvas · About',
    description: "Each day's earthquakes, worldwide, as two abstract artworks.",
    path: '/about/',
    ogImage: days[0] ? img(days[0].date, 'suminagashi', '.png') : null,
    body: ABOUT_BODY,
  }));

  await writeFile(`${OUT}/404.html`, page({
    title: 'Quake Canvas · Not found',
    description: 'This page does not exist.',
    path: '/404.html',
    ogImage: null,
    body: `<main class="about"><h1>Not found</h1><p>There is no page here. Days start on ${days.length ? longDate(days[days.length - 1].date) : 'launch day'}; the newest is on the <a href="/">front page</a>.</p></main>`,
  }));

  console.log(`site: ${days.length} day pages`);
}

if (import.meta.url === `file://${process.argv[1]}`) await buildSite();
