// ---------- data/couchwave.db: moving over from older versions, damage, and writing only what changed ----------
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const { testServers, song, yt, waitFor, PASSWORD, ownPassword, appCopy, run, testEnv, AT_ONCE } = require('./helpers');

const start = testServers({ after });
const data = (s, ...names) => path.join(s.dir, 'data', ...names);
const write = (s, name, value) => fs.writeFileSync(data(s, name), typeof value === 'string' ? value : JSON.stringify(value));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const joining = (s, name) => s.req('POST', '/login', { body: { password: PASSWORD, name, own: ownPassword(name) }, cookie: '' });

function olderAccount(name, key) {
  const salt = crypto.randomBytes(16).toString('hex'), hash = crypto.scryptSync(ownPassword(name), salt, 32).toString('hex');
  const id = `device-of-${name}`, made = Date.now().toString(36);
  const mac = crypto.createHmac('sha256', key).update([PASSWORD, name.toLowerCase(), salt, id, made].join('\n')).digest('base64url');
  return { acc: { name, salt, hash }, id, cookie: `auth=${[Buffer.from(name).toString('base64url'), id, made, mac].join('.')}; name=${name}` };
}
async function fromOlder(more = {}) {
  const s = await start(more);
  await s.stop();
  for (const f of ['couchwave.db', 'state.json']) fs.rmSync(data(s, f), { force: true });
  const key = 'k'.repeat(64), alice = olderAccount('Alice', key), bob = olderAccount('Bob', key), now = Date.now();
  const files = {
    'login-key': key,
    'accounts.json': { alice: alice.acc, bob: bob.acc, gone: { name: 'Gone', deleted: 5 } },
    'logins.json': { loggedOut: { [bob.id]: now + 1e9, stale: 1 } },
    'dj.json': { on: true },
    'sites.json': { slowed: [], started: [['main', [now - 1000]]] },
    'state.json': {
      nextId: 60, startedAt: now, paused: true, pausedAt: 12, pausedBy: 'Alice', newestTold: 'v0.8.0-beta',
      current: song(50, 'Paused song', 'Alice', { file: undefined, duration: 5000 }), queue: [song(51, 'Failed one', 'Bob', { status: 'failed', error: 'Unavailable', file: undefined })],
      log: [{ t: 1, by: 'Alice', text: 'joined' }, { t: 2, by: 'Bob', text: 'removed "Old"', undo: 40, id: 9 }], chat: Array.from({ length: 200 }, (_, i) => ({ t: i, by: 'Alice', text: `line ${i} 🎵` })),
      history: Array.from({ length: 100 }, (_, i) => ({ url: yt(`hist_${String(i).padStart(6, '0')}`), title: `Past ${i}`, by: 'Bob', t: 1000 - i })),
      colors: { Alice: 120 }, faces: { Alice: '🦊' }, here: {}, skip: { song: 50, voters: ['Bob'] }, removeVotes: { 51: ['Alice'] }, playlists: [], trash: [{ item: song(40, 'Old', 'Bob', { file: undefined }), index: 0, t: now, by: 'Bob' }],
    },
  };
  for (const [name, value] of Object.entries(files)) write(s, name, value);
  return { s, files, alice, bob };
}

