// ---------- Reading YouTube ----------
const fs = require('fs');
const path = require('path');
const { DL, ONLY_OWNER, DJ_NAME, secs, songText } = require('./common');
const { logOut } = require('./log');
const { PREFETCH, MAX_DOWNLOADS, MAX_SECONDS, tooLong, COOKIES } = require('./settings');
const { TOOL_LIMIT, run, killTree } = require('./tools');
const room = require('./room');
const songs = require('./songs');

const ONLY_YOUTUBE = ['--use-extractors', 'youtube.*'];
const JS_RUNTIME = Number(process.versions.node.split('.')[0]) >= 22 ? ['--js-runtimes', `node:${process.execPath}`] : [];
const CHANNEL = '%(channel,uploader|)s';
const cleanChannel = c => (c && c !== 'NA' ? String(c).trim().replace(/\s+-\s+Topic$/i, '').slice(0, 100) : '');
const READS_AT_ONCE = 3, LISTS_AT_ONCE = 2;
const reading = { search: 0, list: 0 }, waitingReads = { search: [], list: [] };
const canRead = kind => reading.search + reading.list < READS_AT_ONCE && (kind === 'search' || reading.list < LISTS_AT_ONCE);
function nextRead() {
  for (const kind of ['search', 'list']) while (waitingReads[kind].length && canRead(kind)) waitingReads[kind].shift()();
}
function listSongs(target, max, cb, job = {}) {
  if (job.stopped) return;
  const kind = target.startsWith('ytsearch') ? 'search' : 'list';
  if (!canRead(kind)) return void waitingReads[kind].push(() => listSongs(target, max, cb, job));
  reading[kind]++;
  const p = run('yt-dlp', [
    '--encoding', 'utf-8', ...ONLY_YOUTUBE, ...JS_RUNTIME,
    '--flat-playlist', '--yes-playlist', '--playlist-end', String(max),
    '--print', `%(id)s\t%(duration)s\t${CHANNEL}\t%(live_status)s\t%(title)s\t%(playlist_title)s`, ...COOKIES, '--', target,
  ], secs(120), { what: `yt-dlp reading ${target}` });
  job.stop = () => { job.stopped = true; killTree(p); };
  if (job.stopped) job.stop();
  let stdout = '', finished = false;
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => (stdout += d));
  let stderr = '';
  p.stderr.on('data', d => { logOut(d); stderr = (stderr + d).slice(-4000); });
  const finish = () => {
    if (finished) return;
    finished = true;
    reading[kind]--;
    setImmediate(nextRead);
    const why = pushback(stderr);
    if (why) pushedBack(why);
    const found = [];
    for (const line of stdout.split('\n')) {
      const [id, duration, channel, live, title, playlist] = line.trim().split('\t');
      if (!/^[\w-]{11}$/.test(id || '') || /^\[(Private|Deleted|Unavailable) video\]$/.test(title)) continue;
      found.push({ id, duration: parseFloat(duration) || 0, channel: cleanChannel(channel), title: title || id, live: /^is_(live|upcoming)$/.test(live), playlist: playlist && playlist !== 'NA' ? playlist : '' });
    }
    cb(found, why);
  };
  p.on('error', finish);
  p.on('close', finish);
}

// ---------- Disk space ----------
function cleanup() {
  const keep = [room.current, ...room.queue, ...room.trashed()].filter(Boolean)
    .map(q => (q.status === 'downloading' ? q.out : q.status === 'failed' ? null : q.file))
    .filter(Boolean).map(f => path.basename(f, '.mp4'));
  let files;
  try { files = fs.readdirSync(DL); } catch (err) {
    if (err.code !== 'ENOENT') return;
    try { fs.mkdirSync(DL, { recursive: true, mode: ONLY_OWNER.dir }); } catch {}
    files = [];
  }
  for (const q of room.queue) {
    if (q.status !== 'ready' || !q.file || files.includes(path.basename(q.file))) continue;
    Object.assign(q, { status: 'waiting', out: null, file: null, audio: null });
    room.dirty = true;
  }
  for (const f of files) {
    if (!keep.some(k => f.startsWith(k))) fs.rm(path.join(DL, f), { force: true }, () => {});
  }
}
const MIN_FREE = 2 * 1024 ** 3;
let diskFull = false;
function freeSpace() {
  if (process.env.COUCHWAVE_FAKE_FREE_DISK) return Number(process.env.COUCHWAVE_FAKE_FREE_DISK);
  try { const s = fs.statfsSync(DL); return s.bavail * s.bsize; } catch { return Infinity; }
}
function roomOnDisk() {
  const full = freeSpace() < MIN_FREE;
  if (full !== diskFull) {
    diskFull = full;
    const text = full ? 'paused downloads: this computer has less than 2 GB of disk space left' : 'downloads are back on: there is enough disk space again';
    room.addLog('server', text);
    logOut(text);
    room.dirty = true;
  }
  return !full;
}

