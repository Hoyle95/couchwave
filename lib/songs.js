// ---------- Adding songs ----------
const crypto = require('crypto');
const { secs, watchUrl, DJ_NAME } = require('./common');
const { VOTE_PERCENT, MAX_LENGTH_TEXT, tooLong } = require('./settings');
const { songKey, SEARCHES } = require('./sites');
const room = require('./room');
const downloads = require('./downloads');
const presence = require('./presence');

const PLAYLIST_MAX = 100, QUEUE_MAX = 500, EACH_MAX = 300, PLAYLISTS_EACH = 5;
const queueFull = () => room.queue.length >= QUEUE_MAX;
const hasTheirShare = who => room.queue.reduce((n, q) => n + (q.by === who), 0) >= EACH_MAX;
const noRoomFor = who => (queueFull() ? `The queue is full (${QUEUE_MAX} songs). Add more once some have played`
  : hasTheirShare(who) ? `You have ${EACH_MAX} songs in the queue, the most one person can. Add more once some have played` : '');
const readingPlenty = who => room.playlistJobs.filter(j => j.who === who).length >= PLAYLISTS_EACH;
const isDjSong = item => !!item && item.by === DJ_NAME;

function fairIndex(who) {
  const { queue, current } = room;
  if (who === DJ_NAME) return queue.length;
  const count = Object.create(null);
  if (current && !isDjSong(current)) count[current.by] = 1;
  const round = queue.reduce((n, q) => n + (q.by === who), count[who] || 0) + 1;
  let at = 0;
  queue.forEach((q, i) => {
    if (isDjSong(q)) return;
    count[q.by] = (count[q.by] || 0) + 1;
    if (count[q.by] <= round) at = i + 1;
  });
  return at;
}
const known = s => ({ ...(s.duration > 0 && { duration: s.duration }), ...(s.channel && { channel: s.channel }) });
function addSong(url, title, who, about = {}) {
  const item = { id: room.nextId++, url, title, by: who, status: 'waiting', ...known(about) };
  room.queue.splice(fairIndex(who), 0, item);
  return item;
}
const alreadyHere = id => !!id && [room.current, ...room.queue].find(q => q && songKey(q.url) === id);
const songName = item => (/^https?:\/\//.test(item.title) ? 'That song' : `"${item.title}"`);
const alreadyText = item => (item === room.current ? 'is playing right now' : 'is already in the queue');

// ---------- Playlists ----------
function addPlaylist(link, who) {
  const job = { id: `playlist-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, link, who };
  room.playlistJobs.push(job);
  room.addLog(who, 'is adding a playlist…', job.id);
  readPlaylist(job);
}
function readPlaylist(job) {
  const { link, who } = job;
  downloads.listSongs(link, PLAYLIST_MAX, all => {
    room.playlistJobs = room.playlistJobs.filter(j => j !== job);
    const entry = room.log.find(e => e.id === job.id);
    const songs = all.filter(s => !s.live && !tooLong(s)), live = all.filter(s => s.live).length, long = all.length - songs.length - live;
    let n = 0, twice = 0, full = 0, theirs = 0;
    for (const s of songs) {
      if (alreadyHere(s.id)) { twice++; continue; }
      if (queueFull()) { full++; continue; }
      if (hasTheirShare(who)) { theirs++; continue; }
      addSong(watchUrl(s.id), s.title, who, s);
      n++;
    }
    const name = all.length && all[0].playlist;
    const out = [long && `${long} longer than ${MAX_LENGTH_TEXT}`, live && `${live} live or not out yet`, twice && `${twice} already in the queue`, full && `${full} more than the queue has room for (${QUEUE_MAX} songs)`, theirs && `${theirs} more than one person can have in the queue (${EACH_MAX} songs)`].filter(Boolean);
    const left = out.length ? `, ${out.join(' and ')} left out` : '';
    if (entry) entry.text = all.length ? `added playlist${name ? ` "${name}"` : ''} (${n} song${n === 1 ? '' : 's'}${left})` : `couldn't read the playlist ${link}`;
    room.logRev++;
    room.dirty = true;
    downloads.pump();
  });
}

