'use strict';
// La cocina de 1ro: tiny zero-dependency server.
// Serves the static game, keeps one in-memory state per classroom ("sala"),
// pushes it to every screen over Server-Sent Events and runs the 45-minute class plan.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

// Class plan, in seconds since the teacher pressed start.
const PHASES = [
  { phase: 1, at: 0 },        // counter: sandwiches
  { phase: 2, at: 5 * 60 },   // oven: burgers
  { phase: 3, at: 11 * 60 },  // repeat machine: cookies
  { phase: 4, at: 17 * 60 },  // memory recipe
  { phase: 5, at: 23 * 60 },  // robot helper
  { phase: 6, at: 29 * 60 },  // fruit belt
  { phase: 7, at: 35 * 60 }   // everything mixed
];
const EVENTS = [
  { type: 'giant', at: 14 * 60 },
  { type: 'mice', at: 26 * 60 },
  { type: 'allAtOnce', at: 38 * 60 },
  { type: 'final', at: 44 * 60 }
];
const TEAMS = ['fox', 'frog', 'panda', 'chick', 'octopus', 'lion', 'rabbit', 'turtle', 'dino', 'cat', 'monkey', 'owl', 'bee'];
const DISHES = ['sandwich', 'burger', 'toast', 'cookies', 'cupcakes', 'cake', 'fruit'];
const MICE_MS = 90 * 1000;
const GIANT_MAX_MS = 5 * 60 * 1000;
const ALL_AT_ONCE_COUNTDOWN_MS = 10 * 1000;
const ALL_AT_ONCE_MAX_MS = 60 * 1000;
const CELEBRATION_MS = 9000;
// Everything runs on its own: the class starts a little after the first team joins,
// and some minutes after the final (or when every kitchen has been gone a long time)
// the room resets so the next class picks teams again. The teacher can still override.
const AUTO_START_MS = Number(process.env.AUTO_START_MS || 30 * 1000);
const RESET_AFTER_FINAL_MS = Number(process.env.RESET_AFTER_FINAL_MS || 3 * 60 * 1000);
// Real class end times (Argentina, UTC-3) for the school's room. The plan stretches or shrinks
// so the final celebration lands FINAL_BEFORE_END_MS before the bell and kids can pack up.
const CLASS_ENDS = String(process.env.CLASS_ENDS || '14:15,15:20,16:10').split(',').map(t => t.trim()).filter(Boolean);
const CLASS_ENDS_ROOM = process.env.CLASS_ENDS_ROOM || '1ro';
const FINAL_BEFORE_END_MS = 2 * 60 * 1000;
const PLAN_FINAL_SEC = 44 * 60;
const ART_OFFSET_MS = 3 * 3600 * 1000;

function classPlan(sala, now) {
  if (sala !== CLASS_ENDS_ROOM) return { scale: 1, endAt: null };
  const art = new Date(now - ART_OFFSET_MS);
  for (const t of CLASS_ENDS) {
    const [h, m] = t.split(':').map(Number);
    const endAt = Date.UTC(art.getUTCFullYear(), art.getUTCMonth(), art.getUTCDate(), h, m) + ART_OFFSET_MS;
    const span = endAt - FINAL_BEFORE_END_MS - now;
    // Only fit to a bell that leaves a sensible class (15 to 75 minutes); otherwise use the 45-minute plan.
    if (span >= 15 * 60 * 1000 && span <= 75 * 60 * 1000) return { scale: span / 1000 / PLAN_FINAL_SEC, endAt };
  }
  return { scale: 1, endAt: null };
}

function startClass(r) {
  if (!r.started) {
    const plan = classPlan(r.sala, Date.now());
    r.scale = plan.scale;
    r.endAt = plan.endAt;
  }
  r.started = true;
  r.autoStartAt = null;
}
const RESET_WHEN_EMPTY_MS = Number(process.env.RESET_WHEN_EMPTY_MS || 20 * 60 * 1000);
const newClassId = () => Math.random().toString(36).slice(2, 10);

const rooms = new Map();

function newRoom(sala) {
  return {
    sala,
    classId: newClassId(),
    autoStartAt: null,
    finalAt: null,
    scale: 1,
    endAt: null,
    disabled: [],
    lastKitchenAt: Date.now(),
    token: null,
    version: 0,
    started: false,
    paused: false,
    elapsed: 0,
    phase: 1,
    handsUp: false,
    final: false,
    evDone: {},
    event: null,
    groups: {},
    plates: 0,
    recent: [],
    seenIds: [],
    seenSet: new Set(),
    clients: new Set(),
    online: {},
    lastActive: Date.now()
  };
}

