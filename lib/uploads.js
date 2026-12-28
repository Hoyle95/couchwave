// ---------- Files people add from their own device ----------
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DL, ONLY_OWNER, secs } = require('./common');
const { ALLOW_UPLOADS, MAX_UPLOAD_MB } = require('./settings');
const { isUpload } = require('./sites');
const room = require('./room');
const songs = require('./songs');
const downloads = require('./downloads');

const PART_MAX = 8 * 1024 * 1024, EACH_WAITING = 10, AT_ONCE = 5, GIVE_UP_AFTER = secs(900), QUIET = secs(120), STILL_GOING = secs(20);
const going = new Map(), added = new Map();
const noteOf = u => `${u.file}.json`;
const drop = u => { going.delete(u.id); for (const f of [u.file, noteOf(u)]) fs.rm(f, { force: true }, () => {}); };
const names = () => [...going.values()].map(u => path.basename(u.file));
setInterval(() => {
  for (const [id, f] of added) if (Date.now() - f.at > GIVE_UP_AFTER) added.delete(id);
  for (const u of going.values()) if (!u.busy && Date.now() - u.at > GIVE_UP_AFTER) drop(u);
}, secs(30));

// ---------- Is it video or sound? The first bytes of a file say what it is ----------
const HEAD = 4096;
const hex = (...starts) => b => starts.some(s => b.subarray(0, s.length / 2).toString('hex') === s);
const at = (offset, ...words) => b => words.includes(b.toString('latin1', offset, offset + words[0].length));
const every = (offset, step) => b => b.length > offset + step * 2 && [0, 1, 2].every(n => b[offset + step * n] === 0x47);
const PICTURE = at(8, 'heic', 'heix', 'heim', 'heis', 'mif1', 'msf1', 'avif', 'avis', 'crx ');
const KINDS = [
  b => at(4, 'ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot')(b) && !(at(4, 'ftyp')(b) && PICTURE(b)),
  b => at(0, 'RIFF', 'RF64')(b) && at(8, 'AVI ', 'WAVE')(b), b => at(0, 'FORM')(b) && at(8, 'AIFF', 'AIFC')(b),
  hex('1a45dfa3', '000001ba', '000001b3', '3026b2758e66cf11', '0b77', '7ffe8001', 'fe7f0180', '060e2b34', '72696666'),
  at(0, 'OggS', 'fLaC', 'caff', 'MAC ', 'wvpk', '.RMF', 'TTA1', 'DKIF', 'DSD ', '.snd'), at(0, 'ID3', 'FLV'), at(0, '#!AMR'),
  every(0, 188), every(4, 192),
  b => { const i = b.findIndex(x => x); return i >= 0 && b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0 && (b[i + 1] & 0x18) !== 8 && ((b[i + 1] & 6) === 2 || (b[i + 1] & 6) === 4 || (b[i + 1] & 0xf6) === 0xf0); },
];
const isMedia = head => KINDS.some(is => is(head));

// ---------- Carrying on with what was being sent before a restart ----------
try {
  for (const f of fs.readdirSync(DL)) {
    const id = /^upload-([0-9a-f]{24})\.json$/.exec(f)?.[1];
    if (!id) continue;
    const file = path.join(DL, `upload-${id}`);
    try {
      const { who, title, size } = JSON.parse(fs.readFileSync(path.join(DL, f), 'utf8')), got = fs.statSync(file).size;
      if (typeof who !== 'string' || typeof title !== 'string' || !(got < size)) throw new Error('nothing to carry on with');
      const head = Buffer.alloc(Math.min(HEAD, got)), fd = fs.openSync(file, 'r');
      try { fs.readSync(fd, head, 0, head.length, 0); } finally { fs.closeSync(fd); }
      going.set(id, { id, who, title, size, got, file, at: Date.now(), busy: false, head });
    } catch { fs.rmSync(path.join(DL, f), { force: true }); }
  }
} catch {}