// ---------- When YouTube pushes back ----------
const PAUSE_FIRST = secs(60), PAUSE_MOST = secs(900);
let pausedUntil = 0, pauseFor = 0, carefully = false, pauseTimer = null;
const youtubePaused = () => Date.now() < pausedUntil;
const pauseLeft = () => Math.max(0, pausedUntil - Date.now());
function pushedBack(reason) {
  if (youtubePaused()) return;
  pauseFor = carefully ? Math.min(pauseFor * 2, PAUSE_MOST) : PAUSE_FIRST;
  pausedUntil = Date.now() + pauseFor;
  clearTimeout(pauseTimer);
  pauseTimer = setTimeout(pump, pauseFor + 50);
  if (!carefully) {
    const text = `YouTube asked Couchwave to slow down (${reason}), so downloads wait a minute, then go one at a time until one works`;
    room.addLog('server', text);
    logOut(text);
  }
  carefully = true;
  room.dirty = true;
}
function youtubeWorks() {
  if (!carefully) return;
  carefully = false; pauseFor = 0; pausedUntil = 0;
  const text = 'downloads are back to normal: YouTube is answering again';
  room.addLog('server', text);
  logOut(text);
  room.dirty = true;
}
function pushback(stderr) {
  if (/HTTP Error 429|too many requests|rate-limited by YouTube/i.test(stderr)) return 'YouTube rate limit';
  if (/not a bot|please sign in|protect our community/i.test(stderr)) return 'YouTube bot check';
  return null;
}

// ---------- Downloads ----------
const running = new Map();
function pump() {
  if (!roomOnDisk() || youtubePaused()) return;
  const queue = room.queue, ahead = queue.filter(q => !(q.status === 'failed' && !q.retryAt)).slice(0, PREFETCH);
  if (carefully) {
    const next = ahead.filter(q => q.status === 'waiting').sort((a, b) => (a.tries || 0) - (b.tries || 0))[0];
    if (next && !running.size) download(next);
    return;
  }
  for (const q of ahead) {
    if (q.status !== 'waiting') continue;
    const i = queue.indexOf(q);
    if (running.size >= MAX_DOWNLOADS) {
      const lowest = [...running.keys()].map(id => queue.find(x => x.id === id)).filter(Boolean)
        .sort((a, b) => queue.indexOf(b) - queue.indexOf(a))[0];
      if (!lowest || queue.indexOf(lowest) < i) break;
      stopDownload(lowest);
    }
    download(q);
  }
}
function stopDownload(item) {
  const proc = running.get(item.id);
  if (proc) killTree(proc);
  running.delete(item.id);
  item.out = null;
  item.status = 'waiting';
  room.dirty = true;
}

