// ---------- Changes sent straight to open pages ----------
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { testServers, song, yt, waitFor, sleep, AT_ONCE } = require('./helpers');

const servers = testServers({ after });
const NAMES = ['queue', 'log', 'chat', 'history'];
const playing = { current: song(1, 'Playing', 'Zed', { duration: 100000 }) };

async function follow(s, as, { have = {} } = {}) {
  const page = { lists: {}, revs: {}, looks: null, s: null, straight: 0, asked: 0, wrong: 0, biggest: 0 };
  const take = (st, changes = {}) => {
    for (const n of NAMES) {
      const c = changes[n], now = st[`${n}Rev`];
      if (st[n]) page.lists[n] = st[n];
      else if (c) {
        if (page.revs[n] !== c.was) { page.wrong++; return ask(); }
        page.lists[n] = [...page.lists[n].slice(...c.keep), ...c.put, ...page.lists[n].slice(...c.then)];
      }
      page.revs[n] = now;
    }
    if (st.colors) page.looks = { colors: st.colors, faces: st.faces };
    page.s = st;
  };
  const ask = async () => { page.asked++; take(await s.state(as)); };
  take(await s.state(as));
  for (const n of [...NAMES, 'looks']) have[n] ??= page.s[`${n}Rev`];
  const cookie = await s.cookie(as);
  await new Promise((ok, fail) => {
    const req = http.get({ port: s.port, path: `/events?straight=1&${new URLSearchParams(have)}`, headers: { Cookie: cookie } }, res => {
      let held = '';
      page.res = res;
      res.setEncoding('utf8');
      res.on('error', () => {});
      res.on('data', d => {
        const parts = (held + d).split('\n\n');
        held = parts.pop();
        for (const m of parts) {
          page.biggest = Math.max(page.biggest, m.length);
          if (m === 'data: changed') ask();
          else if (m.startsWith('event: state\n')) { page.straight++; const { s: st, changes } = JSON.parse(m.slice(m.indexOf('data: ') + 6)); take(st, changes); }
        }
      });
      ok();
    });
    req.on('error', fail);
    page.close = () => req.destroy();
  });
  return page;
}
const plain = list => list.map(({ retryIn, ...x }) => x);
async function inStep(s, as, page) {
  const now = await s.state(as);
  for (const n of NAMES) assert.deepEqual(plain(page.lists[n]), plain(now[n]), `${as}'s ${n}`);
  assert.deepEqual([page.looks, page.s.users, page.s.skip, page.s.current?.id], [{ colors: now.colors, faces: now.faces }, now.users, now.skip, now.current?.id]);
}

