// ---------- Bandcamp ----------
module.exports = {
  key: 'bandcamp', name: 'Bandcamp', color: '#1da0c3',
  plays: 'tracks',
  hosts: ['bandcamp.com'],
  links: [{ link: /^https:\/\/[\w-]+\.bandcamp\.com\/track\/[\w-]+$/, reads: 'bandcamp' }],
  logo: '<path d="M0 18.75l7.437-13.5H24l-7.438 13.5H0z"/>',
};
