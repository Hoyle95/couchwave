// ---------- Starting Couchwave ----------
const fs = require('fs');
const path = require('path');
const { DATA, secs, writeAtomic, watchUrl } = require('./common');
require('./log');
const { DJ_MAX_SECONDS, lengthText } = require('./settings');
require('./addresses');
require('./logins');
require('./limits');
const room = require('./room');
const presence = require('./presence');
const songs = require('./songs');
const downloads = require('./downloads');
const playback = require('./playback');
const admin = require('./admin');
const { stopAll } = require('./tools');

// ---------- Half-written files from a save that was cut short ----------
try {
  for (const f of fs.readdirSync(DATA)) {
    const file = path.join(DATA, f);
    if (/\.json\.\d+-[0-9a-f]{8}\.tmp$/.test(f) && Date.now() - fs.statSync(file).mtimeMs > 60000) fs.rmSync(file, { force: true });
  }
} catch {}

// ---------- Picking up where it left off ----------
for (const job of room.playlistJobs) songs.readPlaylist(job);
for (const q of [...room.queue, ...room.trashed()]) if (q.status === 'downloading') q.status = 'waiting';
if (room.current && room.current.file && !fs.existsSync(room.current.file)) {
  if (playback.elapsed() < room.current.duration) room.queue.unshift(room.current);
  Object.assign(room, { current: null, paused: false });
  room.skipVotes.clear();
  room.dirty = true;
}
downloads.cleanup();
for (const q of [room.current, ...room.queue]) if (q && q.status === 'ready') downloads.measureLoudness(q);
downloads.pump();
setInterval(() => { downloads.cleanup(); downloads.pump(); }, secs(60));

// ---------- Every second ----------
setInterval(() => {
  playback.tick();
  admin.handleRequests();
  if (room.dirty) room.save();
  else if (room.here.size && Date.now() - room.savedAt > secs(30)) room.save(false);
}, secs(1));

// ---------- The DJ ----------
room.dj = require('./dj')({
  dataDir: DATA,
  maxSeconds: DJ_MAX_SECONDS, maxText: lengthText(DJ_MAX_SECONDS),
  writeAtomic,
  faces: room.faces,
  queue: () => room.queue,
  current: () => room.current,
  history: () => room.history,
  youtubePaused: () => downloads.youtubePaused(),
  lastHere: presence.lastHere,
  mix: id => new Promise(ok => downloads.listSongs(`${watchUrl(id)}&list=RD${id}`, 30, ok)),
  addSong: (url, title, by, logText, about) => { songs.addSong(url, title, by, about); room.addLog(by, logText); downloads.pump(); room.dirty = true; },
  log: (who, text) => { room.addLog(who, text); room.dirty = true; },
  say: (by, text) => { room.addChat(by, text); room.dirty = true; },
});

// ---------- Told to stop (Ctrl+C, systemctl stop, shutting down) ----------
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    room.save();
    stopAll();
    process.exit(0);
  });
}

// ---------- Upkeep and the web server ----------
require('./upkeep');
require('./routes').serve();
