// ---------- Looks for misspelt names and wrong kinds of value in lib/, and misspelt names in the page's scripts, with TypeScript, on a copy: see CLAUDE.md ----------
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..'), tools = path.resolve(process.argv[2] || ROOT, 'node_modules');
const tsc = path.join(tools, 'typescript', 'lib', 'tsc.js');
if (!fs.existsSync(tsc)) { console.log('First: npm install --no-save typescript@5.9.3 @types/node@22'); process.exit(2); }

// ---------- The names that always mean the same kind of thing, so the code needs no notes about them ----------
const ALWAYS = { item: 'Song', who: 'string', p: 'Program', proc: 'Program', req: "import('http').IncomingMessage", res: 'Page' };
const FUNCTIONS = /(\bfunction\s*\w*\s*\(|^const \w+ = (?:async )?\()([^()]*)(\)(?: =>| \{))/gm;
const noted = params => params.split(/,\s*/).map(p => (ALWAYS[p.trim()] ? `/** @type {${ALWAYS[p.trim()]}} */ ${p}` : p)).join(', ');

// ---------- Shortcuts the code uses on purpose: sums with text or true and false, and the few lines that need them ----------
const FINE = /error TS(?:2362|2363|2365)\b|Property '(?:begun|code|port)' does not exist|'NonSharedBuffer' is not assignable to parameter of type 'string'|A spread argument must either/;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'couchwave-types-'));
try {
  fs.cpSync(path.join(ROOT, 'lib'), path.join(dir, 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'server.js'), path.join(dir, 'server.js'));
  fs.copyFileSync(path.join(__dirname, 'couchwave.d.ts'), path.join(dir, 'couchwave.d.ts'));
  for (const name of fs.readdirSync(path.join(dir, 'lib'), { recursive: true }).map(String).filter(f => f.endsWith('.js'))) {
    const file = path.join(dir, 'lib', name);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8')
      .replace(/const room = exports;([\s\S]*)/, 'let room = theRoom();$1\nmodule.exports = { ...room };')
      .replace(/^Object\.assign\(exports, \{([\s\S]*?)\}\);\s*$/m, (_, shared) => {
        const own = [];
        const names = shared.replace(/(\w+): (\(\) => [^,}]+)/g, (_, name, fn) => { own.push(`const ${name} = ${fn};`); return name; });
        return `${own.join('\n')}\nmodule.exports = {${names}};`;
      })
      .replace('const ALL = [', '/** @type {Site[]} */ const ALL = [')
      .replace(/^( *)const item = \{/gm, '$1/** @type {Song} */ const item = {')
      .replace(/^let logStream/m, '/** @type {any} */ let logStream')
      .replace(/^function start\(/m, '/** @returns {any} */ function start(')
      .replace(/(?<![\w.(,] ?)\b(item|who) =>/g, (_, p) => `(/** @type {${p === 'item' ? 'Partial<Song>' : 'string'}} */ ${p}) =>`)
      .replace(FUNCTIONS, (_, start, params, end) => start + noted(params) + end));
  }
  fs.cpSync(path.join(ROOT, 'public', 'js'), path.join(dir, 'page'), { recursive: true });
  const check = (include, types) => {
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ include, compilerOptions: {
      allowJs: true, checkJs: true, noEmit: true, target: 'es2023', module: 'commonjs', moduleResolution: 'node10', lib: ['es2023', 'dom', 'dom.iterable'], types, typeRoots: [path.join(tools, '@types')],
      strict: false, skipLibCheck: true, useUnknownInCatchVariables: false } }));
    const { stdout, stderr, status } = spawnSync(process.execPath, [tsc, '-p', dir, '--pretty', 'false'], { cwd: dir, encoding: 'utf8' });
    if (status && !/error TS/.test(stdout)) throw new Error(stderr || stdout || 'TypeScript didn\'t start');
    return stdout.split(/\r?\n(?=\S)/).map(m => m.trim()).filter(Boolean);
  };
  const mistakes = [...check(['lib', 'server.js', 'couchwave.d.ts'], ['node']).filter(m => !FINE.test(m)),
    ...check(['page'], []).filter(m => /error TS(?:2304|2552|2451|2588|1\d\d\d)\b/.test(m))];
  console.log(mistakes.join('\n') || 'No mistakes found.');
  process.exitCode = mistakes.length ? 1 : 0;
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
