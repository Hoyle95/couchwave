// ---------- The Back button closes a pop-up instead of leaving the page ----------
let popUp = null, goingBack = 0;
function backCloses(close) {
  const mine = popUp = { close };
  if (!goingBack) history.pushState({ popUp: true }, '');
  return () => { if (popUp === mine) { popUp = null; if (!goingBack) { goingBack++; history.back(); } } };
}
addEventListener('popstate', () => {
  if (goingBack) { goingBack--; if (popUp) history.pushState({ popUp: true }, ''); return; }
  const open = popUp;
  popUp = null;
  open?.close();
});

// ---------- Adding songs ----------
function askPlaylist(hasVideo) {
  $('plOne').textContent = hasVideo ? 'Just this song' : 'Just the first song';
  $('plText').textContent = hasVideo
    ? 'This song is part of a playlist. Add every song in the playlist to the queue?'
    : 'This is a playlist link. Add every song in it to the queue?';
  $('plModal').hidden = false;
  $('plAll').focus();
  return new Promise(resolve => {
    const close = answer => {
      $('plModal').hidden = true;
      closed();
      document.removeEventListener('keydown', onKey);
      resolve(answer);
    };
    const closed = backCloses(() => close(null));
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    $('plAll').onclick = () => close('all');
    $('plOne').onclick = () => close('one');
    $('plCancel').onclick = () => close(null);
    $('plModal').onclick = e => { if (e.target === $('plModal')) close(null); };
  });
}

// ---------- What can go in the search box ----------
function showAddHelp() {
  const modal = $('helpModal');
  $('helpFile').hidden = !uploadMB;
  $('helpSize').textContent = uploadMB >= 1024 ? `${Math.round(uploadMB / 102.4) / 10} GB` : `${uploadMB} MB`;
  modal.hidden = false;
  modal.querySelector('.help-card').scrollTop = 0;
  modal.querySelector('.help-card').focus();
  const close = () => {
    modal.hidden = true;
    closed();
    document.removeEventListener('keydown', onKey);
    $('helpBtn').focus();
  };
  const closed = backCloses(close);
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $('helpDone').onclick = close;
  modal.onclick = e => { if (e.target === modal) close(); };
}

