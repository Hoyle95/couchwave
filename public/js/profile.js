// ---------- Join and leave ----------

const LOOK_WAIT = 120, savedLooks = new Map();
let savedLook = {}, newPick = {}, lookTimer = null;
function askLook(name) {
  if (!savedLooks.has(name)) {
    const asked = fetch('/saved-look', { method: 'POST', body: JSON.stringify({ name }) })
      .then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(look => { if (!look) savedLooks.delete(name); return look; });
    savedLooks.set(name, asked);
  }
  return savedLooks.get(name);
}
function previewMe() {
  const name = $('name').value.trim();
  if (name !== myName) { savedLook = {}; newPick = {}; }
  myName = name;
  paintPreview();
  clearTimeout(lookTimer);
  if (name) lookTimer = setTimeout(async () => {
    const look = await askLook(name);
    if (joined || !look || name !== myName) return;
    savedLook = look;
    paintPreview();
  }, savedLooks.has(name) ? 0 : LOOK_WAIT);
}
function paintPreview() {
  const { color, face: em } = { ...myPick, ...savedLook, ...newPick };
  colors = color ? { [myName]: color } : {};
  faces = em ? { [myName]: em } : {};
  paintMe();
  if (!$('colorPop').hidden) showMyColour();
}

function showHostTip(home) {
  if (!Array.isArray(home) || !home.length) return;
  $('hostTip').innerHTML = `<b>You're on the computer running Couchwave.</b> Friends at home can join at ${home.map(u => `<span class="addr">${esc(u)}</span>`).join(' or ')}`
    + ($('pw').required ? ', with the room password (it\'s in config.json).' : '.');
  $('hostTip').hidden = false;
}

function togglePw(b) {
  const input = b.previousElementSibling, show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  b.setAttribute('aria-pressed', show);
  b.title = show ? 'Hide password' : 'Show password';
  b.setAttribute('aria-label', b.title);
  b.querySelector('use').setAttribute('href', show ? '#i-eye-off' : '#i-eye');
}

let joining = false;
async function join(e) {
  e.preventDefault();
  if (joining || !$('joinForm').reportValidity() || !$('pw').reportValidity()) return;
  joining = true;
  const name = $('name').value.trim(), saved = askLook(name);
  const r = await fetch('/login', { method: 'POST', body: JSON.stringify({ password: $('pw').value, name, own: $('ownPw').value }) }).catch(() => null).finally(() => { joining = false; });
  if (!r || !r.ok) {
    $('err').textContent = !r ? "Can't reach the server"
      : (await r.text().catch(() => '')) || (r.status === 429 ? 'Too many wrong tries, wait a few minutes' : 'Wrong password');
    return;
  }
  const kept = await saved, pick = part => newPick[part] || (kept && !kept[part] && myPick[part]);
  await Promise.all([
    pick('face') && post('/face', { face: pick('face'), quiet: true }),
    pick('color') && post('/color', { color: pick('color'), quiet: true }),
  ]);
  $('join').hidden = true;
  enter();
}

function enter() {
  joined = true;
  newestTab();
  myName = getCookie('name') || 'someone';
  $('me').textContent = myName;
  $('me').after($('colorPop'));
  $('colorPop').hidden = true;
  footerHome.appendChild($('footer'));
  paintMe();
  poll();
}

addEventListener('pagehide', () => {
  if (!joined) return;
  if (!$('colorPop').hidden) { savePick(); for (const [url, body] of lookChanges()) navigator.sendBeacon(url, JSON.stringify(body)); }
  navigator.sendBeacon('/bye');
});
async function logout() { await fetch('/logout', { method: 'POST' }).catch(() => {}); location.reload(); }

// ---------- Theme ----------
const isDark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')) === 'dark';
function showTheme() {
  const { look } = document.documentElement.dataset, mode = isDark() ? 'dark' : 'light';
  for (const b of document.querySelectorAll('.pick')) b.setAttribute('aria-pressed', (b.dataset.look || b.dataset.mode) === (b.dataset.look ? look : mode));
  $('lavaPick').hidden = look !== 'lava';
  $('themeColor').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  drawLava();
}
function pickLook(e, el) {
  setLook(el.dataset.look);
  try { localStorage.setItem('look', el.dataset.look); } catch {}
  showTheme();
}
function pickMode(e, el) {
  document.documentElement.dataset.theme = el.dataset.mode;
  try { localStorage.setItem('theme', el.dataset.mode); } catch {}
  showTheme();
}
function showThemePop(open) {
  $('themePop').hidden = !open;
  if (open) showLavaColour();
  $('theme').setAttribute('aria-expanded', open);
}
const toggleThemePop = () => showThemePop($('themePop').hidden);
document.addEventListener('click', e => { if (!e.target.closest('.themeWrap')) showThemePop(false); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('themePop').hidden) { showThemePop(false); $('theme').focus(); } });

// ---------- Colour picker, for people and for the lava ----------
const SWATCHES = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e',
                  '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7', '#ec4899'];