function failReason(err) {
  const msg = ((err.match(/ERROR: .*/g) || []).pop() || '').replace(/^ERROR: (\[\w+\] [\w-]+: )?/, '');
  if (/rate-limited by YouTube/i.test(msg)) return ['YouTube rate limit', false];
  const broke = /HTTP Error (5\d\d)/i.exec(msg);
  if (broke) return [`YouTube had a problem (${broke[1]})`, false];
  if (/requested format is not available/i.test(msg)) return ['YouTube didn\'t offer the video', false];
  if (/confirm your age|age.restricted|inappropriate/i.test(msg)) return ['Age-restricted', true];
  if (/private video/i.test(msg)) return ['Private video', true];
  if (/unavailable|has been removed|not available|does not exist|terminated/i.test(msg)) return ['Unavailable', true];
  if (/members.only|join this channel/i.test(msg)) return ['Members only', true];
  if (/HTTP Error 403/i.test(msg)) return ['Blocked by YouTube (403)', false];
  if (/HTTP Error 429|too many requests/i.test(msg)) return ['YouTube rate limit', false];
  if (/not a bot|please sign in|protect our community/i.test(msg)) return ['YouTube bot check', false];
  return [msg.slice(0, 80) || 'Download error', false];
}
function failed(item, reason, permanent) {
  item.status = 'failed';
  item.error = reason;
  item.tries = (item.tries || 0) + 1;
  const patient = /bot check|rate limit/.test(reason);
  if (patient) pushedBack(reason);
  if (!permanent && item.tries <= (patient ? 5 : 2)) { item.retryAt = patient ? pausedUntil : Date.now() + 10000 * item.tries; return; }
  item.retryAt = null;
  if (songs.isDjSong(item) && room.queue.includes(item)) return songs.removeFromQueue(item, DJ_NAME, `dropped "${item.title}": it couldn't be downloaded (${reason})`);
  room.addLog(item.by, `couldn't download "${item.title}" (${reason})`);
}

function probeDuration(file, cb) {
  const p = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], TOOL_LIMIT);
  let out = '', fin = false;
  const end = () => { if (fin) return; fin = true; cb(parseFloat(out) || 0); };
  p.stdout.on('data', d => (out += d));
  p.on('error', end);
  p.on('close', end);
}

// ---------- Loudness ----------
const TARGET_LUFS = -14;
const MEASURE = ['-map', '0:a:0', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'];
function gainFrom(ffmpegOutput) {
  const lufs = parseFloat((/I:\s+(-?[\d.]+) LUFS/.exec(ffmpegOutput) || [])[1]);
  return Number.isFinite(lufs) ? Math.max(0.1, Math.min(1, Math.round(10 ** ((TARGET_LUFS - lufs) / 20) * 1000) / 1000)) : 1;
}
const MEASURES_AT_ONCE = 2, waitingMeasures = [];
let measuring = 0;
function measureLoudness(item) {
  const file = item.audio || item.file;
  if (!file || item.gain != null || ![room.current, ...room.queue, ...room.trashed()].includes(item)) return;
  if (measuring >= MEASURES_AT_ONCE) return void waitingMeasures.push(item);
  measuring++;
  const p = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, ...MEASURE], TOOL_LIMIT);
  let err = '', fin = false;
  p.stderr.on('data', d => (err = (err + d).slice(-8000)));
  const end = () => {
    if (fin) return;
    fin = true;
    measuring--;
    item.gain = gainFrom(err);
    room.dirty = true;
    while (waitingMeasures.length && measuring < MEASURES_AT_ONCE) measureLoudness(waitingMeasures.shift());
  };
  p.on('error', end);
  p.on('close', end);
}

