// ---------- Pause, play, seek, moving on and download pacing ----------
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), http = require('http'), net = require('net');
const { testServers, song, waitFor, sleep, secs, AT_ONCE } = require('./helpers');

const start = testServers({ after });

describe('playback', { concurrency: AT_ONCE }, () => {
test('pause, seek and play: for everyone, and in the log; everyone is told who paused (even after a restart)', async () => {
  const t0 = Date.now();
  const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 300 }), startedAt: t0 - 20000 } });
  await s.post('/pause');
  let st = await s.state('Bob');
  assert.deepEqual([st.paused, st.pausedBy], [true, 'Alice']);
  const at = st.elapsed, upTo = 20.1 + (Date.now() - t0) / 1000;
  assert.ok(at >= 20 && at <= upTo, `paused 20 seconds in, plus however long the server took to start (up to ${upTo.toFixed(1)}): ${at}`);
  await sleep(600);
  assert.equal((await s.state('Bob')).elapsed, at, 'the clock stops while paused');
  await s.restart();
  assert.deepEqual([(await s.state('Bob')).elapsed, (await s.state('Bob')).pausedBy], [at, 'Alice'], 'still paused, by Alice, after a restart');
  await s.post('/seek', { t: 125 });
  assert.equal((await s.state('Bob')).elapsed, 125);
  await s.post('/seek', { t: 99999 });
  assert.equal((await s.state('Bob')).elapsed, 300, 'seeking past the end stops at the end');
  for (const t of [undefined, null, 'abc', '60'])
    assert.deepEqual([(await s.post('/seek', { t })).status, (await s.state('Bob')).elapsed], [400, 300], `no time (${JSON.stringify(t)}) is refused, rather than going back to the start`);
  const stale = await s.post('/seek', { t: 10, id: 999 });
  assert.deepEqual([stale.status, (await s.state('Bob')).elapsed], [409, 300], 'a seek meant for a song that has since finished doesn\'t move this one');
  await s.post('/seek', { t: 60, id: 1 });
  await s.post('/play');
  await sleep(600);
  st = await s.state('Bob');
  assert.deepEqual([st.paused, st.pausedBy], [false, undefined]);
  assert.ok(st.elapsed > 60.4 && st.elapsed < 62, 'playing on from 1:00: ' + st.elapsed);
  const log = await s.log();
  for (const line of [`Alice: paused at 0:${String(Math.floor(at)).padStart(2, '0')}`, 'Alice: jumped to 2:05', 'Alice: jumped to 1:00', 'Alice: resumed']) assert.ok(log.includes(line), line);
  const statuses = [];
  for (let i = 0; i < 31; i++) statuses.push((await s.post(i % 2 ? '/play' : '/pause', undefined, { as: 'Bob' })).status);
  assert.deepEqual([statuses.slice(0, 30).every(x => x === 204), statuses[30]], [true, 429], 'a speed limit: 30 a minute each');
  assert.equal((await s.post('/pause', undefined, { as: 'Cara' })).status, 204, 'others aren\'t affected');
});

test('moving through a song: only whoever added it while they\'re here (or it\'d be a skip without a vote), anyone once they\'ve gone', async () => {
  const t0 = Date.now();
  const s = await start({ initial: { current: song(1, 'Alice\'s song', 'Alice', { duration: 300 }), startedAt: t0 - 20000,
    queue: [song(2, 'The DJ\'s song', 'DJ', { duration: 300 })] } });
  const stopAlice = await s.keepOnline('Alice'), stopOthers = await s.keepOnline('Bob', 'Cara');
  const r = await s.post('/seek', { t: 200 }, { as: 'Bob' });
  assert.equal(r.status, 403, 'Bob is refused while Alice is here');
  assert.equal(r.text, 'Only Alice can move their song while they\'re here');
  const at = (await s.state('Bob')).elapsed;
  assert.ok(at >= 20 && at <= 20.1 + (Date.now() - t0) / 1000, 'not moved: ' + at);
  assert.ok(!(await s.log('Bob')).some(l => /jumped/.test(l)), 'nothing logged');
  assert.equal((await s.post('/seek', { t: 100 }, { as: 'Alice' })).status, 204, 'Alice can');
  stopAlice();
  await sleep(secs(10) + 500);
  assert.deepEqual((await s.state('Bob')).users, ['Bob', 'Cara'], 'Alice has gone; Bob and Cara are still here');
  assert.equal((await s.post('/seek', { t: 299 }, { as: 'Bob' })).status, 204, 'now anyone can move Alice\'s song, even to the end');
  await waitFor(async () => (await s.state('Bob')).current?.by === 'DJ', secs(20), 'the DJ\'s song to play');
  for (const who of ['Bob', 'Cara']) assert.equal((await s.post('/seek', { t: 299 }, { as: who })).status, 403, `with two here, nobody moves the DJ's song (${who})`);
  stopOthers();
  await sleep(secs(10) + 500);
  assert.deepEqual((await s.state('Bob')).users, ['Bob'], 'Bob is on his own');
  assert.equal((await s.post('/seek', { t: 150 }, { as: 'Bob' })).status, 204, 'on his own, Bob can move the DJ\'s song');
  assert.ok((await s.log('Bob')).includes('Bob: jumped to 2:30'));
});

