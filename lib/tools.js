// ---------- Running yt-dlp, ffmpeg and ffprobe ----------
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { spawn } = require('child_process');
const { FAKE_TOOLS, secs } = require('./common');
const { logOut } = require('./log');

const TOOL_LIMIT = secs(60 * (Number(process.env.COUCHWAVE_TOOL_MINUTES) || 30));
function start(name, args) {
  try { return FAKE_TOOLS ? spawn(process.execPath, [path.join(FAKE_TOOLS, name + '.js'), ...args]) : spawn(name, args); }
  catch (err) {
    logOut(`couldn't start ${name}: ${err.message}`);
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill() {} });
    process.nextTick(() => p.emit('error', err));
    return p;
  }
}
function run(name, args, limit, what = name) {
  const p = start(name, args);
  if (limit) {
    const timer = setTimeout(() => { p.timedOut = true; logOut(`${what} was still going after ${Math.round(limit / secs(60))} minutes: stopped`); killTree(p); }, limit);
    p.on('close', () => clearTimeout(timer));
    p.on('error', () => clearTimeout(timer));
  }
  return p;
}
function killTree(proc) {
  if (!proc.pid) return;
  if (process.platform !== 'win32') return void proc.kill();
  try { spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F']).on('error', () => proc.kill()); } catch { proc.kill(); }
}

Object.assign(exports, { TOOL_LIMIT, run, killTree });
