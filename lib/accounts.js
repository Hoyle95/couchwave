// ---------- Accounts ----------
const crypto = require('crypto');
const store = require('./store');

const readAccounts = () => store.accounts();
function changeAccounts(change) {
  return store.all(() => {
    const list = readAccounts(), before = new Map(Object.entries(list));
    if (change(list) === false) return null;
    for (const [key, acc] of Object.entries(list)) if (before.get(key) !== acc) store.setAccount(key, acc);
    return list;
  });
}

const cleanName = name => [...String(name || '').normalize('NFKC').replace(/[\p{Cf}\p{Cc}\p{Cs}]/gu, '').trim().replace(/\s+/g, ' ')].slice(0, 30).join('').trim();
const nameKey = name => String(name).toLowerCase();
const mixedAlphabets = name => [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u].filter(r => r.test(name)).length > 1;
const MIN_OWN_PASSWORD = 4;
const isAccount = a => a && !a.deleted;
const RESERVED = new Set(['server', 'someone', 'dj', '__proto__', 'constructor', 'prototype']);

let accCache = { stamp: '', list: {}, broken: null };
function accounts() {
  try {
    const stamp = store.version();
    if (stamp !== accCache.stamp) accCache = { stamp, list: readAccounts(), broken: null };
    accCache.broken = null;
  } catch (err) {
    if (accCache.broken !== err.message) console.error(`Can't read the accounts in data/couchwave.db: ${err.message}`);
    accCache.broken = err.message;
  }
  return accCache.list;
}
const accountsBroken = () => !!accCache.broken;
function addAccount(acc) {
  const key = nameKey(acc.name), list = changeAccounts(all => {
    if (Object.hasOwn(all, key) && isAccount(all[key])) return false;
    all[key] = acc;
  });
  accounts();
  return !!list;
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
const newLoginKey = () => store.keep('login-key', store.newKey());
let keyCache = { stamp: '', key: '' };
function loginKey() {
  const stamp = store.version();
  if (stamp !== keyCache.stamp) {
    if (!store.kept('login-key')) newLoginKey();
    keyCache = { stamp: store.version(), key: store.kept('login-key') };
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
  readAccounts, changeAccounts, cleanName, nameKey, mixedAlphabets, lookalike, MIN_OWN_PASSWORD, isAccount, RESERVED,
  accounts, accountsBroken, addAccount, account, wasDeleted, newLoginKey, loginKey, scramble,
});