// ---------- Searching ----------
const words = text => new Set(String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
function bestMatch(query, songs) {
  const wanted = [...words(query)];
  let best = null, bestScore = -1;
  for (const s of songs) {
    if (s.live || !(s.duration > 0) || tooLong(s)) continue;
    const title = words(s.title), score = wanted.filter(w => title.has(w)).length;
    if (score > bestScore) { best = s; bestScore = score; }
  }
  return best;
}
const RESULTS = 5, REMEMBER_FOR = secs(900), REMEMBER_MAX = 500, remembered = new Map();
const SEARCHES_KEPT = 200, searched = new Map();
const searchKey = (query, site) => `${site}\n${query.toLowerCase().replace(/\s+/g, ' ')}`;
function remember(songs, now = Date.now()) {
  for (const [id, r] of remembered) if (now - r.t > REMEMBER_FOR) remembered.delete(id);
  for (const s of songs) { remembered.delete(s.id); remembered.set(s.id, { t: now, song: s }); }
  for (const id of remembered.keys()) { if (remembered.size <= REMEMBER_MAX) break; remembered.delete(id); }
}
function searchedLately(query, site) {
  const key = searchKey(query, site), last = searched.get(key);
  if (!last) return null;
  if (Date.now() - last.t > REMEMBER_FOR) { searched.delete(key); return null; }
  remember(last.results);
  return last.results;
}
function lookUp(query, cb, job, site = 'main') {
  const from = SEARCHES[site], more = RESULTS * 3;
  job.site = site;
  const take = (songs, pushedBack) => {
    const best = bestMatch(query, songs), playable = songs.filter(s => s !== best && !s.live && s.duration > 0 && !tooLong(s));
    const results = site !== 'main' ? songs.filter(s => !s.live && !tooLong(s) && !from.skip?.(s)).slice(0, RESULTS) : best ? [best, ...playable] : [];
    remember(results);
    if (results.length && !pushedBack) {
      searched.delete(searchKey(query, site));
      searched.set(searchKey(query, site), { t: Date.now(), results });
      if (searched.size > SEARCHES_KEPT) searched.delete(searched.keys().next().value);
    }
    cb(results, songs.some(tooLong), pushedBack);
  };
  if (from.ask) return void downloads.askSite(from, query, more, take, job);
  if (from.reads) return downloads.listSongs(from.target(query, more), more, take, Object.assign(job, { from, enough: RESULTS, good: (duration, url) => !!url && !tooLong({ duration }) && !from.skip?.({ duration }) }));
  downloads.listSongs(`ytsearch${RESULTS}:${query}`, RESULTS, take, job);
}
const lookedUp = id => (id && remembered.get(id)?.song) || null;

// ---------- Removing songs ----------
const votesNeeded = people => Math.max(1, Math.ceil(people * VOTE_PERCENT / 100 - 1e-9));
function removeFromQueue(item, who, text, undoable) {
  const i = room.queue.indexOf(item);
  if (i < 0) return;
  room.queue.splice(i, 1);
  item.removed = true;
  room.removeVotes.delete(item.id);
  if (downloads.running.has(item.id)) downloads.stopDownload(item);
  const entry = room.addLog(who, text);
  if (undoable) { room.trash.set(item.id, { item, index: i, t: Date.now(), by: who }); entry.undo = item.id; }
  room.dirty = true;
  downloads.pump();
}
function dropTooLong(item) {
  const i = room.queue.indexOf(item);
  if (i >= 0) room.queue.splice(i, 1);
  item.removed = true;
  room.removeVotes.delete(item.id);
  const name = /^https?:\/\//.test(item.title) ? item.title : `"${item.title}"`;
  const text = `tried to add ${name}, but it's longer than ${MAX_LENGTH_TEXT}`;
  const entry = room.log.find(e => e.id === item.id);
  if (entry) { entry.text = text; room.logRev++; } else room.addLog(item.by, text);
  room.dirty = true;
}
function checkRemoves() {
  const people = presence.online();
  for (const [id, votes] of room.removeVotes) {
    const item = room.queue.find(q => q.id === id);
    if (!item) { room.removeVotes.delete(id); continue; }
    const voters = people.filter(n => votes.has(n));
    if (!voters.length || voters.length < votesNeeded(people.length)) continue;
    const last = [...votes].filter(n => voters.includes(n)).pop();
    removeFromQueue(item, last, people.length === 1 ? `removed "${item.title}"` : `removed "${item.title}" (${voters.length} of ${people.length} voted)`);
  }
}

Object.assign(exports, {
  PLAYLISTS_EACH, RESULTS, noRoomFor, readingPlenty,
  isDjSong, addSong, alreadyHere, songName, alreadyText, addPlaylist, readPlaylist, lookUp, searchedLately, lookedUp,
  votesNeeded, removeFromQueue, dropTooLong, checkRemoves,
});