function begin(who, name, size) {
  if (!ALLOW_UPLOADS) return { status: 403, text: 'Adding files is off on this Couchwave' };
  if (!Number.isSafeInteger(size) || size < 1) return { status: 400, text: 'That file is empty' };
  if (size > MAX_UPLOAD_MB * 1024 * 1024) return { status: 413, text: `That file is too big: the most is ${MAX_UPLOAD_MB} MB` };
  for (const u of going.values()) if (u.who === who && !u.busy && Date.now() - u.at > STILL_GOING) drop(u);
  if ([...going.values()].some(u => u.who === who && !u.stopped)) return { status: 409, text: 'Your last file is still being added. Try again in a moment' };
  if (going.size >= AT_ONCE) {
    const quiet = [...going.values()].filter(u => !u.busy && Date.now() - u.at > QUIET).sort((a, b) => a.at - b.at)[0];
    if (quiet) drop(quiet);
  }
  if (going.size >= AT_ONCE) return { status: 503, text: 'Lots of files are being added right now. Try again in a few minutes' };
  if (room.queue.filter(q => q.by === who && isUpload(q)).length >= EACH_WAITING) return { status: 409, text: `You have ${EACH_WAITING} files in the queue, the most one person can. Add more once some have played` };
  const sizeOf = f => { try { return fs.statSync(f).size; } catch { return 0; } };
  const coming = [...going.values()].reduce((n, u) => n + u.size * 2 - u.got, 0) + room.queue.reduce((n, q) => n + (q.upload ? sizeOf(q.upload) : 0), 0);
  if (!downloads.fits(size * 2 + coming)) return { status: 507, text: 'The computer running Couchwave doesn\'t have enough disk space for that file' };
  const id = crypto.randomBytes(12).toString('hex');
  const title = String(name || '').replace(/\p{Cc}+/gu, ' ').split(/[\\/]/).pop().replace(/\.[^.\s]{1,5}$/, '').trim().slice(0, 150) || 'A file';
  const u = { id, who, title, size, got: 0, file: path.join(DL, `upload-${id}`), at: Date.now(), busy: false, head: Buffer.alloc(0) };
  try { fs.writeFileSync(u.file, '', { mode: ONLY_OWNER.file }); fs.writeFileSync(noteOf(u), JSON.stringify({ who, title, size }), { mode: ONLY_OWNER.file }); } catch (err) { console.error('starting an upload failed:', err.message); return { status: 503, text: 'Couldn\'t save that file. Try again in a moment' }; }
  going.set(id, u);
  return { id };
}
const expects = (who, id) => (going.get(id) || added.get(id))?.who === who;
async function part(who, id, at, bytes) {
  const u = going.get(id);
  if (!u && added.get(id)?.who === who) return { status: 204, added: true };
  if (!u || u.who !== who) return { status: 404, text: 'That file stopped being added. Add it again' };
  if (u.busy || !(at >= 0 && at <= u.got) || !bytes.length || at + bytes.length > u.size) return { status: 409, text: 'Part of that file went missing. Add it again' };
  bytes = bytes.subarray(u.got - at);
  if (!bytes.length) return { status: 204 };
  if (u.head.length < HEAD) {
    u.head = Buffer.concat([u.head, bytes.subarray(0, HEAD - u.head.length)]);
    if ((u.head.length >= HEAD || u.got + bytes.length === u.size) && !isMedia(u.head)) { drop(u); return { status: 415, text: 'That isn\'t a video or sound file Couchwave can play or convert' }; }
  }
  u.busy = true;
  try { await fs.promises.appendFile(u.file, bytes); }
  catch (err) { drop(u); console.error('saving an upload failed:', err.message); return { status: 503, text: 'Couldn\'t save that file. Try again in a moment' }; }
  u.busy = false;
  if (u.stopped) { drop(u); return { status: 404, text: 'That file stopped being added. Add it again' }; }
  u.at = Date.now();
  u.got += bytes.length;
  if (u.got < u.size) return { status: 204 };
  const full = songs.noRoomFor(who);
  if (full) { drop(u); return { status: 409, text: full }; }
  const item = songs.addSong(`upload:${id}`, u.title, who);
  item.upload = u.file;
  going.delete(id);
  added.set(id, { who, at: Date.now() });
  fs.rm(noteOf(u), { force: true }, () => {});
  room.addLog(who, `added the file "${u.title}"`, item.id);
  downloads.pump();
  return { status: 204, added: true };
}
function cancel(who, id) {
  const u = going.get(id);
  if (!u || u.who !== who) return;
  if (u.busy) u.stopped = true; else drop(u);
}

Object.assign(exports, { PART_MAX, expects, begin, part, cancel, names });
