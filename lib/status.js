// ---------- Where each song is, on its way to playing: only this file changes a song's status ----------
const { logOut } = require('./log');
const { run, killTree } = require('./tools');
const room = require('./room');

const MOVES = {
  waiting: ['downloading'],
  downloading: ['ready', 'failed', 'waiting'],
  failed: ['waiting'],
  ready: ['waiting'],
};
function move(item, to, about) {
  if (MOVES[item.status] && !MOVES[item.status].includes(to)) {
    logOut(`"${item.title}" can't go from ${item.status} to ${to}, so it stays ${item.status}`);
    return false;
  }
  endJob(item);
  Object.assign(item, about, { status: to });
  room.dirty = true;
  return true;
}
const wait = (item, about) => {
  if (item.status === 'waiting') return true;
  return move(item, 'waiting', { out: null, file: null, audio: null, retryAt: null, ...about });
};
const ready = (item, about) => move(item, 'ready', { error: null, tries: 0, retryAt: null, ...about });
const fail = (item, error) => move(item, 'failed', { error, tries: (item.tries || 0) + 1, retryAt: null });

// ---------- A song's job: everything started to get it, so stopping it stops all of that ----------
const jobs = new Map();
function begin(item, out) {
  if (!move(item, 'downloading', { out })) return null;
  const programs = new Set(), tidy = [];
  const job = {
    item, out, over: false, busy: true,
    run(name, args, limit, options) {
      const p = run(name, args, limit, options);
      programs.add(p);
      for (const e of ['close', 'error']) p.on(e, () => programs.delete(p));
      return p;
    },
    whenOver: fn => tidy.push(fn),
    end() {
      job.over = true;
      for (const p of programs) killTree(p);
      for (const fn of tidy) fn();
    },
  };
  jobs.set(item.id, job);
  return job;
}
function endJob(item) {
  const job = jobs.get(item.id);
  if (!job) return;
  jobs.delete(item.id);
  job.end();
}

// ---------- Leaving the queue ----------
function leave(item) {
  const i = room.queue.indexOf(item);
  if (i >= 0) room.queue.splice(i, 1);
  room.removeVotes.delete(item.id);
  if (item.status === 'downloading') wait(item);
  room.dirty = true;
}

const isBusy = item => !!jobs.get(item.id)?.busy;
const anyBusy = () => [...jobs.values()].some(j => j.busy);

Object.assign(exports, { MOVES, begin, wait, ready, fail, leave, isBusy, anyBusy });