// ---------- Choosing from what a search found, or searching again ----------
const isLink = text => /^(https?:\/\/|([\w-]+\.)+[a-z]{2,}\/\S)/i.test(text);
const isFile = url => /^upload:/.test(url || '');
function chooseSong(first) {
  const modal = $('findModal'), list = $('findList'), addBtn = $('findAdd'), input = $('findText');
  const card = modal.querySelector('.find-card'), picked = [];
  let stop = null, site = 'main', searched = first;
  const showSite = () => { for (const b of $('findSites').children) b.setAttribute('aria-pressed', String(b.dataset.site === site)); };
  showSite();
  const showPicked = () => {
    addBtn.disabled = !picked.length;
    addBtn.innerHTML = `${icon('plus')} Add ${picked.length > 1 ? `${picked.length} songs ` : ''}to queue`;
  };
  modal.hidden = false;
  card.tabIndex = -1;
  return new Promise(resolve => {
    const rows = () => [...list.querySelectorAll('.find:not(:disabled)')];
    const close = answer => {
      if (modal.hidden) return;
      modal.hidden = true;
      closed();
      stop.abort();
      document.removeEventListener('keydown', onKey);
      $('url').focus();
      resolve(answer);
    };
    const closed = backCloses(() => close(null));
    const pick = (b, on = !picked.includes(b)) => {
      if (picked.includes(b) !== on) on ? picked.push(b) : picked.splice(picked.indexOf(b), 1);
      b.setAttribute('aria-pressed', String(on));
      showPicked();
    };
    const addPicked = () => { if (picked.length) close(picked.map(b => b.dataset.url)); };
    const onKey = e => {
      if (e.key === 'Escape') return close(null);
      const all = rows(), at = all.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && document.activeElement === input && all.length) { e.preventDefault(); return all[0].focus(); }
      if (at < 0 || !/^Arrow(Up|Down)$/.test(e.key)) return;
      e.preventDefault();
      all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    };
    document.addEventListener('keydown', onKey);
    $('findCancel').onclick = $('findClose').onclick = () => close(null);
    addBtn.onclick = addPicked;
    modal.onclick = e => { if (e.target === modal) close(null); };
    list.onclick = e => {
      const b = e.target.closest('.find');
      if (b && !b.disabled && e.detail < 2) pick(b);
    };
    list.ondblclick = e => { const b = e.target.closest('.find'); if (b && !b.disabled) { pick(b, true); addPicked(); } };
    $('findSites').onclick = e => {
      const b = e.target.closest('[data-site]');
      if (!b || b.dataset.site === site) return;
      site = b.dataset.site;
      showSite();
      const typed = input.value.trim();
      search(typed && !isLink(typed) ? typed : searched);
    };
    const search = async query => {
      searched = query;
      stop?.abort();
      const { signal } = stop = new AbortController();
      picked.length = 0;
      showPicked();
      input.value = $('url').value = query;
      card.classList.add('finding');
      list.innerHTML = `<div class="find-wait">Searching ${esc($('findSites').querySelector(`[data-site="${site}"]`).textContent)} for "${esc(query)}"…</div>`;
      card.focus();
      const r = await fetch('/search', { method: 'POST', body: JSON.stringify({ q: query, site }), signal }).catch(() => null);
      const found = r && r.ok ? await r.json().catch(() => null) : null, why = found ? '' : await failText(r);
      if (signal.aborted) return;
      const typing = document.activeElement === input;
      card.classList.remove('finding');
      $('findTitle').textContent = found ? 'Pick songs' : 'Nothing to pick';
      if (!found) {
        list.innerHTML = `<div class="empty">${esc(why)}</div>`;
        if (!typing && !matchMedia('(pointer: coarse)').matches) input.select();
        return;
      }
      list.innerHTML = found.songs.map(s => `
        <button type="button" class="find" aria-pressed="false" data-url="${esc(s.url)}"${s.here ? ' disabled' : ''}>
          <span class="qthumb">${icon('music')}${ytThumb(s.url) ? `<img class="thumb" src="${esc(ytThumbSmall(s.url))}" alt="" referrerpolicy="no-referrer">` : ''}${s.duration > 0 ? `<span class="qlen">${fmt(s.duration)}</span>` : ''}</span>
          <span class="findText">${esc(s.title)}<small>${esc([s.channel, s.here].filter(Boolean).join(' · '))}</small></span>
          ${icon('check')}
        </button>`).join('');
      if (!typing) (rows()[0] || $('findCancel')).focus();
    };
    $('findForm').onsubmit = e => {
      e.preventDefault();
      const query = input.value.trim();
      if (!query) return;
      if (!isLink(query)) return search(query);
      close(null);
      $('url').value = query;
      $('addForm').requestSubmit();
    };
    search(first);
  });
}

