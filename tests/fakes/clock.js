// ---------- A clock the tests can move forward: loaded before Couchwave, in place of the computer's own ----------
const real = { Date, setTimeout, clearTimeout };
let ahead = Number(process.env.COUCHWAVE_CLOCK_AHEAD) || 0;
const now = () => real.Date.now() + ahead, timers = new Set();

globalThis.Date = class extends real.Date {
  constructor(...when) { if (when.length) super(...when); else super(now()); }
  static now() { return now(); }
};

class Timer {
  constructor(fn, ms, args, again) {
    Object.assign(this, { fn, args, again, ms: Math.max(1, Number(ms) || 1), keeps: true });
    this.refresh();
  }
  refresh() { this.at = now() + this.ms; timers.add(this); this.arm(); return this; }
  arm() {
    real.clearTimeout(this.waiting);
    this.waiting = real.setTimeout(() => this.ring(), Math.max(1, this.at - now()));
    if (!this.keeps) this.waiting.unref();
  }
  ring() { this.stop(); if (this.again) this.refresh(); this.fn(...this.args); }
  stop() { real.clearTimeout(this.waiting); timers.delete(this); }
  close() { this.stop(); return this; }
  ref() { this.keeps = true; this.waiting.ref(); return this; }
  unref() { this.keeps = false; this.waiting.unref(); return this; }
  hasRef() { return this.keeps; }
}
globalThis.setTimeout = (fn, ms, ...args) => new Timer(fn, ms, args, false);
globalThis.setInterval = (fn, ms, ...args) => new Timer(fn, ms, args, true);
globalThis.clearTimeout = globalThis.clearInterval = t => { if (t instanceof Timer) t.stop(); else real.clearTimeout(t); };

// ---------- Moving forward: everything due on the way happens, in order ----------
async function moveOn(ms) {
  const end = now() + ms;
  for (;;) {
    const next = [...timers].filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    ahead += Math.max(0, next.at - now());
    next.ring();
    await new Promise(setImmediate);
  }
  ahead += Math.max(0, end - now());
  for (const t of timers) t.arm();
}
process.on('message', async ms => { await moveOn(ms); process.send('done'); });
process.channel?.unref();
