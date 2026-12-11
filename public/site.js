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

document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const rel = e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : null;
  const link = rel && document.querySelector(`a[rel="${rel}"]`);
  if (link) location.href = link.href;
});
