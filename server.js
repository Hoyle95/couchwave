// ---------- Couchwave ----------
const VERSION = '0.5.2-beta';
require('./lib/common').VERSION = VERSION;

// ---------- Commands for whoever runs it, or the server ----------
const COMMANDS = ['--version', '--update', '--logout-everyone', '--delete-account', '--set-password', '--stop', '--status', '--remove-song', '--clear'];
const command = COMMANDS.find(c => c === process.argv[2]);
if (command) require('./lib/commands')(command, process.argv.slice(3));
else require('./lib/start');
