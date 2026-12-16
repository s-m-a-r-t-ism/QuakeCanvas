# Quake Canvas

A website that turns each day's earthquakes into two abstract artworks.
Live at **https://quakecanvas.smartism.art** (may move to its own domain later, e.g. dailyquakecanvas.com — keep the domain in config, never hard-coded).

Owner: Mart (GitHub `s-m-a-r-t-ism`). Mart is a geologist and painter, not a full-time developer. He works mostly in the Claude desktop app or on his phone (Android, no iPhone: test mobile layouts with Android devices such as Pixel or Galaxy), rarely in a terminal.
**Talk to Mart in Dutch.** All site copy, code, comments and commit messages are in **English**.
When a step needs Mart to do something by hand (accounts, secrets, DNS, GitHub settings), say so explicitly and give click-by-click steps for a web UI, not CLI commands.

---

## 1. The concept

Every completed UTC day, all earthquakes worldwide with magnitude ≥ 2.5 are rendered as two artworks:

| Version | Name | Look | Idea |
|---|---|---|---|
| Default | **Suminagashi** | Light, rice-paper ground | Each quake is a drop of ink on water, dropped in time order. Later drops push earlier ink aside, so the day's oldest quakes end up stretched into thin rings and the latest stay nearly round. Like stratigraphy: what is most intact is youngest. |
| Alternate | **Helicorder** | Dark ground, pale lines | 24 rows, one per UTC hour, like the drum recorder of an old seismograph. Each quake is a wave packet at its minute in its hour. |

The two versions are **separate artworks**, never combined in one image. The page shows one at a time; a small, subtle, half-hidden toggle switches between them. The visitor's choice is remembered (localStorage, wrapped in try/catch).

Both renders must be **fully deterministic**: same day's data → identical image, forever.

---

## 2. Decisions already made (do not reopen without asking Mart)

