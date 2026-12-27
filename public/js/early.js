// ---------- Asking what's playing while the rest of the page loads ----------
const early = { room: fetch('/room').then(r => r.json()).catch(() => ({})) };
early.state = early.room.then(async room => {
  const r = room.joined ? await fetch('/state?log=&chat=&history=&queue=&looks=') : null;
  return r && r.ok ? { s: await r.json(), t: Date.now() } : null;
}).catch(() => null);
