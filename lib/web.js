// ---------- Sending songs ----------
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { pipeline } = require('stream');
const { WEB, secs } = require('./common');
const { GIFS } = require('./settings');
const { fillPage } = require('./sites/all');

const PACE_BURST = 20, PACE_BURST_SOUND = 8, PACE_BURST_SKIPPED = 3, SKIPS_START = 2 * 1024 * 1024, PACE_SPEEDUP = 3, PACE_MIN = 256 * 1024, PACE_MIN_SOUND = 64 * 1024, PACE_AHEAD = 1024 * 1024;
async function indexEnd(file) {
  let handle;
  try {
    handle = await fs.promises.open(file);
    const head = Buffer.alloc(8);
    for (let at = 0, i = 0; i < 4; i++) {
      if ((await handle.read(head, 0, 8, at)).bytesRead < 8) return 0;
      const size = head.readUInt32BE(0);
      if (size < 8) return 0;
      at += size;
      if (head.toString('latin1', 4) === 'moov') return at;
    }
  } catch {} finally { await handle?.close().catch(() => {}); }
  return 0;
}
async function paced(req, stream, res, rate, burst) {
  let credit = burst, last = Date.now(), gone = false, wake = () => {};
  whenGone(req, res, () => { gone = true; stream.destroy(); wake(); });
  const drained = () => new Promise(r => { wake = () => r(); res.once('drain', r); });
  try {
    for await (const chunk of stream) {
      if (credit < 0) await new Promise(r => setTimeout(r, -credit / rate * 1000));
      if (gone) return;
      if (!res.write(chunk)) await drained();
      const now = Date.now();
      credit = Math.min(credit + (now - last) / 1000 * rate, Math.max(credit, rate)) - chunk.length;
      last = now;
    }
    res.end();
  } catch { res.destroy(); }
}

