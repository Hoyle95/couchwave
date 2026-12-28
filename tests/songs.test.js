// ---------- Adding, downloading and removing songs ----------
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), http = require('http'), net = require('net');
const { testServers, song, yt, waitFor, sleep, secs, AT_ONCE, appCopy, testEnv } = require('./helpers');

const servers = testServers({ after });
const playing = { current: song(1, 'Playing now', 'Zed', { duration: 100000 }) };
const start = (config) => servers({ config, initial: playing });
const inQueue = async (s, pred) => (await s.state()).queue.find(pred);
const search = (s, q, as) => s.post('/search', { q }, { as });
const addFound = async (s, q) => { const { url } = (await search(s, q)).json.songs[0]; await s.post('/add', { url }); return url; };
const downloaded = s => fs.readdirSync(path.join(s.dir, 'data', 'downloads')).filter(f => !f.startsWith('test-'));
const saved = (s, text) => waitFor(() => fs.readFileSync(s.statePath, 'utf8').includes(text), 3000, `"${text}" to be saved`);

describe('songs', { concurrency: AT_ONCE }, () => {
test('a link: queued, downloaded, and its real title and channel (in any language) replace the link', async () => {
  const s = await start();
  assert.equal((await s.post('/add', { url: yt('okay_000001') })).status, 204);
  const q = await waitFor(() => inQueue(s, q => q.status === 'ready'), 5000, 'the download');
  assert.equal(q.title, 'Song okay_000001');
  assert.equal(q.duration, 200, 'its length, for the queue');
  assert.equal((await s.state()).next.channel, 'Channel okay_000001', 'the channel, for the page');
  assert.ok((await s.log()).includes('Alice: added "Song okay_000001" by Channel okay_000001'), 'log shows the title and channel, not the link');
  assert.ok(downloaded(s).some(f => f.endsWith('.m4a')), 'the audio-only copy was made');
  assert.ok((await s.get(`/video/${q.id}`)).body.equals(Buffer.alloc(48 * 1024, 5)), 'the video is sent without its sound, which pages get on its own');
  await waitFor(() => downloaded(s).length === 2, 3000, 'just the sound and the video to be kept');
  for (const id of ['uni_0000001', 'tab_0000001', 'noch_000001', 'topi_000001']) await s.post('/add', { url: yt(id) });
  await waitFor(async () => (await s.state()).queue.filter(x => x.status === 'ready').length === 5, 5000, 'the other downloads');
  await saved(s, 'Some Artist"');
  const kept = JSON.parse(fs.readFileSync(s.statePath, 'utf8')).queue.map(x => [x.title, x.channel]);
  assert.deepEqual(kept.slice(1), [['Café – Déjà Vu 🎵', 'Chaîne Café'], ['Left\tRight', 'Channel tab_0000001'], ['Song noch_000001', undefined], ['Song topi_000001', 'Some Artist']],
    'UTF-8 comes through right, a title can hold anything, a video without a channel has none, and YouTube\'s " - Topic" is dropped');
});

test('yt-dlp is only ever allowed to read YouTube, ignores its own settings file, and solves YouTube\'s challenges with the Node.js Couchwave runs on: for links, searches and playlists alike', async () => {
  const s = await start();
  await s.post('/add', { url: yt('okay_000003') });
  await search(s, 'some song');
  await s.post('/add', { url: 'https://www.youtube.com/playlist?list=PLtest', playlist: true });
  const sites = path.join(s.dir, 'yt-dlp-sites.log'), lines = () => { try { return fs.readFileSync(sites, 'utf8').trim().split('\n'); } catch { return []; } };
  await waitFor(() => lines().some(l => l.startsWith('download')) && lines().filter(l => l.startsWith('list')).length >= 2, 5000, 'a download, a search and a playlist');
  assert.deepEqual([...new Set(lines().map(l => l.split(' ')[1]))], ['youtube.*']);
  const runtimes = fs.readFileSync(path.join(s.dir, 'yt-dlp-js.log'), 'utf8').trim().split('\n');
  assert.equal(runtimes.length, lines().length, 'every run of yt-dlp gets it');
  assert.ok(runtimes.every(r => r === `node:${process.execPath}`), `node with its full path, so no other JavaScript runtime is needed (${[...new Set(runtimes)]})`);
  assert.ok(!fs.existsSync(path.join(s.dir, 'yt-dlp-own-settings.log')), 'and never the settings file whoever runs Couchwave has for yt-dlp');
});

test('a song\'s length is known in the queue before it downloads, when YouTube said it (searches and playlists)', async () => {
  const s = await servers({ initial: playing, env: { COUCHWAVE_FAKE_FREE_DISK: '0' } });
  await addFound(s, 'daft punk');
  await s.post('/add', { url: 'https://www.youtube.com/playlist?list=PLtest', playlist: true });
  await s.post('/add', { url: yt('okay_000004') });
  await waitFor(async () => (await s.state()).queue.length === 5, 5000, 'the playlist');
  const lengths = Object.fromEntries((await s.state()).queue.map(q => [q.url.slice(-11), q.duration]));
  assert.deepEqual(lengths, { '1daftpunk00': 180, plist_00001: 100, plist_00003: 120, plist_00004: 130, okay_000004: undefined }, 'a link\'s length comes once it has downloaded');
});

test('not a YouTube link, a cut-off one, far too much text, someone\'s own YouTube list (Watch Later, likes, history), or nothing at all: refused, and nothing in Activity; a song from your Watch Later is added on its own', async () => {
  const s = await start();
  for (const url of ['https://example.com/video', 'daft punk']) assert.deepEqual([(await s.post('/add', { url })).status, (await s.post('/add', { url })).text], [400, 'Couchwave can\'t play that link. Try one from another site, or add the video as a file'], url);
  assert.equal((await s.post('/add', { url: '   ' })).status, 400);
  assert.equal((await s.post('/add', { url: '\u0000\u0007' })).status, 400);
  const long = await s.post('/add', { url: 'x'.repeat(5000) });
  assert.deepEqual([long.status, long.text], [413, 'That\'s too long']);
  for (const url of ['https://www.youtube.com/watch?v=R8wM-EaYVd', 'https://youtu.be/R8wM-Ea', 'https://youtube.com/shorts/abc123']) {
    const r = await s.post('/add', { url });
    assert.deepEqual([r.status, r.text], [400, 'That link looks cut off. Copy the whole link again'], url);
  }
  const own = 'That\'s a list from someone\'s own account (like Watch Later, liked videos or history), so it can\'t be added. Add its songs one at a time';
  for (const [url, playlist] of [['https://www.youtube.com/playlist?list=WL', true], ['https://www.youtube.com/playlist?list=LL', false], ['music.youtube.com/playlist?list=LM', true],
    ['https://www.youtube.com/feed/history', false], ['https://www.youtube.com/feed/subscriptions', true], ['https://www.youtube.com/feed/library', false], [yt('own_0000001') + '&list=WL&index=3', true]]) {
    const r = await s.post('/add', { url, playlist });
    assert.deepEqual([r.status, r.text], [400, own], url);
  }
  assert.equal((await s.state()).queue.length, 0);
  assert.ok(!(await s.log()).some(l => /added/.test(l)));
  assert.equal((await s.post('/add', { url: yt('own_0000001') + '&list=WL&index=3' })).status, 204);
  assert.deepEqual((await s.state()).queue.map(q => q.url), [yt('own_0000001')], 'just that song, as a plain link');
  assert.equal((await s.post('/add', { url: yt('own_0000002') + '&list=WLfriendsmix', playlist: true })).status, 204, 'an ordinary playlist that happens to start with WL is fine');
});

test('control characters in a link or a song name can\'t stop Couchwave: they\'re taken out, and ones an older Couchwave saved just fail', async () => {
  const s = await start();
  assert.equal((await s.post('/add', { url: 'https://www.youtube.com/watch?v=\u0000' })).status, 204);
  assert.equal((await search(s, 'daft\u0000punk')).json.songs[0].title, 'daft punk - top result', 'a space instead');
  assert.equal((await s.post('/add', { url: 'https://www.youtube.com/playlist?list=PLtest\u0000', playlist: true })).status, 204);
  await waitFor(async () => (await s.log()).some(l => /added playlist "Test Playlist" \(3 songs/.test(l)), 5000, 'the playlist');
  await s.restart();
  const bad = 'https://www.youtube.com/watch?v=\u0000';
  const old = await servers({ initial: { ...playing, playlists: [{ id: 'playlist-1', link: bad + '&list=x', who: 'Alice' }], log: [{ t: Date.now(), by: 'Alice', text: 'is adding a playlist…', id: 'playlist-1' }],
    queue: [song(2, bad, 'Bob', { url: bad, status: 'downloading', file: undefined }), song(3, 'Searching', 'Cara', { url: null, status: 'searching', query: 'a\u0000b', file: undefined })] } });
  await waitFor(async () => { const { queue } = await old.state(); return queue.length === 1 && queue[0].status === 'failed' && queue[0].error === 'Download error'; }, 5000, 'the link to fail; a search saved by an older Couchwave is dropped');
  assert.ok((await old.log()).some(l => l.startsWith('Alice: couldn\'t read the playlist')));
  await old.logHas(/couldn't start yt-dlp: /);
  await old.post('/add', { url: yt('okay_000009') });
  await waitFor(() => inQueue(old, q => q.url === yt('okay_000009') && q.status === 'ready'), 5000, 'other songs to carry on downloading');
});

test('searching from the pop-up: up to 5 results, best first, marked when already playing or queued; a result added gets its name and length straight away; what it says when nothing fits, when the name is empty, and when YouTube pushes back (then it waits, as downloads do); 10 searches a minute each', async () => {
  const s = await servers({ initial: { current: song(1, 'Now', 'Zed', { url: yt('1nowplaying'), duration: 100000 }), queue: [song(2, 'Queued', 'Bob', { url: yt('2queuedsong') })] } });
  const search = (q, as) => s.post('/search', { q }, { as });
  let r = await search('now playing');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.songs.map(x => [x.title, x.duration, x.here]), [['now playing - top result', 180, 'Playing now'], ['now playing - second result', 200, undefined]],
    'the livestream is left out');
  r = await search('queued song');
  assert.equal(r.json.songs[1].here, 'In the queue');
  r = await search('a-ha Take On Me', 'Bob');
  assert.equal(r.json.songs[0].url, yt('aha_take001'), 'best first: Take On Me, though YouTube put The Sun Always Shines on T.V. first');
  r = await search('fresh pick');
  const pick = r.json.songs[0];
  assert.equal((await s.post('/add', { url: pick.url })).status, 204);
  const added = await inQueue(s, q => q.url === pick.url);
  assert.deepEqual([added.title, added.duration, added.channel], ['fresh pick - top result', 180, 'Channel 1freshpick0'], 'known at once, before it downloads');
  assert.ok((await s.log()).includes('Alice: added "fresh pick - top result" by Channel 1freshpick0'));
  r = await search('   ');
  assert.deepEqual([r.status, r.text], [400, 'Type a song name']);
  r = await search('toolong song');
  assert.deepEqual([r.status, r.text], [404, 'Couldn\'t find anything shorter than 3 hours for "toolong song"']);
  r = await search('nothing');
  assert.deepEqual([r.status, r.text], [404, 'Couldn\'t find anything for "nothing"']);
  const reads = () => { try { return fs.readFileSync(path.join(s.dir, 'list-reads.log'), 'utf8').trim().split('\n').length; } catch { return 0; } };
  r = await search('ratelimit please');
  assert.equal(r.status, 503);
  assert.match(r.text, /^The video site asked Couchwave to slow down, so searching waits a little\. Try again in \d+ minutes?$/, 'YouTube\'s answer, not "nothing found"');
  const before = reads();
  r = await search('anything else', 'Bob');
  assert.equal(r.status, 503, 'while YouTube\'s pause lasts, searches wait too');
  assert.equal(reads(), before, 'without asking YouTube');
  for (let i = 0; i < 4; i++) assert.notEqual((await search(`one more ${i}`)).status, 429);
  r = await search('one too many');
  assert.deepEqual([r.status, r.text], [429, 'Slow down a little: you\'ve searched a lot there. Try again in a minute, or search another site'], 'the 11th search in a minute');
  assert.notEqual((await s.post('/search', { q: 'x', site: 'soundcloud' })).status, 429, 'each site is counted on its own');
});

test('what searches found is remembered for adding (its name and length) only for the last 500 songs and 15 minutes', async () => {
  let s = await servers({ initial: playing });
  const people = Array.from({ length: 13 }, (_, i) => `Searcher ${i}`);
  const search = async (q, i = 0) => { for (;;) { const r = await s.post('/search', { q }, { as: people[i % people.length] }); if (r.status !== 429) return r.json.songs; await s.later(10); } };
  const nameOnAdding = async url => { await s.post('/add', { url }); return (await inQueue(s, q => q.url === url)).title; };
  const found = [];
  for (let i = 0; i <= 101; i++) found.push(await search(`five ${i}`, i));
  assert.equal(new Set(found.flat().map(x => x.url)).size, 510, '510 different songs found (5 for each search)');
  assert.notEqual(await nameOnAdding(found[0][0].url), 'five 0 - result 1', 'the oldest is forgotten once 500 newer ones are remembered');
  assert.equal(await nameOnAdding(found[2][0].url), 'five 2 - result 1', 'the ones just after it are still known: forgotten for the number, not their age');
  assert.equal(await nameOnAdding(found[101][0].url), 'five 101 - result 1', 'a recent one is still known');
  s = await servers({ initial: playing });
  const aged = (await search('five aged'))[1];
  await s.later(901);
  await search('five later');
  assert.notEqual(await nameOnAdding(aged.url), 'five aged - result 2', 'forgotten after 15 minutes');
});

test('lots of searches and playlists at once: YouTube is read 3 at a time, the rest wait their turn; a search given up on in the pop-up stops (also when its answer waits behind another on the same connection) or never starts; a full queue (500 songs) takes no more', async () => {
  const s = await start();
  const cookie = await s.cookie('Alice');
  const giveUp = (q, after) => new Promise(done => {
    const r = http.request({ host: '127.0.0.1', port: s.port, path: '/search', method: 'POST', headers: { Cookie: cookie } }, () => {});
    r.on('error', done);
    r.end(JSON.stringify({ q }));
    setTimeout(() => { r.destroy(); done(); }, after);
  });
  const reads = () => { try { return fs.readFileSync(path.join(s.dir, 'list-reads.log'), 'utf8').trim().split('\n').map(Number); } catch { return []; } };
  await giveUp('stuck given up', 300);
  const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const stopped = f => { fs.rmSync(path.join(s.dir, f), { force: true }); return false; };
  const searching = () => fs.readdirSync(s.dir).filter(f => f.startsWith('reading-') && (alive(Number(f.slice(8))) || stopped(f))).length;
  await waitFor(() => !searching(), 5000, 'the search to stop once the pop-up is closed (left alone, it would take 20 seconds)');
  const ask = q => `POST /search HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ${cookie}\r\nContent-Length: ${Buffer.byteLength(JSON.stringify({ q }))}\r\n\r\n${JSON.stringify({ q })}`;
  const both = net.connect(s.port, '127.0.0.1').on('error', () => {});
  both.write(ask('stuck ahead') + ask('stuck behind'));
  await waitFor(() => searching() === 2, 5000, 'two searches asked for on one connection, the second answered only after the first');
  both.destroy();
  await waitFor(() => !searching(), 5000, 'both to stop, also the one whose answer was still waiting for the connection');
  const bobs = s.post('/search', { q: 'slow same song' }, { as: 'Bob' });
  await giveUp('slow same song', 300);
  const bob = await bobs;
  assert.deepEqual([bob.status, bob.json?.songs?.[0]?.title], [200, 'slow same song - top result'], 'someone else searching for the same thing still gets their answer');
  const seven = Array.from({ length: 7 }, (_, i) => search(s, `slow search ${i}`, i < 4 ? 'Alice' : 'Bob'));
  await waitFor(() => searching() === 3, 5000, 'three of them to start');
  await giveUp('slow never started', 100);
  assert.deepEqual((await Promise.all(seven)).map(r => r.status), Array(7).fill(200), 'all seven get their answer');
  await sleep(500);
  const already = reads().slice(5);
  assert.equal(already.length, 7, 'the one given up on while it waited its turn never read YouTube');
  assert.ok(Math.max(...already) <= 2, `at most 3 at once (how many were already reading as each started: ${already})`);
  const full = await servers({ initial: { ...playing, queue: Array.from({ length: 499 }, (_, i) => ({ id: i + 2, url: yt(`full_${String(i).padStart(6, '0')}`), title: `Queued ${i}`, by: i % 2 ? 'Bob' : 'Cara', status: 'failed', error: 'Unavailable' })) } });
  assert.equal((await full.post('/add', { url: yt('plist_00001') + '&list=PLtest', playlist: true })).status, 204);
  await waitFor(async () => (await full.log()).includes('Alice: added playlist "Test Playlist" (1 song, 1 longer than 3 hours and 2 more than the queue has room for (500 songs) left out)'), 5000, 'the playlist, as far as it fits');
  const r = await full.post('/add', { url: yt('okay_000009') });
  assert.deepEqual([r.status, r.text], [409, 'The queue is full (500 songs). Add more once some have played']);
});

test('one person can\'t get in everyone\'s way: slow playlists leave room for searches (5 at a time each), and nobody can have more than 300 songs in the queue', async () => {
  const s = await servers({ initial: { ...playing, queue: Array.from({ length: 299 }, (_, i) => ({ id: i + 2, url: yt(`mine_${String(i).padStart(6, '0')}`), title: `Queued ${i}`, by: 'Bob', status: 'failed', error: 'Unavailable' })) } });
  const slow = [];
  for (let i = 0; i < 6; i++) slow.push(await s.post('/add', { url: `https://www.youtube.com/playlist?list=stuck${i}`, playlist: true }));
  assert.deepEqual(slow.map(r => r.status), [204, 204, 204, 204, 204, 429]);
  assert.match(slow[5].text, /last 5 playlists are still being added/);
  const asked = Date.now();
  assert.equal((await search(s, 'a quick one', 'Bob')).status, 200);
  assert.ok(Date.now() - asked < 10000, 'answered while the playlists are still being read');
  assert.equal((await s.post('/add', { url: yt('okay_000001') }, { as: 'Bob' })).status, 204, 'Bob\'s 300th');
  const more = await s.post('/add', { url: yt('okay_000002') }, { as: 'Bob' });
  assert.deepEqual([more.status, more.text], [409, 'You have 300 songs in the queue, the most one person can. Add more once some have played']);
  assert.equal((await s.post('/add', { url: yt('okay_000002') }, { as: 'Cara' })).status, 204, 'others still can');
});

test('a playlist: every playable song (private ones, too-long ones, livestreams, premieres and ones already queued or playing left out, and counted), or just the one if asked', async () => {
  const s = await start();
  await s.post('/add', { url: 'https://www.youtube.com/playlist?list=PLtest', playlist: true });
  await waitFor(async () => (await s.state()).queue.length === 3, 5000, '3 songs');
  assert.deepEqual((await s.state()).queue.map(q => q.url.slice(-11)).sort(), ['plist_00001', 'plist_00003', 'plist_00004'], 'the private one and the 4-hour one are skipped');
  assert.ok((await s.log()).includes('Alice: added playlist "Test Playlist" (3 songs, 1 longer than 3 hours left out)'));
  await s.post('/add', { url: yt('okay_000002') + '&list=PLtest' });
  await waitFor(async () => (await s.state()).queue.length === 4, 5000, 'just the one song');

  const t = await servers({ initial: { current: song(1, 'Playlist song 1', 'Zed', { duration: 100000, url: yt('plist_00001') }) } });
  await t.post('/add', { url: yt('plist_00003') }, { as: 'Bob' });
  await t.post('/add', { url: 'https://www.youtube.com/playlist?list=PLtest', playlist: true });
  await waitFor(async () => (await t.log()).some(l => /added playlist/.test(l)), 5000, 'the playlist');
  assert.deepEqual((await t.state()).queue.filter(q => q.by === 'Alice').map(q => q.url), [yt('plist_00004')]);
  assert.ok((await t.log()).includes('Alice: added playlist "Test Playlist" (1 song, 1 longer than 3 hours and 2 already in the queue left out)'));

  const u = await start();
  await u.post('/add', { url: 'https://www.youtube.com/playlist?list=PLlive', playlist: true });
  await waitFor(async () => (await u.log()).includes('Alice: added playlist "Live Playlist" (3 songs, 1 longer than 3 hours and 2 live or not out yet left out)'), 5000, 'the playlist with livestreams in it');
  assert.deepEqual((await u.state()).queue.map(q => q.url.slice(-11)), ['plive_00001', 'plive_00004', 'plive_00005'], 'a stream that\'s over is fine, and so is a song whose length YouTube doesn\'t say');
});

test('a big playlist: the first 100 songs, fitted in fairly around other people\'s, and only the top of the queue downloads', async () => {
  const s = await start();
  await s.post('/add', { url: yt('bobs_000001') }, { as: 'Bob' });
  await s.post('/add', { url: 'https://www.youtube.com/watch?v=bigp_000001&list=PLbig&index=1', playlist: true });
  await waitFor(async () => (await s.log()).some(l => /added playlist/.test(l)), 5000, 'the playlist');
  assert.ok((await s.log()).includes('Alice: added playlist "Big Playlist" (100 songs)'), 'the first 100 of 150');
  await s.post('/add', { url: yt('bobs_000002') }, { as: 'Bob' });
  let q = (await s.state()).queue;
  assert.equal(q.filter(x => x.by === 'Alice').length, 100);
  assert.equal(q.findIndex(x => x.url === yt('bobs_000002')), 3, 'Bob\'s next song goes 4th, not after all 100');
  q = await s.until(async () => { const q = (await s.state()).queue; return q.filter(x => x.status === 'ready').length >= 20 && q; }, 'the top 20 to download');
  assert.ok(q.slice(21).every(x => x.status === 'waiting'), 'the rest wait until they move up (the 21st may be one that downloaded before Bob\'s song pushed it down)');
});

test('a playlist still being read when Couchwave restarts is read again afterwards', async () => {
  const s = await start();
  await s.post('/add', { url: 'https://www.youtube.com/playlist?list=PLslow', playlist: true });
  await s.restart();
  await waitFor(async () => (await s.log()).some(l => /added playlist/.test(l)), 8000, 'the playlist, after the restart');
  assert.ok((await s.log()).includes('Alice: added playlist "Test Playlist" (3 songs, 1 longer than 3 hours left out)'));
  assert.equal((await s.state()).queue.length, 3);
});

test('a download that fails says why; YouTube\'s hiccups are retried by themselves (quietly), the rest wait for Retry', async () => {
  const s = await start();
  const cases = [
    ['fail_perm01', 'Unavailable', false], ['fail_priv01', 'Private video', false], ['fail_age001', 'Age-restricted', false],
    ['fail_memb01', 'Members only', false], ['live_000001', 'Livestreams aren\'t supported', false],
    ['fail_temp01', 'Blocked by the site (403)', true], ['fail_503001', 'The site had a problem (503)', true], ['fail_format', 'The site didn\'t offer the video', true],
  ];
  for (const [id] of cases) await s.post('/add', { url: yt(id) });
  const q = await waitFor(async () => {
    const q = (await s.state()).queue;
    return cases.every(([id]) => q.find(x => x.url === yt(id))?.status === 'failed') && q;
  }, 8000, 'every one to fail');
  for (const [id, error, retrying] of cases) {
    const x = q.find(y => y.url === yt(id));
    assert.deepEqual([x.error, x.retrying], [error, retrying], id);
  }
  const log = await s.log();
  assert.ok(log.some(l => /couldn't download .*\(Unavailable\)/.test(l)), 'failing for good is logged');
  assert.ok(!log.some(l => /couldn't download .*\((Blocked|The site)/.test(l)), 'the hiccups aren\'t: they\'ll try again');
  const perm = q.find(x => x.url === yt('fail_perm01'));
  await s.post('/retry', { id: perm.id });
  assert.ok((await s.log()).some(l => /^Alice: retried "/.test(l)));
  await waitFor(() => inQueue(s, x => x.id === perm.id && x.status === 'failed'), 5000, 'failing again');
});

test('YouTube pushing back (rate limit or bot check) pauses downloads for the whole room; then one song at a time tries, taking turns, until a few have worked', async () => {
  const s = await servers({ config: { downloadsAtOnce: 3 }, initial: playing });
  const blocked = path.join(s.dir, 'youtube-pushes-back'), songs = ['slow_push01', 'slow_push02', 'slow_push03'];
  const tries = () => { try { return fs.readFileSync(path.join(s.dir, 'download-tries.log'), 'utf8').trim().split('\n').map(l => l.split('\t')).map(([id, t]) => ({ id, t: +t })); } catch { return []; } };
  fs.writeFileSync(blocked, 'rate');
  for (const id of songs) await s.post('/add', { url: yt(id) });
  await waitFor(() => tries().length >= 3, 8000, 'all three to try (together: each takes a moment)');
  const q = await waitFor(async () => { const q = (await s.state()).queue; return q.every(x => x.error) && q.some(x => x.status === 'failed') && q; }, 8000, 'all three to fail');
  assert.deepEqual(q.map(x => x.error), songs.map(() => 'Rate limit'));
  assert.ok(q.filter(x => x.status === 'failed').every(x => x.retrying && x.retryIn >= 0), 'the page is told when each tries again');
  assert.ok((await s.log()).includes('server: the video site asked Couchwave to slow down (rate limit), so downloads wait a minute, then go one at a time until a few have worked'), 'Activity says why');
  fs.writeFileSync(blocked, 'bot');
  await s.later(45);
  assert.equal(tries().length, 3, 'nothing tries for the first minute');
  await s.until(() => tries().length === 4, 'one try after it');
  await waitFor(async () => (await s.state()).queue.some(x => x.error === 'Bot check'), 5000, 'a try that met the bot check');
  await s.later(100);
  assert.equal(tries().length, 4, 'then the pause is twice as long');
  await s.until(() => tries().length === 5, 'the next try');
  const t = tries();
  assert.deepEqual(t.slice(3, 5).map(x => x.id), ['slow_push01', 'slow_push02'], 'after each pause, one song tries, taking turns');
  fs.rmSync(blocked);
  const unblocked = tries().length;
  await s.until(async () => (await s.state()).queue.every(x => x.status === 'ready'), 'all three to download once one works');
  const after = tries().slice(unblocked);
  assert.ok(after[1].t - after[0].t >= 40, `on its own: the others start once it has worked (${after.map(x => x.t - after[0].t)})`);
  assert.ok((await s.log()).includes('server: downloads are back to normal: the video site is answering again'), 'and Activity says when it\'s over');
});

test('YouTube saying the video is unavailable because it limits everything for a while: counted as a rate limit, and tried again', async () => {
  const s = await start();
  fs.writeFileSync(path.join(s.dir, 'youtube-pushes-back'), 'session');
  await s.post('/add', { url: yt('okay_00000d') });
  const q = await waitFor(() => inQueue(s, q => q.status === 'failed'), 5000, 'it to fail');
  assert.deepEqual([q.error, q.retrying], ['Rate limit', true]);
  assert.ok((await s.log()).some(l => l.startsWith('server: the video site asked Couchwave to slow down (rate limit)')));
});

test('longer than maxVideoHours (3 by default, any number of hours in config.json): taken out before downloading, and Activity says why', async () => {
  const s = await start();
  await s.post('/add', { url: yt('long_000001') });
  await waitFor(async () => (await s.log()).includes(`Alice: tried to add ${yt('long_000001')}, but it's longer than 3 hours`), 5000, 'Activity to say why');
  assert.equal(await inQueue(s, q => q.url.endsWith('long_000001')), undefined, 'not in the queue');
  assert.deepEqual(downloaded(s), [], 'nothing downloaded');
  await s.post('/add', { url: yt('okay_000003') });
  await waitFor(() => inQueue(s, x => x.url.endsWith('okay_000003') && x.status === 'ready'), 5000, 'a normal song to download');
  for (const [maxVideoHours, text] of [[1.5, '1 hour 30 minutes'], [0.3, '18 minutes'], [1, '1 hour'], [3.75, '3 hours 45 minutes']]) {
    const t = await start({ maxVideoHours });
    await t.post('/add', { url: yt('long_000002') });
    await waitFor(async () => (await t.log()).includes(`Alice: tried to add ${yt('long_000002')}, but it's longer than ${text}`), 5000, `maxVideoHours ${maxVideoHours}`);
  }
  const big = await start({ maxVideoHours: 5 });
  await big.post('/add', { url: yt('long_000003') });
  await waitFor(() => inQueue(big, q => q.status === 'ready'), 5000, 'a 4-hour video to download with maxVideoHours 5');
});

test('a song name: results longer than maxVideoHours are passed over; if they all are, it says so', async () => {
  const s = await start();
  assert.deepEqual((await search(s, 'long song')).json.songs.map(x => x.url.slice(-11)), ['2longsong00'], 'the second result: the first is too long');
  const t = await start({ maxVideoHours: 0.01 });
  const r = await search(t, 'long song');
  assert.deepEqual([r.status, r.text], [404, 'Couldn\'t find anything shorter than 1 minute for "long song"']);
});

test('a video whose length YouTube doesn\'t say: measured from the file, and taken out (files and all) if it turns out too long', async () => {
  const s = await servers();
  await s.post('/add', { url: yt('nolen000001') });
  const st = await waitFor(async () => { const x = await s.state(); return x.current && x; }, 5000, 'it to play');
  assert.equal(st.current.duration, 42, 'from ffprobe');
  const t = await start({ maxVideoHours: 0.01 });
  await t.post('/add', { url: yt('nolen000002') });
  await waitFor(async () => (await t.log()).includes('Alice: tried to add "Song nolen000002", but it\'s longer than 1 minute'), 5000, 'Activity to say why');
  assert.equal(await inQueue(t, q => q.url.endsWith('nolen000002')), undefined, 'not in the queue');
  await waitFor(() => downloaded(t).length === 0, 3000, 'its files deleted');
});

test('downloadsAtOnce in config.json: how many download at the same time (the rest wait, in queue order)', async () => {
  const s = await start({ downloadsAtOnce: 1 });
  for (const id of ['slow_000001', 'slow_000002', 'slow_000003']) await s.post('/add', { url: yt(id) });
  let most = 0, sawWaiting = false;
  await waitFor(async () => {
    const q = (await s.state()).queue;
    most = Math.max(most, downloaded(s).filter(f => f.endsWith('.part')).length);
    sawWaiting ||= q.some(x => x.status === 'waiting');
    return q.length === 3 && q.every(x => x.status === 'ready');
  }, 9000, 'all three to download');
  assert.equal(most, 1, 'never more than one at a time');
  assert.ok(sawWaiting, 'the others waited their turn');
});

test('downloadAhead in config.json: only the top songs of the queue are downloaded ahead', async () => {
  const s = await start({ downloadAhead: 2 });
  for (const id of ['ahead_00001', 'ahead_00002', 'ahead_00003']) await s.post('/add', { url: yt(id) });
  await waitFor(async () => (await s.state()).queue.filter(x => x.status === 'ready').length === 2, 5000, 'the top two to download');
  await sleep(400);
  const q = (await s.state()).queue;
  assert.deepEqual(q.map(x => x.status), ['ready', 'ready', 'waiting'], 'the third waits until it\'s in the top two');
  await s.post('/remove', { id: q[0].id });
  await waitFor(() => inQueue(s, x => x.id === q[2].id && x.status === 'ready'), 5000, 'the third to download once it moved up');
  const t = await start({ downloadAhead: 1 });
  await t.post('/add', { url: yt('fail_perm01') });
  await waitFor(() => inQueue(t, x => x.status === 'failed' && !x.retryAt), 5000, 'the first song to fail for good');
  await t.post('/add', { url: yt('ahead_00005') });
  await waitFor(async () => { const st = await t.state(); return st.current?.url === yt('ahead_00005') || st.queue.some(x => x.url === yt('ahead_00005') && x.status === 'ready'); },
    5000, 'a song that can never download doesn\'t take a place in the top songs, so the one after it downloads');
});

test('delete (even mid-download) and undo; but not if someone has added the song again meanwhile', async () => {
  const s = await start();
  await s.post('/add', { url: yt('slow_000001') });
  const q = await waitFor(() => inQueue(s, q => q.status === 'downloading'), 5000, 'the download to start');
  await s.post('/remove', { id: q.id });
  assert.equal((await s.state()).queue.length, 0);
  const entry = (await s.state()).log.find(e => e.text === `removed "${q.title}"`);
  assert.equal(entry.undo, q.id, 'the log entry has an Undo button');
  await s.post('/undo', { id: q.id });
  const back = await inQueue(s, x => x.id === q.id);
  assert.ok(back && ['waiting', 'downloading'].includes(back.status), 'back, and downloading again: ' + back?.status);
  assert.ok((await s.log()).includes(`Alice: restored "${q.title}"`));
  await waitFor(() => inQueue(s, x => x.id === q.id && x.status === 'ready'), 9000, 'it to finish downloading');

  await s.post('/remove', { id: q.id });
  assert.equal((await s.post('/add', { url: 'https://youtu.be/slow_000001' }, { as: 'Bob' })).status, 204, 'Bob adds it again');
  const r = await s.post('/undo', { id: q.id });
  assert.deepEqual([r.status, /is already in the queue$/.test(r.text)], [409, true]);
  assert.equal((await s.state()).queue.filter(x => x.url === yt('slow_000001')).length, 1, 'only once');
});

test('undo lasts 10 minutes', async () => {
  const s = await servers({ initial: playing });
  await s.post('/add', { url: yt('undo_000002') });
  const q = await waitFor(() => inQueue(s, () => true), 3000, 'the song');
  await s.post('/remove', { id: q.id });
  assert.ok((await s.state()).log.some(e => e.undo === q.id), 'Undo shows straight away');
  await s.later(590);
  assert.ok((await s.state()).log.some(e => e.undo === q.id), 'and is still there just before 10 minutes');
  await s.later(15);
  assert.ok(!(await s.state()).log.some(e => e.undo === q.id), 'then goes');
  await s.post('/undo', { id: q.id });
  assert.equal((await s.state()).queue.length, 0, 'too late to bring it back');
});

test('your own song: removed straight away, and only you can undo it, even after a restart', async () => {
  const s = await start();
  await s.post('/add', { url: yt('mine_000001') }, { as: 'Alice' });
  const q = await waitFor(() => inQueue(s, x => x.status === 'ready'), 5000, 'the song to download');
  await s.post('/remove', { id: q.id }, { as: 'Alice' });
  assert.equal((await s.state()).queue.length, 0, 'gone');
  assert.equal((await s.post('/undo', { id: q.id }, { as: 'Bob' })).status, 403, 'Bob can\'t bring it back');
  await saved(s, '"trash":[{');
  await s.restart();
  assert.ok((await s.state()).log.some(e => e.undo === q.id), 'the Undo button is still there after a restart');
  assert.equal((await s.post('/undo', { id: q.id }, { as: 'Bob' })).status, 403, 'still not for Bob');
  await s.post('/undo', { id: q.id }, { as: 'Alice' });
  assert.equal((await inQueue(s, x => x.id === q.id))?.status, 'ready', 'Alice can, and it\'s ready to play without downloading again');
});

test('anyone else\'s song: a vote to remove it, shown to everyone; 60% of the people online removes it, for good (no Undo)', async () => {
  const s = await start();
  const stop = await s.keepOnline('Alice', 'Bob', 'Cara');
  await s.post('/add', { url: yt('vote_000001') }, { as: 'Alice' });
  const q = await waitFor(() => inQueue(s, () => true), 5000, 'the song');
  await s.post('/remove', { id: q.id, vote: true }, { as: 'Bob' });
  const x = await inQueue(s, y => y.id === q.id);
  assert.ok(x, '1 vote of 3: still there');
  assert.deepEqual(x.removeVoters, ['Bob'], 'everyone sees who voted');
  await s.post('/remove', { id: q.id, vote: false }, { as: 'Bob' });
  assert.deepEqual((await inQueue(s, y => y.id === q.id)).removeVoters, [], 'a vote can be taken back');
  await s.post('/remove', { id: q.id, vote: true }, { as: 'Bob' });
  await s.post('/remove', { id: q.id, vote: true }, { as: 'Cara' });
  assert.ok(!(await inQueue(s, y => y.id === q.id)), '2 of 3: removed');
  assert.ok((await s.log()).some(l => /^Cara: removed ".+" \(2 of 3 voted\)$/.test(l)), 'the log says how many voted');
  assert.ok(!(await s.state()).log.some(e => e.undo === q.id), 'voted out: no Undo button for anyone');
  for (const who of ['Cara', 'Bob', 'Alice']) await s.post('/undo', { id: q.id }, { as: who });
  assert.ok(!(await inQueue(s, y => y.id === q.id)), 'not the deciding voter, the others, or whoever added it can bring it back');
  stop();
});

test('people leaving can tip a vote to remove (votes only count while online)', async () => {
  const s = await start();
  await s.post('/add', { url: yt('vote_000003') }, { as: 'Alice' });
  const q = await waitFor(() => s.queued(() => true, 'Bob'), 5000, 'the song');
  const stopAll = await s.keepOnline('Bob', 'Cara', 'Dan');
  await s.post('/remove', { id: q.id, vote: true }, { as: 'Bob' });
  await waitFor(async () => (await s.state('Bob')).users.join() === 'Bob,Cara,Dan', secs(15), 'Alice to drop off');
  assert.ok(await s.queued(y => y.id === q.id, 'Bob'), '1 of 3: still there');
  stopAll(); const stopBob = await s.keepOnline('Bob');
  await waitFor(async () => !(await s.queued(y => y.id === q.id, 'Bob')), secs(20), 'the song to be removed once they\'ve gone');
  assert.ok((await s.log('Bob')).some(l => /^Bob: removed "/.test(l)), 'by Bob\'s vote');
  stopBob();
});

test('the queue\'s order: people take turns (one person\'s pile doesn\'t keep everyone waiting), and it can\'t be reordered by hand', async () => {
  const s = await start();
  for (const id of ['fair_000001', 'fair_000002', 'fair_000003']) await s.post('/add', { url: yt(id) }, { as: 'Alice' });
  await s.post('/add', { url: yt('fair_000004') }, { as: 'Bob' });
  const q = (await s.state()).queue;
  assert.deepEqual(q.map(x => x.by), ['Alice', 'Bob', 'Alice', 'Alice'], 'Bob goes second, not last');
  assert.equal((await s.post('/move', { id: q[3].id, to: 0 }, { as: 'Alice' })).status, 404, 'there\'s no way to move a song');
  assert.deepEqual((await s.state()).queue.map(x => x.id), q.map(x => x.id), 'still in the same order');
  await s.post('/add', { url: yt('fair_000005') }, { as: 'toString' });
  await s.post('/add', { url: yt('fair_000006') }, { as: 'toString' });
  assert.deepEqual((await s.state()).queue.map(x => x.by), ['Alice', 'Bob', 'toString', 'Alice', 'toString', 'Alice'], 'whatever the nickname');
});

test('every kind of YouTube link is stored as one standard link, and a song already queued or playing can\'t go in twice', async () => {
  const s = await servers({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000, url: yt('nowp_000001') }) } });
  for (const [link, id] of [['https://youtu.be/link_000001?si=abc', 'link_000001'], ['https://www.youtube.com/shorts/link_000002', 'link_000002'],
    ['https://music.youtube.com/watch?v=link_000003&feature=share', 'link_000003'], ['https://m.youtube.com/watch?feature=x&v=link_000004', 'link_000004'],
    ['https://youtube.com/shorts/link_000005?si=Ab12Cd34', 'link_000005'], ['https://youtu.be/link_000006?si=Ab12Cd34&t=42', 'link_000006'],
    ['Https://WWW.YouTube.com/watch?v=link_00000A', 'link_00000A'], ['youtube.com/watch?v=link_00000B', 'link_00000B'], ['www.youtube.com/watch?v=link_00000C', 'link_00000C'],
    ['youtu.be/link_00000D', 'link_00000D']]) {
    assert.equal((await s.post('/add', { url: link })).status, 204, link);
    assert.ok(await inQueue(s, q => q.url === yt(id)), `${link} is stored as ${yt(id)}`);
  }
  const again = await s.post('/add', { url: 'https://www.youtube.com/shorts/link_000001' }, { as: 'Bob' });
  assert.equal(again.status, 409, 'the same song, as a different kind of link');
  assert.match(again.text, /is already in the queue$/);
  const nowPlaying = await s.post('/add', { url: yt('nowp_000001') }, { as: 'Bob' });
  assert.equal(nowPlaying.status, 409);
  assert.match(nowPlaying.text, /is playing right now$/);
  assert.equal((await s.post('/add', { url: 'https://youtu.be/link_000005?si=Zz99' }, { as: 'Bob' })).status, 409, 'a Short shared as a youtu.be link is the same video');
  await s.post('/add', { url: yt('slow_000009') }, { as: 'Bob' });
  const downloading = await s.post('/add', { url: 'https://youtu.be/slow_000009' });
  assert.equal(downloading.status, 409);
  assert.equal(downloading.text, 'That song is already in the queue', 'still downloading, so no title yet');
  assert.equal((await s.state()).queue.length, 11);
});

test('adding songs has a speed limit: 30 a minute each (enough for a few searches\' worth of picks), then a polite refusal (others can still add)', async () => {
  const s = await start();
  for (let i = 0; i < 30; i++) assert.equal((await s.post('/add', { url: yt(`rate_${String(i).padStart(6, '0')}`) })).status, 204);
  const r = await s.post('/add', { url: yt('rate_000031') });
  assert.equal(r.status, 429);
  assert.match(r.text, /^Slow down a little/);
  assert.equal((await s.post('/add', { url: yt('rate_000030') }, { as: 'Bob' })).status, 204, 'Bob isn\'t affected');
  assert.equal((await s.state()).queue.length, 31);
});

// ---------- A song's way from the queue to playing ----------
test('a song removed after its download, while its sound is being split off: that stops too, and Undo gets it again', async () => {
  const s = await servers({ initial: playing });
  const splitting = () => { try { return fs.readFileSync(path.join(s.dir, 'splitting.log'), 'utf8').trim().split('\n').map(Number); } catch { return []; } };
  fs.writeFileSync(path.join(s.dir, 'slow-split'), '');
  await s.post('/add', { url: yt('okay_000001') });
  await waitFor(() => splitting().length === 1, 5000, 'the splitting to start');
  const [q] = (await s.state()).queue;
  assert.equal(q.status, 'downloading');
  await s.post('/remove', { id: q.id });
  await waitFor(() => !running(splitting()[0]), 5000, 'it to stop');
  fs.rmSync(path.join(s.dir, 'slow-split'));
  assert.equal((await s.post('/undo', { id: q.id })).status, 204);
  await s.until(() => inQueue(s, x => x.id === q.id && x.status === 'ready'), 'it to download again');
});

test('only sensible changes to a song\'s status are allowed, and stopping a song\'s job stops every program it started', async () => {
  const { dir, clean } = appCopy();
  try {
    const script = `const status = require('./lib/status'), out = {};
      const item = (was, more) => ({ id: 1, title: 'Song', status: was, ...more });
      for (const was of ['waiting', 'downloading', 'failed', 'ready']) {
        const can = [];
        for (const [to, go] of [['downloading', i => status.begin(i, 'x')], ['ready', i => status.ready(i)], ['failed', i => status.fail(i, 'why')]]) { const i = item(was); if (go(i) && i.status === to) can.push(to); else if (i.status !== was) can.push('broken'); }
        const i = item(was); status.wait(i); can.push(i.status);
        out[was] = can.join();
      }
      const i = item('waiting', { id: 2 }), job = status.begin(i, 'x'), over = [];
      job.whenOver(() => over.push('tidied'));
      const programs = [1, 2].map(() => job.run('ffmpeg', ['-i', 'x'], 0));
      out.busy = status.isBusy(i);
      Promise.all(programs.map(p => new Promise(r => p.on('close', r)))).then(() => { require('fs').writeSync(1, JSON.stringify({ ...out, over, after: [job.over, status.isBusy(i), i.status, i.out] })); process.exit(0); });
      status.wait(i);`;
    const r = require('child_process').spawnSync(process.execPath, ['-e', script], { cwd: dir, encoding: 'utf8', timeout: 15000, env: testEnv({ COUCHWAVE_FAKE_HANG: 'ffmpeg' }) });
    assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1) || '{}'), { waiting: 'downloading,waiting', downloading: 'ready,failed,waiting', failed: 'waiting', ready: 'waiting', busy: true, over: ['tidied'], after: [true, false, 'waiting', null] }, r.stderr);
  } finally { clean(); }
});

test('songs added, removed, brought back, retried and skipped at random, all at once: none gets stuck, and nothing is left running', async () => {
  const s = await servers({ initial: playing, config: { downloadsAtOnce: 3 } });
  const people = ['Ann', 'Ben', 'Cat'], ids = ['okay_000001', 'okay_000002', 'slow_000001', 'slow_000002', 'fail_temp01', 'fail_perm01', 'okay_000003', 'slow_000003', 'okay_000004'];
  let seed = 7;
  const any = list => { seed = seed * 48271 % 2147483647; return list[seed % list.length]; };
  for (let i = 0; i < 150; i++) {
    const as = any(people), st = await s.state(as), mine = st.queue.filter(q => q.by === as), undo = st.log.filter(e => e.undo && e.by === as);
    const todo = any(['add', 'add', 'remove', 'undo', 'retry', 'later']);
    if (todo === 'add') s.post('/add', { url: yt(any(ids)) }, { as }).catch(() => {});
    else if (todo === 'remove' && mine.length) s.post('/remove', { id: any(mine).id }, { as }).catch(() => {});
    else if (todo === 'undo' && undo.length) s.post('/undo', { id: any(undo).undo }, { as }).catch(() => {});
    else if (todo === 'retry' && st.queue.length) s.post('/retry', { id: any(st.queue).id }, { as }).catch(() => {});
    else if (todo === 'later') await s.later(2);
  }
  await s.until(async () => (await s.state()).queue.every(q => q.status === 'ready' || (q.status === 'failed' && !q.retrying)), 'every song to be ready, or failed for good');
  assert.deepEqual((await s.state()).queue.filter(q => q.status === 'failed' && !/fail_/.test(q.url)), [], 'only the broken ones failed');
  assert.doesNotMatch(s.logText(), /can't go from/);
  assert.deepEqual((await s.state()).progress, {}, 'no percentages left behind');
});

// ---------- A yt-dlp that waits ready for the next search ----------
const early = (s, what) => { try { return fs.readFileSync(path.join(s.dir, 'early.log'), 'utf8').split('\n').filter(l => l.startsWith(what)).map(l => Number(l.split('\t')[1])); } catch { return []; } };
const running = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const openPage = async s => {
  const cookie = await s.cookie();
  return new Promise((ok, fail) => { const req = http.get({ port: s.port, path: '/events', headers: { Cookie: cookie } }, res => { res.on('error', () => {}).resume(); ok(() => req.destroy()); }); req.on('error', fail); });
};

test('searching is quicker while someone has the page open: one yt-dlp waits ready, any search reaches it whole, another takes its place, and it goes when everyone has', async () => {
  const s = await start();
  await search(s, 'nobody watching');
  await s.later(5);
  assert.equal(early(s, 'waiting').length, 0, 'none while nobody has it open');
  const close = await openPage(s);
  for (const [i, q] of ['mambo #5', 'björk jóga', '宇多田ヒカル & "x" 100%'].entries()) {
    await waitFor(() => early(s, 'waiting').length > i, 5000, 'one to be ready');
    const r = await search(s, q);
    assert.ok(r.json.songs[0].title.startsWith(`${q} - `), r.text);
    assert.equal(early(s, 'used').length, i + 1, `"${q}" used it`);
  }
  assert.ok(!/Reading URLs/.test(s.logText()));
  await waitFor(() => early(s, 'waiting').length === 4, 5000, 'the next one');
  const last = early(s, 'waiting').at(-1);
  await s.later(5);
  assert.equal(early(s, 'waiting').length, 4, 'only ever one');
  assert.ok(running(last));
  close();
  await waitFor(() => !running(last), 8000, 'it to go once nobody has the page open');
});

test('two searches at the same moment, or one that finds the waiting yt-dlp broken: both still get their answer', async () => {
  const s = await start();
  const close = await openPage(s);
  await waitFor(() => early(s, 'waiting').length, 5000, 'one to be ready');
  const both = await Promise.all([search(s, 'first of two'), search(s, 'second of two', 'Bob')]);
  assert.deepEqual(both.map(r => r.json?.songs[0].title), ['first of two - top result', 'second of two - top result']);
  await waitFor(() => early(s, 'waiting').length === 2, 5000, 'the next one');
  fs.writeFileSync(path.join(s.dir, 'early-fails'), '');
  assert.equal((await search(s, 'fails halfway')).json.songs[0].title, 'fails halfway - top result');
  fs.writeFileSync(path.join(s.dir, 'early-breaks'), '');
  await waitFor(() => early(s, 'waiting').length === 3, 5000, 'one that stops by itself');
  await s.later(8);
  assert.equal(early(s, 'waiting').length, 3, 'not started over and over');
  assert.equal((await search(s, 'without it')).json.songs[0].title, 'without it - top result');
  close();
});

test('the waiting yt-dlp makes way for the update, comes back afterwards, and stops with Couchwave', async () => {
  const s = await servers({ initial: playing, env: { COUCHWAVE_TIME_SCALE: '0.05' } });
  await openPage(s);
  await waitFor(() => early(s, 'waiting').length, 5000, 'one to be ready');
  const checks = () => { try { return fs.readFileSync(path.join(s.dir, 'update-checks.log'), 'utf8'); } catch { return ''; } };
  await waitFor(() => /checked/.test(checks()), 8000, 'the update');
  assert.doesNotMatch(checks(), /still waiting/);
  const pid = await waitFor(() => early(s, 'waiting').findLast(running), 5000, 'one to be ready again');
  await s.stop();
  await waitFor(() => !running(pid), 5000, 'it to stop too');
});
});