test('when a song ends, the next one plays and the old files are deleted (and a song saved without a file moves on too)', async () => {
  const short = song(1, 'Short song', 'Alice', { duration: 4 });
  const s = await start({ initial: { current: short, queue: [song(2, 'Next song', 'Bob')] } });
  const oldFile = path.join(s.dir, 'data', 'downloads', short.file);
  const st = await waitFor(async () => { const x = await s.state(); return x.current?.title === 'Next song' && x; }, 12000, 'the next song');
  assert.equal(st.queue.length, 0);
  await waitFor(() => !fs.existsSync(oldFile), 3000, 'the old file to be deleted');
  const { file, ...noFile } = song(1, 'No file', 'Alice', { duration: 1 });
  const t = await start({ initial: { current: noFile, startedAt: Date.now() - 5000, queue: [song(2, 'Next', 'Bob')] } });
  await waitFor(async () => (await t.state()).current?.title === 'Next', 5000, 'the next song, without a crash (an older version could save one like it)');
});

test('video and audio files: whole, in parts (seeking), and the next song early', async () => {
  const video = Buffer.from([...Array(100000).keys()].map(i => i % 251));
  const s = await start({
    initial: { current: song(1, 'Song A', 'Alice', { file: 'a.mp4', audio: 'a.m4a' }), queue: [song(2, 'Song B', 'Bob', { file: 'b.mp4' })] },
    files: { 'a.mp4': video, 'a.m4a': Buffer.alloc(5000, 9) },
  });
  let r = await s.get('/video/1');
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'video/mp4');
  assert.ok(r.body.equals(video), 'the whole file, intact');
  r = await s.get('/video/1', { headers: { Range: 'bytes=1000-1999' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers['content-range'], 'bytes 1000-1999/100000');
  assert.ok(r.body.equals(video.subarray(1000, 2000)), 'the right part');
  r = await s.get('/video/1', { headers: { Range: 'bytes=-500' } });
  assert.ok(r.body.equals(video.subarray(-500)), 'the last 500 bytes (browsers ask for the end of an mp4 first)');
  assert.equal((await s.get('/video/1', { headers: { Range: 'bytes=200000-' } })).status, 416, 'past the end');
  r = await s.get('/audio/1');
  assert.equal(r.headers['content-type'], 'audio/mp4');
  assert.equal(r.body.length, 5000, 'the audio-only copy');
  r = await s.get('/audio/2');
  assert.equal(r.headers['content-type'], 'video/mp4', 'no audio copy: falls back to the video file');
  assert.equal((await s.get('/video/2')).status, 200, 'the next song can be fetched early (pages start it the instant this one ends)');
  assert.equal((await s.get('/video/77')).status, 404, 'not a song that\'s playing or ready');
});

test('leaving in the middle of a song closes its file, also when its answer waits behind another on the same connection (whether or not the song\'s length is known)', async () => {
  for (const duration of [600, 0]) {
    const s = await start({ initial: { paused: true, current: song(1, 'Song A', 'Alice', { duration, file: 'big.mp4' }) }, files: { 'big.mp4': Buffer.alloc(40 * 1024 * 1024, 1) },
      nodeArgs: ['--require', path.join(__dirname, 'fakes', 'open-files.js')] });
    const open = () => { try { return fs.readFileSync(path.join(s.dir, 'open-files'), 'utf8'); } catch { return ''; } };
    const ask = `GET /video/1 HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ${await s.cookie('Alice')}\r\n\r\n`;
    const both = net.connect(s.port, '127.0.0.1').on('error', () => {});
    both.write(ask + ask);
    await waitFor(() => open() === '2', 5000, 'both to be read');
    both.destroy();
    await waitFor(() => open() === '0', 5000, `both files to be closed (length ${duration})`);
  }
});

test('leaving before a slow disk has answered leaves no file open', async () => {
  const s = await start({ initial: { paused: true, current: song(1, 'Song A', 'Alice', { duration: 600, file: 'big.mp4' }) }, files: { 'big.mp4': Buffer.alloc(40 * 1024 * 1024, 1) },
    nodeArgs: ['open-files.js', 'slow-stat.js'].flatMap(f => ['--require', path.join(__dirname, 'fakes', f)]) });
  const c = net.connect(s.port, '127.0.0.1').on('error', () => {});
  c.write(`GET /video/1 HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ${await s.cookie('Alice')}\r\n\r\n`);
  await sleep(100);
  c.destroy();
  const open = () => { try { return fs.readFileSync(path.join(s.dir, 'open-files'), 'utf8'); } catch { return ''; } };
  await waitFor(() => open() !== '', 5000, 'the disk to answer');
  await waitFor(() => open() === '0', 3000, 'the file to be closed');
});

test('once a song has been sent, the next request on the same connection is answered straight away', async () => {
  const size = 12 * 64 * 1024;
  const s = await start({ initial: { paused: true, current: song(1, 'Song A', 'Alice', { duration: 40, file: 'a.mp4' }) }, files: { 'a.mp4': Buffer.alloc(size, 1) } });
  const cookie = await s.cookie('Alice'), ask = url => `GET ${url} HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ${cookie}\r\n\r\n`;
  const wait = () => new Promise((resolve, reject) => {
    let got = 0, sentAt = 0;
    const c = net.connect(s.port, '127.0.0.1', () => c.write(ask('/video/1') + ask('/health'))).on('error', reject);
    c.on('data', d => {
      got += d.length;
      if (!sentAt && got >= size) sentAt = Date.now();
      if (d.includes('"ok":true')) { c.destroy(); resolve(Date.now() - sentAt); }
    });
  });
  let best = Infinity;
  for (let i = 0; i < 3 && best > 100; i++) best = Math.min(best, await wait());
  assert.ok(best <= 100, `${best} ms after the song (fastest of 3)`);
});

async function readWithStall(s, url, { pauseAt, stall, window }) {
  const cookie = await s.cookie('Alice');
  return new Promise((resolve, reject) => {
    const r = http.get({ port: s.port, path: url, headers: { Cookie: cookie } }, res => {
      let n = 0, after = 0, phase = 'start';
      if (res.statusCode !== 200) { r.destroy(); return reject(new Error(`${url}: ${res.statusCode}`)); }
      res.on('close', () => { if (phase === 'start') reject(new Error(`${url} ended after ${n} bytes, before ${pauseAt}`)); });
      res.on('data', c => {
        n += c.length;
        if (phase === 'start' && n >= pauseAt) {
          phase = 'stalled'; res.pause();
          setTimeout(() => {
            phase = 'after'; res.resume();
            setTimeout(() => { r.destroy(); resolve(after); }, window);
          }, stall);
        } else if (phase === 'after') after += c.length;
      });
    });
    r.on('error', e => (e.code === 'ECONNRESET' ? null : reject(e)));
    r.on('close', () => reject(new Error(`${url}: the connection closed before an answer`)));
  });
}

test('pacing: songs start at full speed, then go at a steady pace, with no rush after a stall', async () => {
  const MB = 1024 * 1024, BURST = 20 * MB, RATE = 3 * MB;
  const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 60, file: 'big.mp4' }) }, files: { 'big.mp4': Buffer.alloc(60 * MB, 1) } });
  const plain = await start({ initial: { paused: true, current: song(1, 'No length', 'Alice', { duration: 0, file: 'big.mp4' }) }, files: { 'big.mp4': Buffer.alloc(60 * MB, 1) } });
  const fastest = async (bytes, good, from = s) => {
    let best = Infinity;
    for (let i = 0; i < 3 && !good(best); i++) {
      const t = Date.now(), r = await from.get('/video/1', { headers: { Range: `bytes=0-${bytes - 1}` } });
      assert.equal(r.body.length, bytes);
      best = Math.min(best, (Date.now() - t) / 1000);
    }
    return best;
  };
  const first = await fastest(2 * MB, t => t < 0.5);
  assert.ok(first < 0.5, `the start of a song comes straight away: ${first}s (fastest of 3)`);
  const unpaced = await fastest(BURST + 3 * MB, () => false, plain), most = 2.5 + unpaced;
  const took = await fastest(BURST + 3 * MB, t => t < most);
  assert.ok(took > 0.7 && took < most, `20 MB at full speed + 3 MB at 3 MB/s took ${took.toFixed(1)}s, and ${unpaced.toFixed(1)}s without pacing (expected ~1s more, fastest of 3)`);
  const after = await readWithStall(s, '/video/1', { pauseAt: BURST + MB, stall: 3000, window: 3000 });
  assert.ok(after < 28 * MB, `after a stall: ${(after / MB).toFixed(1)} MB in 3 s, not the remaining 39 MB at once (what the computer had already buffered, plus a few seconds' worth)`);
});