function cleanSala(s) {
  const v = String(s || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  return v || '1ro';
}

function getRoom(sala) {
  const key = cleanSala(sala);
  let r = rooms.get(key);
  if (!r) { r = newRoom(key); rooms.set(key, r); }
  r.lastActive = Date.now();
  return r;
}

function view(r) {
  let event = null;
  if (r.event) {
    event = Object.assign({}, r.event);
    if (event.done) event.done = Object.keys(event.done);
  }
  return {
    sala: r.sala,
    classId: r.classId,
    autoStartAt: r.autoStartAt,
    endAt: r.endAt,
    disabled: r.disabled,
    serverNow: Date.now(),
    started: r.started,
    paused: r.paused,
    elapsed: Math.floor(r.elapsed),
    phase: r.phase,
    handsUp: r.handsUp,
    final: r.final,
    event,
    groups: Object.values(r.groups).map(g => ({
      id: g.id, kids: g.kids, plates: g.plates, cid: g.cid, online: (r.online[g.id] || 0) > 0
    })),
    plates: r.plates,
    recent: r.recent.slice(-60),
    hasTeacher: Boolean(r.token),
    version: r.version
  };
}

function broadcast(r) {
  r.version++;
  const data = 'data: ' + JSON.stringify(view(r)) + '\n\n';
  for (const res of r.clients) {
    try { res.write(data); } catch (e) { /* closed socket, removed on 'close' */ }
  }
}

function onlineGroupIds(r) {
  return Object.keys(r.groups).filter(id => (r.online[id] || 0) > 0);
}

function startEvent(r, type) {
  r.evDone[type] = true;
  if (type === 'final') {
    r.final = true;
    r.finalAt = Date.now();
    r.event = null;
    return;
  }
  if (type === 'mice') {
    r.event = { type: 'mice', startedAt: Date.now(), until: Date.now() + MICE_MS, shooed: 0 };
    return;
  }
  if (type === 'giant') {
    r.event = { type: 'giant', startedAt: Date.now(), done: {}, complete: false, completeAt: null };
    return;
  }
  if (type === 'allAtOnce') {
    r.event = { type: 'allAtOnce', startedAt: Date.now(), goAt: Date.now() + ALL_AT_ONCE_COUNTDOWN_MS, done: {}, complete: false, completeAt: null };
  }
}

function setPhase(r, phase) {
  const p = PHASES.find(x => x.phase === phase);
  if (!p) return;
  r.elapsed = Math.max(p.at * r.scale + 1, 1);
  r.phase = phase;
  // Events scheduled before this point count as done, so jumping ahead does not fire them all at once.
  for (const ev of EVENTS) if (ev.at * r.scale < r.elapsed) r.evDone[ev.type] = true;
}

function checkEventCompletion(r) {
  const ev = r.event;
  if (!ev || ev.complete) return false;
  if (ev.type !== 'giant' && ev.type !== 'allAtOnce') return false;
  const online = onlineGroupIds(r);
  const allDone = online.length > 0 && online.every(id => ev.done[id]);
  const maxMs = ev.type === 'giant' ? GIANT_MAX_MS : ALL_AT_ONCE_MAX_MS + ALL_AT_ONCE_COUNTDOWN_MS;
  if (allDone || Date.now() - ev.startedAt > maxMs) {
    ev.complete = true;
    ev.completeAt = Date.now();
    return true;
  }
  return false;
}

function resetRoom(r, keepOnlineTeams) {
  const keep = { token: r.token, clients: r.clients, online: r.online, groups: r.groups, disabled: r.disabled };
  // Machines the teacher switched off stay off for the next division too.
  Object.assign(r, newRoom(r.sala), { token: keep.token, clients: keep.clients, online: keep.online, disabled: keep.disabled });
  if (keepOnlineTeams) {
    for (const [id, g] of Object.entries(keep.groups)) {
      if ((keep.online[id] || 0) > 0) r.groups[id] = { id, kids: g.kids, cid: g.cid, plates: 0 };
    }
  }
}

function tickRoom(r, dtSec) {
  let changed = false;
  const now = Date.now();
  if (onlineGroupIds(r).length) r.lastKitchenAt = now;
  if (!r.started && r.autoStartAt && now >= r.autoStartAt) { startClass(r); changed = true; }
  if (r.final && r.finalAt && now - r.finalAt > RESET_AFTER_FINAL_MS) { resetRoom(r, false); return true; }
  if (r.started && !r.final && now - r.lastKitchenAt > RESET_WHEN_EMPTY_MS) { resetRoom(r, false); return true; }
  if (r.started && !r.paused && !r.final) {
    r.elapsed += dtSec;
    let phase = 1;
    for (const p of PHASES) if (r.elapsed >= p.at * r.scale) phase = p.phase;
    if (phase > r.phase) { r.phase = phase; changed = true; }
    for (const ev of EVENTS) {
      if (r.elapsed >= ev.at * r.scale && !r.evDone[ev.type]) { startEvent(r, ev.type); changed = true; }
    }
    // The bell wins even if the clock was paused: the final always comes before the class ends.
    if (r.endAt && now >= r.endAt - FINAL_BEFORE_END_MS && !r.evDone.final) { startEvent(r, 'final'); changed = true; }
  }
  const ev = r.event;
  if (ev) {
    if (ev.type === 'mice' && Date.now() > ev.until) { r.event = null; changed = true; }
    else if (checkEventCompletion(r)) changed = true;
    else if (ev.complete && Date.now() - ev.completeAt > CELEBRATION_MS) { r.event = null; changed = true; }
  }
  return changed;
}

let lastTick = Date.now();
let tickCount = 0;
setInterval(() => {
  const now = Date.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  tickCount++;
  for (const [key, r] of rooms) {
    const changed = tickRoom(r, dt);
    // Periodic broadcast keeps every clock in step even when nothing else happens.
    if (changed || (tickCount % 5 === 0 && r.clients.size)) broadcast(r);
    if (!r.clients.size && now - r.lastActive > 6 * 3600 * 1000) rooms.delete(key);
  }
}, 1000);

// ---------- actions ----------

const TEACHER_ACTIONS = new Set(['start', 'pause', 'resume', 'handsUp', 'setPhase', 'trigger', 'restart', 'toggleStation']);
const SWITCHABLE = ['oven', 'repeat', 'memory', 'robot', 'belt', 'pattern'];

function handleAction(r, a) {
  const type = a.type;
  if (type === 'claimTeacher') {
    const token = String(a.token || '').slice(0, 64);
    if (!token) return { status: 400, body: { ok: false, error: 'missing token' } };
    if (!r.token || a.force === true) { r.token = token; broadcast(r); }
    return { status: 200, body: { ok: r.token === token } };
  }
  if (TEACHER_ACTIONS.has(type)) {
    if (!r.token || a.token !== r.token) return { status: 403, body: { ok: false, error: 'not the teacher' } };
    if (type === 'start') { startClass(r); r.paused = false; }
    else if (type === 'pause') r.paused = true;
    else if (type === 'resume') r.paused = false;
    else if (type === 'handsUp') r.handsUp = Boolean(a.on);
    else if (type === 'setPhase') { startClass(r); setPhase(r, Number(a.phase)); }
    else if (type === 'trigger') {
      if (!['giant', 'mice', 'allAtOnce', 'final'].includes(a.event)) return { status: 400, body: { ok: false } };
      startClass(r);
      startEvent(r, a.event);
    } else if (type === 'toggleStation') {
      if (!SWITCHABLE.includes(a.station)) return { status: 400, body: { ok: false } };
      r.disabled = r.disabled.includes(a.station) ? r.disabled.filter(x => x !== a.station) : r.disabled.concat(a.station);
    } else if (type === 'restart') {
      // Keep the teams that are connected, with their counters reset.
      resetRoom(r, true);
    }
    broadcast(r);
    return { status: 200, body: { ok: true } };
  }

  const gid = String(a.gid || '');
  if (!TEAMS.includes(gid)) return { status: 400, body: { ok: false, error: 'unknown team' } };

  if (type === 'join') {
    const kids = Number(a.kids) === 3 ? 3 : 2;
    const g = r.groups[gid] || { id: gid, plates: 0 };
    g.kids = kids;
    g.cid = String(a.cid || '').slice(0, 40);
    r.groups[gid] = g;
    if (!r.started && !r.autoStartAt) r.autoStartAt = Date.now() + AUTO_START_MS;
    broadcast(r);
    return { status: 200, body: { ok: true } };
  }
  const g = r.groups[gid] || (r.groups[gid] = { id: gid, kids: 2, plates: 0, cid: '' });

  if (type === 'plate') {
    const id = String(a.id || '').slice(0, 60);
    if (id && r.seenSet.has(id)) return { status: 200, body: { ok: true, dup: true } };
    if (id) {
      r.seenSet.add(id); r.seenIds.push(id);
      if (r.seenIds.length > 3000) r.seenSet.delete(r.seenIds.shift());
    }
    const dish = DISHES.includes(a.dish) ? a.dish : 'sandwich';
    g.plates++;
    r.plates++;
    r.recent.push({ gid, dish, guest: String(a.guest || 'bear').slice(0, 20), t: Date.now() });
    if (r.recent.length > 120) r.recent.splice(0, r.recent.length - 120);
    broadcast(r);
    return { status: 200, body: { ok: true } };
  }
  if (type === 'giantFloor') {
    if (r.event && r.event.type === 'giant' && !r.event.complete) {
      r.event.done[gid] = true;
      checkEventCompletion(r);
      broadcast(r);
    }
    return { status: 200, body: { ok: true } };
  }
  if (type === 'allAtOnceDone') {
    if (r.event && r.event.type === 'allAtOnce' && !r.event.complete) {
      r.event.done[gid] = true;
      checkEventCompletion(r);
      broadcast(r);
    }
    return { status: 200, body: { ok: true } };
  }
  if (type === 'miceShooed') {
    if (r.event && r.event.type === 'mice') {
      r.event.shooed += Math.max(1, Math.min(5, Number(a.n) || 1));
      broadcast(r);
    }
    return { status: 200, body: { ok: true } };
  }
  return { status: 400, body: { ok: false, error: 'unknown action' } };
}

// ---------- HTTP ----------

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const BUILD = Date.now().toString(36);

function serveStatic(req, res, pathname) {
  let rel = pathname;
  if (rel === '/' || rel === '') rel = '/index.html';
  else if (rel === '/pizarron' || rel === '/pizarron/') rel = '/pizarron.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No existe'); return; }
    const ext = path.extname(file).toLowerCase();
    if (ext === '.html') {
      // Cloudflare caches .js and .css for hours whatever this server says, so each start
      // stamps the asset links with a new version and a deploy reaches every computer on reload.
      fs.readFile(file, 'utf8', (e, html) => {
        if (e) { res.writeHead(500); res.end(); return; }
        const body = html.replace(/(src|href)="([^"?:]+\.(?:js|css))"/g, `$1="$2?v=${BUILD}"`);
        res.writeHead(200, { 'Content-Type': TYPES[ext], 'Cache-Control': 'no-cache' });
        res.end(req.method === 'HEAD' ? undefined : body);
      });
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      // Always revalidate, so a fix deployed during class reaches every computer on reload.
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}

