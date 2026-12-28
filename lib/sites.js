// ---------- Where videos can come from (each site has its own file in lib/sites/) ----------
const { videoId } = require('./common');
const { ALL, says } = require('./sites/all');

const { reads: MAIN } = ALL[0];
const LINKS = ALL.flatMap(s => (s.links || []).map(l => ({ ...l, site: s.key })));
const SAME = ALL.flatMap(s => s.same || []);
const HOSTS = ALL.flatMap(s => s.hosts || []);
const NAMES = Object.fromEntries(ALL.map(s => [s.key, says(s)]));
const SEARCHES = Object.fromEntries(ALL.filter(s => s.search).map(s => [s.key, s.search]));

function otherLink(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const plain = `https://${u.host}${u.pathname.replace(/\/+$/, '')}`;
  const one = SAME.reduce((l, [from, to]) => l.replace(from, to), plain);
  try { decodeURIComponent(one); } catch { return null; }
  return LINKS.some(l => l.link.test(one)) ? one : null;
}
const wrongKind = link => {
  const host = /^https?:\/\/([\w.-]+)\//.exec(link)?.[1];
  return !!host && HOSTS.some(h => host === h || host.endsWith(`.${h}`));
};
const isUpload = item => /^upload:/.test(item.url);
const elsewhere = item => isUpload(item) || !!otherLink(item.url);
const siteOf = item => (isUpload(item) ? null : (LINKS.find(l => l.link.test(item.url)) || { site: 'main' }).site);
const readsFor = url => (LINKS.find(l => l.link.test(url)) || { reads: MAIN }).reads;
const nothingThere = item => ALL.find(s => s.key === siteOf(item)).nothing || 'Nothing to play there';
const songKey = url => videoId(url) || url;

// ---------- Links that have to be looked up first, and links that say what the video is called ----------
const isShort = link => ALL.some(s => s.isShort?.(link));
async function fullLink(link) {
  try { return otherLink(await ALL.find(s => s.isShort?.(link)).fullLink(link)) || link; } catch { return link; }
}
const oneFile = url => ALL.map(s => s.title?.(url)).find(Boolean) || '';

Object.assign(exports, { MAIN, otherLink, isUpload, elsewhere, siteOf, NAMES, wrongKind, nothingThere, oneFile, isShort, fullLink, readsFor, songKey, SEARCHES });
