// ---------- Reading videos' details ----------
const fs = require('fs');
const path = require('path');
const { DL, DATA, ONLY_OWNER, DJ_NAME, secs, songText, writeAtomic } = require('./common');
const { logOut } = require('./log');
const { PREFETCH, MAX_DOWNLOADS, MAX_SECONDS, tooLong, COOKIES } = require('./settings');
const { TOOL_LIMIT, run, startEarly, takeEarly, stopEarly, killTree } = require('./tools');
const { MAIN, NAMES, oneFile, isUpload, elsewhere, siteOf, readsFor, otherLink } = require('./sites');
const room = require('./room');
const songs = require('./songs');

const JS_RUNTIME = Number(process.versions.node.split('.')[0]) >= 22 ? ['--js-runtimes', `node:${process.execPath}`] : [];
const CHANNEL = '%(channel,uploader|)s';
const cleanChannel = c => (c && c !== 'NA' ? String(c).trim().replace(/\s+-\s+Topic$/i, '').slice(0, 100) : '');
const READS_AT_ONCE = 3, LISTS_AT_ONCE = 2;
const reading = { search: 0, list: 0 }, waitingReads = { search: [], list: [] };
const canRead = kind => reading.search + reading.list < READS_AT_ONCE && (kind === 'search' || reading.list < LISTS_AT_ONCE);
function nextRead() {
  for (const kind of ['search', 'list']) while (waitingReads[kind].length && canRead(kind)) waitingReads[kind].shift()();
}
const readArgs = (from, max) => [
  '--encoding', 'utf-8', '--use-extractors', from ? from.reads : MAIN, ...JS_RUNTIME,
  '--flat-playlist', ...(from ? ['--lazy-playlist'] : []), '--yes-playlist', '--playlist-end', String(max),
  '--print', `%(id)s\t%(duration)s\t${CHANNEL}\t%(live_status)s\t%(title)s\t%(playlist_title)s\t%(webpage_url,url|)s`, ...(from ? [] : COOKIES),
];
const searchPage = query => `https://www.youtube.com/results?${new URLSearchParams({ search_query: query, sp: 'EgIQAfABAQ==' })}`;
function readyToSearch() {
  if (!room.listeners.size) return stopEarly();
  if (!reading.search && !sitePaused('main')) startEarly(readArgs(null, songs.RESULTS));
}
setInterval(readyToSearch, secs(2));
function listSongs(target, max, cb, job = {}) {
  if (job.stopped) return;
  const { from } = job, kind = from || target.startsWith('ytsearch') ? 'search' : 'list';
  if (!canRead(kind)) return void waitingReads[kind].push(() => listSongs(target, max, cb, job));
  reading[kind]++;
  const query = !from && !job.again && /^ytsearch\d+:([^]*)/.exec(target)?.[1], what = `yt-dlp reading ${target}`;
  const waiting = query ? takeEarly(searchPage(query), secs(120), what) : null;
  const p = waiting || run('yt-dlp', [...readArgs(from, max), '--', target], secs(120), { what });
  job.stop = () => { job.stopped = true; killTree(p); };
  if (job.stopped) job.stop();
  let stdout = '', finished = false;
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => {
    stdout += d;
    if (!from || finished || stdout.slice(0, stdout.lastIndexOf('\n') + 1).split('\n').filter(l => job.good(parseFloat(l.split('\t')[1]), otherLink(l.split('\t')[6]))).length < job.enough) return;
    stdout = stdout.slice(0, stdout.lastIndexOf('\n'));
    finish(0);
    killTree(p);
  });
  let stderr = '';
  p.stderr.on('data', d => { d = String(d).replace(/^Reading URLs from stdin.*\s*/i, ''); logOut(d); stderr = (stderr + d).slice(-4000); });
  const finish = code => {
    if (finished) return;
    finished = true;
    reading[kind]--;
    setImmediate(nextRead);
    const why = pushback(stderr);
    if (waiting && code !== 0 && !why && !stdout.trim() && !job.stopped) return listSongs(target, max, cb, Object.assign(job, { again: true }));
    if (why) pushedBack(why, job.site);
    const found = [];
    for (const line of stdout.split('\n')) {
      const [id, duration, channel, live, title, playlist, link] = line.trim().split('\t');
      if (from) {
        const url = otherLink(link);
        if (url) found.push({ id: url, url, duration: parseFloat(duration) || 0, channel: cleanChannel(channel), title: title || url });
        continue;
      }
      if (!/^[\w-]{11}$/.test(id || '') || /^\[(Private|Deleted|Unavailable) video\]$/.test(title)) continue;
      found.push({ id, duration: parseFloat(duration) || 0, channel: cleanChannel(channel), title: title || id, live: /^is_(live|upcoming)$/.test(live), playlist: playlist && playlist !== 'NA' ? playlist : '' });
    }
    cb(found, why);
  };
  p.on('error', finish);
  p.on('close', finish);
}