let adding = false;
async function add(e) {
  e.preventDefault();
  const input = $('url'), typed = input.value.trim();
  if (adding || !typed || !$('findModal').hidden) return;
  let playlist = false, link = typed;
  if (!isLink(typed)) {
    const links = await chooseSong(typed);
    return addPicked(input.value.trim(), links);
  }
  if (/^https?:\/\//i.test(link) && /[?&]list=/.test(link) && !/[?&]list=(?:WL|LL|LM)(?:[&#]|$)/.test(link)) {
    const choice = await askPlaylist(/[?&]v=|youtu\.be\/[\w-]{11}/.test(link));
    if (!choice) return;
    playlist = choice === 'all';
  }
  adding = true;
  try {
    const r = await fetch('/add', { method: 'POST', body: JSON.stringify({ url: link, playlist }) }).catch(() => null);
    if (!r || !r.ok) {
      const why = await failText(r);
      if (/^(That link looks cut off|Couchwave can't play that (?:kind of )?link)/.test(why) && input.value.trim() === typed) { input.value = ''; input.focus(); }
      return notice(why);
    }
    if (input.value.trim() === typed) input.value = '';
    poll();
  } finally { adding = false; }
}

async function addPicked(typed, links) {
  if (!links || adding) return;
  adding = true;
  try {
    let added = 0;
    for (const url of links) {
      const r = await fetch('/add', { method: 'POST', body: JSON.stringify({ url }) }).catch(() => null);
      if (r && r.ok) added++; else notice(await failText(r));
    }
    if (added && $('url').value.trim() === typed) $('url').value = '';
    poll();
  } finally { adding = false; }
}

// ---------- Adding a file, a part at a time ----------
let uploadMB = 0, upload = null;
addEventListener('pagehide', () => { if (upload?.id) navigator.sendBeacon('/upload/cancel', JSON.stringify({ id: upload.id })); });
function pickFile() {
  if (upload) return notice('One file at a time: wait for this one, or cancel it');
  $('file').value = '';
  $('file').click();
}
function cancelUpload() { if (upload) { upload.stopped = true; upload.abort.abort(); } }
$('file').onchange = () => { const f = $('file').files[0]; if (f) sendFile(f); };
async function sendFile(file) {
  if (upload) return;
  if (file.size > uploadMB * 1024 * 1024) return notice(`That file is too big: the most is ${uploadMB} MB`);
  const mine = upload = { stopped: false, abort: new AbortController() }, { signal } = mine.abort;
  const show = (sent, note = '') => { $('uploadText').textContent = `Adding "${file.name}": ${Math.floor(sent / file.size * 100)}%${note}`; };
  show(0);
  $('uploading').hidden = false;
  let id = null;
  try {
    const r = await fetch('/upload', { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size }), signal }).catch(() => null);
    const start = r && r.ok ? await r.json().catch(() => null) : null;
    if (!start) { if (!mine.stopped) notice(await failText(r)); return; }
    id = mine.id = start.id;
    let size = 512 * 1024;
    for (let at = 0; at < file.size;) {
      let p = null, bytes, began;
      for (let tries = 1, wait = 1000; ; tries++, wait = Math.min(wait * 2, 15000)) {
        bytes = file.slice(at, at + size);
        began = Date.now();
        p = await fetch(`/upload/part?id=${id}&at=${at}`, { method: 'POST', body: bytes, signal }).catch(() => null);
        if (mine.stopped || tries >= 15 || (p && p.status < 500 && p.status !== 408)) break;
        show(at, ', waiting for the connection');
        await new Promise(r => { setTimeout(r, wait); signal.addEventListener('abort', r, { once: true }); });
        if (mine.stopped) return;
        if (!p || p.status === 408) size = 128 * 1024;
      }
      if (!p || !p.ok) { if (!mine.stopped) notice(await failText(p)); return; }
      at += bytes.size;
      show(at);
      const took = Date.now() - began;
      size = took < 2000 ? Math.min(size * 2, start.part) : took > 6000 ? Math.max(size / 2, 128 * 1024) : size;
    }
    id = null;
    poll();
  } finally {
    if (id) post('/upload/cancel', { id });
    upload = null;
    $('uploading').hidden = true;
  }
}

