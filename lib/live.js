// ---------- What pages see ----------
const crypto = require('crypto');
const common = require('./common');
const { secs } = common;
const { GIFS, ALLOW_UPLOADS, MAX_UPLOAD_MB } = require('./settings');
const accounts = require('./accounts');
const { pageId } = require('./web');
const room = require('./room');
const presence = require('./presence');
const songs = require('./songs');
const downloads = require('./downloads');
const playback = require('./playback');

const pub = i => i && { id: i.id, url: i.url, title: i.title, channel: i.channel || undefined, by: i.by, duration: i.duration, gain: i.gain ?? 1 };
const revOf = data => crypto.createHash('sha1').update(JSON.stringify(data)).digest('base64url');
const gifSetup = who => GIFS && {
  key: GIFS.key, api: GIFS.api, filter: GIFS.filter,
  customer: crypto.createHmac('sha256', accounts.loginKey()).update(`klipy\n${accounts.nameKey(who)}`).digest('hex').slice(0, 32),
};
const BOOT = crypto.randomBytes(6).toString('base64url');
let count = 0;
function roomNow() {
  const now = Date.now();
  for (const n in room.seen) if (now - room.seen[n] > 3600000) delete room.seen[n];
  const users = presence.online().sort((a, b) => a.localeCompare(b));
  const { current, removeVotes } = room;
  const queue = room.queue.map(({ id, url, title, channel, by, status, error, retryAt, duration }) => ({ id, url, title, channel: channel || undefined, by, status, error, duration: duration > 0 ? duration : undefined, retrying: !!retryAt,
    retryIn: retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : undefined,
    held: downloads.isDiskFull() && status === 'waiting', removeVoters: removeVotes.has(id) ? users.filter(n => removeVotes.get(id).has(n)) : [] }));
  const looks = { colors: room.colors, faces: room.faces };
  return {
    looks,
    revs: { log: String(room.logRev), chat: String(room.chatRev), history: String(room.historyRev), queue: revOf(queue.map(({ retryIn, ...q }, i) => ({ ...q, retryAt: room.queue[i].retryAt }))), looks: revOf(looks) },
    lists: {
      queue: () => queue,
      log: () => room.log.map(({ t, by, text, undo }) => ({ t, by, text, undo: room.trash.has(undo) ? undo : undefined })),
      chat: () => room.chat,
      history: who => room.history.map(({ likedBy, ...h }) => (likedBy && likedBy.includes(who) ? { ...h, liked: true } : h)),
    },
    shown: {
      at: [BOOT, ++count],
      current: pub(current),
      elapsed: current ? playback.elapsed() : 0,
      paused: room.paused,
      pausedBy: room.paused ? room.pausedBy : undefined,
      next: pub(playback.nextUp()),
      reactions: room.reactions.filter(r => now - r.t < secs(6)),
      users,
      skip: { voters: users.filter(n => room.skipVotes.has(n)), need: songs.votesNeeded(users.length) },
      dj: !!(room.dj && room.dj.isOn()),
      progress: downloads.progressNow(),
      version: common.VERSION, page: pageId(), uploadMB: ALLOW_UPLOADS ? MAX_UPLOAD_MB : undefined,
    },
  };
}
const about = (now, who) => ({ ...now.shown, me: who, gifs: gifSetup(who) || undefined,
  logRev: now.revs.log, chatRev: now.revs.chat, historyRev: now.revs.history, queueRev: now.revs.queue, looksRev: now.revs.looks });
function pageState(has, who) {
  const now = roomNow(), s = about(now, who);
  for (const [name, list] of Object.entries(now.lists)) if (has.get(name) !== now.revs[name]) s[name] = list(who);
  if (has.get('looks') !== now.revs.looks) Object.assign(s, now.looks);
  return s;
}

// ---------- Changes, sent straight to every open page: only what's different, or word to ask when that's a lot ----------
const BIGGEST = 16 * 1024;
function difference(was, now) {
  const start = Math.max(0, was.indexOf(now[0])), end = was.lastIndexOf(now.at(-1)) + 1 || was.length;
  const kept = was.slice(start, Math.max(start, end));
  let same = 0, tail = 0;
  while (same < kept.length && same < now.length && kept[same] === now[same]) same++;
  while (tail < kept.length - same && tail < now.length - same && kept.at(-1 - tail) === now.at(-1 - tail)) tail++;
  return { keep: [start, start + same], put: now.slice(same, now.length - tail), then: [start + kept.length - tail, start + kept.length] };
}
const textOf = (now, name, who) => now.lists[name](who).map(x => JSON.stringify(x));
function listen(res, has) {
  if (!has.has('straight')) return;
  const now = roomNow();
  res.sent = { revs: now.revs, lists: Object.fromEntries(Object.keys(now.lists).map(name => [name, textOf(now, name, res.who)])) };
  res.on('drain', () => { if (res.late) { res.late = false; send(res, roomNow()); } });
  if (Object.entries(now.revs).some(([name, rev]) => has.get(name) !== rev)) res.write('data: changed\n\n');
}
function send(res, now) {
  if (!res.sent) return void res.write('data: changed\n\n');
  if (res.writableNeedDrain) { res.late = true; return; }
  const { revs, lists } = res.sent, s = about(now, res.who), changes = [];
  for (const name of Object.keys(now.lists)) {
    if (revs[name] === now.revs[name]) continue;
    const list = textOf(now, name, res.who), { keep, put, then } = difference(lists[name], list);
    changes.push(`${JSON.stringify(name)}:{"was":${JSON.stringify(revs[name])},"keep":[${keep}],"put":[${put}],"then":[${then}]}`);
    lists[name] = list;
  }
  if (revs.looks !== now.revs.looks) Object.assign(s, now.looks);
  res.sent.revs = now.revs;
  const text = `event: state\ndata: {"s":${JSON.stringify(s)},"changes":{${changes}}}\n\n`;
  res.write(text.length > BIGGEST ? 'data: changed\n\n' : text);
}
function push() {
  if (!room.listeners.size) return;
  const now = roomNow();
  for (const res of room.listeners) send(res, now);
}

Object.assign(exports, { pageState, listen, push });
