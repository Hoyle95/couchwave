// ---------- Asking what's playing while the rest of the page loads ----------
const early = { room: fetch('/room', { signal: AbortSignal.timeout(15000) }).then(r => r.json()).catch(() => ({})) };
early.state = early.room.then(async room => {
  const r = room.joined ? await fetch('/state?log=&chat=&history=&queue=&looks=', { signal: AbortSignal.timeout(15000) }) : null;
  return r && r.ok ? { s: await r.json(), t: Date.now() } : null;
}).catch(() => null);