test('loading a song quickly: its whole index comes at full speed, however long the song, and a browser can keep what it has loaded until the file changes', async () => {
  const MB = 1024 * 1024, box = (name, size) => { const b = Buffer.alloc(size, 1); b.writeUInt32BE(size, 0); b.write(name, 4, 'latin1'); return b; };
  const file = Buffer.concat([box('ftyp', 32), box('moov', 3 * MB), box('mdat', MB)]);
  const s = await start({ initial: { paused: true, current: song(1, 'Long song', 'Alice', { duration: 7200, file: 'long.mp4', audio: 'long.m4a' }) }, files: { 'long.mp4': file, 'long.m4a': file } });
  let best = Infinity;
  for (let i = 0; i < 3 && best > 1; i++) {
    const t = Date.now();
    assert.equal((await s.get('/audio/1', { headers: { Range: `bytes=0-${3 * MB - 1}` } })).body.length, 3 * MB);
    best = Math.min(best, (Date.now() - t) / 1000);
  }
  assert.ok(best < 1, `the index took ${best}s (fastest of 3)`);
  const first = await s.get('/audio/1', { headers: { Range: 'bytes=0-99' } }), etag = first.headers.etag;
  assert.equal(first.headers['cache-control'], 'private, no-cache', 'only in that person\'s browser, and checked each time');
  assert.equal((await s.get('/audio/1', { headers: { Range: 'bytes=0-99', 'If-None-Match': etag } })).status, 304, 'still the same');
  assert.equal((await s.get('/audio/1', { headers: { Range: 'bytes=100-199', 'If-Range': etag } })).status, 206, 'the next part of the same file');
  fs.appendFileSync(path.join(s.dir, 'data', 'downloads', 'long.m4a'), 'changed');
  assert.equal((await s.get('/audio/1', { headers: { Range: 'bytes=0-99', 'If-None-Match': etag } })).status, 206, 'a changed file is sent again');
  assert.equal((await s.get('/audio/1', { headers: { Range: 'bytes=100-199', 'If-Range': etag } })).status, 200, 'and never mixed with the old one');
  const video = Buffer.concat([box('ftyp', 32), box('moov', 3 * MB), box('mdat', 40 * MB)]);
  const within = async startedAt => {
    const from = await start({ initial: { current: song(1, 'Video', 'Alice', { duration: 100, file: 'video.mp4' }), startedAt }, files: { 'video.mp4': video } });
    const cookie = await from.cookie('Alice');
    return new Promise((resolve, reject) => {
      let n = 0;
      const r = http.get({ port: from.port, path: '/video/1', headers: { Cookie: cookie, Range: 'bytes=0-' } }, res => { res.on('data', c => { n += c.length; }).on('error', () => {}); setTimeout(() => { resolve(n / MB); r.destroy(); }, 1000); });
      r.on('error', reject);
    });
  };
  const [middle, beginning] = [await within(Date.now() - 50000), await within(Date.now())];
  assert.ok(middle >= 3 && middle < 8 && beginning > 9, `joining in the middle gets the index and little of the start, which is skipped: ${middle.toFixed(1)} MB, and ${beginning.toFixed(1)} MB at the beginning`);
});