// ---------- Searching a site through its own public search ----------
async function askSite(from, query, max, cb, job) {
  if (!/[\p{L}\p{N}]/u.test(query)) return cb([], null);
  const stop = new AbortController();
  job.stop = () => { job.stopped = true; stop.abort(); };
  let found = null;
  try {
    const r = await fetch(from.ask(query, max), { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(15000)]), headers: { 'User-Agent': 'Couchwave' }, redirect: 'error' });
    if (r.status === 429) pushedBack('rate limit', job.site);
    if (!r.ok) throw new Error(`it answered ${r.status}`);
    found = from.read(await r.json()).map(s => ({ ...s, url: otherLink(s.url) })).filter(s => s.url && s.title)
      .map(s => ({ ...s, id: s.url, title: s.title.trim().slice(0, 300), channel: cleanChannel(s.channel) }));
  } catch (err) { if (!job.stopped) logOut(`searching ${new URL(from.ask('', 1)).host} didn't work: ${err.message}`); }
  if (!job.stopped) cb(found || [], found ? null : 'no answer');
}

// ---------- Disk space ----------
function cleanup() {
  const keep = [room.current, ...room.queue, ...room.trashed()].filter(Boolean)
    .map(q => (q.status === 'downloading' ? q.out : q.status === 'failed' ? null : q.file))
    .concat([room.current, ...room.queue, ...room.trashed()].map(q => q && q.upload))
    .filter(Boolean).map(f => path.basename(f, '.mp4')).concat(require('./uploads').names());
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
const fits = size => freeSpace() - size > MIN_FREE;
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

// ---------- When the site pushes back ----------
const PAUSE_FIRST = secs(60), PAUSE_MOST = secs(900);
const GOOD_AGAIN = 3, REMEMBER_PAUSE = secs(3600);
const slowed = new Map(), recovered = new Map();
const pauseLeft = (site = 'main') => Math.max(0, (slowed.get(site)?.until || 0) - Date.now());
const sitePaused = site => pauseLeft(site) > 0;
function pushedBack(reason, site = 'main') {
  if (sitePaused(site)) return;
  const before = slowed.get(site), lately = recovered.get(site), last = before || (lately && Date.now() - lately.at < REMEMBER_PAUSE ? lately : null);
  const length = last ? Math.min(last.length * 2, PAUSE_MOST) : PAUSE_FIRST;
  slowed.set(site, { length, until: Date.now() + length });
  rememberSites();
  setTimeout(pump, length + 50);
  if (!before) {
    const text = `${NAMES[site]} asked Couchwave to slow down (${reason}), so ${site === 'main' ? '' : 'its '}downloads wait a minute, then go one at a time until a few have worked`;
    room.addLog('server', text);
    logOut(text);
  }
  room.dirty = true;
}
function siteWorks(site = 'main') {
  const slow = slowed.get(site);
  if (!slow || sitePaused(site)) return;
  slow.good = (slow.good || 0) + 1;
  if (slow.good < GOOD_AGAIN) { slow.until = 0; slow.next = Date.now() + secs(10); setTimeout(pump, secs(10) + 50); return rememberSites(); }
  slowed.delete(site);
  recovered.set(site, { length: slow.length, at: Date.now() });
  rememberSites();
  const text = `downloads are back to normal: ${NAMES[site]} is answering again`;
  room.addLog('server', text);
  logOut(text);
  room.dirty = true;
}
const BOT_CHECK = /not a bot|please sign in|protect our community|client challenge|captcha/i;
function pushback(stderr) {
  if (/HTTP Error 429|too many requests|rate-limited by YouTube/i.test(stderr)) return 'rate limit';
  if (BOT_CHECK.test(stderr)) return 'bot check';
  return null;
}

// ---------- Never asking one site for too much ----------
const HOURLY = Number(process.env.COUCHWAVE_HOURLY) || 200, APART = secs(2), started = new Map(), resting = new Set();
const SITES_FILE = path.join(DATA, 'sites.json');
function rememberSites() {
  try { writeAtomic(SITES_FILE, JSON.stringify({ slowed: [...slowed], started: [...started] })); }
  catch (err) { console.error('saving how busy each site is failed:', err.message); }
}
try {
  const saved = JSON.parse(fs.readFileSync(SITES_FILE, 'utf8'));
  for (const [site, s] of saved.slowed) {
    if (!NAMES[site] || !(s.length > 0) || !(s.until >= 0)) continue;
    slowed.set(site, { length: Math.min(s.length, PAUSE_MOST), until: Math.min(s.until, Date.now() + PAUSE_FIRST) });
    setTimeout(() => pump(), pauseLeft(site) + 50);
  }
  for (const [site, times] of saved.started) if (NAMES[site]) started.set(site, times.filter(t => t > 0 && t <= Date.now()));
} catch {}
function canStart(site, place) {
  const now = Date.now(), times = (started.get(site) || []).filter(t => now - t < secs(3600));
  started.set(site, times);
  if (times.length < HOURLY) resting.delete(site);
  if (place < 2) return times.length < HOURLY * 1.5;
  if (times.length >= HOURLY) {
    if (!resting.has(site)) logOut(`${times.length} downloads from ${NAMES[site]} in an hour: only the next two songs download for now, so it doesn't block this computer`);
    resting.add(site);
    return false;
  }
  const wait = APART - (now - (times.at(-1) || 0));
  if (wait > 0) { clearTimeout(nextStart); nextStart = setTimeout(pump, wait + 5); return false; }
  return true;
}
let nextStart = null;

// ---------- How far each download is ----------
const progress = new Map();
let progressSent = '';
function howFar(item, percent, converting) {
  const before = progress.get(item.id), p = Math.max(0, Math.min(99, Math.floor(percent) || 0));
  progress.set(item.id, converting ? { p, converting } : { p: before && !before.converting ? Math.max(before.p, p) : p });
}
function progressNow() {
  for (const id of progress.keys()) if (!room.queue.some(q => q.id === id && q.status === 'downloading')) progress.delete(id);
  return Object.fromEntries(progress);
}
function sendProgress() {
  const now = JSON.stringify(progressNow());
  if (now === progressSent) return;
  progressSent = now;
  room.tell('progress', progressNow());
}

// ---------- Downloads ----------
const running = new Map();
function pump() {
  if (!roomOnDisk()) return;
  const queue = room.queue, ahead = queue.filter(q => !(q.status === 'failed' && !q.retryAt)).slice(0, PREFETCH);
  const next = new Map(), busy = () => queue.filter(q => running.has(q.id) && !isUpload(q));
  for (const site of slowed.keys()) {
    if (sitePaused(site) || Date.now() < (slowed.get(site).next || 0) || busy().some(q => siteOf(q) === site)) continue;
    next.set(site, ahead.filter(q => q.status === 'waiting' && siteOf(q) === site).sort((a, b) => (a.tries || 0) - (b.tries || 0))[0]);
  }
  for (const q of ahead) {
    if (q.status !== 'waiting') continue;
    if (isUpload(q)) {
      const converting = queue.find(x => running.has(x.id) && isUpload(x));
      if (converting && queue.indexOf(converting) < queue.indexOf(q)) continue;
      if (converting) stopDownload(converting);
      download(q);
      continue;
    }
    const i = queue.indexOf(q), site = siteOf(q);
    if (slowed.has(site) && next.get(site) !== q) continue;
    const now = busy();
    if (now.length >= MAX_DOWNLOADS && queue.indexOf(now.at(-1)) < i) continue;
    if (!canStart(site, i)) continue;
    if (now.length >= MAX_DOWNLOADS) {
      const lowest = now.at(-1);
      stopDownload(lowest);
    }
    download(q);
  }
}
function stopDownload(item) {
  const proc = running.get(item.id);
  if (proc) killTree(proc);
  running.delete(item.id);
  progress.delete(item.id);
  item.out = null;
  item.status = 'waiting';
  room.dirty = true;
}

function failReason(err) {
  const msg = ((err.match(/ERROR: .*/g) || []).pop() || '').replace(/^ERROR: (\[[^\]]+\] \S+: )?/, '');
  if (/rate-limited by YouTube/i.test(msg)) return ['Rate limit', false];
  const broke = /HTTP Error (5\d\d)/i.exec(msg);
  if (broke) return [`The site had a problem (${broke[1]})`, false];
  if (/requested format is not available/i.test(msg)) return ['The site didn\'t offer the video', false];
  if (/confirm your age|age.restricted|inappropriate/i.test(msg)) return ['Age-restricted', true];
  if (/drm/i.test(msg)) return ['Copy-protected', true];
  if (/(?:your|this) (?:country|location|region)|geo.?(?:restrict|block)/i.test(msg)) return ['Not available in this country', true];
  if (/subscriber|premium/i.test(msg)) return ['Subscribers only', true];
  if (/registered users|log ?in required|requires? (?:authentication|login|an account)|need to log in/i.test(msg)) return ['Needs an account', true];
  if (/HTTP Error 4(?:04|10)|\bnot found\b|no longer available/i.test(msg)) return ['Not found', true];
  if (/private video/i.test(msg)) return ['Private video', true];
  if (/unavailable|has been removed|not available|does not exist|terminated/i.test(msg)) return ['Unavailable', true];
  if (/members.only|join this channel/i.test(msg)) return ['Members only', true];
  if (/HTTP Error 403/i.test(msg)) return ['Blocked by the site (403)', false];
  if (/HTTP Error 429|too many requests/i.test(msg)) return ['Rate limit', false];
  if (BOT_CHECK.test(msg)) return ['Bot check', false];
  return [msg.slice(0, 80) || 'Download error', false];
}
function failed(item, reason, permanent) {
  item.status = 'failed';
  item.error = reason;
  item.tries = (item.tries || 0) + 1;
  const site = siteOf(item), patient = site && /bot check|rate limit/i.test(reason);
  if (patient) pushedBack(reason.toLowerCase(), site);
  if (!permanent && item.tries <= (patient ? 5 : 2)) { item.retryAt = patient ? Date.now() + pauseLeft(site) : Date.now() + 10000 * item.tries; return; }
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

// ---------- Making a file from anywhere playable in every browser ----------
const CONVERT_LIMIT = TOOL_LIMIT * 6, THREADS = String(Math.max(2, Math.floor(require('os').cpus().length / 4)));
const ONLY_THIS_FILE = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm,avi,mp3,flac,wav,ogg,aac,mpegts,mpeg,mpegvideo,asf,flv,aiff,caf,ape,wv,tta,amr,ac3,eac3,dts,mxf,rm,w64,au,ivf,dsf'];
const CLEAN = ['-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart'];
function convert(item, source, out) {
  const audio = out.replace(/\.mp4$/, '.m4a'), silent = out.replace(/\.mp4$/, '.silent.mp4');
  const step = (name, args, then, length) => {
    const p = run(name, args, CONVERT_LIMIT, { ownGroup: true });
    let text = '', err = '', fin = false;
    running.set(item.id, p);
    p.stdout.on('data', d => {
      if (!length) return void (text += d);
      const at = /out_time_us=(\d+)/.exec(d);
      if (at) howFar(item, at[1] / 1e4 / length, true);
    });
    p.stderr.on('data', d => (err = (err + d).slice(-4000)));
    const end = code => {
      if (fin) return;
      fin = true;
      if (item.removed || item.out !== out) return pump();
      running.delete(item.id);
      room.dirty = true;
      if (code !== 0) logOut(err);
      then(code === 0, text);
      pump();
    };
    p.on('error', () => end(-1));
    p.on('close', end);
  };
  step('ffprobe', ['-v', 'error', ...ONLY_THIS_FILE, '-show_entries', 'stream=index,codec_type,codec_name,pix_fmt,width,height,start_time:stream_disposition=attached_pic:format=duration,start_time', '-of', 'json', source], (ok, text) => {
    let about = {};
    try { about = JSON.parse(text); } catch {}
    const streams = about.streams || [], picture = streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic), sound = streams.find(s => s.codec_type === 'audio');
    if (!ok || (!picture && !sound)) {
      fs.rm(source, { force: true }, () => {});
      return failed(item, 'Not a video or sound file Couchwave can play', true);
    }
    const late = sound && sound.start_time - (about.format?.start_time || 0) > 0.05;
    const known = parseFloat(about.format?.duration) || item.duration || 0;
    if (known) return make(known);
    step('ffprobe', ['-v', 'error', ...ONLY_THIS_FILE, '-select_streams', String((picture || sound).index), '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', source],
      (ok, text) => make(text.split('\n').reduce((most, t) => Math.max(most, parseFloat(t) || 0), 0)));
    function make(length, copy = true) {
      item.duration = length;
      if (!item.duration) return failed(item, "Couldn't read the video length", true);
      if (tooLong(item)) return songs.dropTooLong(item);
      const asIs = picture && picture.codec_name === 'h264' && /^yuvj?420p$/.test(picture.pix_fmt) && Math.min(picture.width || 0, picture.height) <= 1080 && Math.max(picture.width || 0, picture.height) <= 1920 && copy;
      const copySound = sound?.codec_name === 'aac' && !late && copy;
      const x264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-threads', THREADS, '-pix_fmt', 'yuv420p'];
      howFar(item, 0, true);
      step('ffmpeg', ['-y', '-hide_banner', '-nostats', '-progress', 'pipe:1', '-loglevel', 'error', ...ONLY_THIS_FILE, '-i', source,
        ...(picture ? [] : ['-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=1']),
        ...(sound ? ['-map', `0:${sound.index}`, ...(copySound ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2', ...(late ? ['-af', 'aresample=async=1:first_pts=0'] : [])]), ...CLEAN, audio] : []),
        '-map', picture ? `0:${picture.index}` : '1:v',
        ...(!picture ? [...x264, '-g', '10', '-t', String(item.duration)] : asIs ? ['-c:v', 'copy'] : [...x264, '-vf', "scale='if(gt(iw,ih),-2,trunc(min(720,iw)/2)*2)':'if(gt(iw,ih),trunc(min(720,ih)/2)*2,-2)'"]), ...CLEAN, silent], ok => {
        try { if (ok) fs.renameSync(silent, out); } catch (err) { logOut(err.message); ok = false; }
        if (!ok && (asIs || copySound) && !item.removed) return make(length, false);
        if (!ok) return freeSpace() < MIN_FREE ? failed(item, 'Disk full', false) : failed(item, "Couldn't convert it", true);
        Object.assign(item, { file: out, audio: sound ? audio : null, status: 'ready', error: null, tries: 0 });
        if (!sound) item.gain = 1;
        delete item.upload;
        room.save();
        if (!room.saveFailed) fs.rm(source, { force: true }, () => {});
        measureLoudness(item);
      }, item.duration);
    }
  });
}

// ---------- Downloading one song ----------
const STALL_AFTER = secs(300), BIGGEST = (Number(process.env.COUCHWAVE_BIGGEST_MB) || 6000) * 1024 * 1024;
function download(item) {
  const out = path.join(DL, `${item.id}-${Date.now()}.mp4`);
  item.out = out;
  item.status = 'downloading';
  room.dirty = true;
  if (isUpload(item)) {
    if (item.upload && fs.existsSync(item.upload)) return convert(item, item.upload, out);
    return failed(item, 'The file has gone. Add it again', true);
  }
  const other = elsewhere(item);
  const p = run('yt-dlp', [
    '--encoding', 'utf-8', '--use-extractors', readsFor(item.url), ...JS_RUNTIME,
    '--no-playlist', '--playlist-items', '1',
    '--progress', '--newline', '--progress-template', 'download:~%(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s %(info.vcodec)s %(info.acodec)s', '--match-filter', '!is_live',
    '--break-match-filters', `duration <=? ${MAX_SECONDS}`,
    '-S', 'res:720,vcodec:h264,acodec:m4a', '--merge-output-format', 'mp4',
    '-o', out.replace(/%/g, '%%'), '--print', `after_move:%(duration)s\t${CHANNEL}\t%(title)s`, ...(other ? [] : COOKIES), '--', item.url,
  ], 0, { ownGroup: true });
  running.set(item.id, p);
  started.get(siteOf(item))?.push(Date.now());
  rememberSites();
  const prefix = path.basename(out, '.mp4');
  let stdout = '', line = '', sawPicture = false, stderr = '', done = false, size = -1, grewAt = Date.now(), stalled = false, tooBig = false;
  const watch = setInterval(() => {
    let now = 0;
    try { for (const f of fs.readdirSync(DL)) if (f.startsWith(prefix)) now += fs.statSync(path.join(DL, f)).size; } catch {}
    if (other && now > BIGGEST) { tooBig = true; clearInterval(watch); return killTree(p); }
    if (now !== size) { size = now; grewAt = Date.now(); return; }
    if (Date.now() - grewAt < STALL_AFTER) return;
    stalled = true;
    clearInterval(watch);
    logOut(`downloading ${item.url} stalled (nothing new for ${Math.round(STALL_AFTER / secs(60))} minutes): stopped`);
    killTree(p);
  }, secs(15));
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => {
    const lines = (line + d).split('\n');
    line = lines.pop();
    for (const l of lines) {
      const at = /^~(\d+) ([\d.]+) (\S+) (\S+)/.exec(l);
      if (l[0] !== '~') stdout += `${l}\n`;
      if (!at || item.out !== out) continue;
      const part = at[1] / at[2], onlySound = at[3] === 'none';
      if (!onlySound) sawPicture = true;
      howFar(item, onlySound && sawPicture ? 90 + part * 10 : part * (at[4] === 'none' ? 90 : 100));
    }
  });
  p.stderr.on('data', d => { logOut(d); stderr = (stderr + d).slice(-4000); });
  const finish = code => {
    clearInterval(watch);
    stdout += line;
    line = '';
    if (done) return;
    done = true;
    if (item.removed || item.out !== out) return pump();
    running.delete(item.id);
    room.dirty = true;
    const said = stdout.trim().split('\n'), [duration, channel, ...title] = said.slice(said.findLastIndex(l => /^(?:NA|[\d.]+)\t/.test(l))).join(' ').split('\t');
    if (code !== 0 || !title.length) {
      if (stalled) failed(item, 'Download stalled', false);
      else if (tooBig) failed(item, 'Too big to download', true);
      else if (code === 0) failed(item, other && siteOf(item) !== 'twitch' ? 'Nothing to play there' : "Livestreams aren't supported", true);
      else if (code === 101) songs.dropTooLong(item);
      else failed(item, ...failReason(stderr));
      return pump();
    }
    item.error = null; item.tries = 0;
    siteWorks(siteOf(item));
    item.duration = parseFloat(duration) || 0;
    item.title = oneFile(item.url) || title.join('\t');
    if (cleanChannel(channel)) item.channel = cleanChannel(channel);
    const entry = room.log.find(e => e.id === item.id);
    if (entry) { entry.text = `added ${songText(item)}`; room.logRev++; }
    if (other) {
      const source = out.replace(/\.mp4$/, '.source');
      try { fs.renameSync(out, source); } catch (err) { logOut(err.message); failed(item, 'Download error', false); return pump(); }
      return convert(item, source, out);
    }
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

Object.assign(exports, { running, progressNow, sendProgress, busy: () => running.size > 0 || reading.search + reading.list > 0, listSongs, askSite, cleanup, isDiskFull: () => diskFull, fits, sitePaused, pauseLeft, pump, stopDownload, measureLoudness });