// ---------- Queue, Activity and History ----------
let nowUrl = '';
function copyBox(url) {
  const modal = $('copyModal'), input = $('copyText'), back = document.activeElement;
  input.value = url;
  modal.hidden = false;
  input.focus();
  input.select();
  const close = () => {
    if (modal.hidden) return;
    modal.hidden = true;
    closed();
    document.removeEventListener('keydown', onKey);
    if (back && back.focus) back.focus();
  };
  const closed = backCloses(close);
  const onKey = e => { if (e.key === 'Escape' || (e.key === 'Enter' && e.target === input)) close(); };
  document.addEventListener('keydown', onKey);
  input.onclick = () => input.select();
  input.oncopy = () => setTimeout(close, 300);
  $('copyDone').onclick = close;
  modal.onclick = e => { if (e.target === modal) close(); };
}
async function copyLink(url, b) {
  if (!url) return;
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {}
  if (!ok) {
    const ta = document.createElement('textarea');
    ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  if (!ok) return copyBox(url);
  b.classList.add('done'); b.innerHTML = icon('check'); b.title = 'Copied!';
  clearTimeout(b._t);
  b._t = setTimeout(() => { b.classList.remove('done'); b.innerHTML = icon('copy'); b.title = 'Copy the video link'; }, 1500);
}
const undoSeen = {};
$('log').onclick = e => {
  const b = e.target.closest('.undo');
  if (b && Date.now() - (undoSeen[b.dataset.undo] || 0) < 1500) return;
  if (b) { b.disabled = true; b.textContent = '…'; post('/undo', { id: +b.dataset.undo }).then(async r => { if (!r || !r.ok) { b.disabled = false; b.textContent = 'Undo'; notice(await failText(r)); } return poll(); }); }
};
$('history').onclick = e => {
  const copy = e.target.closest('.copy'), again = e.target.closest('.requeue'), like = e.target.closest('.like');
  if (copy) copyLink(copy.dataset.url, copy);
  if (again) requeue(again);
  if (like && !like.disabled) {
    like.disabled = true;
    post('/like', { url: like.dataset.url, t: +like.dataset.t, like: !like.classList.contains('on') }).then(poll).finally(() => { like.disabled = false; });
  }
};
$('history').addEventListener('wheel', e => {
  const el = e.currentTarget;
  if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? el.clientWidth : 1);
  const room = dy > 0 ? el.scrollWidth - el.clientWidth - el.scrollLeft : el.scrollLeft;
  if (room < 1) return;
  e.preventDefault();
  el.scrollLeft += dy;
}, { passive: false });
async function requeue(b) {
  if (b.classList.contains('done')) return;
  const reset = () => { b.classList.remove('done'); b.innerHTML = icon('plus'); b.title = 'Add it to the queue again'; };
  b.classList.add('done'); b.innerHTML = icon('check'); b.title = 'Added to the queue';
  const r = await post('/add', { url: b.dataset.url });
  if (!r || !r.ok) { reset(); return notice(await failText(r)); }
  poll();
  setTimeout(reset, 1500);
}
function delButton(q, s) {
  const voters = q.removeVoters || [], people = s.users.length, mine = q.by === myName, voted = voters.includes(myName);
  const who = voters.length ? `\nVoted to remove it: ${voters.join(', ')}` : '';
  const title = mine ? 'Remove from the queue' + who
    : voted ? 'You voted to remove this. Click to take your vote back' + who
    : (people > 1 ? `Vote to remove this song (removed at ${s.skip.need} out of ${people})` : 'Remove this song') + who;
  const count = voters.length ? `<span class="delCount">${voters.length}/${people}</span>` : '';
  return `<button class="ghost del${voted ? ' voted' : ''}${count ? ' counted' : ''}" data-mine="${mine ? 1 : ''}" data-voted="${voted ? 1 : ''}" aria-pressed="${voted}" title="${esc(title)}" aria-label="${esc(title)}">${icon('trash')}${count}</button>`;
}
const redrawQueue = r => { if (!r || !r.ok) drawnLists.delete($('queue')); return poll(); };
$('queue').onclick = e => {
  const copy = e.target.closest('.copy');
  if (copy) return copyLink(copy.dataset.url, copy);
  const again = e.target.closest('.retry');
  if (again) { again.disabled = true; return post('/retry', { id: +again.closest('li').dataset.id }).then(redrawQueue); }
  const del = e.target.closest('.del');
  if (!del) return;
  if (!del.dataset.mine) {
    const vote = !del.dataset.voted;
    del.dataset.voted = vote ? '1' : ''; del.classList.toggle('voted', vote);
    return post('/remove', { id: +del.closest('li').dataset.id, vote }).then(redrawQueue);
  }
  if (!del.classList.contains('armed')) {
    del.classList.add('armed'); del._armedAt = Date.now(); del.title = 'Click again to remove';
    clearTimeout(del._t);
    del._t = setTimeout(() => { del.classList.remove('armed'); del.title = 'Remove from the queue'; }, 3000);
    return;
  }
  if (Date.now() - del._armedAt < 350) return;
  const li = del.closest('li');
  li.style.opacity = '.4';
  post('/remove', { id: +li.dataset.id }).then(r => { if (!r || !r.ok) li.style.opacity = ''; poll(); });
};