test('the playing song\'s file goes missing: it\'s downloaded again and Activity says so, instead of silence until it would have ended', async () => {
  const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 1000, file: 'gone.mp4' }) } });
  fs.rmSync(path.join(s.dir, 'data', 'downloads', 'gone.mp4'));
  await waitFor(async () => (await s.log()).some(l => /"Song A" stopped because its file went missing/.test(l)), 15000, 'Activity to say so');
  await waitFor(async () => (await s.state()).current?.id === 1, 15000, 'it to play again');
  assert.equal((await s.get('/video/1')).status, 200);
});

test('one person can\'t hold hundreds of songs open: past 40, the oldest is closed; asking for news has a limit too', async () => {
  const s = await start({ initial: { paused: true, current: song(1, 'Song A', 'Alice', { duration: 1000, file: 'big.mp4' }) }, files: { 'big.mp4': Buffer.alloc(30e6, 1) } });
  const cookie = await s.cookie('Alice'), closed = [];
  const open = i => new Promise(ok => http.get({ port: s.port, path: '/video/1', agent: false, headers: { Cookie: cookie } }, r => {
    r.once('data', () => ok(r)).on('error', () => {}).on('close', () => closed.push(i));
  }).on('error', () => ok(null)));
  const all = [];
  for (let i = 0; i < 43; i++) all.push(await open(i));
  await waitFor(() => closed.length >= 3, 5000, 'the oldest to close');
  assert.deepEqual(closed.sort((a, b) => a - b), [0, 1, 2]);
  all.forEach(r => r?.destroy());
  const codes = await Promise.all(Array.from({ length: 320 }, () => s.get('/state').then(r => r.status)));
  assert.ok(codes.includes(429) && codes.filter(c => c === 200).length >= 250, 'about 300 in 10 seconds');
  assert.equal((await s.get('/state', { as: 'Bob' })).status, 200, 'others carry on');
});

