// ---------- Every site, in the order the page shows them. To add one: give it a file here, then add it to the README and docs/FEATURES.md ----------
const ALL = [
  require('./youtube'), require('./soundcloud'), require('./dailymotion'), require('./archive'),
  require('./twitch'), require('./streamable'), require('./bandcamp'),
];

// ---------- The page's lists of sites ----------
const says = s => s.says || s.name;
const logo = s => `<svg><use href="#i-site-${s.key}"/></svg>`;
const searched = ALL.filter(s => s.search), others = searched.slice(1).map(says);
const PARTS = {
  logos: ALL.map(s => `<symbol id="i-site-${s.key}" viewBox="0 0 24 24" data-name="${s.name}" data-host="${s.hosts?.[0] || ''}"${s.color ? ` fill="${s.color}"` : ''}>${s.logo}</symbol>`),
  search: searched.map((s, i) => `<button type="button" class="ghost" data-site="${s.key}" aria-pressed="${!i}">${logo(s)}${s.name}</button>`),
  links: ALL.map(s => `<li>${logo(s)}<span><b>${s.name}</b> ${s.plays}</span></li>`),
  others: [`${others.slice(0, -1).join(', ')} or ${others.at(-1)}`],
};
const fillPage = html => html.replace(/( *)<!-- sites: (\w+) -->/g, (_, space, part) => PARTS[part].map(row => space + row).join('\n'));

module.exports = { ALL, says, fillPage };
