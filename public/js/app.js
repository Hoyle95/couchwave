// ---------- Couchwave was updated: open tabs load the new page when it won't get in the way ----------
let pageNow = null, updatedAt = 0, songThen = null;
const LATEST = 30 * 60000;
function updatePage(s) {
  if (!s.page) return;
  pageNow ||= s.page;
  if (s.page === pageNow) { updatedAt = 0; return; }
  const song = s.current && !s.paused ? s.current.id : null;
  if (!updatedAt) { updatedAt = Date.now(); songThen = song; }
  const busy = $('chatText').value || $('url').value || document.body.classList.contains('fs')
    || document.querySelector('.pop:not([hidden]), .modal:not([hidden])') || (song !== null && song === songThen);
  if (document.hidden && song !== null) return;
  if (!busy || Date.now() - updatedAt > LATEST) location.reload();
}

// ---------- Updates from the server ----------
let newest = [], lastPoll = 0, polling = null, pollNext = null;
function poll() {
  if (!polling) return (polling = pollOnce().finally(() => { polling = null; }));
  return (pollNext ||= polling.then(() => { pollNext = null; return poll(); }));
}
async function pollOnce() {
  if (!joined) return;
  lastPoll = Date.now();
  const asked = Date.now();
  let s;
  const first = early.state && await early.state;
  early.state = null;
  if (first) {
    s = first.s;
    if (s.current && !s.paused) s.elapsed += (Date.now() - first.t) / 1000;
  } else try {
    const r = await fetch(`/state?${whatIHave()}`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 401) return location.reload();
    if (!r.ok) return;
    s = await r.json();
  } catch { return; }
  if (asked < actionAt) return;
  show(s, first ? Infinity : Date.now() - asked);
}
const whatIHave = () => new URLSearchParams({ log: logRev, chat: chatRev, history: historyRev, queue: queueRev, looks: looksRev });

// ---------- News sent straight here: only what changed. If it doesn't fit what this page has, the page asks for everything it's missing ----------
function news({ s, changes }) {
  if (posting) { missedNews = true; return; }
  const have = { queue: [queueRev, queueList], log: [logRev, logList], chat: [chatRev, chatList], history: [historyRev, historyList] };
  if (older(s)) return;
  for (const name in changes) {
    const { was, keep, put, then } = changes[name], [rev, list] = have[name];
    if (rev === s[`${name}Rev`]) continue;
    if (rev !== was) return void poll();
    s[name] = [...list.slice(...keep), ...put, ...list.slice(...then)];
  }
  for (const name in have) if (!s[name] && have[name][0] !== s[`${name}Rev`]) return void poll();
  if (!s.colors && looksRev !== s.looksRev) return void poll();
  if (roomClock && !s.paused && s.current && roomClock.id === s.current.id && Math.abs(roomClock.at + (performance.now() - roomClock.t) / 1000 - s.elapsed) > 0.5) poll();
  show(s, Infinity);
}
const older = s => !!s.at && s.at[0] === newest[0] && s.at[1] < newest[1];

