// ---------- Everything Couchwave remembers, in one file: data/couchwave.db ----------
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA, secs } = require('./common');

const DB = path.join(DATA, 'couchwave.db'), BACKUPS = path.join(DATA, 'backups'), FORMAT = 1;
const say = text => (process.argv[2] ? console.log(text) : require('./log').logOut(text));
const stop = text => { if (!process.argv[2]) require('./log').fatal(text); console.log(text); process.exit(1); };

// ---------- Opening it ----------
let db = null, writes = 0, changing = false;
function sqlite() {
  const warn = process.emitWarning;
  process.emitWarning = (w, ...more) => (/SQLite/.test(w) ? undefined : warn.call(process, w, ...more));
  try { return require('node:sqlite'); }
  catch { return stop(`Couchwave needs Node.js 22.13 or newer, and this is ${process.versions.node}. Update Node.js, then start Couchwave again. Nothing was changed.`); }
  finally { process.emitWarning = warn; }
}
const hasBackup = () => { try { return fs.readdirSync(BACKUPS).some(n => fs.existsSync(path.join(BACKUPS, n, 'couchwave.db'))); } catch { return false; } };
const emptied = file => { try { return fs.statSync(file).size === 0; } catch { return false; } };
const EXTRAS = ['-wal', '-shm', '-journal'];
const dropExtras = file => { for (const e of EXTRAS) fs.rmSync(file + e, { force: true }); };
function putBackFromBackup(file) {
  const start = Buffer.alloc(20);
  let fd;
  try { fd = fs.openSync(file, 'r'); fs.readSync(fd, start, 0, 20, 0); } catch { return false; } finally { if (fd !== undefined) fs.closeSync(fd); }
  return start.toString('latin1', 0, 15) === 'SQLite format 3' && start[18] === 1 && fs.existsSync(`${file}-wal`);
}
function connect(file, ours = true) {
  if (emptied(file) && hasBackup()) throw Object.assign(new Error('it was empty'), { errcode: 26 });
  if (putBackFromBackup(file)) dropExtras(file);
  const isNew = !fs.existsSync(file), d = new (sqlite().DatabaseSync)(file);
  try {
    if (isNew && process.getuid?.() === 0) { const { uid, gid } = fs.statSync(DATA); fs.chownSync(file, uid, gid); }
    d.exec('PRAGMA busy_timeout = 1000; PRAGMA synchronous = NORMAL');
    const [{ quick_check: health }] = d.prepare('PRAGMA quick_check(1)').all();
    if (health !== 'ok') throw Object.assign(new Error(String(health)), { errcode: 11 });
    if (ours) quickWrites(d);
    return d;
  } catch (err) { d.close(); throw err; }
}
function quickWrites(d) {
  try { d.exec('PRAGMA journal_mode = WAL'); d.prepare('SELECT count(*) FROM sqlite_schema').get(); }
  catch (err) { if (damaged(err)) throw err; try { d.exec('PRAGMA journal_mode = DELETE'); } catch {} }
}
const check = file => { const d = connect(file, false); d.close(); };
const damaged = err => [11, 26].includes(err.errcode & 255);
function recover(err) {
  const aside = `${DB}.broken-${Date.now()}`, why = err.message.replace(/[*\s]+/g, ' ').trim();
  let days = [];
  try { days = fs.readdirSync(BACKUPS).filter(n => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort().reverse(); } catch {}
  for (const day of days) {
    const copy = path.join(BACKUPS, day, 'couchwave.db');
    try { check(copy); } catch { continue; }
    const { uid, gid } = fs.statSync(DB);
    fs.renameSync(DB, aside);
    dropExtras(DB);
    fs.copyFileSync(copy, DB);
    if (process.getuid?.() === 0) fs.chownSync(DB, uid, gid);
    say(`data/couchwave.db was damaged (${why}), so everything is as it was in the backup from ${day}, and everyone logs in again. The damaged file is kept as ${path.basename(aside)}`);
    const d = connect(DB);
    d.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run('login-key', JSON.stringify(newKey()));
    return d;
  }
  if (fs.existsSync(path.join(DATA, 'accounts.json')) && fs.existsSync(path.join(DATA, 'state.json'))) {
    fs.renameSync(DB, aside);
    dropExtras(DB);
    say(`data/couchwave.db was damaged (${why}), so everything is as it was when it moved over from the older version. The damaged file is kept as ${path.basename(aside)}`);
    return connect(DB);
  }
  return stop(`data/couchwave.db is damaged (${why}), and there's no backup of it in data/backups. To start again with nothing saved, move that file away, then start Couchwave.`);
}
function open() {
  if (db) return db;
  let d;
  try { d = connect(DB); } catch (err) {
    if (!damaged(err)) throw err;
    d = recover(err);
  }
  const format = d.prepare('PRAGMA user_version').get().user_version;
  if (format > FORMAT) stop('data/couchwave.db was made by a newer Couchwave. Update this one to use it. Nothing was changed.');
  db = d;
  try {
    if (!format || olderFiles().some(f => f.changed)) all(() => {
      if (!format) {
        db.exec(`CREATE TABLE IF NOT EXISTS kept (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
          CREATE TABLE IF NOT EXISTS lists (list TEXT NOT NULL, id INTEGER NOT NULL, place REAL NOT NULL, value TEXT NOT NULL, PRIMARY KEY (list, id)) STRICT, WITHOUT ROWID;
          CREATE TABLE IF NOT EXISTS accounts (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
          CREATE TABLE IF NOT EXISTS logged_out (id TEXT PRIMARY KEY, until INTEGER NOT NULL) STRICT, WITHOUT ROWID;
          PRAGMA user_version = ${FORMAT}`);
      }
      bringIn();
    });
  } catch (err) {
    db.close();
    db = null;
    if (err.plain) stop(err.message);
    throw err;
  }
  return db;
}
const prepared = new Map();
function q(sql) {
  open();
  if (prepared.get(sql)?.db !== db) prepared.set(sql, { db, go: db.prepare(sql) });
  return prepared.get(sql).go;
}
function all(change) {
  open();
  if (changing) return change();
  db.exec('BEGIN IMMEDIATE');
  changing = true;
  try {
    const result = change();
    db.exec('COMMIT');
    return result;
  } catch (err) { try { db.exec('ROLLBACK'); } catch {} throw err; } finally { changing = false; }
}
const version = () => `${q('PRAGMA data_version').get().data_version}:${writes}`;

// ---------- Single things ----------
function kept(name) {
  const row = q('SELECT value FROM kept WHERE name = ?').get(name);
  return row ? JSON.parse(row.value) : undefined;
}
const keep = (name, value) => all(() => { writes++; q('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(name, JSON.stringify(value)); });
const newKey = () => crypto.randomBytes(32).toString('hex');

// ---------- Accounts, and devices logged out ----------
const accounts = () => Object.fromEntries(q('SELECT name, value FROM accounts').all().map(r => [r.name, JSON.parse(r.value)]));
const setAccount = (name, acc) => { writes++; q('INSERT OR REPLACE INTO accounts VALUES (?, ?)').run(name, JSON.stringify(acc)); };
const loggedOut = () => Object.fromEntries(q('SELECT id, until FROM logged_out').all().map(r => [r.id, r.until]));
const logOut = (id, until) => all(() => {
  q('DELETE FROM logged_out WHERE until <= ?').run(Date.now());
  q('INSERT OR REPLACE INTO logged_out VALUES (?, ?)').run(id, until);
});

// ---------- The room: only what's changed since the last save is written ----------
const LISTS = ['queue', 'trash', 'log', 'chat', 'history', 'playlists'], WHOLE = ['current', 'colors', 'faces'];
const ids = new WeakMap(), written = { lists: new Map(LISTS.map(l => [l, new Map()])), kept: new Map() };
let nextId = 1;
function placed(entries, before) {
  const places = [];
  let last = -Infinity;
  for (const e of entries) { const at = before.get(ids.get(e))?.place; places.push(at > last ? (last = at) : null); }
  for (let i = 0; i < places.length; i++) {
    if (places[i] !== null) continue;
    let end = i;
    while (end < places.length && places[end] === null) end++;
    const low = places[i - 1], high = places[end], many = end - i;
    for (let n = 0; n < many; n++) places[i + n] = high === undefined ? (low ?? 0) + n + 1 : low === undefined ? high - many + n : low + (high - low) * (n + 1) / (many + 1);
    i = end;
  }
  return places.every((p, i) => !i || p > places[i - 1]) ? places : places.map((_, i) => i + 1);
}
function saveRoom(state) {
  const { queue, trash, log, chat, history, playlists, current, colors, faces, ...rest } = state;
  const lists = new Map(), whole = new Map();
  all(() => {
    for (const [list, entries] of Object.entries({ queue, trash, log, chat, history, playlists })) {
      const before = written.lists.get(list), now = new Map(), places = placed(entries, before);
      entries.forEach((e, i) => {
        if (!ids.has(e)) ids.set(e, nextId++);
        const id = ids.get(e), was = before.get(id), value = JSON.stringify(e), place = places[i];
        if (!was || was.value !== value || was.place !== place) q('INSERT OR REPLACE INTO lists VALUES (?, ?, ?, ?)').run(list, id, place, value);
        now.set(id, { place, value });
      });
      for (const id of before.keys()) if (!now.has(id)) q('DELETE FROM lists WHERE list = ? AND id = ?').run(list, id);
      lists.set(list, now);
    }
    for (const [name, value] of Object.entries({ current: current || null, colors: colors || {}, faces: faces || {}, room: rest })) {
      const text = JSON.stringify(value);
      if (written.kept.get(name) !== text) q('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(name, text);
      whole.set(name, text);
    }
  });
  Object.assign(written, { lists, kept: whole });
}
function readRoom() {
  const state = { ...kept('room') };
  for (const name of WHOLE) state[name] = kept(name);
  for (const list of LISTS) {
    const now = new Map();
    state[list] = q('SELECT id, place, value FROM lists WHERE list = ? ORDER BY place').all(list).map(({ id, place, value }) => {
      const e = JSON.parse(value);
      ids.set(e, id);
      now.set(id, { place, value });
      nextId = Math.max(nextId, id + 1);
      return e;
    });
    written.lists.set(list, now);
  }
  return state;
}

// ---------- Bringing in the files older versions kept, all at once or not at all ----------
const listOf = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && !Array.isArray(x)) : []);
const objectOf = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const OLD = {
  'accounts.json': text => {
    const list = objectOf(JSON.parse(text));
    if (!list) throw new Error('it should be a list of accounts');
    q('DELETE FROM accounts').run();
    for (const [name, acc] of Object.entries(list)) if (objectOf(acc)) setAccount(name, acc);
  },
  'login-key': text => { if (text.trim().length >= 32) keep('login-key', text.trim()); },
  'logins.json': text => {
    const out = objectOf(JSON.parse(text).loggedOut) || {};
    q('DELETE FROM logged_out').run();
    for (const [id, until] of Object.entries(out)) if (until > Date.now()) q('INSERT OR REPLACE INTO logged_out VALUES (?, ?)').run(id, Math.round(until));
  },
  'state.json': text => {
    const old = objectOf(JSON.parse(text)) || {};
    readRoom();
    saveRoom({ ...old, ...Object.fromEntries(LISTS.map(l => [l, listOf(old[l])])), current: objectOf(old.current), colors: objectOf(old.colors) || {}, faces: objectOf(old.faces) || {} });
  },
  'dj.json': text => keep('dj', objectOf(JSON.parse(text)) || {}),
  'sites.json': text => keep('sites', objectOf(JSON.parse(text)) || {}),
};
const cantRead = {
  'accounts.json': (file, err) => { throw Object.assign(new Error(`Can't read data/accounts.json (${err.message}), so Couchwave didn't start: without it, anyone could take anyone's nickname. Put back the copy from the newest folder in data/backups, then start Couchwave. Nothing was changed.`), { plain: true }); },
  'logins.json': (file, err) => { keep('login-key', newKey()); say(`Can't read data/logins.json (${err.message}): everyone has to log in again`); },
  'state.json': (file, err) => {
    const copy = `${file}.broken-${Date.now()}`;
    try { fs.copyFileSync(file, copy); } catch {}
    say(`Can't read data/state.json (${err.message}): starting with an empty queue. The old file is kept as ${path.basename(copy)}`);
  },
};
function olderFiles() {
  const had = kept('older files') || {}, found = [];
  for (const name of Object.keys(OLD)) {
    const file = path.join(DATA, name);
    try { const st = fs.statSync(file), stamp = `${st.mtimeMs}:${st.size}`; if (st.isFile()) found.push({ name, file, stamp, changed: had[name] !== stamp }); } catch {}
  }
  return found;
}
function bringIn() {
  const files = olderFiles(), came = [];
  if (!files.some(f => f.changed)) return;
  for (const { name, file, changed } of files) {
    if (!changed) continue;
    try { OLD[name](fs.readFileSync(file, 'utf8')); came.push(name); }
    catch (err) { if (err.errcode) throw err; cantRead[name]?.(file, err); }
  }
  keep('older files', Object.fromEntries(files.map(f => [f.name, f.stamp])));
  keep('older files since', Date.now());
  if (came.length) say(`moved ${came.join(', ')} into data/couchwave.db. The old files stay for a day, in case you go back to an older version`);
}
function putOldFilesAway() {
  const had = kept('older files');
  if (!had || !Object.keys(had).length || Date.now() - kept('older files since') < secs(24 * 3600)) return;
  const away = path.join(BACKUPS, 'before-the-database');
  fs.mkdirSync(away, { recursive: true });
  for (const name of Object.keys(had)) {
    try { fs.renameSync(path.join(DATA, name), path.join(away, name)); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  }
  keep('older files', {});
  say('the files from before data/couchwave.db are now in data/backups/before-the-database. Couchwave doesn\'t need them any more');
}

// ---------- A copy, for backups and trying out an update ----------
const copyTo = file => { q('VACUUM INTO ?').run(file); };

Object.assign(exports, { all, version, kept, keep, newKey, accounts, setAccount, loggedOut, logOut, saveRoom, readRoom, putOldFilesAway, copyTo });
