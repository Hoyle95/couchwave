// ---------- Settings ----------
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, CONFIG, ONLY_OWNER, numberOf } = require('./common');
const { fatal } = require('./log');

const DEFAULTS = { port: 3000, votePercent: 60, maxVideoHours: 3, djMaxMinutes: 10, downloadAhead: 20, downloadsAtOnce: 3, allowUploads: true, maxUploadMB: 2000, public: false };
const FIRST_RUN = !fs.existsSync(CONFIG);
if (FIRST_RUN) {
  const fresh = { password: crypto.randomBytes(6).toString('base64url'), ...DEFAULTS };
  fs.writeFileSync(CONFIG, JSON.stringify(fresh, null, 2) + '\n', { mode: ONLY_OWNER.file });
  console.log(`No config.json yet: made one with a random room password and port ${fresh.port}. Change them in config.json.`);
}
let config;
try { config = require(CONFIG) || {}; } catch (err) {
  fatal(`config.json has a mistake in it, so Couchwave can't start (${err.message.replace(`${CONFIG}: `, '').replace(/\s+/g, ' ')}). `
    + 'Text needs "quotes" around it, and every setting but the last needs a comma after it: see docs/INSTALL.md#settings. '
    + 'Fix it and save it: start.cmd and the Linux service start Couchwave again by themselves.');
}
const PASSWORD = String(config.password || '');
const PUBLIC = config.public === true;
if (!PASSWORD && !PUBLIC) fatal('No password set: put one in config.json');
if (PUBLIC) console.log('config.json: "public" is on: there\'s no room password, so anyone who has the address can join');
else if (PASSWORD.length < 8) console.log(`config.json: the room password is short (${PASSWORD.length} characters), so it's easy to guess. Use 8 or more`);

function setting(key, valid, should) {
  if (config[key] == null) return DEFAULTS[key];
  const v = numberOf(config[key]);
  if (Number.isFinite(v) && valid(v)) return v;
  console.log(`config.json: ${key} should be ${should}, not ${JSON.stringify(config[key])}; using ${DEFAULTS[key]}`);
  return DEFAULTS[key];
}
const whole = n => Number.isInteger(n) && n >= 1;
const PORT = setting('port', p => Number.isInteger(p) && p >= 1 && p <= 65535, 'a whole number from 1 to 65535');
const VOTE_PERCENT = setting('votePercent', p => p > 0 && p <= 100, 'a number from 1 to 100');
const MAX_HOURS = setting('maxVideoHours', h => h > 0, 'a number of hours above 0 (like 3, or 1.5)');
const DJ_MAX_MINUTES = setting('djMaxMinutes', m => m > 1, 'a number of minutes above 1 (like 10, or 180 for 3 hours)');
const PREFETCH = setting('downloadAhead', whole, 'a whole number of songs, 1 or more');
const MAX_DOWNLOADS = setting('downloadsAtOnce', whole, 'a whole number, 1 or more');
const MAX_UPLOAD_MB = setting('maxUploadMB', whole, 'a whole number of megabytes, 1 or more (like 2000). To turn adding files off, set "allowUploads" to false');
if (config.allowUploads != null && typeof config.allowUploads !== 'boolean') console.log(`config.json: allowUploads should be true or false, not ${JSON.stringify(config.allowUploads)}; adding files is off until it's fixed`);
const ALLOW_UPLOADS = config.allowUploads == null ? DEFAULTS.allowUploads : config.allowUploads === true;
const MAX_SECONDS = Math.round(MAX_HOURS * 3600);
const DJ_MAX_SECONDS = Math.min(DJ_MAX_MINUTES * 60, MAX_SECONDS);
const lengthText = seconds => {
  const mins = Math.max(1, Math.round(seconds / 60)), h = Math.floor(mins / 60), m = mins % 60;
  return [h && `${h} hour${h === 1 ? '' : 's'}`, m && `${m} minute${m === 1 ? '' : 's'}`].filter(Boolean).join(' ');
};
const MAX_LENGTH_TEXT = lengthText(MAX_HOURS * 3600);
const tooLong = song => song.duration > MAX_SECONDS;

// ---------- Cookies for a signed-in account ----------
const BROWSERS = ['brave', 'chrome', 'chromium', 'edge', 'firefox', 'opera', 'safari', 'vivaldi', 'whale'];
function cookieArgs() {
  const name = config.videoCookies == null && config.youtubeCookies != null ? 'youtubeCookies' : 'videoCookies', v = config[name];
  if (v == null || v === '' || v === false) return [];
  const text = String(v).trim();
  if (BROWSERS.includes(text.toLowerCase())) return ['--cookies-from-browser', text.toLowerCase()];
  const file = path.resolve(ROOT, text);
  if (fs.existsSync(file)) return ['--cookies', file];
  console.log(`config.json: ${name} should be a cookies file that exists (like "data/video-cookies.txt") or a browser (${BROWSERS.join(', ')}), not ${JSON.stringify(v)}; downloading without cookies`);
  return [];
}
const COOKIES = cookieArgs();

// ---------- GIFs in chat (KLIPY) ----------
const GIF_FILTERS = ['off', 'low', 'medium', 'high'];
function gifSettings() {
  const key = config.klipyKey == null ? '' : String(config.klipyKey).trim();
  if (!key) return null;
  if (!/^[\w-]{8,200}$/.test(key)) {
    console.log(`config.json: klipyKey should be the API key from partner.klipy.com (letters and numbers), not ${JSON.stringify(config.klipyKey)}; GIFs are off`);
    return null;
  }
  let filter = String(config.gifFilter ?? 'medium').toLowerCase();
  if (!GIF_FILTERS.includes(filter)) {
    console.log(`config.json: gifFilter should be ${GIF_FILTERS.join(', ')}, not ${JSON.stringify(config.gifFilter)}; using medium`);
    filter = 'medium';
  }
  return { key, filter, api: process.env.COUCHWAVE_KLIPY_URL || 'https://api.klipy.com' };
}
const GIFS = gifSettings();

Object.assign(exports, {
  config, FIRST_RUN, PASSWORD, PUBLIC, PORT, VOTE_PERCENT, PREFETCH, MAX_DOWNLOADS, ALLOW_UPLOADS, MAX_UPLOAD_MB, MAX_SECONDS, MAX_LENGTH_TEXT, DJ_MAX_SECONDS, lengthText, tooLong, COOKIES, GIFS,
});
