// ---------- Preloaded into a test server: the disk takes a moment to say how big a song is ----------
const fs = require('fs');
const stat = fs.stat;
fs.stat = (file, ...rest) => (String(file).includes('downloads') ? setTimeout(() => stat(file, ...rest), 300) : stat(file, ...rest));
