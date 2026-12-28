// ---------- Where videos can come from ----------
const { videoId } = require('./common');

const MAIN = 'youtube.*';
const API = process.env.COUCHWAVE_SEARCH_URL;
const SITES = [
  { link: /^https:\/\/(?:(?:www\.)?dailymotion\.com\/video|dai\.ly)\/\w+$/, reads: 'dailymotion', site: 'dailymotion' },
  { link: /^https:\/\/(?:clips\.twitch\.tv\/[\w-]+|(?:www\.|m\.)?twitch\.tv\/\w+\/clip\/[\w-]+)$/, reads: 'twitch:clips', site: 'twitch' },
  { link: /^https:\/\/(?:www\.|m\.)?twitch\.tv\/videos\/\d+$/, reads: 'twitch:vod', site: 'twitch' },
  { link: /^https:\/\/(?:www\.)?streamable\.com\/\w+$/, reads: 'streamable', site: 'streamable' },
  { link: /^https:\/\/(?:www\.|m\.)?soundcloud\.com\/(?!discover\/|search\/|you\/)[\w-]+\/(?!sets$|tracks$|albums$|likes$|reposts$|popular-tracks$)[\w-]+(?:\/s-\w+)?$/, reads: 'soundcloud', site: 'soundcloud' },
  { link: /^https:\/\/[\w-]+\.bandcamp\.com\/track\/[\w-]+$/, reads: 'bandcamp', site: 'bandcamp' },
  { link: /^https:\/\/(?:www\.)?archive\.org\/details\/[\w.-]+(?:\/[\w.~!$&'()*+,;=:@%/-]+)?$/, reads: 'archive\\.org', site: 'archive' },
];
const NAMES = { main: 'the video site', dailymotion: 'Dailymotion', twitch: 'Twitch', streamable: 'Streamable', soundcloud: 'SoundCloud', bandcamp: 'Bandcamp', archive: 'the Internet Archive' };
const SAME = [
  [/^https:\/\/(?:www\.|m\.)?(soundcloud\.com|streamable\.com|archive\.org)\//, 'https://$1/'],
  [/^https:\/\/archive\.org\/embed\//, 'https://archive.org/details/'],
  [/^https:\/\/(?:dai\.ly|(?:www\.)?dailymotion\.com\/(?:embed\/)?video)\/([a-z\d]+)(?:_[^/]*)?$/i, 'https://www.dailymotion.com/video/$1'],
  [/^https:\/\/(?:www\.|m\.)?twitch\.tv\/(?:\w+\/)?clip\/([\w-]+)$/, 'https://clips.twitch.tv/$1'],
  [/^https:\/\/(?:www\.|m\.)?twitch\.tv\/(?:videos|\w+\/v(?:ideo)?)\/(\d+)$/, 'https://www.twitch.tv/videos/$1'],
  [/^(https:\/\/streamable\.com)\/[eo]\/(\w+)$/, '$1/$2'],
];
function otherLink(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const plain = `https://${u.host}${u.pathname.replace(/\/+$/, '')}`;
  const one = SAME.reduce((l, [from, to]) => l.replace(from, to), plain);
  try { decodeURIComponent(one); } catch { return null; }
  return SITES.some(s => s.link.test(one)) ? one : null;
}
const wrongKind = link => /^https?:\/\/(?:[\w-]+\.)*(?:dailymotion\.com|dai\.ly|twitch\.tv|streamable\.com|soundcloud\.com|bandcamp\.com|archive\.org)\//.test(link);
const isUpload = item => /^upload:/.test(item.url);
const elsewhere = item => isUpload(item) || !!otherLink(item.url);
const siteOf = item => (isUpload(item) ? null : (SITES.find(s => s.link.test(item.url)) || { site: 'main' }).site);
const readsFor = url => (SITES.find(s => s.link.test(url)) || { reads: MAIN }).reads;

// ---------- One file from the Internet Archive: its own copies (like .ia.mp4) lead to the original ----------
function archiveFile(link) {
  let u, name;
  try { u = new URL(link); name = decodeURIComponent(u.pathname); } catch { return null; }
  const at = /^(?:www\.)?archive\.org$/.test(u.host) ? /^\/(?:download|details)\/([\w.-]+)\/(.+?)\/*$/.exec(name) || /^\/download\/([\w.-]+)\/*$/.exec(name)
    : /^[\w-]+\.us\.archive\.org$/.test(u.host) ? /^\/\d+\/items\/([\w.-]+)\/(.+?)\/*$/.exec(name) : null;
  return at && /^https?:$/.test(u.protocol) ? { id: at[1], name: at[2] } : null;
}
async function archiveOriginal({ id, name }) {
  const link = n => `https://archive.org/details/${id}${n ? `/${n.split('/').map(encodeURIComponent).join('/')}` : ''}`;
  if (!name) return link();
  try {
    const r = await fetch(`${API || 'https://archive.org'}/metadata/${id}/files`, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Couchwave' } });
    const file = (await r.json()).result.find(f => f.name === name);
    if (file?.source === 'derivative' && typeof file.original === 'string') return link(file.original);
  } catch {}
  return link(name);
}
const oneFile = url => (/^https:\/\/archive\.org\/details\/[^/]+\/./.test(url) ? decodeURIComponent(url).split('/').pop().replace(/\.\w{2,5}$/, '') : '');

// ---------- SoundCloud's short links, as its app shares them ----------
const isShort = link => SHORT.test(link) || !!archiveFile(link);
const SHORT = /^(?:https?:\/\/)?on\.soundcloud\.com\/(\w+)(?:[?#].*)?$/;
async function fullLink(link) {
  const file = archiveFile(link);
  if (file) return archiveOriginal(file);
  const code = SHORT.exec(link)?.[1];
  if (!code) return link;
  try {
    const r = await fetch(`${API || 'https://on.soundcloud.com'}/${code}`, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Couchwave' } });
    r.body?.cancel();
    return otherLink(r.headers.get('location')) || link;
  } catch { return link; }
}

// ---------- Sites that can be searched (the first is what people get unless they pick another) ----------
const seconds = t => (/^[\d:.]+$/.test(t || '') ? String(t).split(':').reduce((n, p) => n * 60 + (Number(p) || 0), 0) : 0);
const one = v => String((Array.isArray(v) ? v[0] : v) || '');
const SEARCHES = {
  main: {},
  soundcloud: { reads: 'soundcloud:search', target: (q, n) => `scsearch${n}:${q}`, skip: s => Math.abs(s.duration - 30) < 0.1 },
  dailymotion: {
    ask: (q, n) => `${API || 'https://api.dailymotion.com'}/videos?${new URLSearchParams({ search: q, fields: 'id,title,duration,owner.screenname,onair', limit: n })}`,
    read: r => r.list.map(v => ({ url: `https://www.dailymotion.com/video/${v.id}`, title: one(v.title), duration: Number(v.duration) || 0, channel: one(v['owner.screenname']), live: v.onair === true })),
  },
  archive: {
    ask: (q, n) => `${API || 'https://archive.org'}/advancedsearch.php?${new URLSearchParams([['q', `title:(${(q.match(/[\p{L}\p{N}]+/gu) || ['-']).join(' ').toLowerCase()}) AND mediatype:(movies OR audio)`],
      ...['identifier', 'title', 'creator', 'runtime'].map(f => ['fl[]', f]), ['sort[]', 'downloads desc'], ['rows', n], ['output', 'json']])}`,
    read: r => r.response.docs.map(d => ({ url: `https://archive.org/details/${d.identifier}`, title: one(d.title), duration: seconds(one(d.runtime)), channel: one(d.creator) })),
  },
};
const songKey = url => videoId(url) || url;

Object.assign(exports, { MAIN, otherLink, isUpload, elsewhere, siteOf, NAMES, wrongKind, oneFile, isShort, fullLink, readsFor, songKey, SEARCHES });