let songEnd = { id: null, at: 0 };
function queueTimes(s) {
  const left = s.current ? Math.max(0, (s.current.duration || 0) - s.elapsed) : 0, starts = [];
  let now = Date.now() + left * 1000;
  if (s.current && !s.paused && songEnd.id === s.current.id && Math.abs(now - songEnd.at) < 2000) now = songEnd.at;
  songEnd = { id: s.current && !s.paused ? s.current.id : null, at: now };
  let at = 0, sure = !s.paused, total = 0, unknown = false;
  for (const q of s.queue) {
    if (q.status === 'failed') { starts.push(null); continue; }
    starts.push(sure ? now + at * 1000 : null);
    if (q.duration > 0) { total += q.duration; at += q.duration; } else { unknown = true; sure = false; }
  }
  return { starts, total, unknown, ends: sure && total ? now + at * 1000 : null };
}

function whenPlayed(t) {
  const d = new Date(t), today = new Date();
  const days = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 86400000);
  return days === 0 ? hhmm(t) : days === 1 ? 'Yesterday ' + hhmm(t)
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + hhmm(t);
}
const ytThumbSmall = url => ytThumb(url).replace('/hqdefault.', '/mqdefault.');
function likeButton(h) {
  const mine = h.liked === true;
  const tip = mine ? 'You liked it, so the DJ finds more like it. Click to take it back' : 'Like it, and the DJ finds more like it';
  return `<button class="ghost like${mine ? ' on' : ''}" data-url="${esc(h.url)}" data-t="${h.t}" aria-pressed="${mine}" title="${esc(tip)}" aria-label="${esc(tip)}">${icon('thumb')}</button>`;
}
function drawHistory() {
  $('historyCount').textContent = historyList.length;
  const html = historyList.map(h => `
    <li>
      <a ${isFile(h.url) ? 'title="A file someone added"' : `href="${esc(h.url)}" target="_blank" rel="noopener" title="Open the video"`}>${icon('music')}<img class="hthumb thumb" src="${esc(ytThumbSmall(h.url))}" alt="" loading="lazy" referrerpolicy="no-referrer">${h.duration > 0 ? `<span class="hlen" title="How long it is">${fmt(h.duration)}</span>` : ''}</a>
      <span class="htitle" title="${esc(h.title)}${h.channel ? ` by ${esc(h.channel)}` : ''}">${esc(h.title)}${byChannel(h)}</span>
      <span class="hmeta">${avatar(h.by)} ${nameTag(h.by)}<span class="hbtns">${h.by === DJ_NAME ? likeButton(h) : ''}${isFile(h.url) ? '' : `<button class="ghost copy" data-url="${esc(h.url)}" title="Copy the video link" aria-label="Copy the video link">${icon('copy')}</button><button class="ghost requeue" data-url="${esc(h.url)}" title="Add it to the queue again" aria-label="Add it to the queue again">${icon('plus')}</button>`}</span></span>
      <span class="hmeta">${cameFrom(h.url)}</span>
      <span class="hmeta htime"><span class="hwhen" title="When it played">${icon('clock')}${whenPlayed(h.t)}</span></span>
    </li>`).join('') || '<li class="empty">Nothing played yet</li>';
  if (html !== lastHistory) { $('history').innerHTML = html; lastHistory = html; }
}

function drawLog() {
  const lines = logList.map(e =>
    `<li><span class="time">${hhmm(e.t)}</span><span>${e.by ? `${nameTag(e.by, 'b')} ` : ''}${esc(e.text)}</span>${e.undo && e.by === myName ? (undoSeen[e.undo] = undoSeen[e.undo] || Date.now(), `<button class="ghost undo" data-undo="${+e.undo}" title="Put it back in the queue">Undo</button>`) : ''}</li>`);
  drawList($('log'), lines.length ? lines : ['<li class="empty">Nothing yet</li>']);
  stickLog();
}
function drawProgress(far = {}) {
  for (const badge of $('queue').querySelectorAll('[data-far]')) {
    const now = far[badge.closest('li').dataset.id], text = `${now?.converting ? 'Converting' : 'Downloading'}${now ? ` ${now.p}%` : ''}`;
    if (badge.textContent !== text) badge.textContent = text;
    badge.title = now?.converting ? 'Making it playable in every browser' : 'Downloading to the computer running Couchwave';
  }
}
const QUEUE_BADGE = { ready: 'Ready', downloading: 'Downloading', waiting: 'Waiting', failed: 'Failed' };
