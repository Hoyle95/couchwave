// ---------- Saved theme, applied before the page draws ----------
const SHEETS = [...document.querySelectorAll('link[data-sheet]')];
const setLook = picked => {
  const look = ['modern', 'cinema', 'lava', 'legacy'].includes(picked) ? picked : 'modern';
  for (const s of SHEETS) s.disabled = !s.dataset.sheet.split(' ').includes(look);
  document.documentElement.dataset.look = look;
};
const setLava = hex => {
  document.documentElement.style.setProperty('--lava', hex);
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), most = Math.max(r, g, b), gap = most - Math.min(r, g, b);
  const hue = !gap ? 0 : most === r ? (g - b) / gap : most === g ? 2 + (b - r) / gap : 4 + (r - g) / gap;
  const turned = hue + 0.42, part = n => { const k = (n + turned + 12) % 6; return Math.round(255 * (most - gap * Math.max(0, Math.min(k, 4 - k, 1)))); };
  document.documentElement.style.setProperty('--lava2', `rgb(${part(5)}, ${part(3)}, ${part(1)})`);
};
{
  let look, mode, lava;
  try { look = localStorage.getItem('look'); mode = localStorage.getItem('theme'); lava = localStorage.getItem('lava'); } catch {}
  setLava(/^#[\da-f]{6}$/.test(lava) ? lava : '#ff4d2e');
  if (mode) document.documentElement.dataset.theme = mode;
  setLook(look);
}