describe('changes sent straight to pages', { concurrency: AT_ONCE }, () => {
  test('a message, a vote and a song reach another page by themselves, small, without it asking for anything', async () => {
    const s = await servers({ initial: { ...playing, chat: Array.from({ length: 200 }, (_, i) => ({ t: i, by: 'Zed', text: `message ${i} ${'x'.repeat(60)}` })) } });
    await s.keepOnline('Alice', 'Bob');
    const bob = await follow(s, 'Bob');
    await s.post('/chat', { text: 'hello' }, { as: 'Alice' });
    await waitFor(() => bob.lists.chat.at(-1).text === 'hello', 2000, 'the message');
    assert.equal(bob.lists.chat.length, 200, 'the oldest made room for it');
    await s.post('/skip', { id: 1, vote: true }, { as: 'Alice' });
    await waitFor(() => bob.s.skip.voters.includes('Alice'), 2000, 'the vote');
    await s.post('/add', { url: yt('okay_000001') }, { as: 'Alice' });
    await waitFor(() => bob.lists.queue[0]?.status === 'ready', 8000, 'the song, all the way to ready');
    await waitFor(() => bob.lists.log.some(l => /added/.test(l.text)), 2000, 'the activity');
    assert.deepEqual([bob.asked, bob.wrong], [0, 0]);
    assert.ok(bob.biggest < 4000, `the biggest was ${bob.biggest} letters`);
    await inStep(s, 'Bob', bob);
    bob.close();
  });

  test('a page that missed something while it was away is told to ask, one with everything isn\'t, and an open page from before this is only ever told to ask', async () => {
    const s = await servers({ initial: playing });
    await s.keepOnline('Alice', 'Bob');
    const missed = await follow(s, 'Bob', { have: { chat: 'old' } });
    await waitFor(() => missed.asked === 1, 2000, 'it to ask');
    const same = await follow(s, 'Bob');
    await sleep(300);
    assert.equal(same.asked, 0);
    const cookie = await s.cookie('Alice');
    let heard = '';
    const before = http.get({ port: s.port, path: '/events', headers: { Cookie: cookie } }, res => res.on('data', d => (heard += d)).on('error', () => {})).on('error', () => {});
    await sleep(200);
    await s.post('/chat', { text: 'news' }, { as: 'Bob' });
    await waitFor(() => /data: changed/.test(heard), 2000, 'the older page to be told');
    assert.doesNotMatch(heard, /event: state/);
    before.destroy(); missed.close(); same.close();
  });

  test('150 random things from three people: every page ends up the same as the server, and none had to start again', async () => {
    const s = await servers({ initial: { ...playing, history: Array.from({ length: 100 }, (_, i) => ({ url: yt(`past_00000${i % 10}`), title: `Past ${i}`, by: 'DJ', t: 1000 - i })) } });
    const people = ['Ann', 'Ben', 'Cat'];
    await s.keepOnline(...people);
    const pages = Object.fromEntries(await Promise.all(people.map(async p => [p, await follow(s, p)])));
    let seed = 11;
    const any = list => { seed = seed * 48271 % 2147483647; return list[seed % list.length]; };
    const ids = ['okay_000001', 'okay_000002', 'okay_000003', 'slow_000001', 'fail_perm01', 'fail_temp01'];
    for (let i = 0; i < 150; i++) {
      const as = any(people), { queue, history, log } = pages[as].lists, mine = queue.filter(q => q.by === as), undo = log.filter(l => l.undo && l.by === as);
      const todo = any(['add', 'add', 'chat', 'chat', 'remove', 'undo', 'like', 'skip', 'later']);
      if (todo === 'add') await s.post('/add', { url: yt(any(ids)) }, { as });
      else if (todo === 'chat') await s.post('/chat', { text: `message ${i}` }, { as });
      else if (todo === 'remove' && queue.length) await s.post('/remove', { id: any(mine.length ? mine : queue).id }, { as });
      else if (todo === 'undo' && undo.length) await s.post('/undo', { id: any(undo).undo }, { as });
      else if (todo === 'like') { const h = any(history.filter(x => x.by === 'DJ')); if (h) await s.post('/like', { url: h.url, t: h.t, like: any([true, false]) }, { as }); }
      else if (todo === 'skip' && pages[as].s.current) await s.post('/skip', { id: pages[as].s.current.id, vote: any([true, false]) }, { as });
      else if (todo === 'later') await s.later(3);
      await sleep(35);
    }
    await s.until(async () => (await s.state('Ann')).queue.every(q => q.status === 'ready' || (q.status === 'failed' && !q.retrying)), 'the downloads to settle');
    await sleep(1500);
    for (const p of people) {
      await inStep(s, p, pages[p]);
      assert.equal(pages[p].wrong, 0, `nothing sent to ${p} failed to fit`);
      assert.ok(pages[p].straight > 50, `${pages[p].straight} came straight to ${p}`);
      pages[p].close();
    }
  });

  test('a page on a connection that stops for a while: it isn\'t sent everything it missed, just the newest once it can take more', async () => {
    const s = await servers({ initial: playing });
    await s.keepOnline('Alice', 'Bob');
    const bob = await follow(s, 'Bob');
    bob.res.pause();
    const text = 'y'.repeat(480);
    for (let i = 0; i < 60; i++) { await s.post('/chat', { text: `${i} ${text}` }, { as: i % 2 ? 'Alice' : 'Zed' }); if (i % 10 === 9) await s.later(12); }
    bob.res.resume();
    await waitFor(() => bob.lists.chat.at(-1)?.text.startsWith('59 '), 5000, 'the last message');
    await sleep(300);
    await inStep(s, 'Bob', bob);
    bob.close();
  });
});