const NO_FILL = 'autocomplete="off" data-protonpass-ignore="true" data-1p-ignore data-lpignore="true" data-bwignore="true"';
function colourPicker(root, { get, set }) {
  root.innerHTML = `<div class="wheel"><div class="wheelDark"></div><div class="wheelDot"></div></div>
    <input class="bright" type="range" min="0" max="100" step="1" aria-label="Brightness" title="Brightness">
    <div class="pop-inputs"><label>HEX <input class="hexIn" maxlength="7" spellcheck="false" data-form-type="other" ${NO_FILL}></label>
    ${['R', 'G', 'B'].map(c => `<label>${c} <input class="rgbIn" type="number" min="0" max="255" ${NO_FILL}></label>`).join('')}</div>
    <div class="swatches">${SWATCHES.map(c => `<button type="button" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`;
  const part = q => root.querySelector('.' + q), rgbIn = [...root.querySelectorAll('.rgbIn')];
  const wheel = part('wheel'), dot = part('wheelDot'), bright = part('bright'), hexIn = part('hexIn');
  let cur = { h: 0, s: 0, v: 1 }, dragging = false;

  const draw = (hex, skip) => {
    const R = 100, a = cur.h * Math.PI / 180;
    dot.style.left = R + Math.sin(a) * cur.s * R + 'px';
    dot.style.top = R - Math.cos(a) * cur.s * R + 'px';
    dot.style.background = hex;
    part('wheelDark').style.opacity = 1 - cur.v;
    bright.value = Math.round(cur.v * 100);
    bright.style.background = `linear-gradient(90deg, #000, ${toHex(hsvToRgb(cur.h, cur.s, 1))})`;
    if (skip !== 'hex') { hexIn.value = hex; hexIn.classList.remove('bad'); }
    if (skip !== 'rgb') hexToRgb(hex).forEach((v, i) => { rgbIn[i].value = v; });
    for (const btn of part('swatches').children) btn.classList.toggle('on', btn.dataset.c === hex);
  };
  const pick = (hsv, hex = toHex(hsvToRgb(hsv.h, hsv.s, hsv.v)), skip) => { cur = hsv; draw(hex, skip); set(hex); };
  const pickHex = (hex, skip) => pick(rgbToHsv(...hexToRgb(hex)), hex, skip);
  const show = () => { const hex = get(); cur = rgbToHsv(...hexToRgb(hex)); draw(hex); };

  const wheelAt = e => {
    const r = wheel.getBoundingClientRect(), R = r.width / 2, dx = e.clientX - r.left - R, dy = e.clientY - r.top - R;
    return { h: (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360, s: Math.min(1, Math.hypot(dx, dy) / R), v: cur.v < 0.05 ? 1 : cur.v };
  };
  wheel.onpointerdown = e => { dragging = true; wheel.setPointerCapture(e.pointerId); pick(wheelAt(e)); };
  wheel.onpointermove = e => { if (dragging) pick(wheelAt(e)); };
  wheel.onpointerup = e => { if (dragging) { dragging = false; pick(wheelAt(e)); } };
  bright.oninput = () => pick({ ...cur, v: bright.value / 100 });
  hexIn.oninput = () => {
    const hex = parseHex(hexIn.value);
    hexIn.classList.toggle('bad', !hex && hexIn.value.trim() !== '');
    if (hex) pickHex(hex, 'hex');
  };
  hexIn.onchange = () => { const hex = parseHex(hexIn.value); if (hex) pickHex(hex); else show(); };
  const readRgb = () => {
    const vals = rgbIn.map(el => el.value.trim());
    return vals.some(x => x === '' || isNaN(x)) ? null : toHex(vals.map(x => Math.max(0, Math.min(255, Math.round(+x)))));
  };
  for (const el of rgbIn) {
    el.oninput = () => { const hex = readRgb(); if (hex) pickHex(hex, 'rgb'); };
    el.onchange = () => { const hex = readRgb(); if (hex) pickHex(hex); else show(); };
  }
  part('swatches').onclick = e => { const b = e.target.closest('button'); if (b) pickHex(b.dataset.c); };
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.target.blur(); } });
  return show;
}

// ---------- Your picture and colour ----------
function paintMe() {
  const f = face(myName);
  for (const el of [$('meAvatar'), $('popAvatar'), $('joinAvatar')]) { el.style.background = avatarBg(myName); el.textContent = f; }
  for (const el of [$('me'), $('popName')]) el.style.color = nameColor(myName);
  $('popName').textContent = myName || 'You';
  for (const b of $('facePick').querySelectorAll('button')) b.classList.toggle('on', b.dataset.e === f);
}
function setFace(em) {
  faces[myName] = myPick.face = newPick.face = em;
  showLook();
}
function showLook() {
  paintMe();
  repaintPerson(myName);
  lastColorsKey = '';
}
const myHex = () => own(colors, myName)
  || toHex(getComputedStyle($('meAvatar')).backgroundColor.match(/\d+/g).slice(0, 3).map(Number));
const showMyColour = colourPicker($('myColour'), { get: myHex, set: hex => { colors[myName] = myPick.color = newPick.color = hex; showLook(); } });

// ---------- Saving the look once the picker closes ----------
let lookSent = {};
const lookChanges = () => {
  const color = own(colors, myName), em = own(faces, myName), changes = [];
  if (color && color !== lookSent.color) changes.push(['/color', { color }]);
  if (em && em !== lookSent.face) changes.push(['/face', { face: em }]);
  return changes;
};
function closeColorPop() {
  if ($('colorPop').hidden) return;
  $('colorPop').hidden = true;
  savePick();
  if (!joined) return;
  const changes = lookChanges();
  lookSent = { color: own(colors, myName), face: own(faces, myName) };
  if (changes.length) Promise.all(changes.map(([url, body]) => post(url, body))).then(() => poll());
}
$('facePick').onclick = e => { const b = e.target.closest('button[data-e]'); if (b) setFace(b.dataset.e); };

function toggleColorPop(e) {
  e.stopPropagation();
  if (!$('colorPop').hidden) return closeColorPop();
  $('colorPop').hidden = false;
  lookSent = { color: own(colors, myName), face: own(faces, myName) };
  showMyColour();
}
$('colorPop').onclick = e => e.stopPropagation();
document.addEventListener('click', () => { closeColorPop(); $('emojiPop').hidden = true; $('reactPop').hidden = true; $('gifPop').hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeColorPop(); });
