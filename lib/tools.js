// ---------- Running yt-dlp, ffmpeg and ffprobe ----------
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { spawn } = require('child_process');
const { FAKE_TOOLS, secs } = require('./common');
const { logOut } = require('./log');

const TOOL_LIMIT = secs(60 * (Number(process.env.COUCHWAVE_TOOL_MINUTES) || 30));
function start(name, args, options) {
  if (name === 'yt-dlp') args = ['--ignore-config', ...args];
  try { return FAKE_TOOLS ? spawn(process.execPath, [path.join(FAKE_TOOLS, name + '.js'), ...args], options) : spawn(name, args, options); }
  catch (err) {
    logOut(`couldn't start ${name}: ${err.message}`);
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill() {} });
    process.nextTick(() => p.emit('error', err));
    return p;
  }
}
const going = new Set();
function run(name, args, limit, { what = name, ownGroup = false, letFinish = false } = {}) {
  const p = start(name, args, { detached: ownGroup && process.platform !== 'win32' });
  p.ownGroup = ownGroup;
  if (!letFinish) {
    going.add(p);
    for (const e of ['close', 'error']) p.on(e, () => going.delete(p));
  }
  if (limit) stopAfter(p, limit, what);
  return p;
}
function stopAfter(p, limit, what) {
  const timer = setTimeout(() => { p.timedOut = true; logOut(`${what} was still going after ${Math.round(limit / secs(60))} minutes: stopped`); killTree(p); }, limit);
  p.on('close', () => clearTimeout(timer));
  p.on('error', () => clearTimeout(timer));
}

// ---------- A yt-dlp started early, which waits to be told what to read ----------
const EARLY_FOR = secs(3600), EARLY_AGAIN = secs(600);
let early = null, notBefore = 0;
function startEarly(args) {
  if (early && Date.now() - early.at > EARLY_FOR) stopEarly();
  if (early || Date.now() < notBefore) return;
  const mine = early = { p: run('yt-dlp', [...args, '-a', '-']), at: Date.now() };
  mine.p.stdin?.on('error', () => {});
  for (const e of ['close', 'error']) mine.p.on(e, () => { if (early === mine) { early = null; notBefore = Date.now() + EARLY_AGAIN; } });
}
function takeEarly(target, limit, what) {
  if (!early) return null;
  const { p } = early;
  early = null;
  stopAfter(p, limit, what);
  p.stdin.end(`${target}\n`);
  return p;
}
function stopEarly(then = () => {}, pause) {
  if (pause !== undefined) notBefore = Date.now() + pause;
  if (!early) return then();
  const { p } = early;
  early = null;
  p.once('close', then);
  killTree(p);
}
function killTree(proc) {
  if (!proc.pid) return;
  if (process.platform !== 'win32') {
    if (proc.ownGroup) { try { return void process.kill(-proc.pid); } catch {} }
    return void proc.kill();
  }
  try { spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F']).on('error', () => proc.kill()); } catch { proc.kill(); }
}
const stopAll = () => { for (const p of going) killTree(p); };

Object.assign(exports, { TOOL_LIMIT, run, startEarly, takeEarly, stopEarly, killTree, stopAll });