// ---------- Showing it ----------
function show(s, took) {
  if (older(s)) return;
  newest = s.at || [];
  heardFromRoom(s, took);
  if (s.queue) {
    for (const q of s.queue) if (q.retryIn !== undefined) { q.retryAt = Date.now() + q.retryIn * 1000; delete q.retryIn; }
    queueList = s.queue; queueRev = s.queueRev;
  } else s.queue = queueList;
  if (s.colors) { looks = { colors: s.colors, faces: s.faces }; looksRev = s.looksRev; }

  updatePage(s);

  if (s.me && s.me !== myName) {
    myName = s.me;
    $('me').textContent = myName;
    paintMe();
    drawnLists.delete($('queue'));
    if (logList.length) drawLog();
  }

  showReactions(s.reactions);

  const mine = own(colors, myName), myFace = own(faces, myName);
  colors = { ...looks.colors };
  faces = { ...looks.faces };
  if (!$('colorPop').hidden) { if (mine != null) colors[myName] = mine; if (myFace) faces[myName] = myFace; }
  paintMe();
  document.querySelector('.me').classList.remove('loading');
  const colorsKey = JSON.stringify([colors, faces]), recolor = colorsKey !== lastColorsKey;
  lastColorsKey = colorsKey;

  $('idle').hidden = !!s.current;
  $('nowTitle').textContent = s.current ? s.current.title : 'Nothing playing';
  $('nowTitle').className = s.current ? '' : 'muted';
  $('nowChannel').textContent = s.current && s.current.channel ? `by ${s.current.channel}` : '';
  $('nowChannel').hidden = !(s.current && s.current.channel);
  $('nowBy').innerHTML = s.current ? `added by ${avatar(s.current.by)} ${esc(s.current.by)}` : '';
  nowUrl = s.current ? s.current.url : '';
  $('copyBtn').hidden = !nowUrl || isFile(nowUrl);

  $('queueCount').textContent = s.queue.length;
  $('url').classList.toggle('invite', !s.current && !s.queue.length);
  const times = queueTimes(s);
  $('queueTotal').hidden = !times.total;
  $('queueTotal').innerHTML = !times.total ? ''
    : `<span id="queueLength" title="How long the queue is${times.unknown ? ' (some songs\' lengths aren\'t known yet)' : ''}">${icon('hourglass')}${fmt(times.total)}${times.unknown ? '+' : ''}</span>`
    + (times.ends ? `<span id="queueEnds" title="When the queue should end, if nothing is skipped">${icon('clock')}~${hhmm(times.ends)}</span>` : '');
  const retriesLater = q => q.retryAt - Date.now() >= 60000;
  const queueKey = JSON.stringify([queueRev, colorsKey, myName, s.users.length, s.skip.need, times.starts.map(t => t && Math.floor(t / 60000)), s.queue.filter(retriesLater).length]);
  const queueRow = (q, i) => `
    <li data-id="${q.id}">
      <span class="num">${i + 1}</span>
      <button class="ghost copy${isFile(q.url) ? ' noLink' : ''}" data-url="${esc(q.url)}" title="Copy the video link" aria-label="Copy the video link">${icon('copy')}</button>
      <span class="qsong">
        <span class="qthumb">${icon('music')}${ytThumb(q.url) ? `<img class="thumb" src="${esc(ytThumbSmall(q.url))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}${q.duration > 0 ? `<span class="qlen" title="How long it is">${fmt(q.duration)}</span>` : ''}</span>
        <span class="qtitle">${esc(q.title)}${byChannel(q)}<span class="qinfo">${cameFrom(q.url)}${q.status === 'failed' && q.error ? `<small class="qerr">${esc(q.error)}</small>`
          : times.starts[i] ? `<small class="qeta" title="When it should start, if nothing is skipped">${icon('clock')}~${hhmm(times.starts[i])}</small>` : ''}</span></span>
      </span>
      <span class="by">${avatar(q.by)} ${esc(q.by)}</span>
      ${q.held ? '<span class="badge failed" title="Downloads are paused: the computer running Couchwave is nearly out of disk space">Disk full</span>'
        : q.status === 'failed' && q.retrying && retriesLater(q) ? `<span class="badge waiting" title="The video site asked Couchwave to slow down, so it tries again at ${hhmm(q.retryAt)}">Retry at ${hhmm(q.retryAt)}</span>`
        : q.status === 'failed' && q.retrying ? '<span class="badge downloading" title="Trying again in a moment">Retrying</span>'
        : `<span class="badge ${esc(q.status)}"${q.status === 'downloading' ? ' data-far' : ''}>${QUEUE_BADGE[q.status] || esc(q.status)}</span>`}
      ${q.status === 'failed' && !q.retrying ? `<button class="ghost retry" title="Try downloading again" aria-label="Try downloading again">${icon('retry')}</button>` : ''}
      ${delButton(q, s)}
    </li>`;
  if (queueKey !== lastQueueKey || !drawnLists.has($('queue'))) {
    drawList($('queue'), s.queue.length ? s.queue.map(queueRow) : ['<li class="empty">Queue is empty — add something!</li>']);
    lastQueueKey = queueKey;
  }
  drawProgress(s.progress);

  if (s.log) {
    const key = l => `${l.t}|${l.by}|${l.text}`, fresh = logKeys ? s.log.filter(l => !logKeys.has(key(l)) && l.by !== myName) : [];
    if (fresh.some(l => l.text === 'joined')) joinSound();
    else if (fresh.some(l => l.text === 'left')) leaveSound();
    logKeys = new Set(s.log.map(key));
    logList = s.log; logRev = s.logRev;
  }
  if (s.log || recolor) drawLog();

  if (s.history) { historyList = s.history; historyRev = s.historyRev; }
  gifs = s.gifs || null;
  $('gifBtn').hidden = !gifs;
  uploadMB = s.uploadMB || 0;
  $('fileBtn').hidden = !uploadMB;
  if (s.version && $('version').textContent !== `v${s.version}`) $('version').textContent = `v${s.version}`;
  if (s.history || recolor) drawHistory();

  $('userCount').textContent = s.users.length;
  const usersHtml = s.users.map(u => `<li>${avatar(u)} ${nameTag(u)}</li>`).join('')
    + (s.dj ? `<li class="djOn" title="The DJ is on: when the queue runs out, it plays something like the YouTube videos you've been asking for. Type !dj off in the chat to stop it.">${avatar(DJ_NAME)} <span class="nm">DJ</span></li>` : '');
  if (usersHtml !== lastUsers) { $('users').innerHTML = usersHtml; lastUsers = usersHtml; }
  drawSkip(s);

  if (s.chat) {
    if (chatSeen !== null && s.chat.some(m => m.t > chatSeen && m.by !== myName)) {
      ding();
      if (isFs() && chatHidden) $('chatBtn').classList.add('unread');
      if (sidePanel === 'log') $('chatTab').classList.add('unread');
    }
    chatSeen = Math.max(chatSeen || 0, s.chat.length ? s.chat[s.chat.length - 1].t : 0);
    chatList = s.chat; chatRev = s.chatRev;
  }
  if (s.chat || recolor) drawChat();

  serverPaused = s.paused;
  pausedBy = s.pausedBy || '';
  updatePP();

  upNext = s.next;
  if (endedId !== null) {
    if (s.current && s.current.id === endedId) {
      if (silent && s.next && s.next.id !== endedId) startTrack(s.next, 0, true);
      return;
    }
    endedId = null;
  }
  if (!s.current) {
    if (playingId) {
      if (!a.paused && !heldLocally) playSilence(); else clearPlayer();
    }
    waitingFor = null;
    seek.max = 0; seek.value = 0; showTime(0); paint(seek);
    seek.disabled = true;
    return;
  }
  seek.max = s.current.duration;
  const by = s.current.by, mySong = by === myName, alone = s.users.length === 1 && s.users[0] === myName;
  const ownerAway = by !== DJ_NAME && !s.users.includes(by), canSeek = mySong || ownerAway || alone;
  const seekTitle = mySong ? 'Move through your song (for everyone)'
    : ownerAway ? `${by} isn't here, so anyone can move through their song`
    : alone ? 'Move through the song (you\'re the only one here)'
    : by === DJ_NAME ? 'The DJ\'s songs can only be moved when you\'re the only one here'
    : `Only ${by} can move through their song while they're here`;
  if (seek.disabled === canSeek || seek.title !== seekTitle) {
    seek.disabled = !canSeek;
    seek.title = seekTitle;
  }

  const audioFailed = s.current.id === playingId && a.error;
  if (s.current.id !== playingId || (audioFailed && audioRetries < 3)) {
    if (audioFailed) audioRetries++;
    heldLocally = false;
    startTrack(s.current, s.elapsed, !s.paused);
    return;
  }
  if ((s.current.gain ?? 1) !== songGain) { songGain = s.current.gain ?? 1; applyVolume(); }
  if (!audioOnly && v.error && v.error.code === 2 && videoRetries < 3) {
    videoRetries++;
    v.src = '/video/' + playingId;
    v.currentTime = a.currentTime;
    if (!a.paused) playVideo();
  }
  const soundLoading = !a.paused && (a.seeking || a.readyState < 3) && Date.now() - movedAt < 15000;
  if (!seeking && !soundLoading && Math.abs(clock().currentTime - s.elapsed) > (s.paused ? 0.5 : 3)) { movedAt = Date.now(); a.currentTime = v.currentTime = s.elapsed; }
  if (s.paused) { if (!a.paused || !v.paused) pauseBoth(); return; }
  if (heldLocally) return;
  if (a.paused && !a.ended && $('unmute').hidden) tryPlay();
  else if (!audioOnly && v.paused && !v.ended && !waiting) playVideo();
}

