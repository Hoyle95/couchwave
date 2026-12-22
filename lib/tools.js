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
  if (limit) {
    const timer = setTimeout(() => { p.timedOut = true; logOut(`${what} was still going after ${Math.round(limit / secs(60))} minutes: stopped`); killTree(p); }, limit);
    p.on('close', () => clearTimeout(timer));
    p.on('error', () => clearTimeout(timer));
  }
  return p;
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

Object.assign(exports, { TOOL_LIMIT, run, killTree, stopAll });
