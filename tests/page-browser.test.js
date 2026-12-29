// ---------- The page, in a real (headless) browser ----------
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), path = require('path');
const { testServers, song, yt, waitFor, PASSWORD, ownPassword, AT_ONCE } = require('./helpers');
const { Browser, missing } = require('./browser');

const start = testServers({ after });
let browser;
const pages = [];
const listen = page => page.eval(`window.noticed = [], new MutationObserver(all => all.forEach(m => m.addedNodes.forEach(n => noticed.push(n.textContent)))).observe(document.getElementById('notices'), { childList: true })`);
async function open(s, name) {
  const page = await browser.newPage();
  pages.push(page);
  if (name) await page.loginAs(s, name);
  else await page.goto(`http://127.0.0.1:${s.port}/`);
  return page;
}
const noErrors = (...ps) => {
  for (const p of ps) {
    assert.deepEqual(p.errors, [], 'no script errors on the page');
    assert.deepEqual(p.dialogs, [], 'none of the browser\'s own pop-ups (alert, confirm, prompt)');
  }
};

const wav = seconds => { const n = seconds * 8000, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };

describe('the page in a browser', { skip: missing || false, concurrency: AT_ONCE }, () => {
  before(async () => { browser = await Browser.launch(); });
  after(async () => { for (const p of pages) await p.close(); if (browser) await browser.close(); });

  test('joining: a wrong room password says so; then in, with your name, your picture and the version; no GIF button without a key', async () => {
    const s = await start();
    const page = await open(s);
    await page.waitFor(`!document.getElementById('join').hidden`, 5000, 'the join screen');
    const scrolls = () => page.eval(`getComputedStyle(document.documentElement).overflowY !== 'hidden' && document.documentElement.scrollHeight > innerHeight`);
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 600, deviceScaleFactor: 1, mobile: false });
    assert.equal(await scrolls(), false, 'the page behind the join screen never scrolls, so there is only the join screen\'s own scrollbar');
    await page.send('Emulation.clearDeviceMetricsOverride');
    const home = (await s.get('/room', { cookie: '' })).json.home;
    assert.equal(await page.visible('#hostTip'), home.length > 0, 'on the computer running Couchwave, the addresses for friends at home (if it has one)');
    if (home.length) assert.match(await page.text('#hostTip'), new RegExp(`Friends at home can join at ${home[0].replace(/\./g, '\\.')}.*with the room password`));
    await page.type('#name', 'Alice');
    await page.type('#ownPw', 'alices-own-pw');
    await page.type('#pw', 'not the password');
    await page.submit('#joinForm');
    await page.waitFor(`document.getElementById('err').textContent === 'Wrong room password'`, 5000, 'the error');
    await page.type('#pw', PASSWORD);
    let logins = 0;
    await page.answer('*/login', () => (logins++, 0));
    await page.eval(`for (const form of ['joinForm', 'roomForm']) document.getElementById(form).requestSubmit()`);
    await page.waitFor(`document.getElementById('join').hidden && document.getElementById('me').textContent === 'Alice'`, 5000, 'to be in');
    await page.waitFor(`/^v\\d+\\.\\d+\\.\\d+/.test(document.getElementById('version').textContent)`, 5000, 'the version');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 600, deviceScaleFactor: 1, mobile: false });
    assert.equal(await scrolls(), true, 'once in, the room page scrolls as usual');
    await page.send('Emulation.clearDeviceMetricsOverride');
    assert.ok(await page.eval(`document.getElementById('meAvatar').textContent.length > 0`), 'a profile picture');
    assert.equal(logins, 1, 'pressing Join twice asks once');
    assert.equal(await page.visible('#gifBtn'), false);
    assert.deepEqual((await s.state('Bob')).users.sort(), ['Alice', 'Bob'], 'online for everyone');
    await s.state('toString');
    await page.waitFor(`document.getElementById('userCount').textContent === '3'`, 5000, 'toString to be online');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#users li')].filter(li => /function|native code/.test(li.textContent) || /function/.test(li.querySelector('.avatar').style.background)).length`), 0,
      'a nickname that is also a word built into the browser (toString) still gets an emoji and a colour');
    noErrors(page);
  });

  test('the join screen shows your saved picture once your nickname is typed; joining keeps it over one this device remembers, unless you pick another there', async () => {
    const s = await start();
    await s.state('Matt');
    await s.post('/face', { face: '🦊' }, { as: 'Matt' });
    await s.post('/color', { color: '#3b82f6' }, { as: 'Matt' });
    const page = await open(s);
    await page.waitFor(`!document.getElementById('join').hidden`, 5000, 'the join screen');
    await page.eval(`myPick = { face: '🍕', color: '#ef4444' }, previewMe()`);
    const shown = () => page.eval(`(a => [a.textContent, a.style.background])(document.getElementById('joinAvatar'))`);
    const FOX = ['🦊', 'rgb(59, 130, 246)'], PIZZA = ['🍕', 'rgb(239, 68, 68)'];
    const is = async (want, what) => { await page.waitFor(`(a => a.textContent === '${want[0]}' && a.style.background === '${want[1]}')(document.getElementById('joinAvatar'))`, 5000, what); };
    await page.type('#name', 'Mat');
    await is(PIZZA, 'this device\'s own pick for a nickname nobody has');
    await page.type('#name', 'Matt');
    await is(FOX, 'the saved picture');
    await page.type('#name', 'Matty');
    assert.deepEqual(await shown(), PIZZA, 'gone at once for another nickname');
    await page.type('#name', 'matt');
    await is(FOX, 'the saved picture, whatever the capitals');
    await page.type('#ownPw', ownPassword('Matt'));
    await page.type('#pw', PASSWORD);
    await page.submit('#joinForm');
    await page.waitFor(`joined && document.getElementById('meAvatar').textContent === '🦊'`, 5000, 'to be in with the saved picture');
    const look = async () => (await s.req('POST', '/saved-look', { body: { name: 'Matt' }, cookie: '' })).json;
    assert.deepEqual(await look(), { face: '🦊', color: '#3b82f6' }, 'not replaced by the one this device remembered');
    const again = await open(s);
    await again.waitFor(`!document.getElementById('join').hidden`, 5000, 'the join screen');
    await again.type('#name', 'Matt');
    await again.waitFor(`document.getElementById('joinAvatar').textContent === '🦊'`, 5000, 'the saved picture');
    await again.eval(`setFace('🐸')`);
    await again.type('#ownPw', ownPassword('Matt'));
    await again.type('#pw', PASSWORD);
    await again.submit('#joinForm');
    await again.waitFor('joined', 5000, 'to be in');
    assert.deepEqual(await look(), { face: '🐸', color: '#3b82f6' }, 'only what was picked there changes');
    noErrors(page, again);
  });

  test('chat: a message shows for everyone exactly as typed (never as HTML), and the emoji picker adds to what you\'re typing; Activity shares its place, a tab away (remembered), newest at the bottom like the chat, with a dot on Chat for new messages; new lines are added without redrawing the ones already there', async () => {
    const s = await start({ initial: { log: Array.from({ length: 40 }, (_, i) => ({ t: Date.now() - (40 - i) * 1000, by: 'Zed', text: `did thing ${i}` })) } });
    const alice = await open(s, 'Alice'), bob = await open(s, 'Bob');
    await alice.type('#chatText', '<b>hi</b> & bye');
    await alice.submit('#chatForm');
    await bob.waitFor(`[...document.querySelectorAll('#chat .msg .text')].some(t => t.textContent === '<b>hi</b> & bye')`, 5000, 'Bob to see it');
    assert.equal(await bob.eval(`document.querySelectorAll('#chat b:not(.nm)').length`), 0, 'not turned into HTML');
    assert.equal(await alice.eval(`document.getElementById('chatText').value`), '', 'the box is emptied');
    await bob.eval(`document.querySelector('#chat .msg').kept = true`);
    await alice.click('#emojiBtn');
    assert.equal(await alice.visible('#emojiPop'), true);
    const em = await alice.eval(`document.querySelector('#emojiPop button[data-e]').dataset.e`);
    await alice.click('#emojiPop button[data-e]');
    assert.equal(await alice.eval(`document.getElementById('chatText').value`), em);
    await alice.submit('#chatForm');
    await bob.waitFor(`[...document.querySelectorAll('#chat .text.big')].some(t => t.textContent === ${JSON.stringify(em)})`, 5000, 'a big emoji');
    assert.equal(await bob.eval(`document.querySelector('#chat .msg').kept`), true, 'the first message is the same one, not drawn again');
    const showing = p => p.eval(`['chat', 'chatForm', 'log'].filter(id => !document.getElementById(id).closest('[hidden]'))`);
    assert.deepEqual(await showing(bob), ['chat', 'chatForm'], 'the chat first');
    await bob.click('#logTab');
    assert.deepEqual(await showing(bob), ['log'], 'Activity in its place');
    const below = (later, earlier) => `(l => { const at = t => [...l.children].findIndex(li => li.textContent.includes(t));
      return at(${JSON.stringify(later)}) > at(${JSON.stringify(earlier)}) && at(${JSON.stringify(earlier)}) >= 0 && l.scrollHeight - l.scrollTop - l.clientHeight < 2; })(document.getElementById('log'))`;
    await bob.waitFor(below('did thing 39', 'did thing 0'), 5000, 'Activity oldest first, scrolled to the bottom');
    await bob.eval(`document.querySelector('#log li').kept = true`);
    await s.post('/add', { url: yt('okay_000011') }, { as: 'Alice' });
    await bob.waitFor(below('Alice added', 'did thing 39'), 5000, 'a new line at the bottom, scrolled to');
    assert.equal(await bob.eval(`document.querySelector('#log li').kept`), true, 'the older lines are the same ones, not drawn again');
    await alice.type('#chatText', 'while Bob looks at Activity');
    await alice.submit('#chatForm');
    await bob.waitFor(`document.getElementById('chatTab').classList.contains('unread')`, 5000, 'a dot on the Chat tab');
    await bob.goto(`http://127.0.0.1:${s.port}/`);
    await bob.waitFor(`!document.querySelector('.me.loading')`, 5000, 'Bob back in');
    assert.deepEqual(await showing(bob), ['log'], 'still on Activity after reloading');
    await bob.click('#chatTab');
    assert.deepEqual(await showing(bob), ['chat', 'chatForm']);
    assert.equal(await bob.eval(`document.getElementById('chatTab').classList.contains('unread')`), false, 'the dot goes');
    noErrors(alice, bob);
  });

  test('chatting too fast: a countdown, and every message that was refused is back in the box after it, along with what was being typed', async () => {
    const s = await start(), page = await open(s, 'Alice');
    await page.eval("{ const real = fetch; window.refused = 0; window.fetch = (url, o) => (url === '/chat' ? new Promise(r => setTimeout(() => { refused++; r(new Response('', { status: 429, headers: { 'Retry-After': '5' } })); }, 200 + 300 * JSON.parse(o.body).text.length)) : real(url, o)); }");
    await page.eval("{ const t = document.getElementById('chatText'); for (const text of ['1', '22']) { t.value = text; document.getElementById('chatForm').requestSubmit(); } t.value = 'typing'; }");
    await page.waitFor("(t => refused === 2 && t.disabled && t.value === '' && /^Chat again in [1-5]s$/.test(t.placeholder))(document.getElementById('chatText'))", 5000, 'the countdown, with nothing hiding it');
    await page.waitFor("!document.getElementById('chatText').disabled", 10000, 'the end of it');
    assert.deepEqual((await page.eval("document.getElementById('chatText').value")).split(' ').sort(), ['1', '22', 'typing']);
    noErrors(page);
  });

  test('the queue: each song\'s picture, its length, and roughly when it starts; the whole queue\'s length and when it ends; every title says "by" its channel, when it\'s known', async () => {
    const t = Date.now();
    const s = await start({ env: { COUCHWAVE_FAKE_FREE_DISK: '0' }, initial: {
      current: song(1, 'Playing', 'Zed', { duration: 300, channel: 'Zed Music' }), startedAt: t,
      queue: [song(2, 'Two', 'Zed', { duration: 200, channel: '<b>Two</b> Music' }), song(3, 'Three', 'Zed', { duration: 100 }), { id: 4, url: yt('nolen000001'), title: 'Four', by: 'Zed', status: 'waiting' }],
      history: [{ url: yt('old_0000001'), title: 'Old', channel: 'Old Music', by: 'Zed', t: t - 60000 }],
    } });
    const page = await open(s, 'Alice');
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 3`, 5000, 'the queue');
    assert.equal(await page.text('.nowText'), 'Playing by Zed Music', 'what\'s playing');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#queue .qtitle')].map(t => t.firstChild.textContent + (t.querySelector('.chan')?.textContent || ''))`),
      ['Two by <b>Two</b> Music', 'Three', 'Four'], 'the queue (as typed, never as HTML), and nothing when the channel isn\'t known');
    assert.equal(await page.text('#history .htitle'), 'Old by Old Music', 'the history');
    const rows = () => page.eval(`[...document.querySelectorAll('#queue li[data-id]')].map(li => [
      li.querySelector('.qthumb img')?.getAttribute('src') || '', li.querySelector('.qlen')?.textContent || '', li.querySelector('.qeta')?.textContent || ''])`);
    const at = secs => page.eval(`'~' + hhmm(${t + secs * 1000})`);
    assert.deepEqual(await rows(), [
      ['https://i.ytimg.com/vi/song0000002/mqdefault.jpg', '3:20', await at(300)],
      ['https://i.ytimg.com/vi/song0000003/mqdefault.jpg', '1:40', await at(500)],
      ['https://i.ytimg.com/vi/nolen000001/mqdefault.jpg', '', await at(600)],
    ], 'its length isn\'t known until it downloads, but when it starts is');
    assert.equal(await page.eval(`document.querySelectorAll('#queue .qeta use[href="#i-clock"]').length`), 3, 'each start time with the clock, like the history\'s');
    const shown = sel => page.eval(`[...document.querySelectorAll('${sel}')].map(i => getComputedStyle(i).opacity === '1' ? 'picture' : i.previousElementSibling.querySelector('use').getAttribute('href'))`);
    await page.waitFor(`[...document.querySelectorAll('.thumb')].every(i => i.complete)`, 5000, 'the pictures to fail (the test browser can\'t reach YouTube)');
    assert.deepEqual(await shown('#queue .thumb'), ['#i-music', '#i-music', '#i-music'], 'a music note stands in while a picture loads or when it can\'t, never a broken picture');
    assert.deepEqual(await shown('#history .thumb'), ['#i-music'], 'in the history too');
    const picture = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="red"/></svg>`)}`;
    await page.eval(`{ const [one, two] = document.querySelectorAll('#queue .thumb'); one.src = ${JSON.stringify(picture(320, 180))}; two.src = ${JSON.stringify(picture(120, 90))} }`);
    await page.waitFor(`getComputedStyle(document.querySelector('#queue .thumb')).opacity === '1'`, 5000, 'the picture to fade in');
    assert.deepEqual(await shown('#queue .thumb'), ['picture', '#i-music', '#i-music'], 'the picture covers the note once it\'s loaded; YouTube\'s small grey "no picture" image doesn\'t');
    const total = () => page.eval(`[...document.querySelectorAll('#queueTotal > span')].map(s => [s.querySelector('use').getAttribute('href'), s.textContent])`);
    assert.deepEqual(await total(), [['#i-hourglass', '5:00+']], 'the songs whose length is known (and a + for the rest), with an hourglass; no end time while one isn\'t known');
    await s.post('/remove', { id: 4 }, { as: 'Zed' });
    await page.waitFor(`document.querySelectorAll('#queueTotal > span').length === 2`, 5000, 'the end time, once every length is known');
    assert.deepEqual(await total(), [['#i-hourglass', '5:00'], ['#i-clock', await at(600)]], 'when it ends, with the clock');
    await s.post('/pause', {}, { as: 'Zed' });
    await page.waitFor(`!document.querySelector('#queue .qeta')`, 5000, 'no start times while paused');
    assert.deepEqual(await total(), [['#i-hourglass', '5:00']]);
    noErrors(page);
  });

  test('reactions: one sent on one page floats over the video on the others straight away, once', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Zed', { duration: 100000 }) } });
    const alice = await open(s, 'Alice'), bob = await open(s, 'Bob');
    await bob.waitFor(`document.getElementById('userCount').textContent === '2'`, 5000, 'both to be online');
    await bob.eval(`window.floated = []; new MutationObserver(l => { for (const m of l) for (const n of m.addedNodes) if (n.classList && n.classList.contains('particle')) floated.push(n.textContent); })
      .observe(document.getElementById('player'), { childList: true })`);
    const em = await alice.eval(`document.querySelector('#reactRecent [data-e]').dataset.e`);
    await alice.click('#reactRecent [data-e]');
    await bob.waitFor(`floated.length > 0`, 3000, 'it to float up on Bob\'s page');
    await new Promise(r => setTimeout(r, 1500));
    assert.deepEqual(await bob.eval('floated'), [em], 'once, even though the next check of the room has it too');
    noErrors(alice, bob);
  });

  test('your colour and emoji: every change shows all over the page straight away; the server hears only the final choice, once, when the picker closes', async () => {
    const s = await start({ initial: { chat: [{ t: Date.now(), by: 'Alice', text: 'hi' }], log: [{ t: Date.now(), by: 'Alice', text: 'added a song' }] } });
    const alice = await open(s, 'Alice'), bob = await open(s, 'Bob');
    let sent = 0;
    await alice.answer('*/color', () => (sent++, 0));
    await alice.waitFor(`!!document.querySelector('#users .avatar[data-who="Alice"]')`, 5000, 'Alice online');
    const looks = () => alice.eval(`['#chat .nm', '#users .nm', '#log .nm'].map(sel => getComputedStyle(document.querySelector(sel + '[data-who="Alice"]')).color)
      .concat(document.querySelector('#users .avatar[data-who="Alice"]').textContent)`);
    await alice.click('.me .editAv');
    for (const [i, rgb] of [[0, 'rgb(239, 68, 68)'], [5, 'rgb(34, 197, 94)'], [8, 'rgb(59, 130, 246)']]) {
      await alice.eval(`document.querySelectorAll('#myColour .swatches button')[${i}].click()`);
      assert.deepEqual((await looks()).slice(0, 3), [rgb, rgb, rgb], `swatch ${i}: the chat, Online and Activity straight away`);
    }
    const em = await alice.eval(`(b => (b.click(), b.dataset.e))([...document.querySelectorAll('#facePick button[data-e]')].find(b => !b.classList.contains('on')))`);
    assert.equal((await looks())[3], em, 'the new emoji straight away');
    await new Promise(r => setTimeout(r, 500));
    assert.equal(sent, 0, 'nothing sent while choosing');
    assert.equal((await s.state()).colors.Alice, undefined);
    await alice.eval('document.body.click()');
    await waitFor(async () => { const st = await s.state(); return st.colors.Alice === '#3b82f6' && st.faces.Alice === em; }, 5000, 'the final choice, sent when the picker closed');
    assert.equal(sent, 1, 'once');
    await bob.waitFor(`(a => a && a.textContent === ${JSON.stringify(em)} && a.style.background.includes('59, 130, 246'))(document.querySelector('#users .avatar[data-who="Alice"]'))`, 5000, 'Bob to see it');
    assert.deepEqual((await looks()).slice(0, 3), Array(3).fill('rgb(59, 130, 246)'), 'and it stays after the update from the server');
    noErrors(alice, bob);
  });

  test('adding songs: an empty room invites you to the box; a link goes in the queue and plays; a playlist link asks first; a link that isn\'t YouTube says why, in a notice that goes away by itself or when clicked; it and a cut-off link are cleared from the box', async () => {
    const s = await start();
    const page = await open(s, 'Alice');
    const motion = value => page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    const sweep = `(s => s.animationName === 'invite' && s.animationIterationCount === 'infinite')(getComputedStyle(document.getElementById('url')))`, invites = () => page.eval(sweep);
    await motion('no-preference');
    await page.waitFor(sweep, 5000, 'a light sweeping through the empty box, with nothing playing or queued');
    await motion('reduce');
    assert.equal(await page.eval(`getComputedStyle(document.getElementById('url')).animationName`), 'none', 'not for people who turn motion off');
    await motion('no-preference');
    await page.eval(`document.getElementById('url').focus()`);
    assert.equal(await invites(), true, 'still while it is selected');
    await page.type('#url', yt('okay_000001'));
    assert.equal(await invites(), false, 'not once something is typed');
    await page.submit('#addForm');
    await page.waitFor(`document.getElementById('nowTitle').textContent === 'Song okay_000001'`, 8000, 'it to play');
    assert.match(await page.eval(`document.getElementById('a').getAttribute('src')`), /^\/audio\/\d+$/, 'the sound is loaded');
    assert.equal(await page.eval(`document.getElementById('url').value`), '', 'the box is emptied');
    assert.equal(await invites(), false, 'nor once something is playing');
    await page.eval(`document.getElementById('url').blur()`);
    await page.goto(`http://127.0.0.1:${s.port}/`);
    await page.waitFor(`document.getElementById('nowTitle').textContent === 'Song okay_000001'`, 5000, 'the page again');
    const once = `(s => [s.animationName, s.animationIterationCount].join(' '))(getComputedStyle(document.getElementById('url')))`;
    assert.equal(await page.eval(once), 'none 1', 'no sweep while a song plays...');
    await page.eval(`document.getElementById('url').focus()`);
    assert.equal(await page.eval(once), 'invite 1', '...until the box is clicked: then once');
    await page.waitFor(`!document.getElementById('url').classList.contains('hello')`, 4000, 'it to finish');
    await page.eval(`(u => { u.blur(); u.focus(); })(document.getElementById('url'))`);
    assert.equal(await page.eval(once), 'invite 1', 'and again on every click');
    await page.waitFor(`(u => { // in one go, and again if it's already over: a slow computer can miss it
      const sweep = u.getAnimations()[0];
      if (!sweep) { u.blur(); u.focus(); }
      if (!(sweep?.currentTime > 100)) return false;
      u.click();
      window.wentOn = [sweep, undefined].includes(u.getAnimations()[0]);
      return true;
    })(document.getElementById('url'))`, 4000, 'it to be under way');
    assert.equal(await page.eval('wentOn'), true, 'the click that comes with the focus doesn\'t start it over (no stutter)');
    await page.type('#url', yt('okay_000002') + '&list=PLtest');
    await page.submit('#addForm');
    await page.waitFor(`!document.getElementById('plModal').hidden`, 3000, 'the playlist question');
    await page.click('#plCancel');
    assert.equal(await page.visible('#plModal'), false);
    assert.equal((await s.state()).queue.length, 0, 'nothing added');
    await listen(page);
    await page.type('#url', 'https://example.com/video');
    await page.submit('#addForm');
    await page.waitFor(`[...document.querySelectorAll('#notices .notice')].some(n => n.textContent === 'Couchwave can\\'t play that link. Try one from another site, or add the video as a file')`, 3000, 'the page to say why');
    assert.equal(await page.eval(`document.getElementById('notices').getAttribute('aria-live')`), 'assertive', 'read out by screen readers');
    const cleared = () => page.eval(`(u => [u.value, document.activeElement === u])(document.getElementById('url'))`);
    assert.deepEqual(await cleared(), ['', true], 'cleared from the box, ready for a YouTube link');
    await page.click('#notices .notice');
    await page.waitFor(`!document.querySelector('#notices .notice')`, 3000, 'it to go when clicked');
    await page.type('#url', 'https://example.com/video');
    await page.submit('#addForm');
    await page.waitFor(`noticed.length === 2`, 3000, 'it again');
    await page.waitFor(`!document.querySelector('#notices .notice')`, 8000, 'it to go by itself');
    await page.type('#url', 'https://www.youtube.com/watch?v=R8wM-EaYVd');
    await page.submit('#addForm');
    await page.waitFor(`noticed.includes('That link looks cut off. Copy the whole link again')`, 3000, 'a cut-off link');
    assert.deepEqual(await cleared(), ['', true], 'a cut-off link is cleared too, ready to paste the whole one');
    await page.type('#url', yt('okay_000003') + '&list=WL&index=2');
    await page.submit('#addForm');
    await waitFor(async () => (await s.state()).queue.some(q => q.url === yt('okay_000003')), 5000, 'a song from your own Watch Later, added on its own');
    assert.equal(await page.visible('#plModal'), false, 'without asking about the playlist: nobody else can add someone\'s own list');
    noErrors(page);
  });

  test('a locked phone (only the sound\'s own events still run): each song still starts, and one added after the queue ran dry', async () => {
    const named = (id, title, duration) => song(id, title, 'Alice', { duration, file: `${id}.mp4`, audio: `${id}.m4a` });
    const files = {};
    for (const [id, seconds] of [[1, 12], [2, 6], [3, 5]]) files[`${id}.mp4`] = files[`${id}.m4a`] = wav(seconds);
    const s = await start({ initial: { current: named(1, 'One', 12), queue: [named(2, 'Two', 6), named(3, 'Three', 5)] }, files });
    await s.cookie('Bob');
    const page = await open(s, 'Alice');
    await page.waitFor('playingId === 1 && !a.paused && a.currentTime > 0.5', 8000, 'the first song to play');
    await page.eval(`(() => {
      window.changes = []; window.stopped = 0;
      a.addEventListener('ended', () => stopped++);
      const begin = startTrack; window.startTrack = (item, ...more) => { begin(item, ...more); changes.push([item.id, a.src.slice(0, 5)]); };
      const real = poll; let fromSound = 0;
      window.poll = () => (fromSound ? real() : Promise.resolve());
      Object.defineProperty(document, 'hidden', { get: () => true });
      for (const name of ['onended', 'ontimeupdate']) { const h = a[name]; a[name] = e => { fromSound++; try { return h.call(a, e); } finally { fromSound--; } }; }
    })()`);
    await page.waitFor('playingId === 2', 16000, 'the second song');
    await page.waitFor('playingId === 3', 12000, 'the third song');
    assert.deepEqual(await page.eval('[changes, stopped]'), [[[2, 'blob:'], [3, 'blob:']], 0], 'each from memory, needing no network, and the sound never came to an end');
    await page.waitFor('silent && playingId === null', 12000, 'silence, with nothing left to play');
    await waitFor(async () => !(await s.state('Bob')).current, 8000, 'the server to finish too');
    await s.post('/add', { url: yt('late0000001') }, { as: 'Bob' });
    const late = await waitFor(async () => (await s.state('Bob')).current, 8000, 'the late song to start on the server');
    await page.waitFor(`playingId === ${late.id}`, 6000, 'the late song to start on the phone');
    assert.equal(await page.eval('a.src.slice(0, 5)'), 'blob:', 'from memory too');
    noErrors(page);
  });

  test('search results on a phone: the Add button is always on the screen, and only the results scroll, in every look', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`document.getElementById('nowTitle').textContent === 'Playing now'`, 5000, 'the page');
    await page.type('#url', 'some words');
    await page.submit('#addForm');
    await page.waitFor(`document.querySelectorAll('#findList .find').length > 1`, 8000, 'results');
    await page.eval(`(() => { const list = $('findList'), one = list.querySelector('.find'); while (list.querySelectorAll('.find').length < 10) list.append(one.cloneNode(true)); })()`);
    for (const look of ['modern', 'cinema', 'lava', 'legacy']) {
      await page.eval(`setLook('${look}')`);
      for (const [width, height] of [[360, 740], [320, 568], [740, 360]]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
        await page.eval('new Promise(r => setTimeout(r, 400))');
        const seen = await page.eval(`(() => {
          const box = q => document.querySelector(q).getBoundingClientRect(), list = $('findList'), card = document.querySelector('.find-card'), add = box('#findAdd');
          list.scrollTop = 1e6;
          const last = list.lastElementChild.getBoundingClientRect(), room = box('#findList');
          return { add: add.top > 0 && add.bottom <= innerHeight && add.right <= innerWidth, typing: box('#findText').top >= 0, scrolls: list.scrollHeight > list.clientHeight, still: card.scrollHeight <= card.clientHeight + 1, last: last.bottom <= room.bottom + 1, sideways: list.scrollWidth <= list.clientWidth };
        })()`);
        assert.deepEqual(seen, { add: true, typing: true, scrolls: true, still: true, last: true, sideways: true }, `${look}, ${width} by ${height}`);
      }
      if (process.env.SHOTS) for (const [n, width, height] of [['tall', 360, 740], ['wide', 740, 360]]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
        await page.eval('$("findList").scrollTop = 0, new Promise(r => setTimeout(r, 400))');
        require('fs').writeFileSync(`${process.env.SHOTS}/find-${look}-${n}.png`, Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'));
      }
    }
    assert.ok(await page.eval(`(() => { const b = $('findClose').getBoundingClientRect(); return b.top >= 0 && b.right <= innerWidth && b.width >= 36 && b.height >= 36; })()`), 'an X big enough to tap');
    await page.click('#findClose');
    assert.equal(await page.visible('#findModal'), false, 'the X closes it');
    noErrors(page);
  });

  test('volume on a phone: the speaker opens a wide bar with mute; a tap elsewhere closes it; on a computer the speaker just mutes', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`document.getElementById('nowTitle').textContent === 'Playing now'`, 5000, 'the page');
    const size = (width, height, mobile) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    const isOpen = () => page.visible('#volMute'), muted = () => page.eval('+vol.value === 0');
    const settle = () => page.eval('new Promise(r => setTimeout(r, 300))');
    await size(412, 860, true);
    for (const look of ['modern', 'cinema', 'lava', 'legacy']) {
      await page.eval(`setLook('${look}')`);
      await settle();
      assert.deepEqual([await isOpen(), await page.visible('#vol')], [false, false], look);
      await page.eval(`$('muteBtn').click()`);
      await settle();
      const [wide, onTop, inside] = await page.eval(`(() => { const r = vol.getBoundingClientRect(), b = $('volBox').getBoundingClientRect(); return [r.width, $('volBox').contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight]; })()`);
      assert.ok(wide > 180, `${look}: ${wide} wide`);
      assert.deepEqual([onTop, inside, await muted()], [true, true, false], look);
      if (process.env.SHOTS) require('fs').writeFileSync(`${process.env.SHOTS}/vol-${look}.png`, Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'));
      await page.eval(`vol.value = 0.3, vol.dispatchEvent(new Event('input', { bubbles: true })), vol.click()`);
      assert.deepEqual([await isOpen(), await page.text('#volNum')], [true, '30%'], 'moving it keeps it open');
      await page.eval(`$('volMute').click()`);
      assert.equal(await muted(), true);
      await page.eval(`$('volMute').click()`);
      assert.equal(await page.eval('+vol.value'), 0.3, 'back to where it was');
      await page.eval(`document.body.click()`);
      assert.equal(await isOpen(), false, 'a tap elsewhere closes it');
    }
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page.eval(`document.body.classList.add('fs')`);
    for (const [width, height] of [[412, 860], [860, 412]]) {
      await size(width, height, true);
      await settle();
      await page.eval(`$('muteBtn').click()`);
      await settle();
      assert.equal(await isOpen(), true, `full screen, ${width} by ${height}: open (${await page.eval(`[matchMedia('(hover: none)').matches, matchMedia('(pointer: coarse)').matches]`)})`);
      assert.ok(await page.eval(`(() => { const b = $('volBox').getBoundingClientRect(), c = document.querySelector('.controls').getBoundingClientRect(), r = vol.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom - c.top < 33 && b.bottom <= $('pp').getBoundingClientRect().top + 1 && $('volBox').contains(document.elementFromPoint(r.left + 40, r.top + r.height / 2)); })()`), `full screen, ${width} by ${height}`);
      if (process.env.SHOTS) require('fs').writeFileSync(`${process.env.SHOTS}/vol-fs-${width}.png`, Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'));
      await page.eval(`document.body.click()`);
    }
    await page.eval(`document.body.classList.remove('fs')`);
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await size(1280, 800, false);
    await settle();
    await page.eval(`$('muteBtn').click()`);
    assert.deepEqual([await muted(), await isOpen(), await page.visible('#vol')], [true, false, true], 'on a computer');
    noErrors(page);
  });

  test('the Back button closes a pop-up and stays on the page, also one opened straight after another; closing it another way leaves nothing behind', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`document.getElementById('nowTitle').textContent === 'Playing now'`, 5000, 'the page');
    await page.eval(`window.samePage = true`);
    const settle = () => page.eval('new Promise(r => setTimeout(r, 300))'), extra = () => page.eval('!!history.state?.popUp');
    const openers = {
      findModal: async () => { await page.type('#url', 'some words'); await page.submit('#addForm'); },
      helpModal: () => page.click('#helpBtn'),
      plModal: () => page.eval('askPlaylist(true).then(a => { window.answer = a; }), true'),
      copyModal: () => page.eval(`copyBox('https://example.com/'), true`),
    };
    for (const [id, show] of Object.entries(openers)) {
      for (const how of ['history.back()', `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`]) {
        await show();
        await page.waitFor(`!document.getElementById('${id}').hidden && history.state?.popUp`, 5000, id);
        await page.eval(`${how}, true`);
        await page.waitFor(`document.getElementById('${id}').hidden`, 3000, `${id} to close with ${how}`);
        await settle();
        assert.deepEqual([await page.eval('samePage'), await extra()], [true, false], `${id}, ${how}`);
      }
    }
    await page.eval(`showAddHelp(), $('helpDone').click(), void askPlaylist(true)`);
    await settle();
    assert.deepEqual([await page.visible('#plModal'), await extra()], [true, true], 'the second stays open');
    await page.eval('history.back(), true');
    await settle();
    assert.deepEqual([await page.visible('#plModal'), await page.eval('samePage'), await extra()], [false, true, false], 'and Back closes it');
    noErrors(page);
  });

  test('unlocking after the phone cut the sound off between two songs: it plays again by itself, also if the song failed to load; a pause of your own stays', async () => {
    const named = (id, title) => song(id, title, 'Alice', { duration: 60, file: `${id}.mp4`, audio: `${id}.m4a` });
    const s = await start({ initial: { current: named(1, 'One'), queue: [named(2, 'Two')] }, files: { '1.mp4': wav(60), '1.m4a': wav(60), '2.mp4': wav(60), '2.m4a': wav(60) } });
    const page = await open(s, 'Alice');
    await page.waitFor('playingId === 1 && !a.paused && a.currentTime > 0.5', 8000, 'it to play');
    await page.eval(`window.locked = false, Object.defineProperty(document, 'hidden', { get: () => locked }), true`);
    const lock = on => page.eval(`locked = ${on}, document.dispatchEvent(new Event('visibilitychange')), true`), settle = () => page.eval('new Promise(r => setTimeout(r, 500))');
    await lock(true);
    await page.eval('movedAt = Date.now(), ourPauseAt = 0, a.pause(), true');
    await settle();
    assert.equal(await page.eval('a.paused && cutOff'), true, 'cut off');
    await lock(false);
    await page.waitFor('!a.paused && !heldLocally && a.readyState > 2', 4000, 'it to play again');
    await lock(true);
    await page.eval(`audioRetries = 3, a.src = URL.createObjectURL(new Blob(['not sound'])), true`);
    await page.waitFor('a.error', 4000, 'an error');
    await settle();
    await lock(false);
    await page.waitFor('playingId === 1 && !a.error && !a.paused && a.readyState > 2', 5000, 'it to start again after an error');
    await lock(true);
    await page.eval('movedAt = 0, ourPauseAt = 0, a.pause(), true');
    await settle();
    await lock(false);
    await page.eval('new Promise(r => setTimeout(r, 2500))');
    assert.equal(await page.eval('a.paused'), true, 'paused in the middle of a song, like when headphones come out: stays paused');
    noErrors(page);
  });

  test('every small pop-up fits on a phone, in every look, without the page growing sideways', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice'), wrong = [];
    await page.waitFor(`document.getElementById('nowTitle').textContent === 'Playing now'`, 5000, 'the page');
    const open1 = { colorPop: `$('me').closest('.me').querySelector('#meAvatar').click()`, themePop: `$('theme').click()`, reactPop: `document.querySelector('[data-click="toggleReactPop"]').click()`, emojiPop: `document.querySelector('[data-click="toggleEmoji"]').click()` };
    for (const look of ['modern', 'cinema', 'lava', 'legacy']) {
      await page.eval(`setLook('${look}')`);
      for (const [width, height] of [[412, 860], [320, 568], [860, 412]]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
        for (const [id, press] of Object.entries(open1)) {
          await page.eval(`${press}, new Promise(r => setTimeout(r, 120))`);
          const [shown, left, right, wide] = await page.eval(`(() => { const p = $('${id}'), b = p.getBoundingClientRect(); return [!p.hidden, Math.round(b.left), Math.round(b.right), document.documentElement.scrollWidth]; })()`);
          if (process.env.SHOTS && id === 'colorPop' && width === 412) fs.writeFileSync(`${process.env.SHOTS}/pop-${look}.png`, Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'));
          if (!shown || left < 0 || right > width || wide > width) wrong.push(`${look} ${width}: ${id} ${shown ? `${left} to ${right}, page ${wide}` : 'did not open'}`);
          await page.eval(`document.body.click()`);
        }
      }
    }
    assert.deepEqual(wrong, []);
    noErrors(page);
  });

  test('on a phone a second, silent sound plays without a gap from one song to the next; it stops with a pause, and a computer has none', async () => {
    const named = id => song(id, `Song ${id}`, 'Alice', { duration: 60, file: `${id}.mp4`, audio: `${id}.m4a` });
    const s = await start({ initial: { current: named(1), queue: [named(2)] }, files: { '1.mp4': wav(60), '1.m4a': wav(60), '2.mp4': wav(60), '2.m4a': wav(60) } });
    const page = await open(s, 'Alice');
    await page.waitFor('!a.paused && a.currentTime > 0.5', 8000, 'it to play');
    assert.equal(await page.eval('quiet.paused'), true, 'none on a computer');
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page.send('Emulation.setDeviceMetricsOverride', { width: 412, height: 860, deviceScaleFactor: 1, mobile: true });
    await page.eval('togglePause(), true');
    await page.waitFor('a.paused', 3000, 'the pause');
    await page.eval('togglePause(), true');
    await page.waitFor('!a.paused && !quiet.paused && quiet.currentTime > 0 && upNext', 5000, 'the silent sound');
    await page.eval(`window.gaps = 0, quiet.addEventListener('pause', () => gaps++), a.onended(), true`);
    await page.waitFor('playingId === 2 && !a.paused && a.currentTime > 0.3', 8000, 'the next song');
    assert.deepEqual(await page.eval('[gaps, quiet.paused, quiet.loop, quiet.duration >= 5]'), [0, false, true, true], 'without a gap');
    await page.eval('pauseBoth(), true');
    assert.equal(await page.eval('quiet.paused'), true, 'stops with a pause');
    noErrors(page);
  });

  test('a short interruption with the phone locked never tells the phone it\'s paused; a real pause does at once, and a long one after two minutes', async () => {
    const s = await start({ initial: { current: song(1, 'One', 'Alice', { duration: 60, file: '1.mp4', audio: '1.m4a' }) }, files: { '1.mp4': wav(60), '1.m4a': wav(60) } });
    const page = await open(s, 'Alice'), says = () => page.eval('navigator.mediaSession.playbackState');
    await page.waitFor('!a.paused && a.currentTime > 0.5', 8000, 'it to play');
    assert.equal(await says(), 'playing');
    await page.eval(`ourPauseAt = 0, Object.defineProperty(document, 'hidden', { value: true, configurable: true }), window.waits = [], window.realTimeout = setTimeout, window.setTimeout = (fn, ms, ...more) => ms === HOLD_ON ? (waits.push(fn), 0) : realTimeout(fn, ms, ...more), a.pause(), true`);
    await page.waitFor('a.paused && waits.length === 1', 3000, 'the interruption');
    assert.equal(await says(), 'playing', 'a short interruption');
    await page.eval('a.play(), true');
    await page.waitFor('!a.paused', 3000, 'it to go on');
    await page.eval('waits[0](), true');
    assert.equal(await says(), 'playing', 'it went on');
    await page.eval('ourPauseAt = 0, a.pause(), true');
    await page.waitFor('a.paused && waits.length === 2', 3000, 'the second interruption');
    await page.eval('waits[1](), true');
    assert.equal(await says(), 'paused', 'a long interruption');
    await page.eval('a.play(), true');
    await page.waitFor(`!a.paused && navigator.mediaSession.playbackState === 'playing'`, 3000, 'it to go on');
    await page.eval('pauseBoth(), true');
    assert.equal(await says(), 'paused', 'a real pause');
    noErrors(page);
  });

  test('the seek bar has the new song\'s length as soon as it starts, before the server answers, so dragging it can\'t skip the song', async () => {
    const named = (id, title, duration) => song(id, title, 'Alice', { duration, file: `${id}.mp4`, audio: `${id}.m4a` });
    const files = { '1.mp4': wav(60), '1.m4a': wav(60), '2.mp4': wav(20), '2.m4a': wav(20) };
    const s = await start({ initial: { current: named(1, 'Long', 60), queue: [named(2, 'Short', 20)] }, files });
    const page = await open(s, 'Alice');
    await page.waitFor('playingId === 1 && !a.paused && a.currentTime > 0.5 && upNext && +seek.max === 60', 8000, 'the long song to play');
    const bar = await page.eval(`(() => { seek.value = 45; a.onended(); return [playingId, +seek.max, +seek.value, $('time').textContent]; })()`);
    assert.deepEqual(bar, [2, 20, 0, '0:00 / 0:20']);
    noErrors(page);
  });

  test('a locked phone, moved to just before the end: silence until all of the next song is here, then it starts where the room is; unlocking doesn\'t wait', async () => {
    const named = (id, title) => song(id, title, 'Alice', { duration: 60, file: `${id}.mp4`, audio: `${id}.m4a` });
    const files = {};
    for (const id of [1, 2, 3]) files[`${id}.mp4`] = files[`${id}.m4a`] = wav(60);
    const s = await start({ initial: { current: named(1, 'One'), queue: [named(2, 'Two'), named(3, 'Three')] }, files });
    const page = await open(s, 'Alice');
    await page.waitFor('playingId === 1 && !a.paused && a.currentTime > 0.5 && upNext', 8000, 'the first song to play');
    await page.eval(`(() => {
      window.locked = true; window.letGo = null;
      Object.defineProperty(document, 'hidden', { get: () => locked });
      const real = window.fetch;
      window.fetch = (url, ...more) => (/\\?ahead/.test(url) ? new Promise(r => { letGo = r; }).then(() => real(url, ...more)) : real(url, ...more));
      seek.value = 58; seek.onchange();
    })()`);
    await page.waitFor('silent && !a.paused && waitingFor?.item.id === 2', 9000, 'silence while the second song loads');
    await waitFor(async () => (await s.state('Alice')).current?.id === 2, 9000, 'the room to move on');
    await page.eval('new Promise(r => setTimeout(r, 2500))');
    assert.equal(await page.eval('playingId'), null, 'still waiting');
    await page.eval('letGo(), true');
    await page.waitFor('playingId === 2 && !a.paused && !silent && a.readyState > 2', 5000, 'the second song');
    const [src, at] = await page.eval('[a.src.slice(0, 5), a.currentTime]'), room = (await s.state('Alice')).elapsed;
    assert.equal(src, 'blob:');
    assert.ok(Math.abs(at - room) < 1.5, `with the room: ${at} and ${room}`);
    await page.eval('seek.value = 58; seek.onchange(), true');
    await page.waitFor('silent && waitingFor?.item.id === 3', 9000, 'silence again');
    await page.eval(`locked = false; document.dispatchEvent(new Event('visibilitychange')), true`);
    await page.waitFor('playingId === 3 && !a.paused && !silent', 5000, 'the third song, straight away');
    assert.ok(!(await page.eval('a.src')).startsWith('blob:'), 'over the network, as nothing stops it now');
    noErrors(page);
  });

  test('when a song should start: the time doesn\'t flicker between two minutes as answers arrive sooner or later, so its row stays', async () => {
    const s = await start();
    const page = await open(s, 'Alice');
    const rounds = await page.eval(`(() => {
      const real = Date.now, start = Math.ceil(real() / 60000) * 60000 - 100000, seen = new Set(), at = late => { Date.now = () => start + late; };
      const ask = (elapsed, id = 1, duration = 100) => queueTimes({ current: { id, duration }, elapsed, paused: false, queue: [{ status: 'ready', duration: 60 }] }).starts[0];
      try {
        for (let i = 0; i < 20; i++) { at(i * 1000 + (i % 2 ? 80 : -80)); seen.add(ask(i)); }
        at(20000); const moved = ask(50);
        return [seen.size, Math.round((start + 100000 - moved) / 1000)];
      } finally { Date.now = real; }
    })()`);
    assert.deepEqual(rounds, [1, 30], 'steady while the song plays on, and right again once someone moves through it');
    noErrors(page);
  });

  test('the picture keeps in step with the sound: a little out, it catches up without a jump; far out, it jumps, once at a time', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 60, file: '1.mp4', audio: '1.m4a' }) }, files: { '1.mp4': wav(60), '1.m4a': wav(60) } });
    const page = await open(s, 'Alice');
    const inStep = `!v.seeking && Math.abs(v.currentTime - a.currentTime) < 0.06 && v.playbackRate === 1`;
    await page.waitFor(`a.currentTime > 1 && v.currentTime > 1 && ${inStep}`, 15000, 'both to play in step');
    for (const [out, jumps] of [[-0.3, 0], [0.3, 0], [-5, 1]]) {
      await page.eval(`new Promise(r => { v.addEventListener('seeked', () => { window.jumps = 0; r(); }, { once: true }); v.currentTime = a.currentTime + ${out}; })`);
      await page.eval(`{ v.onseeking = () => jumps++; }`);
      await page.waitFor(inStep, 15000, `the picture to be in step again after ${out} seconds out`);
      assert.ok(await page.eval('jumps') <= jumps, `at most ${jumps} jumps from ${out} seconds out`);
      await page.eval('v.onseeking = null');
    }
    noErrors(page);
  });

  test('the sound never changes speed: a second or more out it skips once to where the room is, less than that is left alone, and a song joined halfway lines up as it starts', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 300, file: '1.mp4', audio: '1.m4a' }), startedAt: Date.now() - 60000 }, files: { '1.mp4': wav(300), '1.m4a': wav(300) } });
    await s.login('Alice');
    await Promise.all([-1.6, 1.6, 0.6].map(async out => {
      const page = await open(s, 'Alice');
      const gap = 'roomClock.at + (performance.now() - roomClock.t) / 1000 - a.currentTime';
      await page.waitFor(`!a.paused && a.currentTime > 1 && v.readyState > 2 && !a.seeking`, 15000, 'it to play');
      await page.waitFor('roomClock', 5000, 'the room\'s time');
      await page.waitFor(`Math.abs(${gap}) < 0.3 && !lineUp`, 5000, 'it to line up at the start');
      await page.eval(`window.sped = 0, a.addEventListener('ratechange', () => sped++), true`);
      await page.eval(`new Promise(r => { window.moves = -1; a.addEventListener('seeking', () => moves++); a.addEventListener('seeked', r, { once: true }); const at = a.currentTime + ${gap} + ${out}; a.currentTime = v.currentTime = at; })`);
      const small = Math.abs(out) < 1;
      if (!small) await page.waitFor(`Math.abs(${gap}) < 0.25`, 5000, 'it to be with the room again');
      await page.eval('new Promise(r => setTimeout(r, 2500))');
      assert.deepEqual(await page.eval('[moves, sped]'), [small ? 0 : 1, 0], `${out} out: how often it skipped, and changed speed`);
      await page.waitFor('v.playbackRate === 1 && Math.abs(v.currentTime - a.currentTime) < 0.06', 10000, 'the picture to be with it');
      noErrors(page);
    }));
  });

  test('opening the page mid-song on a slow connection: the sound loads first, updates don\'t start it over, and the picture waits for it instead of jumping back', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 300, file: '1.mp4', audio: '1.m4a' }), startedAt: Date.now() - 60000,
      queue: [song(2, 'Song B', 'Alice', { duration: 300, file: '2.mp4', audio: '2.m4a' })] }, files: { '1.mp4': wav(300), '1.m4a': wav(300), '2.mp4': wav(300), '2.m4a': wav(300) } });
    const page = await open(s);
    const held = [], asked = [];
    let holding = true;
    const go = requestId => page.send('Fetch.continueRequest', { requestId }).catch(() => {});
    browser.listeners.add(m => {
      if (m.sessionId !== page.sessionId || m.method !== 'Fetch.requestPaused') return;
      const audio = m.params.request.url.includes('/audio/');
      asked.push(audio ? 'sound' : 'picture');
      if (audio && holding) held.push(m.params.requestId); else go(m.params.requestId);
    });
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/audio/*' }, { urlPattern: '*/video/*' }] });
    await page.loginAs(s, 'Alice');
    await waitFor(() => held.length, 8000, 'the page to ask for the sound');
    const moved = await page.eval(`(async () => {
      let moves = 0; const from = a.currentTime;
      for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 900)); await poll(); if (a.currentTime !== from) moves++; }
      return moves;
    })()`);
    assert.equal(moved, 0, 'updates leave the sound alone while it loads');
    assert.deepEqual([asked[0], await page.visible('#vSpin')], ['sound', true], 'the sound comes first, with the loading circle showing');
    holding = false;
    held.forEach(go);
    const inStep = `v.readyState > 2 && !v.seeking && !v.paused && Math.abs(v.currentTime - a.currentTime) < 0.06`;
    await page.waitFor(`!a.paused && a.currentTime > 60 && ${inStep}`, 15000, 'both to play in step');
    await page.eval(`{ window.jumps = -1; window.waited = false; v.onseeking = () => jumps++; v.onpause = () => { waited = true; };
      Object.defineProperty(a, 'readyState', { configurable: true, get: () => 2 }); v.currentTime = a.currentTime + 5; }`);
    await page.waitFor('waited', 5000, 'the picture to wait while the sound loads');
    await page.eval('delete a.readyState');
    await page.waitFor(inStep, 15000, 'the picture to carry on once the sound reaches it');
    assert.equal(await page.eval('jumps'), 0, 'without a jump');
    await page.waitFor(`document.getElementById('vSpin').hidden`, 5000, 'the loading circle to go, with both playing');
    holding = true;
    held.length = 0;
    await page.click('#skipBtn');
    await page.waitFor('playingId === 2 && v.readyState > 2 && v.currentTime > 0', 8000, 'the picture to load first');
    assert.deepEqual([held.length > 0, await page.visible('#vSpin')], [true, true], 'still loading: there\'s no sound yet');
    holding = false;
    held.forEach(go);
    await page.waitFor(`!a.paused && a.readyState > 2 && a.currentTime > 0 && !v.paused && document.getElementById('vSpin').hidden`, 15000, 'the loading circle to go once both play');
    noErrors(page);
  });

  test('audio only: the headphones light up and turn the picture off just for you, and again brings it back', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 60, file: '1.mp4', audio: '1.m4a' }) }, files: { '1.mp4': wav(60), '1.m4a': wav(60) } });
    const page = await open(s, 'Alice');
    const now = () => page.eval(`[$('audioBtn').getAttribute('aria-pressed'), $('audioBtn').querySelector('use').getAttribute('href'), v.hasAttribute('src'), a.paused]`);
    await page.waitFor('a.currentTime > 0 && v.currentTime > 0', 10000, 'both to play');
    await page.click('#audioBtn');
    assert.deepEqual([await now(), await page.visible('#audioCard')], [['true', '#i-headphones', false, false], true]);
    await page.click('#audioBtn');
    assert.deepEqual([await now(), await page.visible('#audioCard')], [['false', '#i-headphones', true, false], false]);
    noErrors(page);
  });

  test('the start of the next song is loaded once, shortly before this one ends; with audio only, just its sound', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Alice', { duration: 600, file: '1.mp4', audio: '1.m4a' }), queue: [song(2, 'Song B', 'Alice', { duration: 60, file: '2.mp4', audio: '2.m4a' })] }, // long: a slow computer mustn't get near its end
      files: { '1.mp4': wav(600), '1.m4a': wav(600), '2.mp4': wav(60), '2.m4a': wav(60) } });
    for (const audioOnly of [false, true]) {
      const page = await open(s), asked = [];
      browser.listeners.add(m => {
        const kind = m.sessionId === page.sessionId && m.method === 'Network.requestWillBeSent' && /\/(audio|video)\/2(?:\?ahead)?$/.exec(m.params.request.url);
        if (kind) asked.push(kind[1]);
      });
      if (audioOnly) await page.eval(`localStorage.setItem('audioOnly', '1')`);
      await page.loginAs(s, 'Alice');
      await page.waitFor('!a.paused && a.readyState === 4 && a.currentTime > 0 && upNext', 10000, 'it to play');
      await page.eval('loadNextStart(), true');
      assert.deepEqual(asked, [], 'not while there\'s plenty of this one left');
      const wanted = audioOnly ? ['audio'] : ['audio', 'video'];
      await page.eval(`Object.defineProperty(a, 'duration', { configurable: true, get: () => a.currentTime + 10 }), true`);
      await waitFor(() => asked.length === wanted.length, 5000, 'the next song\'s start');
      await page.eval('new Promise(r => setTimeout(r, 800))');
      assert.deepEqual(asked, wanted, 'once each, the sound first');
      noErrors(page);
      await page.close();
    }
  });

  test('the queue is only drawn again when something in it changes', async () => {
    const s = await start({ initial: { paused: true, current: song(1, 'Song A', 'Bob'), queue: [song(2, 'Song B', 'Bob'), song(3, 'Song C', 'Bob')] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 2`, 5000, 'the queue');
    await page.eval(`{ const real = delButton; window.drawn = 0; window.delButton = (...a) => { drawn++; return real(...a); }; }`);
    assert.equal(await page.eval(`(async () => { drawn = 0; await poll(); await poll(); return drawn; })()`), 0, 'nothing changed: not drawn');
    await s.state('Bob');
    await page.eval('poll()');
    await page.waitFor(`/out of 2/.test(document.querySelector('#queue .del').title)`, 5000, 'the votes needed, now Bob is here');
    await s.post('/color', { color: '#123456' }, { as: 'Bob' });
    await page.waitFor(`document.querySelector('#queue .avatar').style.background.includes('18, 52, 86')`, 5000, 'Bob\'s new colour');
    await s.post('/remove', { id: 2 }, { as: 'Bob' });
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 1`, 5000, 'a removed song to go');
    noErrors(page);
  });

  test('adding a file from this device: the button beside the search box, how far it is, then the queue; it has no link to copy or open', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`!document.getElementById('fileBtn').hidden`, 5000, 'the button');
    assert.deepEqual(await page.eval(`sendFile(new File([new Uint8Array([0, 0, 0, 24]), 'ftypisom', new Uint8Array(700 * 1024)], 'My clip.mp4')), [document.getElementById('uploading').hidden, document.getElementById('uploadText').textContent]`), [false, 'Adding "My clip.mp4": 0%']);
    await page.waitFor(`document.querySelector('#queue .qtitle')?.textContent.startsWith('My clip')`, 8000, 'it in the queue');
    assert.deepEqual(await page.eval(`[document.getElementById('uploading').hidden, getComputedStyle(document.querySelector('#queue .copy')).visibility]`), [true, 'hidden']);
  });

  test('the info button beside the search box: says what can be added, with files only if they\'re allowed; closes with its button, Escape or a click outside', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] }, config: { maxUploadMB: 1536 } });
    const page = await open(s, 'Alice');
    await page.waitFor(`!document.getElementById('fileBtn').hidden`, 5000, 'the page');
    const press = () => page.eval(`document.getElementById('helpBtn').click()`);
    for (const close of [`document.getElementById('helpDone').click()`, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`, `document.getElementById('helpModal').click()`]) {
      await press();
      assert.equal(await page.visible('#helpModal'), true);
      await page.eval(close);
      assert.deepEqual([await page.visible('#helpModal'), await page.eval('document.activeElement.id')], [false, 'helpBtn'], close);
    }
    await press();
    const text = await page.eval(`document.querySelector('.help-card').innerText`);
    for (const site of ['YouTube', 'SoundCloud', 'Dailymotion', 'Internet Archive', 'Twitch', 'Streamable', 'Bandcamp', 'up to 1.5 GB']) assert.ok(text.includes(site), site);
    await page.eval(`document.getElementById('helpDone').click()`);
    await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
    for (const look of ['modern', 'cinema', 'lava', 'legacy']) {
      await page.eval(`setLook('${look}')`);
      await page.waitFor(`document.getElementById('url').getBoundingClientRect().width > 250`, 5000, `room to type in ${look} on a phone`);
    }
    noErrors(page);
    const off = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] }, config: { allowUploads: false } });
    const without = await open(off, 'Alice');
    await without.waitFor(`document.getElementById('nowTitle').textContent === 'Playing now'`, 5000, 'the page');
    await without.eval(`document.getElementById('helpBtn').click()`);
    assert.deepEqual([await without.visible('#helpModal'), await without.visible('#helpFile')], [true, false]);
  });

  test('adding a file while the connection drops for over a minute: it says so, then carries on; cancelling while it waits stops it', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`!document.getElementById('fileBtn').hidden`, 5000, 'the button');
    await page.eval(`{ const real = fetch, later = setTimeout; window.cut = 9; window.waited = 0; window.said = '';
      window.fetch = (u, o) => String(u).startsWith('/upload/part') && cut-- > 0 ? Promise.reject(new TypeError('offline')) : real(u, o);
      window.setTimeout = (f, ms, ...a) => { if (upload && ms >= 1000 && ms <= 15000) { said ||= document.getElementById('uploadText').textContent; if (document.getElementById('uploadText').textContent.includes('waiting')) { waited += ms; if (cut < 1e6) ms = 20; } } return later(f, ms, ...a); };
      window.clip = name => new File([new Uint8Array([0, 0, 0, 24]), 'ftypisom', new Uint8Array(1000)], name); sendFile(clip('Tunnel.mp4')); }0`);
    await page.waitFor(`document.querySelector('#queue .qtitle')?.textContent.startsWith('Tunnel')`, 8000, 'it in the queue');
    assert.ok(await page.eval('waited') > 60000, 'more than a minute without a connection');
    assert.match(await page.eval('said'), /waiting for the connection/);
    await page.eval(`cut = 1e9, sendFile(clip('Never.mp4')), 0`);
    await page.waitFor(`document.getElementById('uploadText').textContent.includes('waiting')`, 3000, 'it to wait');
    await page.waitFor(`waited >= 90000`, 9000, 'a longer wait');
    await page.eval(`cancelUpload()`);
    await page.waitFor(`!upload && document.getElementById('uploading').hidden`, 1000, 'it to stop at once');
    assert.equal((await s.state()).queue.filter(q => q.title === 'Never').length, 0);
  });

  test('an error page from a proxy in front of Couchwave isn\'t shown as it is', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    assert.equal(await page.eval(`failText(new Response('<html><h1>502 Bad gateway</h1></html>', { status: 502, headers: { 'Content-Type': 'text/html; charset=UTF-8' } }))`), 'Something went wrong. Try again in a moment');
    assert.equal(await page.eval(`failText(new Response('Paste a video link', { status: 400 }))`), 'Paste a video link');
  });

  test('how far a download or conversion is shows on its badge, without the queue being sent again', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    const badge = () => page.eval(`document.querySelector('#queue .badge')?.textContent`);
    await s.post('/add', { url: yt('slow_held01') });
    const rev = (await waitFor(async () => { const x = await s.state(); return x.queue[0]?.status === 'downloading' && x; }, 5000, 'it to start')).queueRev;
    await waitFor(async () => (await badge()) === 'Downloading 45%', 5000, 'how far it is');
    const now = await s.state();
    assert.deepEqual([now.queueRev, now.progress[now.queue[0].id]], [rev, { p: 45 }]);
    fs.writeFileSync(path.join(s.dir, 'let-go'), '');
    await waitFor(async () => (await badge()) === 'Ready', 8000, 'it to be ready');
    await page.eval(`sendFile(new File([new Uint8Array([0, 0, 0, 24]), 'ftypisomslow convert'], 'Mine.mp4')), 0`);
    await waitFor(() => page.eval(`[...document.querySelectorAll('#queue .badge')].some(b => b.textContent === 'Converting 50%')`), 8000, 'the conversion');
    noErrors(page);
  });

  test('the queue and history say where each song is from, with its logo', async () => {
    const urls = [yt('okay_000001'), 'https://soundcloud.com/band/one', 'https://www.dailymotion.com/video/x1', 'https://clips.twitch.tv/Abc', 'https://streamable.com/ab12', 'https://band.bandcamp.com/track/one', 'https://archive.org/details/Film_1', 'upload:0123456789abcdef01234567'];
    const names = ['YouTube', 'SoundCloud', 'Dailymotion', 'Twitch', 'Streamable', 'Bandcamp', 'Internet Archive', 'Uploaded by user'];
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: urls.map((url, i) => song(i + 2, `Song ${i}`, 'Alice', { url })), history: urls.map((url, i) => ({ url, title: `Old ${i}`, by: 'Bob', t: Date.now() - i * 1000, duration: 100 })) } });
    const page = await open(s, 'Alice');
    for (const list of ['queue', 'history']) {
      await page.waitFor(`document.querySelectorAll('#${list} .from').length === 8`, 5000, list);
      assert.deepEqual(await page.eval(`[...document.querySelectorAll('#${list} .from')].map(f => f.textContent)`), names);
      assert.ok(await page.eval(`[...document.querySelectorAll('#${list} .from use')].every(u => document.querySelector(u.getAttribute('href')))`), 'every logo exists');
    }
    noErrors(page);
  });

  test('the search pop-up starts on YouTube; picking another site searches it for the same words, and what\'s picked there goes in the queue; it\'s back on YouTube next time', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [] } });
    const page = await open(s, 'Alice');
    const site = () => page.eval(`[...document.querySelectorAll('#findSites [aria-pressed="true"]')].map(b => b.textContent).join()`);
    await page.type('#url', 'some words');
    await page.submit('#addForm');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 2`, 8000, 'results');
    assert.equal(await site(), 'YouTube');
    const waiting = site => page.eval(`document.querySelector('#findSites [data-site="${site}"]').click(), document.querySelector('.find-wait').textContent`);
    assert.equal(await waiting('soundcloud'), 'Searching SoundCloud for "some words"…');
    await page.waitFor(`document.querySelector('#findList .findText')?.textContent.startsWith('A whole song')`, 8000, 'the other site\'s results');
    assert.deepEqual([await site(), await page.eval(`document.getElementById('findText').value`), await page.eval(`document.querySelectorAll('#findList img').length`)], ['SoundCloud', 'some words', 0]);
    await page.eval(`document.querySelector('#findList .find').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await waitFor(() => s.queued(q => q.url === 'https://soundcloud.com/band/whole-song'), 5000, 'it in the queue');
    await page.type('#url', 'more words');
    await page.submit('#addForm');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 2`, 8000, 'results again');
    assert.equal(await site(), 'YouTube');
    noErrors(page);
  });

  test('typing a song name: a pop-up with what YouTube found; pick one or more, then Add to queue (faded until then), in the order picked, or double-click; arrow keys move between them; Escape while searching stops the search; Cancel, Escape and a click outside add nothing; one already queued can\'t be picked; finding nothing says so', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [song(2, 'a-ha live', 'Bob', { url: yt('aha_live001') })] } });
    const page = await open(s, 'Alice');
    const search = async text => { await page.type('#url', text); await page.submit('#addForm'); };
    const box = () => page.eval(`document.getElementById('url').value`), searched = async () => (await s.state()).queue.length;
    const escape = () => page.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    await search('stuck pick');
    await page.waitFor(`document.querySelector('#findList .find-wait')?.textContent === 'Searching YouTube for "stuck pick"…'`, 3000, 'it to say it\'s searching');
    assert.deepEqual([await page.visible('#findTitle'), await page.visible('#findAdd'), await page.visible('#findCancel')], [false, false, false], 'only that, while it searches');
    await waitFor(() => fs.readdirSync(s.dir).some(f => f.startsWith('reading-')), 3000, 'YouTube to be asked');
    await escape();
    assert.deepEqual([await page.visible('#findModal'), await box()], [false, 'stuck pick'], 'Escape closes it, and what you typed stays');
    const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
    await waitFor(() => !fs.readdirSync(s.dir).some(f => f.startsWith('reading-') && alive(Number(f.slice(8)))), 5000, 'the search to stop too (left alone, it takes 20 seconds)');
    await search('slow pick');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 2`, 8000, 'what it found');
    await page.eval(`document.getElementById('findModal').click()`);
    assert.equal(await page.visible('#findModal'), false, 'a click outside closes it');
    await search('a-ha Take On Me');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 3`, 8000, 'three to pick from');
    const rows = await page.eval(`[...document.querySelectorAll('#findList .find')].map(b => [b.querySelector('.findText').firstChild.textContent, b.querySelector('small').textContent, b.querySelector('.qlen').textContent, b.disabled])`);
    assert.deepEqual(rows[0], ['a-ha - Take On Me (Official Video) [4K]', 'Channel aha_take001', '4:04', false], 'the best match first');
    assert.deepEqual(rows[2], ['A-ha Take On Me live 2017', 'Channel aha_live001 · In the queue', '5:25', true], 'one that\'s already queued');
    assert.deepEqual(await page.eval(`[document.activeElement === document.querySelector('#findList .find'), document.getElementById('findAdd').disabled]`), [true, true],
      'ready for the keyboard on the first, but nothing picked yet, so Add to queue is faded');
    const arrow = key => page.eval(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true })), [...document.querySelectorAll('#findList .find')].indexOf(document.activeElement)`);
    assert.deepEqual([await arrow('ArrowDown'), await arrow('ArrowDown'), await arrow('ArrowUp')], [1, 0, 1], 'the arrow keys move between those that can be picked, round and round');
    await page.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    assert.equal(await page.visible('#findModal'), false, 'Escape closes it');
    assert.deepEqual([await box(), await searched()], ['a-ha Take On Me', 1], 'nothing added, and what you typed is still there to change');
    await page.submit('#addForm');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 3`, 8000, 'the same again');
    const tap = n => page.eval(`document.querySelector('#findList .find:nth-child(${n})').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))`);
    const picks = () => page.eval(`[[...document.querySelectorAll('#findList .find')].map(b => b.getAttribute('aria-pressed')), document.getElementById('findAdd').disabled, document.getElementById('findAdd').textContent.trim()]`);
    await tap(2);
    assert.deepEqual(await picks(), [['false', 'true', 'false'], false, 'Add to queue'], 'a click picks it, and Add to queue comes up');
    await tap(1);
    assert.deepEqual(await picks(), [['true', 'true', 'false'], false, 'Add 2 songs to queue'], 'another click picks another');
    await tap(3);
    await tap(1);
    assert.deepEqual(await picks(), [['false', 'true', 'false'], false, 'Add to queue'], 'one already queued can\'t be picked, and a second click unpicks');
    await tap(1);
    assert.equal(await searched(), 1, 'nothing added until then');
    await page.click('#findAdd');
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 3`, 5000, 'both, in the queue');
    assert.deepEqual((await s.state()).queue.slice(1).map(q => q.url), [yt('aha_sun0001'), yt('aha_take001')], 'in the order they were picked');
    await listen(page);
    await search('pick two');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 2`, 8000, 'two more');
    await tap(1);
    await s.post('/add', { url: yt('1picktwo000') }, { as: 'Bob' });
    await page.eval(`document.querySelector('#findList .find:nth-child(2)').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))`);
    await page.waitFor(`noticed.some(text => /already in the queue/.test(text))`, 5000, 'a notice for the one Bob added meanwhile');
    await page.waitFor(`!!document.querySelector('#queue .copy[data-url="${yt('2picktwo000')}"]')`, 5000, 'the other one, added by the double-click');
    assert.equal((await s.state()).queue.filter(q => q.url === yt('1picktwo000')).length, 1, 'not twice');
    await page.eval(`document.querySelectorAll('#notices .notice').forEach(n => n.click())`);
    assert.deepEqual([await page.visible('#findModal'), await box()], [false, ''], 'the pop-up closes and the box is emptied');
    await search('nothing');
    await page.waitFor(`document.getElementById('findList').textContent === 'Couldn\\'t find anything for "nothing"'`, 8000, 'it to say so');
    await page.click('#findCancel');
    assert.deepEqual([await page.visible('#findModal'), await searched()], [false, 5], 'Cancel closes it, with nothing added');
    noErrors(page);
  });

  test('searching again in the pop-up: the box has what you searched for, ready to change; a new search replaces the results and stops the one before; a link pasted there is added', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }) } });
    const page = await open(s, 'Alice');
    const again = async text => { await page.type('#findText', text); await page.submit('#findForm'); };
    const rows = () => page.eval(`[...document.querySelectorAll('#findList .find')].map(b => b.dataset.url)`), value = id => page.eval(`document.getElementById('${id}').value`);
    await page.type('#url', 'nothing');
    await page.submit('#addForm');
    await page.waitFor(`/Couldn't find anything/.test(document.getElementById('findList').textContent)`, 8000, 'nothing found');
    assert.deepEqual([await page.visible('#findText'), await value('findText'), await page.eval(`document.activeElement.id`)], [true, 'nothing', 'findText'], 'ready to change');
    await again('   ');
    assert.match(await page.text('#findList'), /Couldn't find anything/, 'an empty box does nothing');
    await again('stuck again');
    await page.waitFor(`/Searching YouTube for "stuck again"/.test(document.getElementById('findList').textContent)`, 3000, 'the new search');
    assert.equal(await page.visible('#findText'), true, 'the box stays while it searches');
    await again('first try');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 2`, 8000, 'the search after it, without waiting for the stuck one');
    await page.click('#findList .find');
    assert.equal(await page.eval(`document.getElementById('findAdd').disabled`), false, 'one picked');
    const before = await rows();
    await again('second try');
    await page.waitFor(`document.querySelectorAll('#findList .find').length === 2 && document.querySelector('#findList .find').dataset.url !== ${JSON.stringify(before[0])}`, 8000, 'new results');
    assert.equal(await page.eval(`document.getElementById('findAdd').disabled`), true, 'nothing picked in the new results');
    const [wanted] = await rows();
    await page.click('#findList .find');
    await page.click('#findAdd');
    await waitFor(async () => (await s.state()).queue.map(q => q.url).join() === wanted, 5000, 'just the song picked last to be queued');
    await page.waitFor(`document.getElementById('url').value === '' && document.getElementById('findModal').hidden`, 3000, 'the pop-up closed and the box emptied');
    await page.type('#url', 'nothing');
    await page.submit('#addForm');
    await page.waitFor(`/Couldn't find anything/.test(document.getElementById('findList').textContent)`, 8000, 'nothing found');
    await again(yt('okay_000009'));
    await waitFor(async () => (await s.state()).queue.some(q => q.url === yt('okay_000009')), 5000, 'the link to be queued');
    assert.equal(await page.visible('#findModal'), false);
    noErrors(page);
  });

  test('the queue: your own song is removed with a second click, and Undo in Activity brings it back; a song waiting on YouTube says when it tries again; a button whose request fails comes back; a link the browser won\'t copy is shown, selected, to copy by hand', async () => {
    const s = await start({ initial: { current: song(1, 'Playing now', 'Zed', { duration: 100000 }), queue: [song(2, 'Mine', 'Alice'), song(3, 'Held up', 'Bob', { status: 'failed', error: 'Bot check', tries: 1, retryAt: Date.now() + 10 * 60000 }), song(4, 'Gone', 'Bob', { status: 'failed', error: 'Unavailable', tries: 3 })] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 3`, 5000, 'the queue');
    const [badge, why] = await page.eval(`(b => [b.textContent, b.title])(document.querySelector('#queue li[data-id="3"] .badge'))`);
    assert.match(badge, /^Retry at \d{1,2}:\d{2}/, 'when it tries again');
    assert.match(why, /^The video site asked Couchwave to slow down, so it tries again at \d{1,2}:\d{2}/);
    await page.eval(`navigator.clipboard.writeText = () => Promise.reject(new Error('not allowed')); document.execCommand = () => false`);
    await page.click('#queue li[data-id="2"] .copy');
    await page.waitFor(`!document.getElementById('copyModal').hidden`, 3000, 'the copy box');
    assert.deepEqual(await page.eval(`(i => [i.value, document.activeElement === i, i.selectionStart, i.selectionEnd])(document.getElementById('copyText'))`),
      [yt('song0000002'), true, 0, yt('song0000002').length], 'the whole link, selected');
    await page.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    assert.equal(await page.visible('#copyModal'), false, 'Escape closes it');
    await page.answer('*/retry', () => 500);
    assert.equal(await page.eval(`(b => { b.click(); return b.disabled; })(document.querySelector('#queue li[data-id="4"] .retry'))`), true, 'Retry waits for its answer');
    await page.waitFor(`(b => b && !b.disabled)(document.querySelector('#queue li[data-id="4"] .retry'))`, 5000, 'Retry to come back after its request failed');
    await s.cookie('Bob');
    await page.click('#queue .del');
    assert.ok(await page.eval(`(window.mine = document.querySelector('#queue li[data-id="2"]')).querySelector('.del').classList.contains('armed')`), 'the first click only arms it');
    await s.post('/remove', { id: 4, vote: true }, { as: 'Bob' });
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 2`, 2500, 'another song to go meanwhile');
    assert.ok(await page.eval(`mine === document.querySelector('#queue li[data-id="2"]')`), 'its row stays as it is while other songs change, so it stays armed');
    await new Promise(r => setTimeout(r, 400));
    await page.eval(`(b => { if (!b.classList.contains('armed')) b.click(); b._armedAt = 0; b.click(); })(mine.querySelector('.del'))`);
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 1`, 5000, 'it to go');
    await page.click('#logTab');
    await page.waitFor(`!!document.querySelector('#log .undo')`, 5000, 'the Undo button');
    await new Promise(r => setTimeout(r, 1600));
    let undos = 0;
    await page.answer('*/undo', () => (++undos === 1 ? 500 : 0));
    await page.click('#log .undo');
    await page.waitFor(`(b => b && !b.disabled && b.textContent === 'Undo')(document.querySelector('#log .undo'))`, 5000, 'Undo to come back after its request failed');
    await page.waitFor(`/went wrong/.test(document.getElementById('notices').textContent)`, 3000, 'a notice saying it failed');
    await page.click('#log .undo');
    await page.waitFor(`document.querySelectorAll('#queue li[data-id]').length === 2`, 5000, 'it to come back');
    noErrors(page);
  });

  test('skipping and pausing are for everyone: the skip button counts votes, and pause shows on every page; clicking the video pauses or plays (double-clicking doesn\'t), and paused, it says who paused', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Zed', { duration: 100000 }), queue: [song(2, 'Song B', 'Zed', { duration: 100000 })] } });
    const alice = await open(s, 'Alice'), bob = await open(s, 'Bob');
    await alice.waitFor(`document.getElementById('userCount').textContent === '2'`, 5000, 'both to be online');
    await alice.click('#skipBtn');
    await bob.waitFor(`document.getElementById('skipText').textContent === '1 out of 2 voted to skip'`, 5000, 'Bob to see the vote');
    await bob.click('#skipBtn');
    for (const p of [alice, bob]) await p.waitFor(`document.getElementById('nowTitle').textContent === 'Song B'`, 5000, 'the next song');
    await alice.click('#pp');
    await bob.waitFor(`document.querySelector('#pp use').getAttribute('href') === '#i-play'`, 5000, 'Bob to see it paused');
    assert.equal((await s.state()).paused, true);
    await bob.waitFor(`!document.getElementById('pausedCard').hidden && document.getElementById('pausedBy').textContent.trim() === 'Paused by ' + document.querySelector('#pausedBy .avatar').textContent + ' Alice'`, 5000, 'the paused overlay, saying Alice paused');
    await bob.click('#v');
    await alice.waitFor(`document.getElementById('pausedCard').hidden`, 5000, 'Bob\'s click on the video to play it for everyone');
    assert.equal((await s.state()).paused, false);
    await alice.click('#v');
    await bob.waitFor(`/Paused by .* Alice/.test(document.getElementById('pausedBy').textContent)`, 5000, 'Alice\'s click on the video to pause it');
    await bob.eval(`(v => { for (const type of ['click', 'click', 'dblclick']) v.dispatchEvent(new MouseEvent(type, { bubbles: true })); })(document.getElementById('v'))`);
    await new Promise(r => setTimeout(r, 600));
    assert.equal((await s.state()).paused, true, 'a double-click (full screen) doesn\'t play or pause');
    noErrors(alice, bob);
  });

  test('history: played songs with how long they are; only the DJ\'s have a thumbs-up, which lights up when clicked', async () => {
    const now = Date.now();
    const s = await start({ initial: { history: [
      { url: yt('djlk_000001'), title: 'The DJ\'s pick', by: 'DJ', t: now, duration: 200 },
      { url: yt('bobs_000001'), title: 'Bob\'s song', by: 'Bob', t: now - 60000, duration: 4000 },
    ] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`document.querySelectorAll('#history li').length === 2`, 5000, 'the history');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#history .hlen')].map(e => e.textContent)`), ['3:20', '1:06:40']);
    assert.equal(await page.eval(`document.querySelectorAll('#history .like').length`), 1, 'one thumbs-up: the DJ\'s song');
    await page.click('#history .like');
    await page.waitFor(`document.querySelector('#history .like').classList.contains('on')`, 5000, 'it to light up');
    noErrors(page);
  });

  test('GIFs: with a key, the GIF button opens KLIPY\'s trending GIFs (searched by the browser), and clicking one sends it to the chat; the chat opens at the newest message, after its GIFs load; closed, the picker stops loading, and a failed load is tried again', async () => {
    const asked = [];
    let fail = false, more = false;
    const klipy = http.createServer((req, res) => {
      asked.push(req.method + ' ' + req.url.split('?')[0]);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      if (fail && req.method === 'GET') { res.writeHead(500); return res.end('{}'); }
      const gif = n => ({ slug: `gif-${n}`, title: `Funny ${n}`, file: { sm: { webp: { url: `https://static.klipy.com/ii/test/${n}.webp`, width: 220, height: 160 } } } });
      res.end(JSON.stringify({ result: true, data: { data: [1, 2, 3, 4].map(gif), has_next: more } }));
    });
    await new Promise(r => klipy.listen(0, '127.0.0.1', r));
    try {
      const gif = { url: '/icons/icon-512.png', width: 512, height: 512, title: 'A GIF' };
      const chat = Array.from({ length: 30 }, (_, i) => (i % 6 === 5 ? { t: Date.now(), by: 'Bob', text: '', gif } : { t: Date.now(), by: 'Bob', text: `message ${i}` }));
      const s = await start({ config: { klipyKey: 'test_Key-123456' }, env: { COUCHWAVE_KLIPY_URL: `http://127.0.0.1:${klipy.address().port}` }, initial: { chat } });
      const page = await open(s, 'Alice');
      await page.waitFor(`(i => i && i.complete && i.naturalWidth > 0)([...document.querySelectorAll('#chat img.gif')].pop())`, 5000, 'the newest GIF to load');
      await page.waitFor(`(c => c.scrollHeight - c.scrollTop - c.clientHeight < 2)(document.getElementById('chat'))`, 2000, 'the chat at its newest message');
      await page.waitFor(`!document.getElementById('gifBtn').hidden`, 5000, 'the GIF button');
      await page.click('#gifBtn');
      assert.equal(await page.eval(`document.getElementById('gifSearch').placeholder`), 'Search KLIPY');
      await page.waitFor(`document.querySelectorAll('#gifGrid .gifItem').length === 4`, 5000, 'the trending GIFs');
      await page.click('#gifGrid .gifItem');
      await page.waitFor(`[...document.querySelectorAll('#chat .msg:not(.pending) img.gif')].some(i => i.src.includes('klipy.com'))`, 5000, 'the GIF in the chat');
      assert.equal(await page.visible('#gifPop'), false, 'the picker closes');
      assert.match((await s.state()).chat.at(-1).gif.url, /^https:\/\/static\.klipy\.com\/ii\/test\/\d\.webp$/);
      await waitFor(() => asked.includes('POST /api/v1/test_Key-123456/gifs/share/gif-1'), 3000, 'KLIPY to be told which GIF was shared');
      const trending = () => asked.filter(a => a.startsWith('GET ') && a.endsWith('/trending')).length;
      fail = true;
      const bob = await open(s, 'Bob');
      await bob.waitFor(`!document.getElementById('gifBtn').hidden`, 5000, "Bob's GIF button");
      await bob.click('#gifBtn');
      await bob.waitFor(`/Couldn't reach KLIPY/.test(document.getElementById('gifGrid').textContent)`, 5000, 'the load to fail');
      await bob.click('#gifBtn');
      fail = false;
      await bob.click('#gifBtn');
      await bob.waitFor(`document.querySelectorAll('#gifGrid .gifItem').length === 4`, 5000, 'opened again, it tries again');
      more = true;
      const cara = await open(s, 'Cara');
      await cara.waitFor(`!document.getElementById('gifBtn').hidden`, 5000, "Cara's GIF button");
      const before = trending();
      await cara.eval(`document.getElementById('gifBtn').click(); document.getElementById('gifBtn').click()`);
      await new Promise(r => setTimeout(r, 1500));
      assert.ok(trending() - before <= 2, `closed straight away, it stops loading pages (${trending() - before} loaded)`);
      noErrors(page, bob, cara);
    } finally { klipy.close(); }
  });

  test('wide windows: the video and chat only ever grow as the window gets wider, and the controls stay on screen when it\'s short', async () => {
    const s = await start();
    const page = await open(s, 'Alice');
    const at = async (width, height) => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      return page.eval(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        r({ video: box('#player').width, chat: box('aside').width, controls: box('.controls').bottom + scrollY, height: innerHeight });
      })))`);
    };
    for (const look of ['modern', 'legacy']) {
      await page.eval(`setLook('${look}')`);
      await page.waitFor(`getComputedStyle(document.querySelector('header')).position === '${look === 'modern' ? 'sticky' : 'static'}'`, 5000, look);
      let last = null;
      for (const [width, height] of [...[1280, 1366, 1440, 1460, 1500, 1600, 1920, 2560].map(w => [w, 1440]), ...[1280, 1700, 1899, 1900, 2200].map(w => [w, 800]), ...[1920, 2300, 2540, 3440].map(w => [w, 1080])]) {
        const now = await at(width, height);
        if (last && last.height === now.height) {
          assert.ok(now.video >= last.video - 0.5, `${look}: the video doesn't shrink going from ${last.width} to ${width} wide (${last.video} → ${now.video})`);
          assert.ok(now.chat >= last.chat - 0.5, `${look}: the chat doesn't shrink going from ${last.width} to ${width} wide (${last.chat} → ${now.chat})`);
        }
        last = { ...now, width };
      }
      const narrow = await at(1440, 900), wide = await at(1920, 1080);
      assert.ok(wide.video > narrow.video + 200 && wide.chat > narrow.chat + 50, look + ': a 1920 wide screen gets a bigger video and chat');
      for (const [width, height] of [[2560, 900], [1920, 800], [3440, 1100]]) {
        const short = await at(width, height);
        assert.ok(short.controls <= short.height, `${look}: on a ${width}x${height} window the controls under the video are on screen (${short.controls} of ${short.height})`);
      }
    }
    await page.send('Emulation.clearDeviceMetricsOverride');
    noErrors(page);
  });

  test('live updates: after a proxy in front of Couchwave answers with an error page (while it restarts), the page connects again', async () => {
    const s = await start();
    const page = await open(s, 'Alice');
    await page.waitFor(`events && events.readyState === 1`, 5000, 'live updates');
    let blocked = 0;
    await page.answer('*/events*', () => (blocked >= 0 ? (blocked++, 502) : 0));
    await s.restart();
    await waitFor(() => blocked > 0, 15000, 'the page to try again, and get the error page');
    blocked = -1;
    await page.waitFor(`events && events.readyState === 1`, 15000, 'live updates again');
    let asked = 0;
    await page.answer('*/state*', () => (asked++, 0));
    await page.eval('Promise.all(Array.from({ length: 10 }, () => poll()))');
    assert.ok(asked <= 2, `10 updates at once ask the server ${asked} times (one, then one more for anything since)`);
    noErrors(page);
  });

  test('news comes straight to the page: other people\'s changes show without asking for them, one that doesn\'t fit is put right, and a connection that died while the phone slept is noticed', async () => {
    const s = await start({ initial: { current: song(1, 'Playing', 'Zed', { duration: 100000 }), chat: [{ t: 1, by: 'Zed', text: 'first' }] } });
    const page = await open(s, 'Alice');
    await page.waitFor(`events && events.readyState === 1 && chatList.length === 1`, 5000, 'live updates');
    await new Promise(r => setTimeout(r, 500));
    let asked = 0;
    await page.answer('*/state*', () => (asked++, 0));
    const chat = () => page.eval(`document.getElementById('chat').textContent`);
    await s.post('/chat', { text: 'straight here' }, { as: 'Bob' });
    await s.post('/add', { url: yt('okay_000001') }, { as: 'Bob' });
    await page.waitFor(`document.getElementById('chat').textContent.includes('straight here') && queueList[0]?.status === 'ready' && document.querySelector('#queue .badge.ready')`, 8000, 'the message and the song');
    await s.state('Bob');
    await page.waitFor(`document.getElementById('users').textContent.includes('Bob')`, 5000, 'Bob in the list');
    assert.equal(asked, 0, 'the page never had to ask');

    await page.eval(`chatRev = 'nonsense', chatList = []`);
    await s.post('/chat', { text: 'after a mix-up' }, { as: 'Bob' });
    await page.waitFor(`chatList.length === 3 && document.getElementById('chat').textContent.includes('after a mix-up')`, 5000, 'the whole chat again');
    assert.ok(asked >= 1, 'it asked');
    assert.match(await chat(), /first.*straight here.*after a mix-up/s);

    await page.eval(`(() => { const dead = new EventSource('/nothing-here'); events.close(); Object.defineProperty(dead, 'readyState', { value: 1 }); events = dead; window.dead = dead; heardAt = Date.now() - 60000; })()`);
    await s.post('/chat', { text: 'sent while asleep' }, { as: 'Bob' });
    await page.eval(`document.dispatchEvent(new Event('visibilitychange'))`);
    await page.waitFor(`events !== window.dead && events?.readyState === 1 && document.getElementById('chat').textContent.includes('sent while asleep')`, 3000, 'the page to connect again and catch up as soon as it wakes');
    page.problems = page.problems?.filter?.(p => !/nothing-here/.test(p)) ?? page.problems;
  });

  test('lots of tabs: only the two newest keep a connection open for live updates (a browser allows six in all, so more would hang), and when one goes another takes its place', async () => {
    const s = await start({ initial: { current: song(1, 'Playing', 'Zed', { duration: 100000 }) } });
    const tabs = [await open(s, 'Alice')];
    for (let i = 0; i < 3; i++) {
      const page = await browser.newPage(tabs[0]);
      pages.push(page); tabs.push(page);
      await page.goto(`http://127.0.0.1:${s.port}/`);
      await page.waitFor(`joined && document.getElementById('nowTitle').textContent === 'Playing'`, 8000, `tab ${i + 2} to load`);
    }
    const live = async list => (await Promise.all(list.map(p => p.eval('!!live()')))).map((on, i) => on && i).filter(i => i !== false);
    await waitFor(async () => (await live(tabs)).join() === '2,3', 5000, 'the two newest to be the live ones');
    await s.post('/chat', { text: 'to every tab' }, { as: 'Bob' });
    await tabs[0].waitFor(`document.getElementById('chat').textContent.includes('to every tab')`, 8000, 'the oldest tab to hear of it too');
    const last = tabs.pop();
    await last.goto('about:blank');
    await waitFor(async () => (await live(tabs)).length === 2, 5000, 'another to take its place');
    noErrors(...tabs);
  });

  test('full screen: dragging the chat\'s side changes its width, within limits; it is remembered, a double-click puts it back, and it is gone when the chat is underneath', async () => {
    const s = await start();
    const page = await open(s, 'Alice');
    const mouse = (type, x, clickCount = 1) => page.send('Input.dispatchMouseEvent', { type, x, y: 300, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount });
    const wide = () => page.eval(`document.querySelector('aside').offsetWidth`), edge = () => page.eval(`document.querySelector('aside').getBoundingClientRect().left`);
    const drag = async by => { const x = await edge(); await mouse('mousePressed', x); await mouse('mouseMoved', x + by / 2); await mouse('mouseMoved', x + by); await mouse('mouseReleased', x + by); };
    const size = (width, height) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await size(1280, 720);
    assert.equal(await page.visible('#chatGrip'), false, 'only in full screen');
    await page.eval(`document.body.classList.add('fs'), 0`);
    const usual = await wide();
    await drag(-150);
    assert.equal(await wide(), usual + 150, 'wider');
    await page.eval('location.reload(), 0');
    await page.waitFor(`document.readyState === 'complete' && typeof joined !== 'undefined' && joined`, 8000, 'the page again');
    await page.eval(`document.body.classList.add('fs'), 0`);
    assert.equal(await wide(), usual + 150, 'remembered');
    await drag(-900);
    assert.equal(await wide(), 768, 'at most 60% of the screen');
    await size(1000, 700);
    assert.equal(await wide(), 600, 'also on a smaller screen');
    await drag(900);
    assert.equal(await wide(), 280, 'at least enough to read');
    for (const look of ['modern', 'cinema', 'lava', 'legacy']) {
      const over = await page.eval(`setLook('${look}'), document.fonts.ready.then(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('.chat-card').scrollWidth - document.querySelector('.chat-card').clientWidth, parseInt(getComputedStyle(document.querySelector('aside > .card')).paddingLeft)])`);
      assert.deepEqual(over, [0, 0, 14], `${look}: everything fits at its narrowest`);
    }
    await page.eval(`setLook('modern'), 0`);
    await size(1280, 720);
    const x = await edge();
    for (const n of [1, 2]) { await mouse('mousePressed', x, n); await mouse('mouseReleased', x, n); }
    assert.equal(await wide(), usual, 'a double-click puts it back');
    await page.eval(`$('chatGrip').focus(), $('chatGrip').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })), 0`);
    assert.equal(await wide(), usual + 24, 'the arrow keys work too');
    if (process.env.SHOTS) { await page.eval(`$('chatGrip').classList.add('dragging'), 0`); await new Promise(r => setTimeout(r, 300)); fs.writeFileSync(`${process.env.SHOTS}/grip.png`, Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }
    await size(500, 900);
    assert.equal(await page.visible('#chatGrip'), false, 'nothing to drag with the chat under the video');
    assert.equal(await wide(), 500);
    noErrors(page);
  });

  test('the player: a song this browser can\'t load is tried again 3 times, not on every update; out of full screen, nothing checks whether to hide the controls', async () => {
    const s = await start({ initial: { current: song(1, 'Broken audio', 'Zed', { duration: 100000 }) } });
    const page = await open(s, 'Alice');
    let loads = 0;
    await page.answer('*/audio/*', () => (loads++, 500));
    await page.eval(`a.src = '/audio/1'`);
    for (let i = 0; i < 8; i++) { await page.eval('poll()'); await new Promise(r => setTimeout(r, 250)); }
    assert.ok(loads <= 5, `${loads} tries`);
    await page.eval(`(() => { let n = 0; const later = window.setTimeout; window.setTimeout = (f, ms, ...rest) => { if (ms === 3000) n++; return later(f, ms, ...rest); }; window.uiChecks = () => n; showUi(); })()`);
    await new Promise(r => setTimeout(r, 3500));
    assert.equal(await page.eval('uiChecks()'), 1, 'one check, which then stops');
    noErrors(page);
  });

  test('after an update, open tabs load the new page by themselves: straight away with nothing playing, otherwise when the song stops, and never while someone is typing', async () => {
    const s = await start({ initial: { current: { id: 1, url: yt('aaaaaaaaaaa'), title: 'Playing', by: 'Alice', status: 'ready', duration: 600, file: 'a.mp4' } } });
    const alice = await open(s, 'Alice'), joining = await open(s);
    const old = p => p.eval('window.oldPage === true');
    for (const p of [alice, joining]) await p.eval('window.oldPage = true');
    const before = (await s.state()).page;
    assert.match(before, /^[0-9a-f]{16}$/);
    fs.appendFileSync(path.join(s.dir, 'public', 'css', 'style.css'), '\n.updated { color: red; }\n');
    await waitFor(async () => (await s.state()).page !== before, 15000, 'the server to notice the new page');
    await alice.eval('poll()');
    assert.equal(await old(alice), true, 'not in the middle of a song');
    await alice.eval(`document.getElementById('chatText').value = 'half a mess'`);
    await s.post('/pause', { paused: true }, { as: 'Alice' });
    await alice.eval('poll()');
    assert.equal(await old(alice), true, 'not while typing');
    await alice.eval(`document.getElementById('chatText').value = ''; poll(); 0`);
    await alice.waitFor('window.oldPage !== true && joined', 8000, 'the new page');
    const again = await alice.eval('window.oldPage = true');
    await alice.eval('poll()');
    assert.equal(await old(alice), again, 'just once');
    assert.equal(await old(joining), true, 'still on the join screen it opened with');
    const [name, value] = (await s.cookie('Bob')).split(/=(.*)/s);
    await joining.send('Network.setCookie', { name, value: value.split(';')[0], url: `http://127.0.0.1:${s.port}/` });
    await joining.eval('enter(); 0');
    await joining.waitFor('window.oldPage !== true && joined', 8000, 'the new page for someone who had the join screen open');
    noErrors(alice);
  });

  test('every theme fits every screen, from a small phone to an ultrawide: nothing off the side, and the search box, video, controls and message box all there', async () => {
    const s = await start();
    const page = await open(s, 'Alice');
    for (const look of ['legacy', 'cinema', 'lava', 'modern']) {
      await page.eval(`localStorage.setItem('look', '${look}')`);
      await page.goto(`http://127.0.0.1:${s.port}/`);
      await page.waitFor(`document.documentElement.dataset.look === '${look}' && !document.querySelector('.me.loading')`, 5000, look);
      for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [932, 430], [1366, 768], [1920, 1080], [3440, 1440]]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        const wrong = await page.eval(`(() => {
          const wide = document.documentElement.clientWidth, box = q => document.querySelector(q).getBoundingClientRect(), side = box('aside');
          return [document.documentElement.scrollWidth > wide && 'scrolls sideways',
            ...['#url', '#player', '#pp', '#seek', '#skipBtn', '#fsBtn', '#theme', '#logoutBtn', '#chatText', '#sendBtn', '#queue'].filter(q => { const b = box(q); return !b.width || !b.height || b.left < 0 || b.right > wide + 1; }),
            box('#sendBtn').bottom > side.bottom + 1 && 'the message box sticks out of the chat'].filter(Boolean); })()`);
        assert.deepEqual(wrong, [], `${look} at ${width} x ${height}`);
      }
    }
    await page.send('Emulation.clearDeviceMetricsOverride');
    noErrors(page);
  });

  test('the Lava lamp theme: panels let the moving lava through but the video doesn\'t, and its colour is picked in the theme menu, remembered, and is this browser\'s own', async () => {
    const s = await start({ initial: { current: song(1, 'Song A', 'Zed', { duration: 10000 }) } });
    const page = await open(s, 'Alice'), url = `http://127.0.0.1:${s.port}/`;
    const pickable = () => page.visible('#lavaPick'), colour = name => page.eval(`document.documentElement.style.getPropertyValue('--${name}').trim()`);
    const alpha = q => page.eval(`(() => { const c = getComputedStyle(document.querySelector('${q}')).backgroundColor.match(/[\\d.]+/g).map(Number); return c.length > 3 ? c[3] : 1; })()`);
    await page.click('#theme');
    assert.deepEqual([await pickable(), await page.eval(`!!document.getElementById('lava')`)], [false, false], 'nothing of it in another theme');
    await page.click('[data-look="lava"]');
    assert.equal(await pickable(), true);
    for (const q of ['aside', 'main > .card', '.rest > .card', '#themePop']) { const a = await alpha(q); assert.ok(a > 0.6 && a < 1, `${q}: ${a}`); }
    assert.equal(await alpha('.player'), 1, 'the video is solid');
    for (const c of ['#3b82f6', '#000000', '#ffffff', '#22c55e']) {
      await page.eval(`(() => { const el = document.querySelector('#lavaColour .hexIn'); el.value = '${c}'; el.dispatchEvent(new Event('input')); })()`);
      assert.equal(await colour('lava'), c);
      assert.match(await colour('lava2'), /^rgb\((\d{1,2}|1\d\d|2[0-4]\d|25[0-5]), (\d{1,2}|1\d\d|2[0-4]\d|25[0-5]), (\d{1,2}|1\d\d|2[0-4]\d|25[0-5])\)$/, c);
    }
    if (await page.eval(`!!lava.gl`)) {
      const picture = () => page.eval(`(lavaPicture(performance.now()), lava.canvas.toDataURL())`), first = await picture();
      await page.waitFor(`(lavaPicture(performance.now()), lava.canvas.toDataURL()) !== ${JSON.stringify(first)}`, 5000, 'the lava to move');
    }
    assert.equal((await s.state()).colors.Alice, undefined, 'not mixed up with your own colour');
    const began = await page.eval('lava.start');
    await page.goto(url);
    assert.deepEqual([await page.eval('document.documentElement.dataset.look'), await colour('lava')], ['lava', '#22c55e'], 'remembered');
    assert.notEqual(await page.eval('lava.start'), began, 'it starts somewhere different each time');
    const hue = () => page.eval(`rgbToHsv(...hexToRgb(document.documentElement.style.getPropertyValue('--lava'))).h`), pressed = () => page.eval(`$('lavaChange').getAttribute('aria-pressed')`);
    const start1 = await hue();
    assert.equal(await pressed(), 'false', 'the colour stays put unless asked');
    await page.eval(`$('lavaChange').click()`);
    assert.equal(await pressed(), 'true');
    assert.ok(Math.abs(await hue() - start1) < 3, 'it starts from the colour picked');
    await page.waitFor(`document.documentElement.style.getPropertyValue('--lava') !== '#22c55e'`, 5000, 'the colour to change by itself');
    await page.eval(`localStorage.setItem('lavaSince', Date.now() - 90000), location.reload(), 0`);
    await page.waitFor(`document.readyState === 'complete' && typeof lavaSince !== 'undefined' && typeof showLavaColour !== 'undefined' && Date.now() - lavaSince > 85000`, 8000, 'the page again');
    const turned = await hue();
    assert.ok(Math.abs(turned - start1 - 90) < 12, `a quarter of the way round after 90 seconds, also after a refresh (${start1} to ${turned})`);
    await page.eval(`$('lavaChange').click()`);
    const kept = await colour('lava');
    await new Promise(r => setTimeout(r, 1500));
    assert.deepEqual([await pressed(), await colour('lava'), await page.eval(`localStorage.getItem('lava')`)], ['false', kept, kept], 'turned off, it keeps the colour it was on');
    await page.eval(`pickLava('#808080', true), 0`);
    assert.ok(await page.eval(`rgbToHsv(...hexToRgb(lavaNow())).s >= 0.55`), 'from grey, there is a colour to see');
    await page.eval(`pickLava('#22c55e', false), 0`);
    await page.eval(`localStorage.setItem('lava', 'red;x'), 0`);
    await page.goto(url);
    assert.equal(await colour('lava'), '#ff4d2e', 'anything odd saved there: back to the usual colour');
    await page.waitFor(`!!document.getElementById('lava')`, 5000, 'the lava');
    await page.click('#theme');
    await page.click('[data-look="modern"]');
    assert.deepEqual([await pickable(), await page.visible('#lava')], [false, false]);
    noErrors(page);
  });

  test('the theme button sits on its own, right of your name and Log out; the theme is remembered, and logging out goes back to the join screen', async () => {
    const s = await start();
    const page = await open(s, 'Alice');
    assert.deepEqual(await page.eval(`(() => { const me = document.querySelector('.me').getBoundingClientRect(), t = document.getElementById('theme').getBoundingClientRect();
      return [!!document.querySelector('.me #theme'), Math.round(t.left - me.right), t.height === me.height && t.top === me.top]; })()`), [false, 6, true], 'outside the pill, just right of it, the same height');
    const was = await page.eval(`document.documentElement.dataset.theme || ''`);
    const picks = () => page.eval(`[...document.querySelectorAll('.pick[aria-pressed="true"]')].map(b => b.textContent.trim())`);
    await page.click('#theme');
    assert.deepEqual([await page.eval(`document.getElementById('themePop').hidden`), (await picks())[1]], [false, 'Modern'], 'the theme menu, with Modern to start with');
    await page.click(`[data-mode="${await page.eval('isDark()') ? 'light' : 'dark'}"]`);
    const now = await page.eval(`document.documentElement.dataset.theme`);
    assert.notEqual(now, was);
    await page.goto(`http://127.0.0.1:${s.port}/`);
    assert.equal(await page.eval(`document.documentElement.dataset.theme`), now, 'still the same after reloading');
    const LIGHT = 'rgb(255, 255, 255)', DARK = 'rgb(13, 13, 15)';
    const shows = async (system, chosen) => {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: system }] });
      return page.eval(`(() => { const r = document.documentElement; ${chosen ? `r.dataset.theme = '${chosen}'` : 'delete r.dataset.theme'};
        const d = document.body.appendChild(document.createElement('div')); d.style.background = 'var(--bg)'; const c = getComputedStyle(d).backgroundColor; d.remove(); return c; })()`);
    };
    assert.deepEqual([await shows('light', ''), await shows('dark', ''), await shows('light', 'dark'), await shows('dark', 'light')], [LIGHT, DARK, DARK, LIGHT],
      'the system\'s light or dark, unless the theme menu picked one');
    const cinema = async when => assert.deepEqual([await shows('light', 'light'), await shows('dark', 'dark')], ['rgb(242, 167, 181)', 'rgb(11, 48, 54)'], when);
    await page.click('#theme');
    await page.click('[data-look="cinema"]');
    await page.waitFor(`getComputedStyle(document.querySelector('.brand h1')).fontFamily.includes('Limelight')`, 5000, 'the Cinema theme');
    await cinema('Cinema, light and dark');
    assert.equal((await picks())[1], 'Cinema');
    await page.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    assert.equal(await page.eval(`document.getElementById('themePop').hidden`), true, 'Escape closes the menu');
    await page.goto(`http://127.0.0.1:${s.port}/`);
    await cinema('remembered after reloading');
    await page.click('#theme');
    await page.click('[data-look="legacy"]');
    assert.deepEqual([await shows('light', 'light'), await shows('dark', 'dark')], ['rgb(243, 243, 247)', 'rgb(12, 12, 17)'], 'Legacy, light and dark');
    await page.click('[data-look="modern"]');
    await page.waitFor(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() === '#0d0d0f'`, 5000, 'back to Modern');
    await page.click('.brand');
    assert.equal(await page.eval(`document.getElementById('themePop').hidden`), true, 'so does clicking elsewhere');
    await page.send('Emulation.setEmulatedMedia', { features: [] });
    await page.eval(`document.documentElement.dataset.theme = ${JSON.stringify(now)}`);
    const url = `http://127.0.0.1:${s.port}/`, auth = (await page.send('Network.getCookies', { urls: [url] })).cookies.find(c => c.name === 'auth').value;
    await page.click('#logoutBtn');
    await page.waitFor(`!document.getElementById('join').hidden`, 5000, 'the join screen');
    assert.equal((await s.get('/state', { cookie: `auth=${auth}` })).status, 401, 'logged out for real: the login it had no longer works');
    noErrors(page);
  });
});