// ---------- Live updates: only the two newest tabs keep a connection open, as a browser allows six to one address ----------
const TABS_LIVE = 2, tab = { id: `${Date.now()}-${Math.random()}`, t: 0 }, otherTabs = new Map();
const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('couchwave-tabs') : null;
const mayListen = () => [...otherTabs.values()].filter(t => t > tab.t).length < TABS_LIVE;
function newestTab() {
  tab.t = Date.now();
  tabs?.postMessage({ ...tab, hello: true });
  listen();
}
if (tabs) tabs.onmessage = ({ data }) => {
  if (data.bye) otherTabs.delete(data.id); else otherTabs.set(data.id, data.t);
  if (!joined) return;
  if (data.hello) tabs.postMessage(tab);
  if (mayListen()) listen();
  else if (events) { events.close(); events = null; }
};
document.addEventListener('visibilitychange', () => { if (!joined || document.hidden) return; stillLive(); newestTab(); poll(); });
addEventListener('pagehide', () => tabs?.postMessage({ id: tab.id, bye: true }));
const QUIET = 40000, CHECK_EVERY = 30000;
let events = null, heardAt = 0;
function listen() {
  if (events || !mayListen() || !('EventSource' in window)) return;
  events = new EventSource(`/events?straight=1&${whatIHave()}`);
  const on = (name, then) => events.addEventListener(name, e => { heardAt = Date.now(); let data; try { data = name === 'message' || name === 'open' ? null : JSON.parse(e.data); } catch { return; } then(data); });
  heardAt = Date.now();
  on('open', () => {});
  on('here', () => {});
  on('message', () => poll());
  on('state', news);
  on('react', r => showReactions([r]));
  on('progress', drawProgress);
  events.onerror = () => { if (events?.readyState !== EventSource.CLOSED) return; events = null; setTimeout(() => { if (joined) listen(); }, 5000); };
}
const live = () => events && events.readyState === EventSource.OPEN;
function stillLive() {
  if (!live() || Date.now() - heardAt < QUIET) return;
  events.close();
  events = null;
  listen();
}
function pollIfDue() {
  const songDue = document.hidden && (silent || endedId !== null);
  if (Date.now() - lastPoll > (live() && !songDue ? CHECK_EVERY : 2000)) poll();
}
setInterval(() => { stillLive(); if (!live() || Date.now() - lastPoll > CHECK_EVERY) poll(); }, 2000);