// ---------- Downloading one song ----------
const STALL_AFTER = secs(300);
function download(item) {
  const out = path.join(DL, `${item.id}-${Date.now()}.mp4`);
  item.out = out;
  item.status = 'downloading';
  room.dirty = true;
  const p = run('yt-dlp', [
    '--encoding', 'utf-8', ...ONLY_YOUTUBE, ...JS_RUNTIME,
    '--no-playlist', '--playlist-items', '1',
    '--no-progress', '--match-filter', '!is_live',
    '--break-match-filters', `duration <=? ${MAX_SECONDS}`,
    '-S', 'res:720,vcodec:h264,acodec:m4a', '--merge-output-format', 'mp4',
    '-o', out.replace(/%/g, '%%'), '--print', `after_move:%(duration)s\t${CHANNEL}\t%(title)s`, ...COOKIES, '--', item.url,
  ], 0, { ownGroup: true });
  running.set(item.id, p);
  const prefix = path.basename(out, '.mp4');
  let stdout = '', stderr = '', done = false, size = -1, grewAt = Date.now(), stalled = false;
  const watch = setInterval(() => {
    let now = 0;
    try { for (const f of fs.readdirSync(DL)) if (f.startsWith(prefix)) now += fs.statSync(path.join(DL, f)).size; } catch {}
    if (now !== size) { size = now; grewAt = Date.now(); return; }
    if (Date.now() - grewAt < STALL_AFTER) return;
    stalled = true;
    clearInterval(watch);
    logOut(`downloading ${item.url} stalled (nothing new for ${Math.round(STALL_AFTER / secs(60))} minutes): stopped`);
    killTree(p);
  }, secs(15));
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => (stdout += d));
  p.stderr.on('data', d => { logOut(d); stderr = (stderr + d).slice(-4000); });
  const finish = code => {
    clearInterval(watch);
    if (done) return;
    done = true;
    if (item.removed || item.out !== out) return pump();
    running.delete(item.id);
    room.dirty = true;
    const [duration, channel, ...title] = (stdout.trim().split('\n').pop() || '').split('\t');
    if (code !== 0 || !title.length) {
      if (stalled) failed(item, 'Download stalled', false);
      else if (code === 0) failed(item, "Livestreams aren't supported", true);
      else if (code === 101) songs.dropTooLong(item);
      else failed(item, ...failReason(stderr));
      return pump();
    }
    item.error = null; item.tries = 0;
    youtubeWorks();
    item.duration = parseFloat(duration) || 0;
    item.title = title.join('\t');
    if (cleanChannel(channel)) item.channel = cleanChannel(channel);
    const entry = room.log.find(e => e.id === item.id);
    if (entry) { entry.text = `added ${songText(item)}`; room.logRev++; }
    item.file = out;
    const audio = out.replace(/\.mp4$/, '.m4a'), silent = out.replace(/\.mp4$/, '.silent.mp4');
    const ffmpeg = (args, then) => {
      const f = run('ffmpeg', args, TOOL_LIMIT);
      let err = '', fin = false;
      f.stderr.on('data', d => (err = (err + d).slice(-8000)));
      const end = code => { if (fin) return; fin = true; if (code !== 0) logOut(err); then(code === 0, err, f.timedOut); };
      f.on('error', () => end(-1));
      f.on('close', end);
    };
    let fDone = false;
    const ready = ok => {
      if (fDone) return;
      fDone = true;
      if (item.out !== out) return;
      if (ok) item.audio = audio;
      const isReady = () => {
        if (item.out !== out) return;
        if (!item.duration) { failed(item, "Couldn't read the video length", true); return pump(); }
        if (tooLong(item)) {
          fs.rm(out, () => {}); if (item.audio) fs.rm(item.audio, () => {});
          delete item.file; delete item.audio;
          songs.dropTooLong(item); return pump();
        }
        item.status = 'ready';
        room.dirty = true;
        measureLoudness(item);
        pump();
      };
      if (item.duration) isReady();
      else probeDuration(out, d => { item.duration = d; isReady(); });
    };
    const split = ['-map', '0:a:0', '-c:a', 'copy', '-movflags', '+faststart', audio, '-map', '0:v:0', '-c:v', 'copy', '-movflags', '+faststart', silent];
    ffmpeg(['-y', '-hide_banner', '-nostats', '-i', out, ...split, ...MEASURE], (ok, err, timedOut) => {
      if (ok && item.out === out) { try { fs.renameSync(silent, out); } catch (e) { logOut(`couldn't take the sound out of ${path.basename(out)}, so it's sent with it: ${e.message}`); } }
      fs.rm(silent, { force: true }, () => {});
      if (ok) { item.gain = gainFrom(err); return ready(true); }
      if (timedOut) { item.gain = 1; return ready(false); }
      ffmpeg(['-y', '-loglevel', 'error', '-i', out, '-vn', '-c:a', 'copy', '-movflags', '+faststart', audio], ready);
    });
    pump();
  };
  p.on('error', () => finish(-1));
  p.on('close', finish);
}

Object.assign(exports, { running, busy: () => running.size > 0 || reading.search + reading.list > 0, listSongs, cleanup, isDiskFull: () => diskFull, youtubePaused, pauseLeft, pump, stopDownload, measureLoudness });