function sendFile(req, res, file, type, duration, playingAt = 0, ahead = false) {
  if (!file) { res.writeHead(404); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(404); return res.end(); }
    const size = st.size;
    const bitrate = duration > 0 ? size / duration : 0;
    const send = async opts => {
      const sound = type.startsWith('audio/'), index = bitrate ? Math.max(0, await indexEnd(file) - (opts?.start || 0)) : 0;
      const indexOnly = index && playingAt * bitrate > SKIPS_START;
      const burst = indexOnly ? bitrate * PACE_BURST_SKIPPED : bitrate * (sound ? PACE_BURST_SOUND : PACE_BURST);
      const stream = fs.createReadStream(file, opts);
      if (!bitrate) { whenGone(req, res, () => stream.destroy()); return void pipeline(stream, res, () => {}); }
      if (ahead) return void paced(req, stream, res, PACE_AHEAD, 4 * PACE_AHEAD);
      paced(req, stream, res, Math.max(sound ? PACE_MIN_SOUND : PACE_MIN, bitrate * PACE_SPEEDUP), burst + index);
    };
    const etag = `"${size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const keep = { 'Cache-Control': 'private, no-cache', ETag: etag, 'Last-Modified': st.mtime.toUTCString() };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, keep); return res.end(); }
    const ifRange = req.headers['if-range'];
    const m = !ifRange || ifRange === etag ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '') : null;
    if (!m || (!m[1] && !m[2])) {
      res.writeHead(200, { ...keep, 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
      return send();
    }
    let start, end;
    if (!m[1]) { start = Math.max(0, size - +m[2]); end = size - 1; }
    else { start = +m[1]; end = m[2] ? Math.min(+m[2], size - 1) : size - 1; }
    if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, {
      ...keep, 'Content-Type': type, 'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1,
    });
    send({ start, end });
  });
}

// ---------- Sending the page ----------
const STATIC_TYPES = {
  '.html': ['text/html; charset=utf-8', 'no-cache'], '.css': ['text/css; charset=utf-8', 'no-cache'],
  '.js': ['text/javascript; charset=utf-8', 'no-cache'],
  '.png': ['image/png', 'max-age=86400'], '.woff2': ['font/woff2', 'max-age=2592000'],
};
const packed = new Map();
const encodingFor = req => { const a = String(req.headers['accept-encoding'] || ''); return /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : null; };
function sendStatic(req, res, name, headers = {}, version = '') {
  const isPage = name === 'index.html', id = isPage || version ? pageId() : '';
  const [type, usual] = STATIC_TYPES[path.extname(name)], cache = version && version === id ? 'max-age=31536000, immutable' : usual;
  const file = path.join(WEB, name);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}${isPage ? `-${id}` : ''}"`;
    const base = { 'Content-Type': type, 'Cache-Control': cache, ETag: etag, Vary: 'Accept-Encoding', ...headers };
    if (String(req.headers['if-none-match'] || '').split(',').some(t => t.trim().replace(/^W\//, '') === etag)) { res.writeHead(304, base); return res.end(); }
    if (!type.startsWith('text/')) {
      res.writeHead(200, { ...base, 'Content-Length': st.size });
      return void pipeline(fs.createReadStream(file), res, () => {});
    }
    const send = p => {
      const enc = encodingFor(req), body = enc ? p[enc] : p.raw;
      res.writeHead(200, { ...base, 'Content-Length': body.length, ...(enc ? { 'Content-Encoding': enc } : {}) });
      res.end(body);
    };
    const p = packed.get(name);
    if (p && p.etag === etag) return send(p);
    fs.readFile(file, (err, raw) => {
      if (err) { res.writeHead(404); return res.end(); }
      if (isPage) raw = Buffer.from(fillPage(raw.toString()).replace(/((?:href|src)="\/(?:css|js)\/[\w-]+\.(?:css|js))"/g, `$1?v=${id}"`));
      const fresh = { etag, raw, gzip: zlib.gzipSync(raw, { level: 9 }), br: zlib.brotliCompressSync(raw) };
      packed.set(name, fresh);
      send(fresh);
    });
  });
}

// ---------- Which page this is, so open tabs know when it has changed ----------
const page = { id: '', files: '', changing: '', looked: 0 };
function pageId() {
  if (Date.now() - page.looked < secs(5)) return page.id;
  page.looked = Date.now();
  try {
    const names = ['index.html', ...['css', 'js'].flatMap(dir => fs.readdirSync(path.join(WEB, dir)).sort().map(f => `${dir}/${f}`))];
    const files = names.map(n => { const st = fs.statSync(path.join(WEB, n)); return `${n} ${st.size} ${st.mtimeMs}`; }).join('\n');
    if (files === page.files) return page.id;
    if (page.id && files !== page.changing) { page.changing = files; return page.id; }
    const hash = crypto.createHash('sha256');
    for (const n of names) { const file = fs.readFileSync(path.join(WEB, n)); hash.update(n).update(n === 'index.html' ? fillPage(file.toString()) : file); }
    Object.assign(page, { id: hash.digest('hex').slice(0, 16), files });
  } catch {}
  return page.id;
}

const MANIFEST = JSON.stringify({
  name: 'Couchwave', short_name: 'Couchwave', start_url: '/', scope: '/', display: 'standalone',
  background_color: '#0d0d0f', theme_color: '#0d0d0f',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
});

// ---------- Security headers ----------
const GIF_MEDIA = 'https://static.klipy.com https://static1.klipy.com https://static2.klipy.com';
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "style-src-elem 'self'",
  "style-src-attr 'unsafe-inline'", `img-src 'self' data: https://i.ytimg.com ${GIF_MEDIA}`, "media-src 'self' blob:",
  `connect-src 'self'${GIFS ? ' ' + new URL(GIFS.api).origin : ''}`, "font-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'none'",
  "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
};

// ---------- JSON ----------
function sendJson(req, res, obj, status = 200) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
  let body = Buffer.from(JSON.stringify(obj));
  if (body.length > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
    body = zlib.gzipSync(body);
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, { ...headers, 'Content-Length': body.length });
  res.end(body);
}
function readBytes(req, max, cb) {
  const parts = [];
  let size = 0, tooBig = false;
  req.on('data', d => {
    if (tooBig) return;
    size += d.length;
    if (size > max) { tooBig = true; parts.length = 0; req.tooBig(); } else parts.push(d);
  });
  req.on('end', () => { if (!tooBig) Promise.resolve(cb(Buffer.concat(parts))).catch(req.failed); });
}
function readJson(req, max, cb) {
  let body = '', tooBig = false;
  req.setEncoding('utf8');
  req.on('data', d => {
    if (tooBig) return;
    body += d;
    if (body.length > max) { tooBig = true; body = ''; req.tooBig(); }
  });
  req.on('end', () => {
    if (tooBig) return;
    let data;
    try { data = JSON.parse(body); } catch {}
    try { Promise.resolve(cb(data && typeof data === 'object' && !Array.isArray(data) ? data : {})).catch(req.failed); } catch (err) { req.failed(err); }
  });
}

// ---------- When whoever asked leaves before the answer ----------
function whenGone(req, res, cb) {
  const socket = req.socket;
  const closed = () => {
    socket.off('close', closed);
    res.off('close', closed);
    if (!res.writableFinished) cb();
  };
  if (socket.destroyed || res.destroyed) return closed();
  socket.on('close', closed);
  res.on('close', closed);
}

Object.assign(exports, { sendFile, sendStatic, pageId, MANIFEST, SECURITY_HEADERS, sendJson, readBytes, readJson, whenGone });
