// Version toggle (remembered per visitor) and keyboard navigation.

const root = document.documentElement;

function setVersion(v) {
  root.className = 'v-' + v;
  try {
    localStorage.setItem('qc-version', v);
  } catch (e) {
    /* storage unavailable: the choice lasts for this page only */
  }
}

document.querySelector('.toggle')?.addEventListener('click', () => {
  setVersion(root.classList.contains('v-helicorder') ? 'suminagashi' : 'helicorder');
});

// Visit counter: count once per browser session, then just read the total.
const visitsEl = document.querySelector('.visits');
if (visitsEl) {
  let counted = false;
  try {
    counted = sessionStorage.getItem('qc-counted') === '1';
  } catch (e) {
    /* no session storage: count this page view */
  }
  fetch('/api/visits', { method: counted ? 'GET' : 'POST' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || typeof d.visits !== 'number') return;
      try {
        sessionStorage.setItem('qc-counted', '1');
      } catch (e) {
        /* ignore */
      }
      visitsEl.textContent = d.visits.toLocaleString('en-US');
    })
    .catch(() => {
      /* counter unavailable: show nothing */
    });
}

// Earthquake details: hover (mouse) or tap (touch) on the artwork shows the
// quake's time, magnitude, depth and place in the caption, and veils the rest
// of the image so the quake lights up. Uses a per-day hit map (/hit/) whose
// pixels hold the quake id (red * 256 + green) and the day's list (/data/).
const frame = document.querySelector('.frame');
const captionP = document.querySelector('.caption p');
if (frame && captionP) {
  const date = frame.dataset.date;
  const original = captionP.innerHTML;
  const GROUND = { suminagashi: [238, 230, 212], helicorder: [19, 20, 24] };
  const VEIL_ALPHA = 190;
  const hits = {}; // version -> Promise<{ w, h, ids: Uint16Array }>
  let quakes = null; // Promise<array>
  let selected = 0;
  let lastPointer = 'mouse';

  const veil = document.createElement('canvas');
  veil.className = 'veil';
  frame.appendChild(veil);

  const version = () => (root.classList.contains('v-helicorder') ? 'helicorder' : 'suminagashi');

  function loadHits(v) {
    hits[v] ??= new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, c.width, c.height).data;
        const ids = new Uint16Array(c.width * c.height);
        for (let i = 0; i < ids.length; i++) {
          if (px[i * 4 + 3] === 255) ids[i] = px[i * 4] * 256 + px[i * 4 + 1];
        }
        resolve({ w: c.width, h: c.height, ids });
      };
      img.onerror = reject;
      img.src = `/hit/${date}-${v}.png`;
    });
    quakes ??= fetch(`/data/${date}.json`).then((r) => r.json()).then((d) => d.quakes);
    return Promise.all([hits[v], quakes]);
  }

  function clear() {
    selected = 0;
    veil.classList.remove('on');
    captionP.innerHTML = original;
  }

  function show(id, map, list) {
    if (id === selected) return;
    if (!id || !list[id - 1]) return clear();
    selected = id;
    const [time, mag, depth, place] = list[id - 1];
    captionP.textContent = `${time} UTC · M ${mag.toFixed(1)} · ${depth} km deep · ${place}`;

    const [r, g, b] = GROUND[version()];
    veil.width = map.w;
    veil.height = map.h;
    const ctx = veil.getContext('2d');
    const im = ctx.createImageData(map.w, map.h);
    const d = im.data;
    for (let i = 0; i < map.ids.length; i++) {
      if (map.ids[i] === id) continue;
      d[i * 4] = r;
      d[i * 4 + 1] = g;
      d[i * 4 + 2] = b;
      d[i * 4 + 3] = VEIL_ALPHA;
    }
    ctx.putImageData(im, 0, 0);
    veil.classList.add('on');
  }

  async function pick(e, toggle) {
    const rect = frame.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    let map, list;
    try {
      [map, list] = await loadHits(version());
    } catch (err) {
      return; // no details for this day: leave the page as it is
    }
    if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return clear();
    const id = map.ids[Math.floor(fy * map.h) * map.w + Math.floor(fx * map.w)];
    if (toggle && id === selected) return clear();
    show(id, map, list);
  }

  frame.addEventListener('pointerdown', (e) => (lastPointer = e.pointerType));
  frame.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') pick(e, false);
  });
  frame.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') clear();
  });
  frame.addEventListener('click', (e) => {
    if (lastPointer !== 'mouse') pick(e, true);
  });
  // A tap outside the artwork closes the details on touch screens.
  document.addEventListener('click', (e) => {
    if (selected && !frame.contains(e.target)) clear();
  });
  document.querySelector('.toggle')?.addEventListener('click', clear);
}

document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const rel = e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : null;
  const link = rel && document.querySelector(`a[rel="${rel}"]`);
  if (link) location.href = link.href;
});
