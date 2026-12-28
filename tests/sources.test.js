// ---------- Links from other sites, and files from people's own devices ----------
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), http = require('http');
const { testServers, song, yt, waitFor, AT_ONCE } = require('./helpers');

const start = testServers({ after });
const playing = { current: song(1, 'Playing now', 'Zed', { duration: 100000 }) };
const read = (s, f) => { try { return fs.readFileSync(path.join(s.dir, f), 'utf8'); } catch { return ''; } };
const inDownloads = s => fs.readdirSync(path.join(s.dir, 'data', 'downloads'));
const MEDIA = '\0\0\0\x18ftypisom';
const sendFile = (s, name, text, as) => sendRaw(s, name, MEDIA + text, as);
async function sendRaw(s, name, body, as = 'Alice', cut = Math.ceil(body.length / 2)) {
  const r = await s.post('/upload', { name, size: body.length }, { as });
  if (r.status !== 200) return r;
  let last;
  for (let at = 0; at < body.length && !(last?.status > 204); at += cut) last = await s.post(`/upload/part?id=${r.json.id}&at=${at}`, body.slice(at, at + cut), { as });
  return last;
}

describe('sources', { concurrency: AT_ONCE }, () => {
test('links from other sites: each is read only by that site\'s reader, without the cookies; kept in one form, so not twice; anything else, like an address at home, is refused', async () => {
  const s = await start({ initial: playing, config: { videoCookies: 'firefox' } });
  for (const [link, kept, reads] of [
    ['https://www.dailymotion.com/video/x5kesuj?playlist=x1', 'https://www.dailymotion.com/video/x5kesuj', 'dailymotion'],
    ['clips.twitch.tv/SomeClip-abc', 'https://clips.twitch.tv/SomeClip-abc', 'twitch:clips'],
    ['https://m.twitch.tv/clip/FromAPhone-1', 'https://clips.twitch.tv/FromAPhone-1', 'twitch:clips'],
    ['https://www.twitch.tv/videos/12345', 'https://www.twitch.tv/videos/12345', 'twitch:vod'],
    ['https://www.twitch.tv/somebody/video/6789', 'https://www.twitch.tv/videos/6789', 'twitch:vod'],
    ['https://www.dailymotion.com/video/x9abc_a-title-in-the-link_fun', 'https://www.dailymotion.com/video/x9abc', 'dailymotion'],
    ['https://soundcloud.com/band/not-out-yet/s-AbC123?si=1', 'https://soundcloud.com/band/not-out-yet/s-AbC123', 'soundcloud'],
    ['https://archive.org/embed/OldFilm_1', 'https://archive.org/details/OldFilm_1', 'archive\\.org'],
    ['https://streamable.com/dnd1#x', 'https://streamable.com/dnd1', 'streamable'],
    ['https://soundcloud.com/forss/flickermood?si=1', 'https://soundcloud.com/forss/flickermood', 'soundcloud'],
    ['http://c418.bandcamp.com/track/sweden/', 'https://c418.bandcamp.com/track/sweden', 'bandcamp'],
    ['https://archive.org/details/BigBuckBunny_124', 'https://archive.org/details/BigBuckBunny_124', 'archive\\.org'],
  ]) {
    assert.equal((await s.post('/add', { url: link })).status, 204, link);
    await waitFor(() => s.queued(q => q.url === kept && q.status === 'ready'), 5000, kept);
    assert.equal(read(s, 'yt-dlp-sites.log').trim().split('\n').at(-1), `download ${reads}`);
    assert.equal((await s.post('/add', { url: link }, { as: 'Bob' })).status, 409, `${link} again`);
  }
  assert.equal(read(s, 'cookies-used.log'), '');
  for (const url of ['http://192.168.1.1/video', 'http://localhost:3000/x', 'file:///etc/passwd', 'https://soundcloud.com/forss/sets', 'https://soundcloud.com.evil.example/a/b',
    'https://evil.example/https://streamable.com/dnd1', 'https://streamable.com:8080/dnd1', 'https://streamable.com@evil.example/dnd1', 'upload:0123456789abcdef01234567']) {
    assert.equal((await s.post('/add', { url })).status, 400, url);
  }
  assert.match((await s.post('/add', { url: 'https://soundcloud.com/forss/sets/soulhack' })).text, /that kind of link\. Paste the link to one video or song/);
});

test('while the main site pushes back, songs from elsewhere and files still come in', async () => {
  const s = await start({ initial: playing });
  fs.writeFileSync(path.join(s.dir, 'youtube-pushes-back'), 'rate');
  await s.post('/add', { url: yt('okay_000001') });
  await waitFor(() => s.queued(q => q.error === 'Rate limit'), 5000, 'the pushback');
  assert.equal((await sendFile(s, 'mine.mp4', 'a video')).status, 204);
  await waitFor(() => s.queued(q => q.title === 'mine' && q.status === 'ready'), 5000, 'the file');
});

test('a file: sent in parts, named after itself, converted by an ffmpeg that opens only that file, played, and deleted afterwards', async () => {
  const s = await start({ initial: playing });
  assert.equal((await sendFile(s, '../../My <b>holiday.mp4', 'a video of the sea')).status, 204);
  const q = await waitFor(() => s.queued(x => x.status === 'ready'), 5000, 'the file to be ready');
  assert.deepEqual([q.title, q.duration, q.by], ['My <b>holiday', 42, 'Alice']);
  assert.match(q.url, /^upload:[0-9a-f]{24}$/);
  await waitFor(() => !inDownloads(s).some(f => f.startsWith('upload-')), 3000, 'what was sent to be deleted once converted');
  const runs = read(s, 'converts.log').trim().split('\n');
  assert.equal(runs.length, 2);
  for (const r of runs) assert.match(r, /-protocol_whitelist file -format_whitelist (?!.*(hls|concat|dash))/);
  assert.match(runs[1], /-map_metadata -1/);
  assert.equal((await s.get(`/video/${q.id}`)).status, 200);
  await s.restart();
  assert.equal((await s.queued(x => x.id === q.id)).status, 'ready', 'still there after a restart');
});

test('a file that isn\'t a video, or is too long, says so; sound on its own gets a picture', async () => {
  const s = await start({ initial: playing });
  await sendFile(s, 'letter.mp4', 'not a video at all');
  await waitFor(() => s.queued(q => q.title === 'letter' && q.error === 'Not a video or sound file Couchwave can play' && !q.retrying), 5000, 'the reason');
  await sendFile(s, 'film.mp4', 'far too long for here');
  await waitFor(async () => (await s.log()).some(l => /tried to add "film", but it's longer than 3 hours/.test(l)), 5000, 'too long');
  await sendFile(s, 'tune.mp3', 'sound only, no picture');
  await waitFor(() => s.queued(q => q.title === 'tune'), 5000, 'the sound');
  await waitFor(() => /color=c=black/.test(read(s, 'converts.log')), 5000, 'its picture');
});

test('files that are refused: empty, too big, more than was promised, out of order, someone else\'s; cancelling deletes it; the setting turns files off', async () => {
  const s = await start({ initial: playing, config: { maxUploadMB: 1 } });
  assert.equal((await s.post('/upload', { name: 'a', size: 0 })).status, 400);
  assert.equal((await s.post('/upload', { name: 'a', size: 'big' })).status, 400);
  const big = await s.post('/upload', { name: 'a', size: 1024 * 1024 + 1 });
  assert.deepEqual([big.status, big.text], [413, 'That file is too big: the most is 1 MB']);
  const { id } = (await s.post('/upload', { name: 'a.mp4', size: 14 })).json;
  assert.equal((await s.post(`/upload/part?id=${id}&at=0`, 'ab', { as: 'Bob' })).status, 404, 'not Bob\'s');
  assert.equal((await s.post(`/upload/part?id=${id}&at=2`, 'ab')).status, 409, 'out of order');
  assert.equal((await s.post(`/upload/part?id=${id}&at=0`, MEDIA + 'abcde')).status, 409, 'more than promised');
  assert.equal((await s.post(`/upload/part?id=${id}&at=0`, MEDIA)).status, 204);
  assert.ok(inDownloads(s).includes(`upload-${id}`));
  await s.post('/upload/cancel', { id });
  await waitFor(() => !inDownloads(s).includes(`upload-${id}`), 3000, 'it to be deleted');
  assert.equal((await s.post('/upload', { name: 'a', size: 4 }, { cookie: '' })).status, 401);
  const off = await start({ config: { allowUploads: false } });
  assert.equal((await off.post('/upload', { name: 'a', size: 4 })).status, 403);
  assert.equal((await off.state()).uploadMB, undefined);
  const typo = await start({ config: { allowUploads: 'no' } });
  assert.equal((await typo.post('/upload', { name: 'a', size: 4 })).status, 403, 'a mistake keeps it off');
  await typo.logHas(/allowUploads should be true or false/);
  const full = await start({ env: { COUCHWAVE_FAKE_FREE_DISK: String(2 * 1024 ** 3 + 10) } });
  assert.equal((await full.post('/upload', { name: 'a', size: 100 })).status, 507);
});

test('searching other sites: SoundCloud (without its previews), Dailymotion and the Internet Archive, only ever giving links to that site; one that doesn\'t answer says so; YouTube pushing back doesn\'t stop them', async () => {
  const asked = [];
  let broken = false;
  const api = http.createServer((req, res) => {
    asked.push(decodeURIComponent(req.url.replace(/\+/g, ' ')));
    if (broken) { res.writeHead(500); return res.end(); }
    res.end(JSON.stringify(req.url.startsWith('/videos')
      ? { list: [{ id: 'x1', title: 'A clip', duration: 90, 'owner.screenname': 'Someone' }, { id: 'x2', title: 'Live', duration: 0, onair: true }, { id: '../../evil', title: 'Odd', duration: 9 }, { id: 'x3', title: 'Four hours', duration: 14400 }] }
      : { response: { docs: [{ identifier: 'OldFilm_1', title: ['An old film'], creator: 'A Studio', runtime: '1:02:03' }, { identifier: 'NoLength', title: 'No length' }] } }));
  });
  await new Promise(r => api.listen(0, '127.0.0.1', r));
  try {
    const s = await start({ initial: playing, env: { COUCHWAVE_SEARCH_URL: `http://127.0.0.1:${api.address().port}` } });
    fs.writeFileSync(path.join(s.dir, 'youtube-pushes-back'), 'rate');
    await s.post('/add', { url: yt('okay_000001') });
    await waitFor(() => s.queued(q => q.error === 'Rate limit'), 5000, 'the pushback');
    const find = async site => (await s.post('/search', { q: 'old film: (x) OR "y"', site })).json.songs.map(x => [x.url, x.title, x.channel, x.duration]);
    assert.deepEqual(await find('soundcloud'), [['https://soundcloud.com/band/whole-song', 'A whole song', 'Some Band', 200.5]]);
    const began = Date.now(), endless = await s.post('/search', { q: 'endless', site: 'soundcloud' });
    assert.equal(endless.json.songs.length, 5);
    assert.ok(Date.now() - began < 8000, 'answered as soon as there\'s enough, without waiting for the rest');
    assert.deepEqual(await find('dailymotion'), [['https://www.dailymotion.com/video/x1', 'A clip', 'Someone', 90]]);
    assert.deepEqual(await find('archive'), [['https://archive.org/details/OldFilm_1', 'An old film', 'A Studio', 3723], ['https://archive.org/details/NoLength', 'No length', undefined, undefined]]);
    assert.match(asked.at(-1), /q=title:\(old film x or y\) AND mediatype/, 'what people type can\'t change the question');
    fs.writeFileSync(path.join(s.dir, 'site-says.json'), JSON.stringify({ '/video/x1': '[dailymotion] x1: Something odd' }));
    assert.equal((await s.post('/add', { url: 'https://www.dailymotion.com/video/x1' })).status, 204);
    assert.equal((await s.queued(q => /x1$/.test(q.url))).title, 'A clip', 'its name straight away');
    const asks = asked.length;
    for (const site of ['archive', 'dailymotion']) assert.equal((await s.post('/search', { q: '🎵 !!', site })).status, 404, 'nothing to look for');
    assert.equal(asked.length, asks, 'so the site isn\'t asked');
    broken = true;
    const r = await s.post('/search', { q: 'x', site: 'archive' });
    assert.deepEqual([r.status, r.text], [503, 'That site isn\'t answering right now. Try again in a moment, or search another']);
    for (const site of ['elsewhere', 'constructor', '__proto__', 5]) assert.equal((await s.post('/search', { q: 'x', site })).status, 400, String(site));
  } finally { api.close(); }
});
test('only video and sound gets in, judged by what\'s in the file and not its name; pictures, pages, programs and lists of links don\'t', async () => {
  const s = await start({ initial: playing });
  const b = (...parts) => Buffer.concat(parts.map(p => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
  const packets = (first, step) => { const x = Buffer.alloc(step * 4 + first); for (let i = first; i < x.length; i += step) x[i] = 0x47; return x; };
  const good = { mp4: b(MEDIA, 'x'), mkv: b([0x1a, 0x45, 0xdf, 0xa3], 'x'), avi: b('RIFF....AVI LIST'), wav: b('RIFF....WAVEfmt '), aiff: b('FORM....AIFFCOMM'), ogg: b('OggS....'), flac: b('fLaC....'), mp3: b('ID3.....'),
    'plain.mp3': b([0xff, 0xfb, 0x90, 0], 'x'), 'padded.mp3': b(Buffer.alloc(300), [0xff, 0xfb, 0x90, 0]), aac: b([0xff, 0xf1, 0x50, 0x80]), ts: packets(0, 188), m2ts: packets(4, 192), mpg: b([0, 0, 1, 0xba], 'x'),
    wmv: b([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11], 'x'), flv: b('FLV\x01'), amr: b('#!AMR\n') };
  const bad = { 'jpg.mp4': b([0xff, 0xd8, 0xff, 0xe0], 'JFIF'), 'png.mp4': b([0x89], 'PNG\r\n'), 'heic.mov': b('\0\0\0\x18ftypheic'), 'page.mp4': b('<!doctype html>'), 'list.mp4': b('#EXTM3U\nfile:///etc/passwd'), 'concat.mp4': b('ffconcat version 1.0\nfile x'),
    'program.mp4': b('MZ\x90\0'), 'zip.mkv': b('PK\x03\x04'), 'text.mp3': b('hello'), 'utf16.mp3': b([0xff, 0xfe], 'h\0i\0'), 'zeros.mp4': Buffer.alloc(9000), 'webp.avi': b('RIFF....WEBPVP8 '), 'pdf.mp4': b('%PDF-1.7'), 'one.mp4': b('x') };
  const who = i => `Sender ${i % 9}`;
  for (const [i, [name, body]] of Object.entries(good).entries()) assert.equal((await sendRaw(s, name, body, who(i))).status, 204, name);
  for (const [i, [name, body]] of Object.entries(bad).entries()) {
    const r = await sendRaw(s, name, body, who(i));
    assert.deepEqual([r.status, r.text], [415, 'That isn\'t a video or sound file Couchwave can play or convert'], name);
  }
  assert.equal((await s.state()).queue.length, Object.keys(good).length);
});

test('a bad connection: a part sent twice, or again in a smaller piece, is only kept once, also the last one; a second tab waits instead of ending the first', async () => {
  const s = await start({ initial: playing });
  const body = Buffer.from(MEDIA + 'abcdefghij', 'latin1');
  const { id } = (await s.post('/upload', { name: 'bumpy.mp4', size: body.length })).json;
  const part = (at, end) => s.post(`/upload/part?id=${id}&at=${at}`, body.toString('latin1', at, end));
  assert.equal((await part(0, 14)).status, 204);
  assert.equal((await part(0, 14)).status, 204, 'the same again');
  assert.equal((await part(0, 6)).status, 204, 'less of it again');
  assert.equal((await s.post('/upload', { name: 'other.mp4', size: 20 })).status, 409, 'the second tab');
  assert.equal((await part(16, 18)).status, 409, 'a gap');
  assert.equal((await part(10, 18)).status, 204, 'some old, some new');
  assert.equal(fs.readFileSync(path.join(s.dir, 'data', 'downloads', `upload-${id}`), 'latin1'), body.toString('latin1', 0, 18));
  assert.equal((await part(18, body.length)).status, 204);
  assert.equal((await part(18, body.length)).status, 204, 'the last one again');
  assert.equal((await s.state()).queue.filter(q => q.title === 'bumpy').length, 1);
  assert.equal((await s.post(`/upload/part?id=${id}&at=-1`, 'x', { as: 'Bob' })).status, 404);
});

test('awkward files: no length written in it (like a browser\'s recording), sound that starts late, and one that can\'t be copied as it is', async () => {
  const s = await start({ initial: playing });
  await sendFile(s, 'recording.webm', 'no length');
  assert.equal((await waitFor(() => s.queued(q => q.title === 'recording' && q.status === 'ready'), 5000, 'the recording')).duration, 61.5);
  await sendFile(s, 'late.mp4', 'late sound');
  await waitFor(() => s.queued(q => q.title === 'late' && q.status === 'ready'), 5000, 'the late one');
  assert.match(read(s, 'converts.log').trim().split('\n').at(-1), /-c:a aac .*aresample=async=1:first_pts=0/);
  await sendFile(s, 'odd.avi', 'won\'t copy');
  await waitFor(() => s.queued(q => q.title === 'odd' && q.status === 'ready'), 5000, 'the odd one, converted after copying failed');
  assert.match(read(s, 'converts.log').trim().split('\n').at(-1), /-c:v libx264/);
});

test('another site pushing back: only its songs and searches wait, then one at a time until one works', async () => {
  const s = await start({ initial: playing });
  fs.writeFileSync(path.join(s.dir, 'soundcloud-pushes-back'), '');
  await s.post('/add', { url: 'https://soundcloud.com/band/one' });
  const q = await waitFor(() => s.queued(x => x.error === 'Rate limit'), 5000, 'the pushback');
  assert.ok(q.retrying, 'it tries again by itself');
  await s.post('/add', { url: 'https://soundcloud.com/band/two' });
  const r = await s.post('/search', { q: 'x', site: 'soundcloud' });
  assert.equal(r.status, 503);
  assert.match(r.text, /^SoundCloud asked Couchwave to slow down/);
  await s.post('/add', { url: yt('okay_000001') });
  await waitFor(() => s.queued(x => x.url === yt('okay_000001') && x.status === 'ready'), 5000, 'YouTube to carry on');
  assert.equal((await s.post('/search', { q: 'x' })).status, 200);
  assert.equal((await s.queued(x => /two$/.test(x.url))).status, 'waiting');
  fs.rmSync(path.join(s.dir, 'soundcloud-pushes-back'));
  await waitFor(async () => (await s.state()).queue.every(x => x.status === 'ready'), 25000, 'both to come in');
  const normal = async () => (await s.log()).some(l => /back to normal: SoundCloud is answering/.test(l));
  assert.ok(!(await normal()), 'two working isn\'t enough to go back to normal');
  const pause = () => JSON.parse(read(s, 'data/sites.json')).slowed.find(([site]) => site === 'soundcloud')[1].length;
  const first = pause();
  fs.writeFileSync(path.join(s.dir, 'soundcloud-pushes-back'), '');
  await s.post('/add', { url: 'https://soundcloud.com/band/three' });
  await waitFor(() => s.queued(x => x.error === 'Rate limit'), 5000, 'it to push back again');
  assert.equal(pause(), first * 2, 'a longer wait this time');
  fs.rmSync(path.join(s.dir, 'soundcloud-pushes-back'));
  for (const n of ['four', 'five']) await s.post('/add', { url: `https://soundcloud.com/band/${n}` });
  await waitFor(async () => (await s.state()).queue.every(x => x.status === 'ready'), 40000, 'all to come in');
  assert.ok((await s.log()).some(l => /back to normal: SoundCloud is answering/.test(l)));
});

test('a bot check while another download is already on its way: that one finishing doesn\'t end the pause', async () => {
  const s = await start({ initial: playing, config: { downloadsAtOnce: 3 } });
  fs.writeFileSync(path.join(s.dir, 'site-says.json'), JSON.stringify({ flagged_001: '[youtube] flagged_001: Sign in to confirm you’re not a bot' }));
  for (const id of ['slow_000001', 'flagged_001', 'okay_000001']) await s.post('/add', { url: yt(id) });
  await waitFor(() => s.queued(q => q.error === 'Bot check'), 5000, 'the bot check');
  await waitFor(() => s.queued(q => q.url === yt('slow_000001') && q.status === 'ready'), 9000, 'the one already on its way');
  assert.equal((await s.post('/search', { q: 'x' })).status, 503, 'still paused');
  const { until } = JSON.parse(read(s, 'data/sites.json')).slowed.find(([site]) => site === 'main')[1];
  assert.ok(until > Date.now(), 'and remembered');
});

test('a title with a line break in it is one title', async () => {
  const s = await start({ initial: playing });
  await s.post('/add', { url: yt('two_lines_1') });
  assert.equal((await waitFor(() => s.queued(q => /ready|failed/.test(q.status)), 5000, 'it')).title, 'First line 2nd line');
});

test('never too much from one site: after so many downloads in an hour, only the next two songs download; another site isn\'t held up', async () => {
  const s = await start({ initial: playing, env: { COUCHWAVE_HOURLY: '3' } });
  for (let i = 1; i <= 6; i++) await s.post('/add', { url: yt(`okay_00000${i}`) });
  await waitFor(async () => (await s.state()).queue.filter(q => q.status === 'ready').length === 3, 8000, 'three to download');
  await s.post('/add', { url: 'https://streamable.com/dnd1' });
  await waitFor(() => s.queued(q => /dnd1/.test(q.url) && q.status === 'ready'), 8000, 'the other site');
  assert.deepEqual((await s.state()).queue.map(q => q.status), ['ready', 'ready', 'ready', 'waiting', 'waiting', 'waiting', 'ready']);
  for (let i = 1; i <= 2; i++) await s.post('/remove', { id: (await s.state()).queue[0].id });
  await waitFor(async () => (await s.state()).queue.slice(0, 2).every(q => q.status === 'ready'), 5000, 'the next two');
  await s.logHas(/3 downloads from the video site in an hour: only the next two songs/);
});

test('the same search again is answered from memory, whoever asks and however it\'s typed, and isn\'t counted', async () => {
  const s = await start({ initial: playing });
  const reads = () => read(s, 'list-reads.log').trim().split('\n').filter(Boolean).length;
  const first = await s.post('/search', { q: 'Some Song' });
  await s.post('/add', { url: first.json.songs[0].url });
  for (let i = 0; i < 15; i++) {
    const again = await s.post('/search', { q: '  some   SONG ' }, { as: i % 2 ? 'Bob' : 'Alice' });
    assert.equal(again.status, 200);
    assert.equal(again.json.songs[0].here, 'In the queue', 'and still says what\'s here now');
  }
  assert.equal(reads(), 1);
  await s.post('/search', { q: 'nothing' });
  await s.post('/search', { q: 'nothing' });
  assert.equal(reads(), 3, 'finding nothing isn\'t remembered');
});

test('SoundCloud\'s short links, and other forms of the same link, are the same song; a short link that leads anywhere else is refused', async () => {
  const api = http.createServer((req, res) => { res.writeHead(302, { Location: req.url === '/good1' ? 'https://soundcloud.com/band/whole-song?p=a&si=1' : 'http://192.168.1.1/x' }); res.end(); });
  await new Promise(r => api.listen(0, '127.0.0.1', r));
  try {
    const s = await start({ initial: playing, env: { COUCHWAVE_SEARCH_URL: `http://127.0.0.1:${api.address().port}` } });
    assert.equal((await s.post('/add', { url: 'https://on.soundcloud.com/good1' })).status, 204);
    assert.ok(await s.queued(q => q.url === 'https://soundcloud.com/band/whole-song'));
    assert.equal((await s.post('/add', { url: 'https://on.soundcloud.com/bad1' })).status, 400);
    assert.equal((await s.post('/add', { url: 'https://m.soundcloud.com/band/whole-song' })).status, 409);
    for (const [one, same] of [['https://clips.twitch.tv/Abc-1', 'https://www.twitch.tv/someone/clip/Abc-1'], ['https://dai.ly/x9', 'https://www.dailymotion.com/embed/video/x9'], ['https://streamable.com/e/ab12', 'https://www.streamable.com/ab12']]) {
      assert.equal((await s.post('/add', { url: one })).status, 204, one);
      assert.equal((await s.post('/add', { url: same })).status, 409, same);
    }
  } finally { api.close(); }
});

test('something endless or enormous from another site is stopped', async () => {
  const s = await start({ initial: playing, env: { COUCHWAVE_BIGGEST_MB: '1' } });
  await s.post('/add', { url: 'https://archive.org/details/hugefile' });
  await waitFor(() => s.queued(q => q.error === 'Too big to download' && !q.retrying), 10000, 'it to be stopped');
});
test('interrupted while converting: a restart starts it again; removed halfway it stops, and undo brings it back', async () => {
  const s = await start({ initial: playing });
  await sendFile(s, 'long.mp4', 'slow convert');
  await waitFor(() => s.queued(q => q.status === 'downloading'), 5000, 'it to start');
  await s.restart();
  await waitFor(() => s.queued(q => q.title === 'long' && q.status === 'ready'), 12000, 'it to be converted after the restart');
  await sendFile(s, 'second.mp4', 'slow convert');
  const q = await waitFor(() => s.queued(x => x.title === 'second' && x.status === 'downloading'), 5000, 'the second');
  await s.post('/remove', { id: q.id });
  assert.equal(await s.queued(x => x.id === q.id), undefined);
  const undo = (await s.state()).log.find(e => e.undo === q.id);
  assert.ok(undo, 'it can be undone');
  await s.post('/undo', { id: undo.undo });
  await waitFor(() => s.queued(x => x.title === 'second' && x.status === 'ready'), 12000, 'it to be converted after all');
});

test('a phone that locks halfway: its file waits and carries on; if everyone\'s places are taken, the one quiet the longest makes room', async () => {
  const s = await start({ initial: playing, env: { COUCHWAVE_TIME_SCALE: '0.01' } });
  const people = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve'], body = MEDIA + 'abcdefghij', ids = {};
  for (const as of people) {
    ids[as] = (await s.post('/upload', { name: `${as}.mp4`, size: body.length }, { as })).json.id;
    assert.equal((await s.post(`/upload/part?id=${ids[as]}&at=0`, body.slice(0, 14), { as })).status, 204);
  }
  await new Promise(r => setTimeout(r, 2500));
  const rest = as => s.post(`/upload/part?id=${ids[as]}&at=14`, body.slice(14), { as });
  assert.equal((await rest('Eve')).status, 204, 'over four minutes later');
  assert.ok(await s.queued(q => q.title === 'Eve'));
  for (const as of ['Fay', 'Gus']) assert.equal((await s.post('/upload', { name: 'new.mp4', size: 20 }, { as })).status, 200, as);
  assert.equal((await rest('Ann')).status, 404, 'quiet the longest');
  assert.equal((await rest('Ben')).status, 204, 'only one made room');
});

test('cancelled just as a part is being saved: it still stops, and the next file can start straight away', async () => {
  const s = await start({ initial: playing });
  const part = MEDIA + 'x'.repeat(6 * 1024 * 1024);
  for (let i = 0; i < 12; i++) {
    const begun = await s.post('/upload', { name: 'big.mp4', size: part.length + 1 });
    assert.equal(begun.status, 200, `try ${i + 1}: ${begun.text}`);
    const { id } = begun.json, sent = s.post(`/upload/part?id=${id}&at=0`, part);
    await new Promise(r => setTimeout(r, i * 3));
    await s.post('/upload/cancel', { id });
    await sent;
    await waitFor(() => !inDownloads(s).some(f => f.includes(id)), 3000, 'it to be deleted');
    if (i % 4 === 3) await new Promise(r => setTimeout(r, 50));
  }
});

test('lots at once: files are converted one at a time while links keep downloading, and at most 5 are sent at a time', async () => {
  const s = await start({ initial: playing });
  const people = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay'];
  const begun = await Promise.all(people.map(as => s.post('/upload', { name: `${as}.mp4`, size: 24 }, { as })));
  assert.deepEqual(begun.map(r => r.status).sort(), [200, 200, 200, 200, 200, 503]);
  const body = `${MEDIA}slow convert`;
  await Promise.all(begun.map((r, i) => r.json && s.post(`/upload/part?id=${r.json.id}&at=0`, body, { as: people[i] })));
  for (let i = 1; i <= 3; i++) await s.post('/add', { url: yt(`okay_00000${i}`) });
  let most = 0;
  await waitFor(async () => {
    const { queue } = await s.state();
    most = Math.max(most, queue.filter(q => q.url.startsWith('upload:') && q.status === 'downloading').length);
    return queue.filter(q => q.url.startsWith('https:')).every(q => q.status === 'ready');
  }, 6000, 'the links, without waiting for the files');
  assert.equal(most, 1);
  await waitFor(async () => (await s.state()).queue.every(q => q.status === 'ready'), 25000, 'all of it');
});

test('nonsense sent to adding, searching and uploading never breaks it', async () => {
  const s = await start({ initial: playing });
  const odd = [null, 0, -1, 1e308, true, [], {}, [['x']], '', ' ', '\0', '%00', '../..', '🎵'.repeat(200), 'x'.repeat(1500), '__proto__', 'NaN', 'https://', 'https://soundcloud.com/%/..', 'https://[::1]/x', '-U', '--exec=calc', '"; rm -rf /'];
  const who = ['Ann', 'Ben', 'Cat', 'Dan'];
  await Promise.all(odd.flatMap((v, i) => [
    s.post('/add', { url: v, playlist: v }, { as: who[i % 4] }), s.post('/search', { q: v, site: v }, { as: who[i % 4] }), s.post('/search', { q: v, site: ['main', 'soundcloud', 'dailymotion', 'archive'][i % 4] }, { as: who[i % 4] }),
    s.post('/upload', { name: v, size: v }, { as: who[i % 4] }), s.post('/upload/cancel', { id: v }), s.post(`/upload/part?id=${encodeURIComponent(String(v))}&at=${encodeURIComponent(String(v))}`, 'x'), s.post('/upload/part', ''),
  ]).map(async r => { const { status } = await r; assert.ok(status < 500 || status === 503, `answered ${status}`); }));
  assert.equal((await s.get('/health')).status, 200);
  assert.ok(!/--exec|-U/.test(read(s, 'update-checks.log')));
});

test('a crowd searching at once: each site is asked at most 40 times a minute for everyone together, and another site still answers', async () => {
  const s = await start({ initial: playing, env: { COUCHWAVE_TIME_SCALE: '1' } });
  const people = Array.from({ length: 6 }, (_, i) => `Searcher ${i}`);
  await Promise.all(people.map(as => s.cookie(as)));
  const answers = await Promise.all(people.flatMap((as, p) => Array.from({ length: 9 }, (_, i) => s.post('/search', { q: `five ${p} ${i}` }, { as }))));
  assert.equal(answers.filter(r => r.status === 200).length, 40);
  const refused = answers.filter(r => r.status !== 200);
  assert.ok(refused.every(r => r.status === 429 && /giving that site a rest/.test(r.text)));
  assert.equal(read(s, 'list-reads.log').trim().split('\n').length, 40, 'and YouTube was asked no more than that');
  assert.equal((await s.post('/search', { q: 'x', site: 'soundcloud' }, { as: people[0] })).status, 200);
});
test('no way round the limits: a playlist isn\'t read while its site is resting, a restart doesn\'t end the rest, and trying again over and over is counted', async () => {
  const s = await start({ initial: playing, env: { COUCHWAVE_TIME_SCALE: '1' } });
  fs.writeFileSync(path.join(s.dir, 'youtube-pushes-back'), 'rate');
  await s.post('/add', { url: yt('okay_000001') });
  await waitFor(() => s.queued(q => q.error === 'Rate limit'), 5000, 'the pushback');
  const list = () => s.post('/add', { url: `${yt('plist_00001')}&list=PLtest`, playlist: true });
  assert.equal((await list()).status, 503);
  await s.restart();
  const r = await list();
  assert.equal(r.status, 503, 'still resting after a restart');
  assert.match(r.text, /adding playlists waits/);
  assert.equal(read(s, 'list-reads.log'), '');
  const busy = await start({ initial: playing, env: { COUCHWAVE_HOURLY: '2' } });
  await busy.post('/add', { url: yt('fail_perm01') });
  const tries = () => read(busy, 'download-tries.log').trim().split('\n').filter(Boolean).length;
  for (let i = 0; i < 6; i++) {
    const q = await waitFor(() => busy.queued(x => x.status === 'failed' || (x.status === 'waiting' && i >= 3)), 5000, 'it to fail');
    await busy.post('/retry', { id: q.id });
  }
  await new Promise(done => setTimeout(done, 1000));
  assert.equal(tries(), 3, 'three at most here (one and a half times the hourly limit)');
  await busy.restart();
  await new Promise(done => setTimeout(done, 1000));
  assert.equal(tries(), 3, 'also after a restart');
});

test('disk space: a file needs room for itself and for converting it; one that turns out not to be a video is deleted at once', async () => {
  const s = await start({ initial: playing, env: { COUCHWAVE_FAKE_FREE_DISK: String(2 * 1024 ** 3 + 150) } });
  assert.equal((await s.post('/upload', { name: 'a', size: 100 })).status, 507, 'it fits, but converting it wouldn\'t');
  assert.equal((await s.post('/upload', { name: 'a', size: 50 })).status, 200);
  const t = await start({ initial: playing });
  await sendFile(t, 'letter.mp4', 'not a video');
  await waitFor(() => t.queued(q => q.status === 'failed'), 5000, 'it to fail');
  await waitFor(() => !inDownloads(t).some(f => f.startsWith('upload-')), 3000, 'it to be deleted');
});
test('links that can never work say why in plain words and aren\'t tried again; a site\'s own bot check makes only that site wait', async () => {
  const s = await start({ initial: playing });
  const says = {
    '/video/gone1': ['[dailymotion] gone1: Not found.', 'Not found'],
    '/Clip-Gone': ['[twitch:clips] Clip-Gone: This clip is no longer available', 'Not found'],
    '/videos/99': ['[twitch:vod] 99: This video is only available to subscribers', 'Subscribers only'],
    '/band/gone': ['[soundcloud] band/gone: Unable to download JSON metadata: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)', 'Not found'],
    '/band/abroad': ['[soundcloud] band/abroad: This track is not available from your location due to geo restriction', 'Not available in this country'],
    '/band/locked': ['[soundcloud] band/locked: This video is DRM protected', 'Copy-protected'],
    '/details/members': ['[archive.org] members: This item is only available for registered users. Use --cookies', 'Needs an account'],
  };
  fs.writeFileSync(path.join(s.dir, 'site-says.json'), JSON.stringify({ ...Object.fromEntries(Object.entries(says).map(([k, v]) => [k, v[0]])), '/track/checked': '[Bandcamp] checked: Got client challenge webpage response with chrome-152' }));
  const base = { video: 'https://www.dailymotion.com', Clip: 'https://clips.twitch.tv', videos: 'https://www.twitch.tv', band: 'https://soundcloud.com', details: 'https://archive.org' };
  for (const end of Object.keys(says)) assert.equal((await s.post('/add', { url: base[/\w+/.exec(end)[0]] + end })).status, 204, end);
  for (const [end, [, why]] of Object.entries(says)) {
    const q = await waitFor(() => s.queued(x => x.url.endsWith(end) && x.status === 'failed'), 8000, end);
    assert.deepEqual([q.error, q.retrying], [why, false], end);
  }
  await s.post('/add', { url: 'https://band.bandcamp.com/track/checked' });
  const q = await waitFor(() => s.queued(x => /checked/.test(x.url) && x.status === 'failed'), 8000, 'the bot check');
  assert.deepEqual([q.error, q.retrying], ['Bot check', true]);
  assert.ok((await s.log()).some(l => /Bandcamp asked Couchwave to slow down \(bot check\)/.test(l)));
});
test('a restart while a file is being sent: it carries on from where it was, also when the last part was only half saved', async () => {
  const s = await start({ initial: playing });
  const body = `${MEDIA}abcdefghijkl`;
  const { id } = (await s.post('/upload', { name: 'patient.mp4', size: body.length })).json;
  const part = at => s.post(`/upload/part?id=${id}&at=${at}`, body.slice(at, at + 8));
  assert.equal((await part(0)).status, 204);
  await s.stop();
  fs.appendFileSync(path.join(s.dir, 'data', 'downloads', `upload-${id}`), body.slice(8, 11));
  await s.start();
  for (const at of [8, 16]) assert.equal((await part(at)).status, 204, `from ${at}`);
  await waitFor(() => s.queued(q => q.title === 'patient' && q.status === 'ready'), 5000, 'it to be ready');
  assert.equal(inDownloads(s).filter(f => f.endsWith('.json')).length, 0);
  await s.restart();
  assert.equal((await s.state()).queue.length, 1, 'and only once');
});
test('a direct link to a file on the Internet Archive: its own copies lead to the original, with a clean name; other addresses that only look like it are refused', async () => {
  const api = http.createServer((req, res) => res.end(JSON.stringify({ result: req.url === '/metadata/my-shows/files' ? [{ name: 'Set 1/Show #2 - Guest.ia.mp4', source: 'derivative', original: 'Set 1/Show #2 - Guest.avi' }, { name: 'Set 1/Show #2 - Guest.avi', source: 'original' }] : [] })));
  await new Promise(r => api.listen(0, '127.0.0.1', r));
  try {
    const s = await start({ initial: playing, env: { COUCHWAVE_SEARCH_URL: `http://127.0.0.1:${api.address().port}` } });
    const file = 'Set%201/Show%20%232%20-%20Guest';
    assert.equal((await s.post('/add', { url: `https://archive.org/download/my-shows/${file}.ia.mp4` })).status, 204);
    const q = await waitFor(() => s.queued(x => x.status === 'ready'), 5000, 'it to be ready');
    assert.deepEqual([q.url, q.title], [`https://archive.org/details/my-shows/${file}.avi`, 'Show #2 - Guest']);
    for (const same of [`https://www.archive.org/details/my-shows/${file}.avi`, `http://ia801234.us.archive.org/12/items/my-shows/${file}.ia.mp4`]) assert.equal((await s.post('/add', { url: same })).status, 409, same);
    assert.equal((await s.post('/add', { url: 'https://archive.org/download/whole-item' })).status, 204);
    assert.ok(await s.queued(x => x.url === 'https://archive.org/details/whole-item'));
    for (const bad of [`https://archive.org.evil.example/download/my-shows/${file}.avi`, 'https://us.archive.org/12/items/a/b.mp4', 'https://archive.org/download/%2e%2e/x', 'https://archive.org/download/a/%zz', 'https://archive.org/details/a/%zz', 'https://archive.org:8080/download/a/b.mp4']) assert.equal((await s.post('/add', { url: bad })).status, 400, bad);
  } finally { api.close(); }
});
test('restarting after turning off a VPN: a long pause becomes a minute at most, then songs still come one at a time', async () => {
  const s = await start({ initial: playing, env: { COUCHWAVE_TIME_SCALE: '0.02' } });
  await s.stop();
  fs.writeFileSync(path.join(s.dir, 'data', 'sites.json'), JSON.stringify({ slowed: [['main', { length: 900000, until: Date.now() + 900000 }]], started: [] }));
  await s.start();
  assert.equal((await s.post('/search', { q: 'x' })).status, 503, 'still resting');
  await s.post('/add', { url: yt('okay_000001') });
  await waitFor(() => s.queued(q => q.status === 'ready'), 5000, 'it to come in after a minute (just over a second here), not fifteen');
});
});
