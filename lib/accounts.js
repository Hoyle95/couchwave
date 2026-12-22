// ---------- Accounts ----------
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA, writeAtomic } = require('./common');

const ACCOUNTS = path.join(DATA, 'accounts.json');
function readAccounts() {
  let text;
  try { text = fs.readFileSync(ACCOUNTS, 'utf8'); } catch (err) { if (err.code === 'ENOENT') return {}; throw err; }
  const list = JSON.parse(text);
  if (!list || typeof list !== 'object' || Array.isArray(list)) throw new Error('accounts.json should be a list of accounts');
  return list;
}
const LOCK = `${ACCOUNTS}.lock`, LOCK_STALE = 2000;
function changeAccounts(change) {
  for (;;) {
    try { fs.writeFileSync(LOCK, '', { flag: 'wx' }); break; } catch (err) {
      if (!['EEXIST', 'EPERM', 'EBUSY'].includes(err.code) || !fs.existsSync(LOCK)) { if (err.code === 'EEXIST') continue; throw err; }
      let age = 0;
      try { age = Date.now() - fs.statSync(LOCK).mtimeMs; } catch {}
      if (age > LOCK_STALE) fs.rmSync(LOCK, { force: true });
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try {
    const list = readAccounts();
    if (change(list) === false) return null;
    writeAtomic(ACCOUNTS, JSON.stringify(list, null, 1));
    return list;
  } finally { fs.rmSync(LOCK, { force: true }); }
}

const cleanName = name => [...String(name || '').normalize('NFKC').replace(/[\p{Cf}\p{Cc}\p{Cs}]/gu, '').trim().replace(/\s+/g, ' ')].slice(0, 30).join('').trim();
const nameKey = name => String(name).toLowerCase();
const mixedAlphabets = name => [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u].filter(r => r.test(name)).length > 1;
const MIN_OWN_PASSWORD = 4;
const isAccount = a => a && !a.deleted;
const RESERVED = new Set(['server', 'someone', 'dj', '__proto__', 'constructor', 'prototype']);

const fileStamp = () => { try { const st = fs.statSync(ACCOUNTS); return `${st.mtimeMs}:${st.size}`; } catch { return 'none'; } };
let accCache = { stamp: '', list: {}, broken: null };
function accounts() {
  const stamp = fileStamp();
  if (stamp !== accCache.stamp) {
    try { accCache = { stamp, list: readAccounts(), broken: null }; }
    catch (err) {
      if (accCache.broken !== err.message) console.error(`Can't read ${ACCOUNTS}: ${err.message}`);
      accCache.broken = err.message;
    }
  }
  return accCache.list;
}
const accountsBroken = () => !!accCache.broken;
function addAccount(acc) {
  const key = nameKey(acc.name), list = changeAccounts(all => {
    if (Object.hasOwn(all, key) && isAccount(all[key])) return false;
    all[key] = acc;
  });
  if (!list) return false;
  accCache = { stamp: fileStamp(), list, broken: null };
  return true;
}
const account = name => { const list = accounts(), key = nameKey(name); return !RESERVED.has(key) && Object.hasOwn(list, key) && isAccount(list[key]) ? list[key] : null; };
const wasDeleted = name => { const list = accounts(), key = nameKey(name); return Object.hasOwn(list, key) && !!list[key].deleted; };
const LOOKS_LATIN = new Map([['АВЕКМНОРСТХУІЈЅԚԜ', 'ABEKMHOPCTXYIJSQW'], ['аеорсухіјѕӏһԁԛԝ', 'aeopcyxijslhdqw'], ['ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', 'ABEZHIKMNOPTYX'], ['οιναρυχκ', 'oivapuxk']]
  .flatMap(([from, to]) => [...from].map((c, i) => [c, to[i]])));
const looks = name => nameKey([...name].map(c => LOOKS_LATIN.get(c) || c).join(''));
function lookalike(name) {
  const k = looks(name);
  if (RESERVED.has(k)) return 'reserved';
  return Object.values(accounts()).find(a => isAccount(a) && nameKey(a.name) !== nameKey(name) && looks(a.name) === k)?.name || null;
}

// ---------- The login key ----------
const KEYFILE = path.join(DATA, 'login-key');
const newLoginKey = () => fs.writeFileSync(KEYFILE, crypto.randomBytes(32).toString('hex'));
let keyCache = { mtime: -1, key: '' };
function loginKey() {
  if (!fs.existsSync(KEYFILE)) newLoginKey();
  const mtime = fs.statSync(KEYFILE).mtimeMs;
  if (mtime !== keyCache.mtime) {
    const key = fs.readFileSync(KEYFILE, 'utf8').trim();
    if (key.length >= 32) keyCache = { mtime, key };
    else if (!keyCache.key) { newLoginKey(); keyCache = { mtime: -1, key: fs.readFileSync(KEYFILE, 'utf8').trim() }; }
  }
  return keyCache.key;
}

// ---------- Checking passwords ----------
const CHECKS_AT_ONCE = 2, CHECKS_WAITING = 50;
let checking = 0;
const waitingChecks = [];
function scramble(password, salt) {
  return new Promise((ok, fail) => {
    const go = () => {
      checking++;
      crypto.scrypt(String(password), String(salt), 32, (err, key) => {
        checking--;
        if (waitingChecks.length) waitingChecks.shift()();
        if (err) fail(err); else ok(key.toString('hex'));
      });
    };
    if (checking < CHECKS_AT_ONCE) go();
    else if (waitingChecks.length < CHECKS_WAITING) waitingChecks.push(go);
    else fail(Object.assign(new Error('too many logins at once'), { busy: true }));
  });
}

Object.assign(exports, {
  ACCOUNTS, readAccounts, changeAccounts, cleanName, nameKey, mixedAlphabets, lookalike, MIN_OWN_PASSWORD, isAccount, RESERVED,
  accounts, accountsBroken, addAccount, account, wasDeleted, newLoginKey, loginKey, scramble,
});