test('even volume: songs from before are measured 2 at a time when it starts, not all at once', async () => {
  const s = await start({ initial: { current: song(1, 'Playing', 'Alice', { duration: 10000 }), queue: Array.from({ length: 7 }, (_, i) => song(i + 2, 'Saved ' + i)) } });
  const measured = () => JSON.parse(fs.readFileSync(s.statePath, 'utf8')).queue.filter(q => q.gain).length;
  await waitFor(() => measured() === 7, 10000, 'all of them to be measured');
  const already = fs.readFileSync(path.join(s.dir, 'measures.log'), 'utf8').trim().split('\n').map(Number);
  assert.equal(already.length, 8);
  assert.ok(Math.max(...already) <= 1, 'at most 2 at once (how many were already going as each started: ' + already + ')');
});

test('even volume: every song\'s loudness is measured, and loud ones are turned down to match (songs from before too)', async () => {
  const s = await start({ initial: { current: song(1, 'Saved before', 'Alice', { duration: 10000 }) } });
  const loudGain = Math.round(10 ** ((-14 - -8) / 20) * 1000) / 1000;
  await waitFor(async () => (await s.state()).current.gain === loudGain, 5000, 'the song playing to be measured');
  await s.post('/add', { url: 'https://www.youtube.com/watch?v=loud_000001' });
  const next = await waitFor(async () => { const n = (await s.state()).next; return n && n.gain !== 1 && n; }, 5000, 'the new song to be measured');
  assert.equal(next.gain, loudGain, 'about half the volume for a song at -8 LUFS (aiming for -14)');
  await waitFor(() => { try { return JSON.parse(fs.readFileSync(s.statePath, 'utf8')).queue.some(q => q.gain === loudGain); } catch { return false; } }, 3000, 'it to be saved');
  await s.restart();
  assert.equal((await s.state()).next.gain, loudGain, 'kept across a restart');
});

test('told to stop (Ctrl+C, systemctl stop): it saves and ends cleanly', { skip: process.platform === 'win32' && 'Windows has no stop signals' }, async () => {
  const s = await start();
  const exited = new Promise(r => s.proc.on('exit', (code, signal) => r([code, signal])));
  s.proc.kill('SIGTERM');
  assert.deepEqual(await exited, [0, null], 'it ended by itself, not killed');
});

test('a crash: what changed just before is saved, and server.log says what went wrong', async () => {
  const s = await start({ nodeArgs: ['--require', path.join(__dirname, 'fakes', 'crash.js')], expectProblems: /a crash, on purpose/ });
  const exited = new Promise(r => s.proc.on('exit', code => r(code)));
  fs.writeFileSync(path.join(s.dir, 'crash-now'), '');
  assert.equal(await exited, 1, 'it stops, so start.cmd or the service starts it again');
  assert.match(s.logText(), /CRASH Error: a crash, on purpose/);
  assert.ok(JSON.parse(fs.readFileSync(s.statePath, 'utf8')).chat.some(m => m.text === 'said just before the crash'), 'saved before stopping');
  await s.start();
  assert.ok((await s.state()).chat.some(m => m.text === 'said just before the crash'), 'still there after starting again');
  await s.stop();
  s.nodeArgs = ['--watch', ...s.nodeArgs];
  await s.start();
  const watcher = new Promise(r => s.proc.on('exit', () => r('stopped')));
  fs.writeFileSync(path.join(s.dir, 'crash-now'), '');
  assert.equal(await Promise.race([watcher, sleep(8000).then(() => 'still waiting')]), 'stopped', 'run by node --watch (as start.cmd does), the watcher stops too, so start.cmd starts it again');
});
});
