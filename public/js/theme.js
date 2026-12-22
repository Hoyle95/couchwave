// ---------- Saved theme, applied before the page draws ----------
const SHEETS = [...document.querySelectorAll('link[data-sheet]')];
const setLook = picked => {
  const look = ['modern', 'cinema', 'legacy'].includes(picked) ? picked : 'modern';
  for (const s of SHEETS) s.disabled = s.dataset.sheet !== look;
  document.documentElement.dataset.look = look;
};
{
  let look, mode;
  try { look = localStorage.getItem('look'); mode = localStorage.getItem('theme'); } catch {}
  if (mode) document.documentElement.dataset.theme = mode;
  setLook(look);
}