- **Day boundary:** UTC. Only **completed days** are shown. No "today so far".
- **Data:** USGS FDSN event service, worldwide, **M ≥ 2.5**, event type earthquake.
- **Freeze:** a day is fetched once, at ~00:30 UTC the next day, and then frozen. Later USGS revisions are ignored.
- **Archive start:** the launch week. On go-live, backfill the 7 days before launch so the gallery is not empty. Keep the start date in config (`ARCHIVE_START`).
- **UI:** as bare as possible. Art first, data as a quiet layer.
- **Hosting:** Cloudflare (Mart's account; the smartism.art zone is on Cloudflare DNS).
- **License:** none for now (all rights reserved). Repo may be private.
- **Attribution (required):** "Earthquake data: U.S. Geological Survey" with link, on every page footer and in About. USGS data is public domain, but credit it.

---

## 3. Visual specification

Reference sketches with fake data are in `reference/sketches.html`. Open it in a browser: the "Suminagashi" and "Helicorder" panels are the approved look. Port that logic, then refine (resolution, texture), but **do not change the character**. Show Mart before/after screenshots for any deliberate visual change.

### 3.1 Suminagashi (light)

- Ground: warm paper `#eee6d4` plus very subtle paper grain (seeded random speckles).
- Process quakes in **chronological order**. For each quake:
  1. Drop an ink circle at centre `C` with radius `r`.
  2. Then drop a smaller "clear water" circle (ground colour) at the same centre, radius `0.6·r`. This turns every quake into a ring.
- **Displacement on every drop** (ink and water) applied to every vertex of every existing polygon:
  `P' = C + (P − C) · sqrt(1 + r² / |P − C|²)`
  (Jaffer's area-preserving ink-drop formula). After displacing, refine polygons by inserting midpoints where neighbouring vertices are > ~3 px apart (cap vertex count per polygon).
- **Position (abstract, no geography):**
  - angle = time of day: `θ = t/24h · 2π − π/2` (00:00 at the top, clockwise)
  - radius from the centre = `base + sqrt(depth / 680 km) · k` plus a small deterministic jitter derived from the USGS event id hash
  - slightly elliptical (x scaled ~1.35, y ~0.8 in the sketch) to fill a landscape canvas
- **Size:** `r = r0 · 1.6^(M − 2.5)` (r0 ≈ 3.5 px at 680 px canvas width; scale with canvas).
- **Colour by depth:** `< 70 km` ink `#18181d` · `70–300 km` indigo `#27385f` · `> 300 km` ochre `#b98b3d`. The day's **largest quake** is vermilion `#b8432c`.
- Draw all polygons in creation order (later on top).

### 3.2 Helicorder (dark)

- Ground `#131418`. Lines `rgba(236,229,214,0.88)`, ~1 px.
- 24 rows, hour 00 at the top. Each row is a baseline with low, seeded background noise (AR(1)-ish: `n = n·0.85 + (rand−0.5)·0.5`).
- Each quake adds a wave packet starting at its minute position within its hour row:
  - P coda: `amp·0.5·e^(−dx/dec)·(1−e^(−dx/1.5))·sin(dx·1.1 + phase)`
  - S arrival after a lag that grows with depth (`lag ≈ 6 + depth/35` samples): `amp·e^(−d2/(1.4·dec))·(1−e^(−d2/2))·sin(d2·0.7)`
  - `amp = min(rowGap·5, 0.55·(M − 1.8)^2.2)`, `dec = 5 + 4·(M − 2.5)`, phase from the event id hash
- Draw rows top to bottom; before stroking each row, fill the area below its line with the ground colour so lower rows occlude upper ones (ridgeline look; upward spikes overlap the row above).
- The row containing the day's **largest quake** is drawn in `#e0603f`, slightly thicker.
- No hour labels, no axes.

### 3.3 Shared rules

- Seeded PRNG (e.g. mulberry32) seeded from the date string; per-quake jitter/phase from a hash of the USGS event id. No `Math.random()` anywhere in render code.
- One render module, written against the **Canvas 2D API**, used both in the browser and in Node (via `@napi-rs/canvas` or `skia-canvas`), so the PNG and the on-screen art match exactly.
- Aspect ratio ~16:10. PNG at 2400 px wide (2400×1500).
- **The pages show the pre-rendered PNG, not a live render (decided by Mart, Nov 2026).** Rendering is cheap on normal days (0.2 to 0.4 s in Node) but takes 6 to 9 s on extreme days, which is too slow live on a phone. The shared module still runs in the browser (`preview/index.html`; matches the Node PNG pixel for pixel in Chromium), so a live layer, e.g. for hover details in step 5, stays possible.
- Node's built-in `fetch` ignores `HTTPS_PROXY`; in the Claude cloud sandbox run fetching scripts with `NODE_USE_ENV_PROXY=1`. Not needed in GitHub Actions.
- Edge cases: a day with 0 quakes ≥ 2.5 (practically never, but handle it: blank paper / flat lines, with a quiet caption); a day with a M8+ (make sure sizes are capped so one drop cannot swallow the canvas).
- **Very busy days (decided by Mart, Nov 2026):** on days with hundreds of quakes (e.g. Tohoku 2011-03-11, 587 quakes) the combined ink of all drops fills the whole canvas and runs off the edges, with no paper left around it. This is intended: an honest picture of that day. Do not scale drops down on busy days.
- **Day's largest quake in Suminagashi:** when many later quakes follow it, the vermilion drop is stretched into a thin rim and can almost disappear. Mart likes this; leave it.
- **Helicorder trace is continuous:** one day-long trace cut into 24 hour rows, so a wave packet that starts late in an hour carries on at the start of the next row (never clipped at the right edge). Packets still ringing at 24:00 run off the end of the sheet. Only the row in which the largest quake starts is drawn in red.

---

## 4. Architecture (proposed; confirm the spike first)

Daily rendering is CPU-heavy (thousands of polygon vertices displaced hundreds of times). As far as I know, the Workers **free plan** has a very small CPU budget per invocation, so do **not** render in a Worker. Verify current limits in the Cloudflare docs before deciding.

Proposed simple pipeline:

1. **GitHub Action**, scheduled at 00:30 UTC daily (plus manual `workflow_dispatch` with a date input for backfill/re-runs):
   - Fetch the previous UTC day from
     `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=YYYY-MM-DD&endtime=YYYY-MM-DD+1&minmagnitude=2.5&eventtype=earthquake&orderby=time-asc`
   - Write a compact JSON per day: `data/days/YYYY-MM-DD.json` (id, time, mag, depth, place, lat, lon only).
   - **Never overwrite an existing day file** (frozen days).
   - Render both PNGs with the shared module: `public/img/YYYY-MM-DD-suminagashi.png`, `…-helicorder.png`.
   - Update `data/index.json` (list of days + per-day summary: count, largest mag + place).
   - Generate a static page per day (`/day/YYYY-MM-DD/`) with Open Graph / Twitter meta tags pointing at that day's PNG, so shared links show the artwork.
   - Commit to `main`.
2. **Cloudflare** (Workers static assets or Pages, connected to the GitHub repo) deploys on every push. Custom domain: `quakecanvas.smartism.art`.

If the repo would grow too large over the years, move images and day JSON to **R2** later; keep paths abstracted so that swap is easy. Not needed for v1.

**As built (Nov 2026):** `scripts/update.mjs` is the whole pipeline (fetch missing days from `ARCHIVE_START` to yesterday, render, WebP copies, `data/index.json`, then `scripts/build-site.mjs` writes the pages into `public/`). `.github/workflows/daily.yml` runs it and commits to `main`. Hosting is a Cloudflare **Worker with static assets only** (`wrangler.jsonc`, worker name `quakecanvas`), deployed by Workers Builds on every push to `main`; `public/_headers` makes `/img/*` immutable. Checked in Cloudflare's docs (Nov 2026), Workers Free: static asset requests are free and unlimited; max **20,000 files** per Worker version and 25 MiB per file; Workers Builds 3,000 build minutes/month. At ~9 files per day the file limit is reached after roughly 6 years: move images to R2 before that.

**Daily start at 00:30 UTC (Dec 2026):** GitHub's own `schedule` ran 13 to 19 hours late on this quiet repository, so a Cloudflare Cron Trigger (`triggers.crons` in `wrangler.jsonc`, 00:30 UTC) runs `scheduled()` in `src/worker.js`, which starts `daily.yml` through GitHub's workflow_dispatch API. It needs the Worker secret `GITHUB_TOKEN` (fine-grained token, only this repository, permission Actions: read and write), set by Mart in the Cloudflare dashboard (Worker > Settings > Variables and Secrets); secrets survive deploys. The workflow keeps its own schedule as a fallback, so a failed or expired token only delays a day, never skips it. Workers Free: 5 Cron Triggers per account.

**Visit counter (asked for by Mart, Dec 2026):** a tiny all-time visit count, bottom right of every page, in a colour barely different from the ground (`--ghost`): visible only if you know where to look (zooming in is fine). `src/worker.js` handles only `/api/*` (`run_worker_first`); everything else is still served as static assets. The count lives in one SQLite-backed Durable Object (`VisitCounter`, declared under `exports` in `wrangler.jsonc`). `public/site.js` POSTs once per browser session, then GETs. No cookies or IP addresses are stored. Workers Free allows 100,000 Durable Object requests and 100,000 rows written per day. The POST is unauthenticated, so anyone could inflate the number; acceptable for this.

**Earthquake details on hover / tap (asked for by Mart, Dec 2026):** hovering (mouse) or tapping (touch) a quake on a day page shows `HH:MM UTC · M x.x · N km deep · place` in the caption line, and veils the rest of the artwork in the ground colour so the quake lights up; leaving (or tapping again / elsewhere) restores the caption. `src/render/hitmap.js` computes, with the renderers' own geometry, which quake is visible at each pixel (Suminagashi: the final displaced ink and water polygons, later on top; Helicorder: each sample of the day-long trace belongs to the strongest packet there). `scripts/update.mjs` writes per day `public/hit/DATE-VERSION.png` (1200×750, lossless, id = red·256 + green, alpha 0 = none) and `public/data/DATE.json` (time, mag, depth, place in hit-map id order). Both are derived from the frozen day file and never overwritten. The page loads them only on first hover/tap. With these, a day is ~12 files, so the 20,000-file limit is reached after roughly 4.5 years.

Static site, no framework needed. Plain HTML/CSS/JS (ES modules) is preferred; a tiny build step (e.g. Vite) is fine if it earns its place.

---

## 5. Pages and UI (keep it bare)

- `/` → the latest completed day.
- `/day/YYYY-MM-DD/` → that day.
- The artwork fills the viewport (with generous margin). Below or in a corner, small and quiet:
  - the date (e.g. "26 November 2026")
  - number of quakes
  - the largest: "M 6.4 · off the coast of …" (USGS `place` string)
- Prev / next day arrows (keyboard ← → too).
- Version toggle: small, subtle, easy to miss on purpose (e.g. a tiny glyph in a corner). Suminagashi is the default.
- Optional detail: on hover/tap, highlight the drop or wave packet nearest the pointer and show time, magnitude, depth and place. Nice to have, not v1-blocking.
- `/gallery/` → grid of all days (thumbnails of the current version), newest first.
- `/about/` → a few sentences explaining both pieces and the mappings, plus the USGS credit.
- Download button for the day's PNG.
- Typography: one restrained serif or a clean sans, small sizes, lots of whitespace. No gradients, no shadows, no emoji, nothing that looks like a template.
- Mobile first: must look good on a phone in portrait (the art can scale down; consider a portrait crop/render if landscape looks too small).

---

## 6. Build order

0. **Spike (do this first, report back to Mart):** fetch one real day from USGS, render both versions locally to PNG with Node, and show the images. Confirm determinism (render twice, compare bytes).
1. Port the renderers from `reference/sketches.html` into the shared module; match the sketches' look with real data.
2. Data pipeline script + GitHub Action (with `workflow_dispatch` date input). Backfill the launch week.
3. Static pages: day view, toggle, prev/next, gallery, about, footer credit, OG tags.
4. Deploy to Cloudflare; connect the repo; add custom domain `quakecanvas.smartism.art` (Mart has to approve in the Cloudflare dashboard; give him steps).
5. Polish: paper texture, hover details, performance on phones.

## 7. Definition of done (v1)

- Every day at ~00:30 UTC a new day appears automatically, with both versions, without anyone touching anything.
- Old days never change.
- A shared link to a day shows that day's artwork as preview image.
- Page weight small, loads fast on mobile, works without errors in Safari, Chrome and Firefox.
- USGS credited on every page.

## 8. Out of scope for v1

Accounts, comments, prints shop, own domain, analytics beyond Cloudflare's built-in (except the quiet visit counter Mart asked for), sound, "today so far".
