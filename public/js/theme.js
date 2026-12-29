// ---------- Saved theme, applied before the page draws ----------
const SHEETS = [...document.querySelectorAll('link[data-sheet]')];
const setLook = picked => {
  const look = ['modern', 'cinema', 'lava', 'legacy'].includes(picked) ? picked : 'modern';
  for (const s of SHEETS) s.disabled = !s.dataset.sheet.split(' ').includes(look);
  document.documentElement.dataset.look = look;
};
const lavaParts = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), most = Math.max(r, g, b), gap = most - Math.min(r, g, b);
  return { most, gap, hue: !gap ? 0 : most === r ? (g - b) / gap : most === g ? 2 + (b - r) / gap : 4 + (r - g) / gap };
};
const lavaMix = ({ most, gap, hue }) => [5, 3, 1].map(n => { const k = (n + hue + 12) % 6; return Math.round(255 * (most - gap * Math.max(0, Math.min(k, 4 - k, 1)))); });
const setLava = hex => {
  document.documentElement.style.setProperty('--lava', hex);
  const parts = lavaParts(hex);
  document.documentElement.style.setProperty('--lava2', `rgb(${lavaMix({ ...parts, hue: parts.hue + 0.42 }).join(', ')})`);
};
const LAVA_LAP = 6 * 60 * 1000;
let lavaPicked = '#ff4d2e', lavaSince = 0;
const lavaNow = () => {
  if (!lavaSince) return lavaPicked;
  const { most, gap, hue } = lavaParts(lavaPicked), bright = Math.max(most, 0.6), lap = Math.max(0, Date.now() - lavaSince) % LAVA_LAP / LAVA_LAP;
  return '#' + lavaMix({ most: bright, gap: Math.max(gap, bright * 0.6), hue: (hue + lap * 6) % 6 }).map(v => v.toString(16).padStart(2, '0')).join('');
};
{
  let look, mode, saved;
  try { look = localStorage.getItem('look'); mode = localStorage.getItem('theme'); saved = localStorage.getItem('lava'); lavaSince = Number(localStorage.getItem('lavaSince')) || 0; } catch {}
  if (/^#[\da-f]{6}$/.test(saved)) lavaPicked = saved;
  setLava(lavaNow());
  if (mode) document.documentElement.dataset.theme = mode;
  setLook(look);
}