describe('data/couchwave.db', { concurrency: AT_ONCE }, () => {
  test('moving over from an older version: accounts, logins, queue, chat, history, votes, colours and the DJ all come along, and the old files stay for a day', async () => {
    const { s, files, alice, bob } = await fromOlder();
    await s.start();
    await s.logHas(/moved accounts\.json, login-key, logins\.json, state\.json, dj\.json, sites\.json into data\/couchwave\.db/);
    const me = await s.get('/state', { cookie: alice.cookie });
    assert.equal(me.status, 200, 'Alice is still logged in');
    assert.equal((await s.get('/state', { cookie: bob.cookie })).status, 401, 'a device that had logged out still is');
    assert.equal((await joining(s, 'Bob')).status, 204, 'Bob\'s password works');
    assert.equal((await s.req('POST', '/login', { body: { password: PASSWORD, name: 'Alice', own: 'somebody-else' }, cookie: '' })).status, 401);
    const st = me.json, old = files['state.json'];
    assert.deepEqual([st.current.title, st.paused, st.pausedBy, st.elapsed, st.dj], ['Paused song', true, 'Alice', 12, true]);
    assert.deepEqual(st.chat.slice(0, 200), old.chat);
    assert.deepEqual(st.history, old.history);
    assert.deepEqual(st.log.slice(0, 2).map(l => l.text), ['joined', 'removed "Old"']);
    assert.deepEqual([st.colors.Alice, st.faces.Alice, st.queue.map(q => [q.id, q.title, q.status])], [120, '🦊', [[51, 'Failed one', 'failed']]]);
    assert.equal((await s.post('/undo', { id: 40 }, { as: 'Bob' })).status, 204, 'a removed song can still be brought back');
    for (const [name, value] of Object.entries(files)) assert.equal(fs.readFileSync(data(s, name), 'utf8'), typeof value === 'string' ? value : JSON.stringify(value), `${name} is as it was`);

    await s.post('/chat', { text: 'after moving' }, { as: 'Bob' });
    await s.restart();
    assert.equal((await s.state('Bob')).chat.at(-1).text, 'after moving', 'the old files aren\'t read again');
    await s.later(25 * 3600);
    await waitFor(() => !Object.keys(files).some(f => fs.existsSync(data(s, f))), 8000, 'the old files to be put away');
    assert.deepEqual(fs.readdirSync(data(s, 'backups', 'before-the-database')).sort(), Object.keys(files).sort());
    await s.restart();
    assert.equal((await s.state('Bob')).chat.at(-1).text, 'after moving');
  });

  test('going back to an older version for a while, then forward again: what happened meanwhile is kept', async () => {
    const { s, files } = await fromOlder();
    await s.start();
    await s.post('/chat', { text: 'in the new one' }, { as: 'Bob' });
    await s.stop();
    const dave = olderAccount('Dave', files['login-key']);
    write(s, 'state.json', { ...files['state.json'], chat: [{ t: Date.now(), by: 'Dave', text: 'said in the old one' }] });
    write(s, 'accounts.json', { ...files['accounts.json'], dave: dave.acc });
    await s.start();
    const r = await s.get('/state', { cookie: dave.cookie });
    assert.equal(r.status, 200, 'an account made in the old one');
    assert.deepEqual(r.json.chat.map(m => m.text), ['said in the old one']);
  });

  test('accounts.json can\'t be read: Couchwave doesn\'t start, says what to do, and moves nothing, so nobody can take a nickname', async () => {
    const { s, alice } = await fromOlder({ expectProblems: /accounts\.json/ });
    const good = fs.readFileSync(data(s, 'accounts.json'));
    write(s, 'accounts.json', '{ broken');
    const r = await run(s.dir, []);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Can't read data\/accounts\.json .*Put back the copy from the newest folder in data\/backups.*Nothing was changed\./);
    fs.writeFileSync(data(s, 'accounts.json'), good);
    await s.start();
    assert.equal((await s.get('/state', { cookie: alice.cookie })).status, 200, 'all of it comes over once that\'s put right');
    assert.equal((await s.get('/state', { cookie: alice.cookie })).json.history.length, 100);
  });

  test('a damaged database: it\'s set aside, the newest good backup takes its place, and everyone logs in again', async () => {
    const s = await start({ initial: { chat: [{ t: 1, by: 'Alice', text: 'in the backup' }] }, expectProblems: /was damaged/ });
    await s.cookie('Alice');
    await s.later(40);
    await waitFor(() => fs.existsSync(data(s, 'backups', today(), 'couchwave.db')), 5000, 'a backup');
    await s.post('/chat', { text: 'after the backup' });
    await s.stop();
    fs.mkdirSync(data(s, 'backups', '2999-01-01'));
    fs.writeFileSync(data(s, 'backups', '2999-01-01', 'couchwave.db'), 'this one is damaged too');
    s.foldIn();
    const broken = Buffer.concat([fs.readFileSync(s.dbPath).subarray(0, 4096), Buffer.alloc(20000, 9)]);
    fs.writeFileSync(s.dbPath, broken);
    await s.start();
    await s.logHas(/data\/couchwave\.db was damaged .*backup from \d{4}-\d\d-\d\d, and everyone logs in again/);
    assert.equal((await s.get('/state')).status, 401);
    s.forget();
    const st = await s.state();
    assert.deepEqual(st.chat.map(m => m.text), ['in the backup']);
    const aside = fs.readdirSync(data(s)).find(f => f.startsWith('couchwave.db.broken-'));
    assert.deepEqual(fs.readFileSync(data(s, aside)), broken);
    await s.stop();
    s.foldIn();
    fs.writeFileSync(s.dbPath, '');
    await s.start();
    s.forget();
    assert.deepEqual((await s.state()).chat.map(m => m.text), ['in the backup'], 'an emptied file counts as damaged too');
  });

  test('damaged on the very day it moved over: it goes back to the older files; and that day\'s backup, made by the older version, gets the database too', async () => {
    const { s, alice } = await fromOlder({ expectProblems: /was damaged/ });
    const day = data(s, 'backups', today());
    await s.start();
    await s.stop();
    s.foldIn();
    fs.writeFileSync(s.dbPath, 'not a database at all, not even close');
    await s.start();
    await s.logHas(/was damaged .*as it was when it moved over from the older version/);
    const st = await s.get('/state', { cookie: alice.cookie });
    assert.deepEqual([st.status, st.json.history.length], [200, 100]);
    await s.stop();
    fs.rmSync(day, { recursive: true, force: true });
    fs.mkdirSync(day, { recursive: true });
    fs.writeFileSync(path.join(day, 'state.json'), '{}');
    await s.start();
    await s.later(40);
    await waitFor(() => fs.existsSync(path.join(day, 'couchwave.db')), 5000, 'the database in today\'s backup');
    assert.deepEqual(fs.readdirSync(day).sort(), ['couchwave.db', 'state.json']);
  });

  test('putting a backup back by hand, with Couchwave\'s other files left beside it after it was killed: the backup is what you get', async () => {
    const s = await start({ initial: { chat: [{ t: 1, by: 'Alice', text: 'in the backup' }] } });
    await s.cookie('Alice');
    await s.later(40);
    const backup = data(s, 'backups', today(), 'couchwave.db');
    await waitFor(() => fs.existsSync(backup), 5000, 'a backup');
    for (let i = 0; i < 6; i++) await s.post('/chat', { text: `later ${i}` });
    const gone = new Promise(r => s.proc.on('exit', r));
    s.proc.kill('SIGKILL');
    await gone;
    assert.ok(fs.statSync(`${s.dbPath}-wal`).size > 0, 'left behind');
    await s.start();
    assert.equal((await s.state()).chat.at(-1).text, 'later 5', 'nothing is lost by being killed');
    const again = new Promise(r => s.proc.on('exit', r));
    s.proc.kill('SIGKILL');
    await again;
    fs.copyFileSync(backup, s.dbPath);
    await s.start();
    assert.deepEqual((await s.state()).chat.map(m => m.text), ['in the backup']);
    assert.equal(s.db(d => d.prepare('PRAGMA integrity_check').get().integrity_check), 'ok');
  });

  test('one made by a newer Couchwave is left alone, and a Node.js without a database says which to get', async () => {
    const s = await start({ initial: {} });
    await s.stop();
    s.db(d => d.exec('PRAGMA user_version = 99'));
    let r = await run(s.dir, []);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /made by a newer Couchwave\. Update this one to use it\. Nothing was changed\./);
    s.db(d => d.exec('PRAGMA user_version = 1'));
    r = await run(s.dir, ['--status'], { env: { NODE_OPTIONS: '--no-experimental-sqlite' } });
    assert.deepEqual([r.status, /Couchwave needs Node\.js 22\.13 or newer, and this is \d+/.test(r.stdout)], [1, true], r.out);
    r = await run(s.dir, ['--status']);
    assert.deepEqual([r.status, r.stderr], [0, ''], 'and no warning about it being experimental');
  });

  test('500 random changes to every list: what\'s read back is always the same, in the same order, and a small change is a small write', () => {
    const { dir, clean } = appCopy();
    try {
      const script = `const assert = require('assert'), store = require('./lib/store'), { DatabaseSync } = require('node:sqlite');
        const LISTS = ['queue', 'trash', 'log', 'chat', 'history', 'playlists'];
        let seed = 5, n = 0;
        const any = max => { seed = seed * 48271 % 2147483647; return seed % max; };
        const s = { nextId: 1, startedAt: 1, colors: {}, faces: {}, current: null, ...Object.fromEntries(LISTS.map(l => [l, []])) };
        const look = new DatabaseSync('data/couchwave.db');
        const read = () => ({ ...Object.fromEntries(LISTS.map(l => [l, look.prepare('SELECT value FROM lists WHERE list = ? ORDER BY place').all(l).map(r => JSON.parse(r.value))])),
          current: JSON.parse(look.prepare("SELECT value FROM kept WHERE name = 'current'").get().value) });
        store.readRoom();
        for (let i = 0; i < 500; i++) {
          for (let k = any(4); k >= 0; k--) {
            const list = s[LISTS[any(6)]], at = any(list.length + 1), what = any(6);
            if (what < 3) list.splice(what === 0 ? 0 : what === 1 ? list.length : at, 0, { n: n++, text: 'é🎵' + n });
            else if (what === 3 && list.length) list.splice(any(list.length), 1);
            else if (what === 4 && list.length) list[any(list.length)].text = 'changed ' + i;
            else if (what === 5 && s.queue.length) s.current = s.queue.shift();
          }
          store.saveRoom(s);
          const { nextId, startedAt, colors, faces, ...lists } = s;
          assert.deepStrictEqual(read(), lists, 'after change ' + i);
        }
        s.chat = Array.from({ length: 200 }, (_, i) => ({ text: 'x'.repeat(300) + i }));
        store.saveRoom(s);
        const changes = () => look.prepare('PRAGMA data_version').get().data_version;
        const before = new Map(look.prepare("SELECT id, place FROM lists WHERE list = 'chat'").all().map(r => [r.id, r.place])), version = changes();
        store.saveRoom(s);
        assert.equal(changes(), version, 'nothing changed, nothing written');
        s.chat.push({ text: 'new' }); s.chat.shift();
        store.saveRoom(s);
        const after = look.prepare("SELECT id, place FROM lists WHERE list = 'chat'").all();
        assert.equal(after.filter(r => before.get(r.id) !== r.place).length, 1, 'one new line, the other 199 left alone');
        for (let i = 0; i < 80; i++) { s.log.splice(1, 0, { squeezed: i }); store.saveRoom(s); }
        assert.deepStrictEqual(read().log, s.log, 'always adding in the same spot');
        process.stdout.write('fine');`;
      const r = require('child_process').spawnSync(process.execPath, ['-e', script], { cwd: dir, encoding: 'utf8', timeout: 60000, env: testEnv() });
      assert.equal(r.stdout, 'fine', r.stderr.slice(0, 1500));
    } finally { clean(); }
  });

  test('stopped dead at any moment while saving, 12 times: the database is never damaged, and never half of a save', async () => {
    const { dir, clean } = appCopy();
    try {
      const script = `const store = require('./lib/store'); const s = store.readRoom();
        for (const l of ['queue', 'trash', 'log', 'chat', 'history', 'playlists']) s[l] ||= [];
        for (let n = (s.n || 0) + 1; ; n++) { s.n = n; s.chat.push({ n, text: 'x'.repeat(2000) }); s.chat = s.chat.slice(-50); s.log.unshift({ n }); s.log.length = Math.min(s.log.length, 50); s.current = { n }; store.saveRoom(s); if (n % 20 === 0) process.stdout.write('.'); }`;
      let last = 0;
      for (let i = 0; i < 12; i++) {
        const p = spawn(process.execPath, ['-e', script], { cwd: dir, env: testEnv() });
        let said = 0;
        p.stdout.on('data', d => (said += d.length));
        await waitFor(() => said > 1 + i % 3, 10000, 'it to be saving');
        await new Promise(r => { p.on('exit', r); p.kill('SIGKILL'); });
        const d = new DatabaseSync(path.join(dir, 'data', 'couchwave.db'));
        const kept = name => JSON.parse(d.prepare('SELECT value FROM kept WHERE name = ?').get(name).value);
        const list = name => d.prepare('SELECT value FROM lists WHERE list = ? ORDER BY place').all(name).map(r => JSON.parse(r.value).n);
        assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
        const { n } = kept('room');
        assert.deepEqual([kept('current').n, list('chat').at(-1), list('log')[0]], [n, n, n], 'all from the same save');
        assert.ok(n > last);
        last = n;
        d.close();
      }
    } finally { clean(); }
  });
});