function handleStream(req, res, url) {
  const r = getRoom(url.searchParams.get('sala'));
  const gid = url.searchParams.get('gid');
  const role = url.searchParams.get('role');
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.write('retry: 2000\n\n');
  r.clients.add(res);
  const isKitchen = role === 'kitchen' && TEAMS.includes(gid);
  if (isKitchen) r.online[gid] = (r.online[gid] || 0) + 1;
  broadcast(r);
  const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (e) { /* ignore */ } }, 15000);
  req.on('close', () => {
    clearInterval(hb);
    r.clients.delete(res);
    if (isKitchen) r.online[gid] = Math.max(0, (r.online[gid] || 0) - 1);
    r.lastActive = Date.now();
    broadcast(r);
  });
}

function handlePost(req, res) {
  let body = '';
  let tooBig = false;
  req.on('data', chunk => {
    body += chunk;
    if (body.length > 10000) { tooBig = true; req.destroy(); }
  });
  req.on('end', () => {
    if (tooBig) return;
    let a;
    try { a = JSON.parse(body || '{}'); } catch (e) { sendJson(res, 400, { ok: false, error: 'bad json' }); return; }
    const r = getRoom(a.sala);
    const out = handleAction(r, a);
    sendJson(res, out.status, out.body);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (url.pathname === '/api/stream' && req.method === 'GET') { handleStream(req, res, url); return; }
  if (url.pathname === '/api/action' && req.method === 'POST') { handlePost(req, res); return; }
  if (req.method === 'GET' || req.method === 'HEAD') { serveStatic(req, res, url.pathname); return; }
  res.writeHead(405); res.end();
});

server.keepAliveTimeout = 65000;
server.listen(PORT, () => console.log(`La cocina de 1ro escuchando en :${PORT}`));

process.on('SIGTERM', () => { server.close(); process.exit(0); });

module.exports = { handleAction, newRoom, setPhase, tickRoom };
