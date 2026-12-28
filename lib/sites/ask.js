// ---------- Asking a site something (the tests answer instead of the site) ----------
const address = site => process.env.COUCHWAVE_SEARCH_URL || site;
const ask = (site, path, ms, options = {}) => fetch(`${address(site)}${path}`, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Couchwave' }, ...options });

// ---------- Reading what it says ----------
const one = v => String((Array.isArray(v) ? v[0] : v) || '');
const seconds = t => (/^[\d:.]+$/.test(t || '') ? String(t).split(':').reduce((n, p) => n * 60 + (Number(p) || 0), 0) : 0);

module.exports = { address, ask, one, seconds };
