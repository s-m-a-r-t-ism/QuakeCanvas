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

document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const rel = e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : null;
  const link = rel && document.querySelector(`a[rel="${rel}"]`);
  if (link) location.href = link.href;
});
