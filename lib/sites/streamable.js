// ---------- Streamable ----------
module.exports = {
  key: 'streamable', name: 'Streamable',
  plays: 'videos',
  hosts: ['streamable.com'],
  same: [[/^https:\/\/(?:www\.|m\.)?streamable\.com\//, 'https://streamable.com/'], [/^(https:\/\/streamable\.com)\/[eo]\/(\w+)$/, '$1/$2']],
  links: [{ link: /^https:\/\/streamable\.com\/\w+$/, reads: 'streamable' }],
  logo: '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>',
};
