// ---------- Preloaded into an update: each file written to lib/ takes a while, as on a slow disk or with a busy virus scanner ----------
const fs = require('fs');
const path = require('path');
const write = fs.writeFileSync, lib = path.join(process.cwd(), 'lib') + path.sep;
fs.writeFileSync = (file, ...rest) => {
  if (String(file).startsWith(lib)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  return write(file, ...rest);
};
