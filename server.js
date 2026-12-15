// ---------- Couchwave ----------
const VERSION = '0.6.0-beta';
require('./lib/common').VERSION = VERSION;

// ---------- Commands for whoever runs it, or the server ----------
const COMMANDS = ['--version', '--update', '--logout-everyone', '--delete-account', '--set-password', '--stop', '--status', '--remove-song', '--clear'];
const command = process.argv[2];
if (command) require('./lib/commands')(COMMANDS.includes(command) ? command : '--help', process.argv.slice(3), COMMANDS, command);
else require('./lib/start');
