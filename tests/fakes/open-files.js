// ---------- Preloaded into a test server: keeps how many files are being read in a file called open-files ----------
const fs = require('fs');
const create = fs.createReadStream;
let open = 0;
const count = by => { open += by; fs.writeFileSync('open-files', String(open)); };
fs.createReadStream = (...args) => {
  count(1);
  return create(...args).once('close', () => count(-1));
};
