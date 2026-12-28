// ---------- Settings ----------
const fs = require('fs');
const path = require('path');
const { secs, videoId, watchUrl, songText, DJ_NAME: NAME } = require('./common');

const FACE = '🎧';
const KEEP_QUEUED = 10;
const MIN_SECONDS = 60;
const MIXES_EACH_TIME = 5;
const FROM_ONE_MIX = 3;
const CHECK_EVERY = secs(3), RETRY_AFTER = secs(30), LONGEST_WAIT = secs(600);
const EMPTY_FOR = secs(1800);
const NO_MIX_FOR = secs(3600), MIX_GAP = secs(10), HOUR = secs(3600), MIXES_PER_HOUR = 60;
const SAY_NOTHING = 'Nothing to go on yet: I only work with YouTube videos. Add a song you like from YouTube, and I\'ll keep the music going with more like it.';
const SAY_NO_MUSIC = 'I can only find songs like music on YouTube, and there\'s no Mix for the other videos here. Add a song you like from YouTube, and I\'ll keep the music going from there.';
const SAY_RUN_OUT = 'I\'ve run out of new songs like the ones you\'ve played: add one from YouTube, and I\'ll keep going from there.';

// ---------- Song helpers ----------
const artist = title => String(title).split(/\s[-–—|:]\s/)[0].trim().toLowerCase();
const short = title => String(title).replace(/\s*[[(].*$/, '');
const seedName = title => (/^https?:\/\//.test(title) ? 'a song' : `"${short(title)}"`);
const shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };

// ---------- Start, save and !dj commands ----------
module.exports = function startDj(app) {
  const file = path.join(app.dataDir, 'dj.json');
  const rightLength = seconds => seconds >= MIN_SECONDS && seconds <= app.maxSeconds;
  const SAY_WRONG_LENGTH = `I only find songs like YouTube ones between 1 minute and ${app.maxText} long. Add one you like, and I'll keep the music going from there.`;
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch {}
  let on = saved.on === true;
  const recentArtists = [];
  let turnedOnAt = 0, busy = false, nextTry = 0, wait = RETRY_AFTER, asked = false, lastIdeas = '', lastMixAt = 0;
  const mixesRead = [];
  const noMix = new Map(), addedLately = new Map(), usedUp = new Map(), dealt = new Set();
  let pile = [];
  if (!app.faces[NAME]) app.faces[NAME] = FACE;

  function save() {
    try { app.writeAtomic(file, JSON.stringify({ on })); }
    catch (err) { console.error('DJ: saving failed:', err.message); }
  }

  function command(who, text) {
    const m = /^!dj(?:\s+(\S+))?\s*$/i.exec(text.trim());
    if (!m) return false;
    const want = (m[1] || '').toLowerCase();
    if (want === 'on' || want === 'off') {
      if ((want === 'on') === on) app.say(NAME, `${FACE} I'm already ${want}.`);
      else {
        on = want === 'on';
        if (on) turnedOnAt = Date.now();
        asked = false;
        nextTry = 0;
        save();
        app.log(who, `turned the DJ ${want}`);
        if (on) {
          app.say(NAME, `${FACE} DJ on! I'll keep up to ${KEEP_QUEUED} songs queued, like the YouTube videos you've been asking for, always after yours. I can't go on songs from other sites or files. You can vote mine out of the queue like anyone's. Type !dj off to stop me.`);
          tick();
        } else {
          const n = app.queue().filter(q => q.by === NAME).length;
          app.say(NAME, `${FACE} DJ off: I won't add any more${n ? `. My ${n} song${n === 1 ? '' : 's'} already queued stay${n === 1 ? 's' : ''} (you can vote them out of the queue)` : ''}. Type !dj on to bring me back.`);
        }
      }
    } else {
      app.say(NAME, `${FACE} The DJ is ${on ? 'on' : 'off'}. Type !dj ${on ? 'off' : 'on'} to turn it ${on ? 'off' : 'on'}.`);
    }
    return true;
  }

  // ---------- Picking songs ----------
  function ideas() {
    const now = Date.now(), starts = [], seen = new Set();
    for (const list of [noMix, addedLately, usedUp]) for (const [id, t] of list) if (now - t > NO_MIX_FOR) list.delete(id);
    let noMusic = false, wrongLength = false, spent = false;
    for (const q of app.history()) {
      const id = videoId(q.url);
      const likedBy = q.by === NAME && Array.isArray(q.likedBy) && q.likedBy.length ? q.likedBy : null;
      if (!id || seen.has(id) || (q.by === NAME && !likedBy) || !(q.duration > 0)) continue;
      seen.add(id);
      if (noMix.has(id)) { noMusic = true; continue; }
      if (!rightLength(q.duration)) { wrongLength = true; continue; }
      if (usedUp.has(id)) { spent = true; continue; }
      starts.push({ id, title: q.title, by: q.by, likedBy });
    }
    return { key: [...seen].sort().join(','), starts, noMusic, wrongLength, spent };
  }

  // ---------- Asking for a Mix: at most every 10 seconds, and 60 an hour ----------
  const mixesLeft = () => { while (mixesRead.length && Date.now() - mixesRead[0] > HOUR) mixesRead.shift(); return MIXES_PER_HOUR - mixesRead.length; };
  async function readMix(id) {
    const gap = lastMixAt + MIX_GAP - Date.now();
    if (gap > 0) await new Promise(r => setTimeout(r, gap));
    if (app.sitePaused()) return [];
    mixesRead.push(Date.now());
    try { return await app.mix(id); } finally { lastMixAt = Date.now(); }
  }

  function nextStart(starts, tried) {
    const byId = new Map(starts.map(s => [s.id, s]));
    pile = pile.filter(id => byId.has(id) && !tried.has(id));
    for (const id of byId.keys()) {
      if (!pile.includes(id) && !dealt.has(id) && !tried.has(id)) pile.splice(Math.floor(Math.random() * (pile.length + 1)), 0, id);
    }
    if (!pile.length) {
      dealt.clear();
      pile = shuffle([...byId.keys()].filter(id => !tried.has(id)));
    }
    const id = pile.shift();
    if (!id) return null;
    dealt.add(id);
    tried.add(id);
    return byId.get(id);
  }

  function ask(text) {
    if (asked || app.queue().some(q => q.status !== 'failed')) return;
    app.say(NAME, `${FACE} ${text}`);
    asked = true;
  }

  const emptyRoom = () => Date.now() - Math.max(turnedOnAt, app.lastHere()) > EMPTY_FOR;
  async function tick() {
    if (!on || busy || app.sitePaused() || emptyRoom()) return;
    if (app.queue().filter(q => q.by === NAME).length >= KEEP_QUEUED) return;
    const { key, starts, noMusic, wrongLength, spent } = ideas();
    if (key !== lastIdeas) { lastIdeas = key; nextTry = 0; wait = RETRY_AFTER; asked = false; }
    if (Date.now() < nextTry) return;
    if (mixesLeft() <= 0) return;
    if (!starts.length) return ask(spent ? SAY_RUN_OUT : wrongLength ? SAY_WRONG_LENGTH : noMusic ? SAY_NO_MUSIC : SAY_NOTHING);
    busy = true;
    try {
      let added = 0, answered = false, seed;
      const tried = new Set();
      const stillWanted = () => (on ? KEEP_QUEUED - app.queue().filter(q => q.by === NAME).length : 0);
      while (stillWanted() > 0 && tried.size < MIXES_EACH_TIME && mixesLeft() > 0 && !app.sitePaused() && (seed = nextStart(starts, tried))) {
        const wanted = stillWanted();
        if (wanted <= 0) break;
        const current = app.current();
        const avoid = new Set([...app.history().map(h => videoId(h.url)), ...app.queue().map(q => videoId(q.url)), current && videoId(current.url), ...addedLately.keys()]);
        const mix = await readMix(seed.id);
        if (mix.length) answered = true;
        if (mix.length && mix.every(s => s.id === seed.id)) { noMix.set(seed.id, Date.now()); continue; }
        const songs = mix.filter(s => !avoid.has(s.id) && rightLength(s.duration));
        const fresh = songs.filter(s => artist(s.title) !== artist(seed.title) && !recentArtists.includes(artist(s.title)));
        const choices = [...shuffle(fresh.slice(0, 8)), ...shuffle(songs.filter(s => !fresh.includes(s)).slice(0, 4))];
        const artistsTaken = new Set();
        let fromThisMix = 0;
        for (const pick of choices) {
          if (!on || fromThisMix >= Math.min(FROM_ONE_MIX, wanted)) break;
          if (fresh.length > 1 && artistsTaken.has(artist(pick.title))) continue;
          if (app.queue().some(q => videoId(q.url) === pick.id)) continue;
          artistsTaken.add(artist(pick.title));
          addedLately.set(pick.id, Date.now());
          fromThisMix++;
          app.addSong(watchUrl(pick.id), pick.title, NAME,
            `added ${songText(pick)} (like ${seedName(seed.title)}, ${seed.likedBy ? 'a liked song' : `from ${seed.by}`})`, pick);
          recentArtists.unshift(artist(pick.title));
          recentArtists.length = Math.min(recentArtists.length, 4);
          added++;
        }
        if (!fromThisMix && on && mix.length) usedUp.set(seed.id, Date.now());
      }
      if (added) { asked = false; wait = RETRY_AFTER; }
      else if (app.queue().filter(q => q.by === NAME).length < KEEP_QUEUED) {
        nextTry = Date.now() + wait;
        wait = Math.min(wait * 2, LONGEST_WAIT);
        const left = ideas();
        if (answered) ask(left.starts.length || left.spent ? SAY_RUN_OUT : SAY_NO_MUSIC);
      }
    } catch (err) {
      console.error('DJ:', err.message);
      nextTry = Date.now() + wait;
      wait = Math.min(wait * 2, LONGEST_WAIT);
    } finally {
      busy = false;
    }
  }
  setInterval(tick, CHECK_EVERY);

  return { isOn: () => on, command };
};
