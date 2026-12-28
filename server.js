// ---------- Couchwave ----------
const VERSION = '0.8.0-beta';

// ---------- Windows notes when a file was last read, which node --watch takes for a change: read them all before they're watched ----------
if (process.platform === 'win32' && process.env.WATCH_REPORT_DEPENDENCIES) {
  const fs = require('fs'), path = require('path'), lib = path.join(__dirname, 'lib');
  for (const file of [path.join(__dirname, 'config.json'), ...fs.readdirSync(lib, { recursive: true }).map(f => path.join(lib, f))]) { try { fs.readFileSync(file); } catch {} }
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
}

require('./lib/common').VERSION = VERSION;

// ---------- Commands for whoever runs it, or the server ----------
const COMMANDS = ['--version', '--update', '--logout-everyone', '--delete-account', '--set-password', '--stop', '--status', '--remove-song', '--clear'];
const command = process.argv[2];
if (command) require('./lib/commands')(COMMANDS.includes(command) ? command : '--help', process.argv.slice(3), COMMANDS, command);
else require('./lib/start');
