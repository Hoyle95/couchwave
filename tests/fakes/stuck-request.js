// ---------- Preloaded into a test server: a command called stuck.json can't be deleted, as when another user made it ----------
const fs = require('fs');
const rm = fs.rmSync;
fs.rmSync = (file, ...rest) => {
  if (String(file).endsWith('stuck.json')) throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
  return rm(file, ...rest);
};
