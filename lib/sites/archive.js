// ---------- The Internet Archive ----------
const { address, ask, one, seconds } = require('./ask');

// ---------- One of its files: its own copies (like .ia.mp4) lead to the original ----------
function fileIn(link) {
  let u, name;
  try { u = new URL(link); name = decodeURIComponent(u.pathname); } catch { return null; }
  const at = /^(?:www\.)?archive\.org$/.test(u.host) ? /^\/(?:download|details)\/([\w.-]+)\/(.+?)\/*$/.exec(name) || /^\/download\/([\w.-]+)\/*$/.exec(name)
    : /^[\w-]+\.us\.archive\.org$/.test(u.host) ? /^\/\d+\/items\/([\w.-]+)\/(.+?)\/*$/.exec(name) : null;
  return at && /^https?:$/.test(u.protocol) ? { id: at[1], name: at[2] } : null;
}
async function original({ id, name }) {
  const link = n => `https://archive.org/details/${id}${n ? `/${n.split('/').map(encodeURIComponent).join('/')}` : ''}`;
  if (!name) return link();
  try {
    const file = (await (await ask('https://archive.org', `/metadata/${id}/files`, 10000)).json()).result.find(f => f.name === name);
    if (file?.source === 'derivative' && typeof file.original === 'string') return link(file.original);
  } catch {}
  return link(name);
}

module.exports = {
  key: 'archive', name: 'Internet Archive', says: 'the Internet Archive',
  plays: 'videos and sound, or a link to one file',
  hosts: ['archive.org'],
  same: [[/^https:\/\/(?:www\.|m\.)?archive\.org\//, 'https://archive.org/'], [/^https:\/\/archive\.org\/embed\//, 'https://archive.org/details/']],
  links: [{ link: /^https:\/\/archive\.org\/details\/[\w.-]+(?:\/[\w.~!$&'()*+,;=:@%/-]+)?$/, reads: 'archive\\.org' }],
  isShort: link => !!fileIn(link),
  fullLink: link => original(fileIn(link)),
  title: url => (/^https:\/\/archive\.org\/details\/[^/]+\/./.test(url) ? decodeURIComponent(url).split('/').pop().replace(/\.\w{2,5}$/, '') : ''),
  search: {
    ask: (q, n) => `${address('https://archive.org')}/advancedsearch.php?${new URLSearchParams([['q', `title:(${(q.match(/[\p{L}\p{N}]+/gu) || ['-']).join(' ').toLowerCase()}) AND mediatype:(movies OR audio)`],
      ...['identifier', 'title', 'creator', 'runtime'].map(f => ['fl[]', f]), ['sort[]', 'downloads desc'], ['rows', n], ['output', 'json']])}`,
    read: r => r.response.docs.map(d => ({ url: `https://archive.org/details/${d.identifier}`, title: one(d.title), duration: seconds(one(d.runtime)), channel: one(d.creator) })),
  },
  logo: '<path d="M22.667 22.884V24H1.333v-1.116zm-.842-1.675v1.396H2.175v-1.396zM4.233 6.14l.234.118.118 1.882.117 3.058v2.941l-.117 3.666-.02 2.47-.332.098H3.062l-.352-.098-.136-2.47-.118-3.646v-2.941l.118-3.078.107-1.892.244-.107zm16.842 0l.235.118.117 1.882.117 3.058v2.941l-.117 3.666-.02 2.47-.332.098h-1.171l-.352-.098-.137-2.47-.117-3.646v-2.941l.117-3.078.108-1.892.244-.107zm-11.79 0l.235.118.117 1.882.117 3.058v2.941l-.117 3.666-.02 2.47-.331.098H8.114l-.352-.098-.136-2.47-.117-3.646v-2.941l.117-3.078.107-1.892.244-.107zm6.457 0l.234.118.117 1.882.118 3.058v2.941l-.118 3.666-.019 2.47-.332.098H14.57l-.351-.098-.137-2.47-.117-3.646v-2.941l.117-3.078.108-1.892.244-.107zm6.083-2.511V5.58H2.175V3.628zM11.798 0l10.307 2.347-.413.723H1.951l-.618-.587Z"/>',
};