// ---------- Buttons and forms ----------
const ACTIONS = {
  add, showAddHelp, pickFile, cancelUpload, join, logout, sendChat, skip, toggleAudioOnly, toggleChat, toggleChatMute, toggleColorPop, toggleEmoji, toggleGifs, toggleLavaChange,
  toggleFs, toggleMute, togglePause, toggleReactPop, toggleThemePop, volumeBtn, pickLook, pickMode, unmute, showChatTab, showLogTab,
  togglePw: (e, el) => togglePw(el),
  copyNow: (e, el) => copyLink(nowUrl, el),
};
for (const [attr, type] of [['click', 'click'], ['submit', 'submit'], ['dblclick', 'dblclick']]) {
  for (const el of document.querySelectorAll(`[data-${attr}]`)) el.addEventListener(type, e => ACTIONS[el.dataset[attr]](e, el));
}
for (const el of document.querySelectorAll('[data-enter]')) el.addEventListener('keydown', e => { if (e.key === 'Enter') ACTIONS[el.dataset.enter](e, el); });
for (const el of document.querySelectorAll('[data-keep-focus]')) el.addEventListener('mousedown', e => e.preventDefault());

let helloAt = 0;
function sayHello(e) {
  const u = e.target;
  if (Date.now() - helloAt < 600) return;
  helloAt = Date.now();
  u.classList.remove('hello');
  void u.offsetWidth;
  u.classList.add('hello');
}
for (const on of ['focus', 'click']) $('url').addEventListener(on, sayHello);
$('url').addEventListener('animationend', e => e.target.classList.remove('hello'));

// ---------- Starting: logged in already, or the join screen ----------
(async () => {
  const room = await early.room;
  pageNow = room.page || null;
  if (room.joined) return enter();
  if (room.public) { $('roomGroup').style.display = 'none'; $('pw').required = false; }
  showHostTip(room.home);
  $('name').value = getCookie('name');
  $('joinAvWrap').appendChild($('colorPop'));
  $('join').appendChild($('footer'));
  previewMe();
  $('name').oninput = previewMe;
  $('join').hidden = false;
})();
