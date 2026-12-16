// Shadow Showdown's server: serves the game and runs its online rooms. No dependencies.
//   node server.mjs [--port 8000]
// The host's page runs the game. The server only passes messages between it and the players in its room: pages
// listen on a stream of server-sent events and talk back with POSTs. Rooms live in memory and close when their host
// has been gone for a while, or when the server stops.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const flag = process.argv.indexOf('--port'), PORT = +(flag > 0 ? process.argv[flag + 1] : process.env.PORT || 8000);
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';  // no vowels, so codes don't spell words, and no I or O to misread
const MAX_ROOMS = 100, MAX_IN_ROOM = 16, MAX_BODY = 4 << 20;
const HOST_GRACE = 90e3;  // how long a room waits for a host who dropped out (or reloaded) before it closes
const rooms = new Map();
const hex = n => randomBytes(n).toString('hex');

// Addresses other devices on the network can use, home-network ones first.
const rank = a => a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3;
const lan = () => Object.values(networkInterfaces()).flat()
  .filter(a => a && (a.family === 'IPv4' || a.family === 4) && !a.internal)
  .map(a => a.address).sort((a, b) => rank(a) - rank(b)).map(a => `http://${a}:${PORT}`);

/* streams */
const line = m => `data: ${JSON.stringify(m)}\n\n`;
function write(res, s) {
  if (!res || res.writableEnded) return;
  if (res.writableLength > 8 << 20) return void res.destroy();  // a page that stopped reading
  res.write(s);
}
const send = (res, m) => write(res, line(m));
function closeRoom(room, why) {
  if (rooms.get(room.code) !== room) return;
  rooms.delete(room.code); clearTimeout(room.grace);
  for (const c of room.clients.values()) { send(c.res, { t: 'closed', why }); c.res?.end() }
  send(room.host, { t: 'closed', why }); room.host?.end();
}
function auth(q) {
  const room = rooms.get(String(q.code || '').toUpperCase());
  if (!room || typeof q.token !== 'string') return {};
  if (q.id === 'host') return room.token === q.token ? { room, host: true } : {};
  const c = room.clients.get(String(q.id));
  return c && c.token === q.token ? { room, c } : {};
}
const cleanName = n => String(n || '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 16) || 'Player';

/* api */
function events(req, res, q) {
  const { room, host, c } = auth(q);
  if (!room) return reply(res, 404, { error: 'gone' });
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
  req.socket.setNoDelay(true); req.socket.setKeepAlive(true, 15e3);
  res.write('retry: 2000\n\n');
  if (host) {
    const old = room.host; room.host = res; old?.end(); clearTimeout(room.grace);
    send(res, { t: 'clients', list: [...room.clients.values()].filter(x => x.seen).map(x => ({ id: x.id, n: x.n, on: !!x.res })) });
    if (room.away) { room.away = false; for (const x of room.clients.values()) send(x.res, { t: 'host-back' }) }
    res.on('close', () => {
      if (room.host !== res || rooms.get(room.code) !== room) return;
      room.host = null; room.away = true;
      for (const x of room.clients.values()) send(x.res, { t: 'host-away' });
      room.grace = setTimeout(() => closeRoom(room, 'host-left'), HOST_GRACE);
    });
  } else {
    const old = c.res; c.res = res; c.seen = true; old?.end();
    if (room.away) send(res, { t: 'host-away' });
    send(room.host, { t: 'hello', id: c.id, n: c.n });
    res.on('close', () => { if (c.res === res && room.clients.get(c.id) === c) { c.res = null; send(room.host, { t: 'bye', id: c.id }) } });
  }
}
function open(res) {
  if (rooms.size >= MAX_ROOMS) return reply(res, 503, { error: 'busy' });
  let code; do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
  const room = { code, token: hex(16), host: null, away: true, clients: new Map(), made: Date.now() };
  room.grace = setTimeout(() => closeRoom(room, 'host-left'), HOST_GRACE);  // a room nobody ever hosts goes too
  rooms.set(code, room);
  reply(res, 200, { code, token: room.token, lan: lan() });
}
function joinRoom(res, b) {
  const room = rooms.get(String(b.code || '').toUpperCase());
  if (!room) return reply(res, 404, { error: 'no-room' });
  if (room.clients.size >= MAX_IN_ROOM) return reply(res, 409, { error: 'full' });
  const c = { id: hex(4), token: hex(16), n: cleanName(b.name), res: null, seen: false, made: Date.now() };
  room.clients.set(c.id, c);
  reply(res, 200, { code: room.code, id: c.id, token: c.token });
}
function relay(res, b) {
  const { room, host, c } = auth(b);
  if (!room) return reply(res, 404, { error: 'gone' });
  if (!b.m || typeof b.m !== 'object') return reply(res, 400, { error: 'bad' });
  if (host) {
    const to = b.to === '*' ? [...room.clients.values()] : [room.clients.get(String(b.to))].filter(Boolean), s = line(b.m);
    for (const x of to) write(x.res, s);
    if (b.drop) for (const x of to) { room.clients.delete(x.id); x.res?.end() }  // removed by the host
  } else send(room.host, { t: 'msg', from: c.id, m: b.m });
  reply(res, 200, { ok: true });
}
function leave(res, b) {
  const { room, host, c } = auth(b);
  if (room && host) closeRoom(room, 'closed');
  else if (room) { room.clients.delete(c.id); c.res?.end(); send(room.host, { t: 'left', id: c.id }) }
  reply(res, 200, { ok: true });
}

/* http */
function reply(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  const parts = []; let n = 0;
  for await (const ch of req) { n += ch.length; if (n > MAX_BODY) throw 413; parts.push(ch) }
  try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v } catch {}
  throw 400;
}
// Only the game and its packs are served: not .git, the scripts or the cached GIFs.
async function file(req, res, rel, type) {
  let st; try { st = await stat(join(ROOT, rel)) } catch {}
  if (!st?.isFile()) return reply(res, 404, { error: 'not-found' });
  const tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const h = { 'content-type': type, etag: tag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end() }
  const data = await readFile(join(ROOT, rel));
  res.writeHead(200, { ...h, 'content-length': data.length }); res.end(req.method === 'HEAD' ? undefined : data);
}
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x'), p = u.pathname, get = req.method === 'GET' || req.method === 'HEAD';
    if (req.method === 'POST' && p.startsWith('/api/')) {
      const b = await readBody(req), route = { '/api/open': () => open(res), '/api/join': () => joinRoom(res, b), '/api/send': () => relay(res, b), '/api/leave': () => leave(res, b),
        '/api/check': () => auth(b).room ? reply(res, 200, { ok: true }) : reply(res, 404, { error: 'gone' }) }[p];
      return route ? route() : reply(res, 404, { error: 'not-found' });
    }
    if (get && p === '/api/ping') return reply(res, 200, { app: 'shadow-showdown' });
    if (get && p === '/api/events') return events(req, res, Object.fromEntries(u.searchParams));
    if (get && (p === '/' || p === '/index.html')) return file(req, res, 'index.html', 'text/html; charset=utf-8');
    const pack = get && p.match(/^\/packs\/([\w-]+\.shadowpack\.json)$/);
    if (pack) return file(req, res, 'packs/' + pack[1], 'application/json');
    if (get && p === '/favicon.ico') { res.writeHead(204); return res.end() }
    reply(res, 404, { error: 'not-found' });
  } catch (e) {
    if (e === 413 || e === 400) { reply(res, e, { error: e === 413 ? 'too-big' : 'bad' }); if (e === 413) req.destroy(); return }
    console.error(e); if (!res.headersSent) reply(res, 500, { error: 'server' }); else res.end();
  }
});

// Keep streams open through proxies and tunnels, and drop players who joined but never connected.
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (now - room.made > 12 * 3600e3) { closeRoom(room, 'expired'); continue }
    write(room.host, ': ping\n\n');
    for (const c of room.clients.values()) { if (!c.seen && now - c.made > 120e3) room.clients.delete(c.id); else write(c.res, ': ping\n\n') }
  }
}, 20e3).unref();

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: node server.mjs --port ${PORT + 1}` : e.message);
  process.exit(1);
});
server.listen(PORT, () => {
  const others = lan();
  console.log(`Shadow Showdown is running.\n  On this computer: http://localhost:${PORT}`);
  if (others.length) console.log(`  Same Wi-Fi:        ${others.join('  ')}`);
  console.log('Open a room from the Play tab and friends join with the link it shows. Ctrl+C stops the server.');
});
// Tell the pages before going, so players see why the room closed.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { for (const r of [...rooms.values()]) closeRoom(r, 'stopped'); setTimeout(() => process.exit(0), 150) });
