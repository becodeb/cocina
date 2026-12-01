// The kitchen: one computer, 2 or 3 kids, each with their own side of the screen.
(function () {
  'use strict';
  Draw.defs();
  const app = document.getElementById('app');
  const pic = Draw.pic;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const ri = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const now = () => performance.now();
  const q = (sel, root) => (root || document).querySelector(sel);
  const qa = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  // ---------- persistent kitchen data ----------
  const KEY = 'cocina-kitchen-' + Net.sala;
  const saved = Net.store(KEY) || {};
  const K = {
    cid: saved.cid || Math.random().toString(36).slice(2, 10),
    gid: saved.gid || null,
    kids: saved.kids === 3 ? 3 : 2,
    table: saved.table || { size: 5, seated: [], trophies: 0 },
    servedLog: saved.servedLog || [],
    skill: saved.skill || 0,
    seenPhase: saved.seenPhase || 0,
    guided: saved.guided || [],
    giantSent: saved.giantSent || {},
    allSent: saved.allSent || {},
    lastPhase: saved.lastPhase || 1,
    doneCount: saved.doneCount || {},
    classId: saved.classId || null
  };
  function persist() {
    Net.store(KEY, {
      cid: K.cid, gid: K.gid, kids: K.kids, table: K.table, servedLog: K.servedLog.slice(-60), skill: K.skill,
      seenPhase: K.seenPhase, guided: K.guided, doneCount: K.doneCount, giantSent: K.giantSent, allSent: K.allSent, lastPhase: K.lastPhase,
      classId: K.classId
    });
  }
  persist();

  // ---------- runtime ----------
  let srv = null;
  let mode = 'pick';        // pick | kids | kitchen
  let order = null;
  let busy = false;
  let lastTemplate = null;
  let ordersSincePattern = 9;
  let perfectStreak = 0;
  let featurePhase = 0;
  let moodUntil = 0;
  let moodTemp = null;
  let overlayMode = null;   // waiting | handsUp | arrival | allAtOnce | final | celebrate
  let arrivalQueue = [];
  let mouse = null;
  let nextMouseAt = 0;
  let allOven = null;
  let celebrateFor = {};
  let offlineSince = Date.now();
  let lastFrame = now();

  // ---------- data ----------
  const BINS = {
    sandwich: ['pan', 'queso', 'tomate', 'lechuga'],
    burger: ['bun', 'carne', 'queso', 'tomate', 'lechuga'],
    cake: ['bizcochuelo', 'crema', 'frutilla', 'chocolate']
  };
  const DECOS = ['frutilla', 'chocolate', 'crema'];
  const KID_FRUITS = [['apple', 'strawberry', 'cherry'], ['pear', 'grapes', 'kiwi'], ['banana', 'lemon']];
  const KID_COLOR_ART = ['apple', 'pear', 'banana'];
  const FRUIT_TINT = ['#ff8f80', '#8fd16a', '#ffd54a'];
  const STATION_ICON = { counter: 1, oven: 2, repeat: 3, memory: 4, robot: 5, belt: 6, pattern: 7 };

  function owner(ing, kind) { const i = BINS[kind].indexOf(ing); return i < 0 ? 0 : i % K.kids; }

  // ---------- recipes ----------
  function noRepeat(list, prev) { let x; let n = 0; do { x = pick(list); n++; } while (x === prev && n < 20); return x; }
  function fillings(pool, n) { const f = []; while (f.length < n) f.push(noRepeat(pool, f[f.length - 1])); return f; }
  function counter(kind, memory) {
    const s = K.skill;
    let recipe;
    if (kind === 'sandwich') recipe = ['pan', ...fillings(['queso', 'tomate', 'lechuga'], Math.min(3, ri(1, 2) + (s >= 2 ? 1 : 0))), 'pan'];
    else if (kind === 'burger') recipe = ['bun', 'carne', ...fillings(['queso', 'tomate', 'lechuga'], Math.min(3, ri(0, 1) + (s >= 1 ? 1 : 0))), 'bun'];
    else {
      recipe = ['bizcochuelo', 'crema', pick(['frutilla', 'chocolate'])];
      if (s >= 1) recipe.push('bizcochuelo', 'crema');
      recipe.push(s >= 2 ? pick(['frutilla', 'chocolate']) : 'frutilla');
    }
    return { type: memory ? 'memory' : 'counter', kind, recipe, placed: 0, memory: Boolean(memory), revealUntil: 0 };
  }
  function oven(item) {
    const width = [.24, .2, .17, .14][K.skill] || .2;
    const start = rnd(.5, .62);
    return { type: 'oven', item, zone: [start, start + width], ctl: null };
  }
  function repeat(item) {
    const target = [ri(3, 4), ri(4, 5), ri(5, 6), 6][K.skill];
    return { type: 'repeat', item, target, inMold: false, dial: 1, tray: 0, working: false };
  }
  function robot(item) {
    const cols = 4, rows = 3;
    for (let tries = 0; tries < 200; tries++) {
      const start = [0, ri(0, 2)];
      const fridge = [ri(1, 3), ri(0, 2)];
      const dist = Math.abs(fridge[0] - start[0]) + Math.abs(fridge[1] - start[1]);
      if (dist < 2 + Math.min(K.skill, 2) || dist > 5) continue;
      if (fridge[1] === start[1] && K.skill < 1) continue;
      let obstacle = null;
      if (K.skill >= 1) {
        obstacle = [ri(1, 2), ri(0, 2)];
        if ((obstacle[0] === fridge[0] && obstacle[1] === fridge[1]) || (obstacle[0] === start[0] && obstacle[1] === start[1])) continue;
        if (!reachable(cols, rows, start, fridge, obstacle)) continue;
      }
      return { type: 'robot', item, cols, rows, start, fridge, obstacle, pos: start.slice(), program: [], running: false, step: -1, mood: 'ok', got: false };
    }
    return { type: 'robot', item, cols, rows, start: [0, 2], fridge: [2, 0], obstacle: null, pos: [0, 2], program: [], running: false, step: -1, mood: 'ok', got: false };
  }
  function reachable(cols, rows, s, f, o) {
    const seen = new Set([s.join()]); const qq = [s];
    while (qq.length) {
      const [c, r] = qq.shift();
      if (c === f[0] && r === f[1]) return true;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = [c + dc, r + dr];
        if (n[0] < 0 || n[1] < 0 || n[0] >= cols || n[1] >= rows) continue;
        if (o && n[0] === o[0] && n[1] === o[1]) continue;
        if (seen.has(n.join())) continue;
        seen.add(n.join()); qq.push(n);
      }
    }
    return false;
  }
  function belt() {
    const target = Math.min(12, 5 + K.skill * 2 + (K.kids === 3 ? 1 : 0));
    return { type: 'belt', target, caught: [], fruits: [], spawnIn: 600, speed: 0, lastColor: null };
  }
  function pattern() {
    const unitLen = K.skill >= 2 ? 3 : 2;
    const unit = [];
    while (unit.length < unitLen) { const d = pick(DECOS); if (!unit.includes(d)) unit.push(d); }
    const seq = [];
    while (seq.length < 7) seq.push(unit[seq.length % unitLen]);
    const missing = K.skill >= 1 ? 2 : 1;
    return { type: 'pattern', seq, missing, filled: 0 };
  }

  const TEMPLATES = [
    { id: 'sandwich', phase: 1, dish: 'sandwich', make: () => [counter('sandwich')] },
    { id: 'burger', phase: 2, dish: 'burger', make: () => [oven('carne'), counter('burger')] },
    { id: 'toast', phase: 2, dish: 'toast', minSkill: 1, make: () => [counter('sandwich'), oven('tostado')] },
    { id: 'cookies', phase: 3, dish: 'cookies', make: () => [repeat('cookie'), oven('cookie')] },
    { id: 'cupcakes', phase: 3, dish: 'cupcakes', make: () => [repeat('cupcake')] },
    { id: 'cake', phase: 3, dish: 'cake', make: () => [oven('bizcochuelo'), counter('cake')] },
    { id: 'memSandwich', phase: 4, dish: 'sandwich', make: () => [counter('sandwich', true)] },
    { id: 'memBurger', phase: 4, dish: 'burger', make: () => [oven('carne'), counter('burger', true)] },
    { id: 'robotSandwich', phase: 5, dish: 'sandwich', make: () => [robot('queso'), counter('sandwich')] },
    { id: 'robotCake', phase: 5, dish: 'cake', make: () => [robot('frutilla'), counter('cake')] },
    { id: 'fruit', phase: 6, dish: 'fruit', make: () => [belt()] },
    { id: 'robotCookies', phase: 7, dish: 'cookies', make: () => [robot('cookie'), repeat('cookie'), oven('cookie')] },
    { id: 'pattern', phase: 7, dish: 'cake', rare: true, make: () => [pattern()] }
  ];

  function phaseNow() {
    if (srv) return srv.phase;
    return K.lastPhase || 1;
  }

  let forcedTemplate = null;
  // The teacher can switch machines off from the board; orders that need them are skipped.
  function offStations() { return new Set((srv && srv.disabled) || []); }
  function allowed(t) {
    const off = offStations();
    if (!off.size) return true;
    if (!t.uses) t.uses = t.make().map(x => x.type);
    return !t.uses.some(u => off.has(u));
  }
  function pickTemplate() {
    if (forcedTemplate) { const f = TEMPLATES.find(t => t.id === forcedTemplate); forcedTemplate = null; if (f) return f; }
    const phase = phaseNow();
    if (featurePhase && featurePhase <= phase) {
      const f = TEMPLATES.find(t => t.phase === featurePhase && !t.minSkill && allowed(t));
      featurePhase = 0;
      if (f) return f;
    }
    let pool = TEMPLATES.filter(t => t.phase <= phase && (!t.minSkill || K.skill >= t.minSkill) && t.id !== lastTemplate && allowed(t));
    if (!pool.length) pool = TEMPLATES.filter(t => t.id === 'sandwich');
    const usable = pool.filter(t => !(t.rare && ordersSincePattern < 5));
    let total = 0;
    const weights = usable.map(t => {
      let w = 1;
      if (phase < 7) { if (t.phase === phase) w = 3; else if (t.phase === phase - 1) w = 1.6; }
      if (t.rare) w = .7;
      total += w;
      return w;
    });
    let x = Math.random() * total;
    for (let i = 0; i < usable.length; i++) { x -= weights[i]; if (x <= 0) return usable[i]; }
    return usable[0] || TEMPLATES[0];
  }

  function patienceFor(stations) {
    let ms = 30000;
    for (const s of stations) {
      if (s.type === 'counter' || s.type === 'memory') ms += 5000 * s.recipe.length + (s.memory ? 10000 : 0);
      if (s.type === 'oven') ms += 16000;
      if (s.type === 'repeat') ms += 20000;
      if (s.type === 'robot') ms += 40000;
      if (s.type === 'belt') ms += 30000 + s.target * 2000;
      if (s.type === 'pattern') ms += 20000;
    }
    return ms * (1 - .06 * K.skill) * (K.kids === 3 ? 1.1 : 1);
  }

  function giantWanted() {
    const ev = srv && srv.event;
    return ev && ev.type === 'giant' && !ev.complete && !K.giantSent[ev.startedAt];
  }

  function newOrder() {
    if (srv && srv.final) return;
    busy = false;
    let stations, dish, template, guest, giant = false;
    if (giantWanted()) {
      giant = true;
      stations = offStations().has('oven') ? [counter('cake')] : [oven('bizcochuelo'), counter('cake')];
      dish = 'cake'; template = 'giant'; guest = 'giant';
    } else {
      const t = pickTemplate();
      template = t.id;
      stations = t.make();
      dish = t.dish;
      let g;
      do { g = pick(Draw.GUESTS); } while (order && g === order.guest && Draw.GUESTS.length > 1);
      guest = g;
      if (t.rare) ordersSincePattern = 0; else ordersSincePattern++;
    }
    lastTemplate = template;
    const patience = giant ? Infinity : patienceFor(stations);
    order = { id: K.cid + '-' + Date.now(), guest, dish, giant, stations, idx: 0, patience, left: patience, mistakes: 0, enterAt: Date.now() };
    startStation();
    renderAll(true);
    Sfx.whoosh();
  }

  function station() { return order && order.stations[order.idx]; }

  function startStation() {
    const st = station();
    if (!st) return;
    if (st.type === 'oven') st.ctl = makeOven(st.zone);
    if (st.memory) st.revealUntil = now() + 4000 + st.recipe.length * 400;
    if (st.type === 'belt') { st.fruits = []; st.spawnIn = 500; }
  }

  function stationDone() {
    const st = station();
    if (!st) return;
    markGuided(st.type, true);
    order.idx++;
    if (order.idx >= order.stations.length) { completeOrder(); return; }
    Sfx.ding();
    const next = station();
    linkCarry(st, next);
    const from = carrySource(st);
    startStation();
    renderAll();
    if (from) flyCarry(from, carryTarget(next));
  }

  // ---------- one dish across stations ----------
  // What a station produces travels to the next one, so kids see it is the same burger, cake or cookies.
  function carriedIngredient(st) {
    if (st.type === 'oven') return { carne: 'carne', bizcochuelo: 'bizcochuelo' }[st.item] || null;
    if (st.type === 'robot') return st.item;
    return null;
  }
  function linkCarry(prev, next) {
    const id = carriedIngredient(prev);
    if (id && (next.type === 'counter' || next.type === 'memory')) {
      if (!next.recipe.includes(id)) next.recipe.splice(1, 0, id);
      next.carry = id;
      next.carryIndex = next.recipe.indexOf(id);
    }
    if (prev.type === 'robot' && next.type === 'repeat') next.inMold = true;
  }
  function carrySource(st) {
    let el = null, art = '';
    if (st.type === 'oven') { el = q('.ovenBox .inside'); art = itemArt(st.item, true); }
    else if (st.type === 'counter' || st.type === 'memory') { el = q('#plateStack'); art = pic('dish', st.kind === 'cake' ? 'cake' : st.kind); }
    else if (st.type === 'repeat') { el = q('#trayRow'); art = `<div class="flyRow">${Array.from({ length: Math.min(st.tray, 6) }, () => pic('ing', { id: st.item })).join('')}</div>`; }
    else if (st.type === 'robot') { el = q('#bot'); art = pic('ing', { id: st.item }); }
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width) return null;
    return { rect: r, art };
  }
  function carryTarget(st) {
    if (st.type === 'oven') return q('.ovenBox .inside');
    if (st.type === 'counter' || st.type === 'memory') return q('.carryTray') || q('#plateStack');
    if (st.type === 'repeat') return st.inMold ? q('.machineArt .mold') : q('.machineArt');
    return null;
  }
  function flyCarry(from, dst) {
    if (!dst) return;
    const d = dst.getBoundingClientRect();
    if (!d.width) return;
    const size = Math.max(60, Math.min(from.rect.width, from.rect.height, 220));
    const fly = document.createElement('div');
    fly.className = 'carryFly';
    fly.innerHTML = from.art;
    const x0 = from.rect.left + from.rect.width / 2 - size / 2, y0 = from.rect.top + from.rect.height / 2 - size / 2;
    const dsize = Math.max(50, Math.min(d.width, d.height, 220));
    const x1 = d.left + d.width / 2 - dsize / 2, y1 = d.top + d.height / 2 - dsize / 2;
    Object.assign(fly.style, { left: x0 + 'px', top: y0 + 'px', width: size + 'px', height: size + 'px' });
    document.body.appendChild(fly);
    dst.style.visibility = 'hidden';
    busy = true;
    // up and over in an arc, then settle into the next station
    fly.animate([
      { transform: 'translate(0, 0) scale(1)' },
      { transform: `translate(${(x1 - x0) / 2}px, ${(y1 - y0) / 2 - 90}px) scale(1.15)`, offset: .5 },
      { transform: `translate(${x1 - x0}px, ${y1 - y0}px) scale(${dsize / size})` }
    ], { duration: 850, easing: 'ease-in-out', fill: 'forwards' });
    Sfx.whoosh ? Sfx.whoosh() : Sfx.tap();
    setTimeout(() => { fly.remove(); dst.style.visibility = ''; busy = false; Sfx.plop(); }, 870);
  }

  function completeOrder() {
    busy = true;
    const o = order;
    const fast = o.left / o.patience > .4;
    if (o.mistakes === 0 && fast) { perfectStreak++; if (perfectStreak >= 2) { K.skill = Math.min(3, K.skill + 1); perfectStreak = 0; } }
    else perfectStreak = 0;
    Sfx.yum();
    setMood('happy', 1800);
    const gEl = q('.guest');
    if (gEl) { gEl.classList.remove('enter', 'yuck'); void gEl.offsetWidth; gEl.classList.add('happy'); }
    if (o.giant) {
      const ev = srv && srv.event;
      if (ev && ev.type === 'giant') K.giantSent[ev.startedAt] = true;
      Net.send({ type: 'giantFloor', gid: K.gid });
      flyAway();
    } else {
      Net.send({ type: 'plate', gid: K.gid, dish: o.dish, guest: o.guest, id: o.id });
      seatGuest(o.guest);
    }
    persist();
    setTimeout(newOrder, 1900);
  }

  function guestLeaves() {
    busy = true;
    K.skill = Math.max(0, K.skill - 1);
    perfectStreak = 0;
    persist();
    setMood('sad', 3000);
    Sfx.sad();
    const gEl = q('.guest');
    if (gEl) { gEl.classList.remove('enter', 'happy', 'yuck'); void gEl.offsetWidth; gEl.classList.add('leave'); }
    setTimeout(newOrder, 1700);
  }

  function mistake() {
    if (!order) return;
    order.mistakes++;
    Sfx.yuck();
    setMood('yuck', 1300);
    const gEl = q('.guest');
    if (gEl) { gEl.classList.remove('enter', 'happy', 'yuck'); void gEl.offsetWidth; gEl.classList.add('yuck'); }
  }

  function setMood(m, ms) {
    moodTemp = m; moodUntil = now() + ms;
    renderGuestArt();
  }
  function currentMood() {
    if (moodTemp && now() < moodUntil) return moodTemp;
    moodTemp = null;
    if (order && order.left / order.patience < .3) return 'wait';
    return 'neutral';
  }

  // The pointing hand helps until a station has been finished once (counter) or twice (the harder machines).
  function markGuided(type, finished) {
    if (!finished) return;
    K.doneCount[type] = (K.doneCount[type] || 0) + 1;
    persist();
  }
  function needsGuide(type) { return (K.doneCount[type] || 0) < (type === 'counter' ? 1 : 2); }

  // ---------- table / rewards ----------
  function seatGuest(guestId) {
    const from = q('.guest');
    const seats = qa('.tableStrip .seat');
    const target = seats[K.table.seated.length] || seats[seats.length - 1];
    K.servedLog.push(guestId);
    const finish = () => {
      K.table.seated.push(guestId);
      if (K.table.seated.length >= K.table.size) {
        K.table.trophies++;
        persist();
        renderTop();
        confetti(40);
        Sfx.fanfare();
        setTimeout(() => { K.table.size = Math.min(K.table.size + 2, 11); K.table.seated = []; persist(); renderTop(); }, 1600);
      } else { persist(); renderTop(); }
    };
    if (!from || !target) { finish(); return; }
    const a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'fly';
    el.innerHTML = pic('guestHead', { id: guestId, mood: 'happy' });
    Object.assign(el.style, { left: a.left + a.width * .1 + 'px', top: a.top + 'px', width: a.width * .8 + 'px', height: a.width * .8 + 'px', transition: 'transform 1s cubic-bezier(.5,-0.3,.5,1.2)' });
    document.body.appendChild(el);
    const dx = b.left - (a.left + a.width * .1), dy = b.top - a.top, s = b.width / (a.width * .8);
    setTimeout(() => { el.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`; el.style.transformOrigin = '0 0'; }, 650);
    setTimeout(() => { el.remove(); finish(); }, 1700);
  }

  function flyAway() {
    const st = q('.plateStack') || q('.stage');
    if (!st) return;
    const a = st.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'fly';
    el.innerHTML = giantArt(true);
    Object.assign(el.style, { left: a.left + a.width / 2 - 90 + 'px', top: a.top + 'px', width: '180px', height: '180px', transition: 'transform 1.4s cubic-bezier(.6,-0.4,.6,1)' });
    document.body.appendChild(el);
    setTimeout(() => { el.style.transform = 'translateY(-120vh) rotate(12deg)'; }, 500);
    setTimeout(() => el.remove(), 2100);
  }

  function giantArt(done) {
    return Draw.custom('-70 -80 140 150', g => {
      g.l('M0 -58 V-78', null, 3); g.p('M0 -78 L26 -70 L0 -62 Z', 'kid0');
      g.r(-56, 20, 112, 34, 8, 'sponge'); g.p('M-56 26 Q-44 36 -34 26 Q-22 36 -12 26 Q0 36 10 26 Q22 36 34 26 Q46 36 56 26 V20 H-56 Z', 'cream');
      g.r(-42, -14, 84, 34, 8, done ? 'pink' : 'sponge'); g.p('M-42 -8 Q-30 2 -20 -8 Q-8 2 2 -8 Q14 2 24 -8 Q34 2 42 -8 V-14 H-42 Z', 'cream');
      g.r(-28, -46, 56, 32, 8, 'sponge');
      for (const x of [-14, 0, 14]) { g.r(x - 3, -60, 6, 14, 2, 'blue'); g.p(`M${x} -70 Q${x + 5} -62 ${x} -60 Q${x - 5} -62 ${x} -70 Z`, 'fire'); }
      g.e(0, 58, 70, 10, 'white');
    });
  }

  // ---------- oven controller (shared with "all at once") ----------
  function makeOven(zone) {
    return { zone, needle: 0, holds: [new Set(), new Set(), new Set()], latch: [false, false, false], state: 'idle', ready: false, burntUntil: 0, sweep: 4200 };
  }
  function holders(o) { let n = 0; for (let k = 0; k < K.kids; k++) if (o.holds[k].size || o.latch[k]) n++; return n; }
  // Everyone holds their own button at the same time: the fire lights and the needle climbs.
  // Letting go while the needle is in the green cooks it. Holding too long burns it.
  // Letting go too early just stops the fire, and the needle slowly falls back.
  function ovenTick(o, dt, cb) {
    if (o.state === 'done') return;
    if (o.state === 'burnt') { if (now() > o.burntUntil) { o.state = 'idle'; o.needle = 0; cb.reset && cb.reset(); } return; }
    const n = holders(o);
    if (n === K.kids) {
      o.needle = Math.min(1, o.needle + dt / o.sweep);
      if (o.state !== 'cooking') { o.state = 'cooking'; cb.cooking && cb.cooking(true); Sfx.sizzle(); }
      if (o.needle > o.zone[1]) burn(o, cb);
    } else {
      if (o.state === 'cooking') {
        o.state = 'idle'; cb.cooking && cb.cooking(false);
        if (o.needle >= o.zone[0] && o.needle <= o.zone[1]) {
          o.state = 'done';
          for (let k = 0; k < 3; k++) { o.holds[k].clear(); o.latch[k] = false; }
          cb.done();
          return;
        }
        cb.raw && cb.raw();
      }
      o.needle = Math.max(0, o.needle - dt / (o.sweep * 3));
    }
    const ready = o.state === 'cooking' && o.needle >= o.zone[0];
    if (ready !== o.ready) { o.ready = ready; for (const g of qa('.gauge')) g.classList.toggle('ready', ready); }
  }
  function burn(o, cb) {
    o.state = 'burnt'; o.burntUntil = now() + 1600; o.wasAll = false;
    for (let k = 0; k < 3; k++) { o.holds[k].clear(); o.latch[k] = false; }
    Sfx.burnt();
    cb.burnt && cb.burnt();
  }
  function gaugeHTML(zone) {
    const arc = (a0, a1, r) => {
      const p = a => [Math.cos(Math.PI + a * Math.PI) * r, Math.sin(Math.PI + a * Math.PI) * r];
      const [x0, y0] = p(a0), [x1, y1] = p(a1);
      return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    };
    const svg = Draw.custom('-60 -62 120 70', g => {
      g.p('M-56 0 A56 56 0 0 1 56 0 Z', 'white');
      g.l(arc(0, zone[0], 44), '#ffe48a', 16);
      g.l(arc(zone[0], zone[1], 44), '#8fd16a', 16);
      g.l(arc(zone[1], 1, 44), '#7a4a30', 16);
    });
    return `<div class="gauge">${svg}<div class="needle"></div></div>`;
  }
  function setNeedle(root, o) {
    const n = q('.needle', root);
    if (n) n.style.transform = `rotate(${-90 + o.needle * 180}deg)`;
  }

  // ---------- rendering ----------
  function el(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }

  function buildKitchen() {
    app.innerHTML = `
      <div class="kitchen">
        <header class="top">
          <button class="badge" id="badge" aria-label="Equipo"></button>
          <div class="tableStrip" id="tableStrip"></div>
          <div class="trophies" id="trophies"></div>
          <div class="status"><div class="eventMini" id="eventMini"></div><div class="netDot" id="netDot" title="Conexión"></div></div>
        </header>
        <main class="main" id="main">
          <section class="side s0" id="side0"></section>
          <section class="center">
            <div class="guestArea" id="guestArea"></div>
            <div class="stage" id="stage"></div>
          </section>
          <section class="side s1" id="side1"></section>
          <section class="side s2" id="side2"></section>
        </main>
      </div>
      <div id="overlay"></div>`;
    Net.onStatus(on => { const d = q('#netDot'); if (d) d.classList.toggle('off', !on); });
    let badgeTaps = 0, badgeTimer = null;
    q('#badge').addEventListener('click', () => {
      badgeTaps++;
      clearTimeout(badgeTimer);
      badgeTimer = setTimeout(() => { badgeTaps = 0; }, 900);
      if (badgeTaps >= 3) { badgeTaps = 0; changeTeam(); }
    });
    bindInput();
  }

  function renderAll(entering) {
    if (mode !== 'kitchen') return;
    renderTop();
    renderGuestArea(entering);
    renderStage();
    renderSides();
  }

  function renderTop() {
    const badge = q('#badge'); if (!badge) return;
    badge.innerHTML = pic('team', { id: K.gid, mood: 'happy' });
    const t = K.table;
    const seats = Array.from({ length: t.size }, (_, i) => {
      const g = t.seated[i];
      return `<div class="seat${g ? '' : ' empty'}">${g ? pic('guestHead', { id: g, mood: 'happy' }) : ''}</div>`;
    }).join('');
    q('#tableStrip').innerHTML = `<div class="tableArt">${pic('table', null, { par: 'none' })}</div><div class="seats">${seats}</div>`;
    q('#trophies').innerHTML = Array.from({ length: Math.min(t.trophies, 8) }, () => `<span>${pic('star', 'yellow')}</span>`).join('');
    const ev = srv && srv.event;
    const mini = q('#eventMini');
    if (ev && ev.type === 'giant' && !ev.complete) {
      const total = Math.max(1, (srv.groups || []).filter(g => g.online).length);
      mini.innerHTML = giantArt(false) + `<b>${ev.done.length}/${total}</b>`;
    } else if (ev && ev.type === 'mice') {
      mini.innerHTML = pic('mouse') + `<b>${ev.shooed}</b>`;
    } else mini.innerHTML = '';
  }

  function renderGuestArea(entering) {
    const area = q('#guestArea'); if (!area || !order) return;
    area.innerHTML = `<div class="guestWrap"><div class="candle" id="candle"${order.giant ? ' hidden' : ''}><div class="wax"><div class="flame">${pic('candleFlame')}</div></div></div><div class="guest${entering ? ' enter' : ''}" id="guestArt"></div></div><div class="bubble box" id="bubble"></div>`;
    renderGuestArt();
    renderBubble();
    updateCandle();
  }
  function renderGuestArt() {
    const g = q('#guestArt'); if (!g || !order) return;
    if (order.giant) { g.innerHTML = giantArt(false); return; }
    g.innerHTML = pic('guest', { id: order.guest, mood: currentMood() });
    g.dataset.mood = currentMood();
  }
  function updateCandle() {
    const c = q('#candle'); if (!c || !order || order.giant) return;
    const f = Math.max(0, order.left / order.patience);
    q('.wax', c).style.height = (8 + f * 80) + '%';
    c.classList.toggle('low', f < .3);
  }

  function chainHTML() {
    if (!order || order.stations.length < 2) return '';
    return `<div class="chain">${order.stations.map((s, i) => {
      const cls = i < order.idx ? 'done' : i === order.idx ? 'now' : '';
      return (i ? '<i></i>' : '') + `<span class="${cls}">${pic('machineIcon', STATION_ICON[s.memory ? 'memory' : s.type])}</span>`;
    }).join('')}</div>`;
  }

  function renderBubble() {
    const b = q('#bubble'); if (!b || !order) return;
    const st = station();
    let wants = '';
    if (st.type === 'counter' || st.type === 'memory') {
      const revealing = st.memory && now() < st.revealUntil;
      wants = st.recipe.map((ing, i) => {
        const c = `var(--kid${owner(ing, st.kind)})`;
        const cls = i < st.placed ? 'done' : i === st.placed ? 'now' : '';
        if (st.memory && !revealing && i >= st.placed) return `<span class="chip card ${i === st.placed ? 'now' : ''}" style="--c:${c}">${pic('star', 'yellow')}</span>`;
        return `<span class="chip ${cls}" style="--c:${c}">${pic('ing', { id: ing })}${i < st.placed ? `<span class="mark">${pic('check')}</span>` : ''}</span>`;
      }).join('');
      if (st.memory && revealing) wants += `<div class="revealBar"><b id="revealBar"></b></div>`;
      if (st.memory && !revealing) wants += `<button class="peek" data-act="peek" aria-label="Mirar la receta">${pic('eye')}</button>`;
    } else if (st.type === 'oven') {
      wants = `<span class="chip">${pic('machineIcon', 2)}</span><span class="chip now" style="--c:var(--gold)">${itemArt(st.item, true)}</span>`;
    } else if (st.type === 'repeat') {
      wants = Array.from({ length: st.target }, () => `<span class="mini">${pic('ing', { id: st.item })}</span>`).join('');
    } else if (st.type === 'robot') {
      wants = `<span class="chip">${pic('robot')}</span><span class="chip">${pic('fridge')}</span><span class="chip now" style="--c:var(--gold)">${pic('ing', { id: st.item })}</span>`;
    } else if (st.type === 'belt') {
      wants = `<span class="chip">${pic('bowl')}</span>` + Array.from({ length: st.target }, (_, i) => st.caught[i]
        ? `<span class="mini">${pic('fruit', st.caught[i])}</span>`
        : `<span class="mini" style="opacity:.25;filter:grayscale(1)">${pic('fruit', KID_COLOR_ART[i % K.kids])}</span>`).join('');
    } else if (st.type === 'pattern') {
      wants = `<span class="chip">${pic('machineIcon', 7)}</span>`;
    }
    b.innerHTML = chainHTML() + `<div class="wants">${wants}</div>`;
  }

  function itemArt(item, cooked) {
    if (item === 'carne') return pic('ing', { id: 'carne', raw: !cooked });
    if (item === 'tostado') return pic('ing', { id: cooked ? 'tostado' : 'pan' });
    if (item === 'cookie') return pic('ing', { id: 'cookie' });
    return pic('ing', { id: 'bizcochuelo' });
  }

  function sideEl(k) { return q('#side' + k); }

  function renderSides() {
    const main = q('#main'); if (!main) return;
    main.classList.toggle('k3', K.kids === 3);
    q('#side2').hidden = K.kids !== 3;
    const st = station();
    for (let k = 0; k < K.kids; k++) {
      const s = sideEl(k);
      s.style.setProperty('--c', `var(--kid${k})`);
      s.innerHTML = `<div class="kidFace">${pic('kid', k)}</div><div class="controls" id="ctl${k}">${st ? controlsFor(st, k) : ''}</div>`;
    }
    updateTurns();
    if (mouse) renderShoo();
  }

  function guideHand(show) { return show ? `<span class="hand">${pic('pointer')}</span>` : ''; }

  function controlsFor(st, k) {
    const guide = needsGuide(st.memory ? 'memory' : st.type);
    if (st.type === 'counter' || st.type === 'memory') {
      const mine = BINS[st.kind].filter((_, i) => i % K.kids === k);
      const next = st.recipe[st.placed];
      // While the memory card is showing, the ingredients turn grey: it is time to look, not to tap.
      const looking = st.memory && now() < st.revealUntil;
      return mine.map(ing => `<button class="ctl${looking ? ' wait' : st.memory && now() < (st.backUntil || 0) ? ' back' : ''}" data-act="ing" data-id="${ing}" aria-label="${ing}">${pic('ing', { id: ing })}${guide && ing === next && !looking ? guideHand(true) : ''}</button>`).join('');
    }
    if (st.type === 'oven') {
      return `<button class="ctl big" data-hold="${k}" data-ctx="station" aria-label="Mantener apretado">${pic('hand', ['#ffd2c4', '#cfe2fb', '#cdeccf'][k])}${guide ? guideHand(true) : ''}</button>`;
    }
    if (st.type === 'repeat') {
      const leverOwner = K.kids === 3 ? 2 : 0;
      let h = '';
      if (k === 0) h += `<button class="ctl" data-act="mold" aria-label="Poner en el molde">${pic('ing', { id: st.item })}${guide && !st.inMold ? guideHand(true) : ''}</button>`;
      if (k === 1) h += `<button class="ctl" data-act="dial" aria-label="Girar la perilla">${dialArt(st.dial, st.item)}${guide && st.inMold && st.dial !== st.target ? guideHand(true) : ''}</button>`;
      if (k === leverOwner) h += `<button class="ctl" data-act="lever" aria-label="Palanca">${leverArt()}${guide && st.inMold && st.dial === st.target ? guideHand(true) : ''}</button>`;
      return h;
    }
    if (st.type === 'robot') {
      const dirs = k === 0 ? ['L', 'R'] : k === 1 ? ['U', 'D'] : [];
      let h = dirs.map((d, i) => `<button class="ctl" data-act="arrow" data-dir="${d}" aria-label="Flecha">${pic('arrow', d)}${guide && k === 0 && i === 1 && !st.program.length ? guideHand(true) : ''}</button>`).join('');
      if (k === 2) h += `<button class="ctl" data-act="play" aria-label="Probar">${pic('play')}</button><button class="ctl" data-act="erase" aria-label="Borrar">${pic('erase')}</button>`;
      return h;
    }
    if (st.type === 'belt') {
      return `<button class="ctl big basketBtn" data-act="catch" data-kid="${k}" style="--fc:${FRUIT_TINT[k]}" aria-label="Atrapar">${basketArt(k)}${guide && k === 0 ? guideHand(true) : ''}</button>`;
    }
    if (st.type === 'pattern') {
      const mine = DECOS.filter((_, i) => i % K.kids === k);
      return mine.map(d => `<button class="ctl" data-act="deco" data-id="${d}">${decoArt(d)}</button>`).join('');
    }
    return '';
  }

  function dialArt(n, item) {
    return Draw.custom('-60 -60 120 120', g => {
      g.c(0, 0, 50, 'white');
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 3;
        g.c(Math.cos(a) * 38, Math.sin(a) * 38, 8, i < n ? 'kid1' : '#efe8dc');
      }
      g.c(0, 0, 22, 'steelDark');
      const a = -Math.PI / 2 + (n - 1) * Math.PI / 3;
      g.l(`M0 0 L${(Math.cos(a) * 24).toFixed(1)} ${(Math.sin(a) * 24).toFixed(1)}`, null, 6);
    });
  }
  function leverArt(pulled) {
    return Draw.custom('-60 -60 120 120', g => {
      g.r(-30, 30, 60, 22, 8, 'steelDark');
      g.at(0, 40, 1, () => { g.r(-6, -78, 12, 80, 5, 'steel'); g.c(0, -80, 16, 'red'); }, pulled ? 40 : -20);
    });
  }
  // Each basket shows every fruit of its colour, so kids see "all the red ones are mine", not just one fruit.
  function basketArt(k) {
    const fruits = KID_FRUITS[k];
    const spots = fruits.length === 3 ? [[-26, -20, .36], [26, -20, .36], [0, -32, .4]] : [[-15, -24, .42], [15, -24, .42]];
    return Draw.custom('-60 -60 120 120', g => {
      fruits.forEach((id, i) => g.at(spots[i][0], spots[i][1], spots[i][2], () => Draw.FRUIT[id](g)));
      g.p('M-50 0 H50 L40 48 H-40 Z', 'wood');
      g.l('M-44 16 H44 M-40 32 H40 M-20 0 L-16 48 M0 0 V48 M20 0 L16 48', '#a0703f', 2.5);
      g.l('M-40 0 Q0 -60 40 0', null, 5);
    });
  }
  function decoArt(d) {
    if (d === 'crema') return pic('ing', { id: 'crema' });
    if (d === 'chocolate') return pic('ing', { id: 'chocolate' });
    return pic('ing', { id: 'frutilla' });
  }

  function updateTurns() {
    const st = station();
    const turns = [false, false, false];
    if (st && !busy) {
      if (st.type === 'counter' || st.type === 'memory') {
        const next = st.recipe[st.placed];
        if (next && !(st.memory && now() < st.revealUntil)) turns[owner(next, st.kind)] = true;
      } else if (st.type === 'oven') { for (let k = 0; k < K.kids; k++) turns[k] = true; }
      else if (st.type === 'repeat') {
        if (!st.inMold) turns[0] = true;
        else if (st.dial !== st.target - st.tray && st.tray < st.target) turns[1] = true;
        else turns[K.kids === 3 ? 2 : 0] = true;
      } else if (st.type === 'pattern') {
        const need = st.seq[st.seq.length - st.missing + st.filled];
        if (need) turns[DECOS.indexOf(need) % K.kids] = true;
      } else if (st.type === 'belt') {
        const f = fruitInFrame(st);
        if (f) turns[f.kid] = true;
      }
    }
    for (let k = 0; k < 3; k++) { const s = sideEl(k); if (s) s.classList.toggle('turn', turns[k]); }
  }

  // ---------- stage per station ----------
  function renderStage() {
    const stage = q('#stage'); if (!stage || !order) return;
    const st = station();
    if (st.type === 'counter' || st.type === 'memory') renderCounter(stage, st);
    else if (st.type === 'oven') renderOven(stage, st);
    else if (st.type === 'repeat') renderRepeat(stage, st);
    else if (st.type === 'robot') renderRobot(stage, st);
    else if (st.type === 'belt') renderBelt(stage, st);
    else if (st.type === 'pattern') renderPattern(stage, st);
    if (mouse) stage.appendChild(mouse.el);
  }

  function layerName(ing, i, st) {
    if (ing === 'bun') return i === 0 ? 'bunBottom' : 'bunTop';
    return ing;
  }
  function renderCounter(stage, st, freshIndex) {
    const layers = st.recipe.slice(0, st.placed).map((ing, i) => `<div class="lay${i === st.placed - 1 && freshIndex ? '' : ' old'}">${pic('layer', { id: layerName(ing, i, st) })}</div>`).join('');
    const tray = st.carry && st.placed <= st.carryIndex ? `<div class="carryTray box">${pic('ing', { id: st.carry })}</div>` : '';
    stage.innerHTML = `<div class="counterArt"></div>${tray}<div class="plateStack" id="plateStack"><div class="plateArt">${pic('plate')}</div>${layers}</div>`;
  }

  function renderOven(stage, st) {
    const o = st.ctl;
    const cooked = o.state === 'done' || o.needle >= st.zone[0];
    const burnt = o.state === 'burnt';
    stage.innerHTML = `<div class="ovenStack">${gaugeHTML(st.zone)}<div class="ovenBox${o.state === 'cooking' ? ' cooking' : ''}" id="ovenBox">${pic('oven')}<div class="glow"></div><div class="inside">${burnt ? pic('smoke') : itemArt(st.item, cooked)}</div></div>${flamesHTML('station')}</div>`;
    setNeedle(stage, o);
    refreshHolds();
  }

  function renderRepeat(stage, st) {
    const slots = Array.from({ length: Math.max(st.target, st.tray) }, (_, i) => `<span class="${i < st.tray ? '' : 'slot'}">${i < st.tray ? pic('ing', { id: st.item }) : ''}</span>`).join('');
    stage.innerHTML = `<div class="machineWrap"><div class="machineArt" id="machineArt">${pic('machine')}
      <div class="mold">${st.inMold ? pic('ing', { id: st.item }) : ''}</div>
      <div class="dial">${dialArt(st.dial, st.item)}</div>
      <div class="lever" id="leverArt">${Draw.custom('-20 -100 40 110', g => { g.r(-6, -86, 12, 90, 5, 'steel'); g.c(0, -88, 14, 'red'); })}</div>
      </div><div class="trayRow box" id="trayRow">${slots}</div></div>`;
  }

  // Where the arrows placed so far would take the robot: footprints on the grid before pressing play,
  // a cross where it would bump, and a tick on the fridge when the plan gets there.
  function robotTrace(st) {
    const D = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
    const marks = {};
    let pos = st.start.slice(), reaches = false;
    for (const d of st.program) {
      const n = [pos[0] + D[d][0], pos[1] + D[d][1]];
      const out = n[0] < 0 || n[1] < 0 || n[0] >= st.cols || n[1] >= st.rows;
      const hit = st.obstacle && n[0] === st.obstacle[0] && n[1] === st.obstacle[1];
      if (out || hit) { marks[(hit ? n : pos).join()] = { bad: true, d }; break; }
      pos = n;
      if (n[0] === st.fridge[0] && n[1] === st.fridge[1]) { reaches = true; break; }
      marks[n.join()] = { d };
    }
    return { marks, reaches };
  }
  function renderRobot(stage, st) {
    const tr = st.running || st.got ? { marks: {}, reaches: false } : robotTrace(st);
    let cells = '';
    for (let r = 0; r < st.rows; r++) for (let c = 0; c < st.cols; c++) {
      let inner = '', cls = '';
      const m = tr.marks[c + ',' + r];
      if (c === st.fridge[0] && r === st.fridge[1]) { inner = pic('fridge', { item: st.got ? null : st.item }); cls = ' goal' + (tr.reaches ? ' reached' : ''); }
      else if (st.obstacle && c === st.obstacle[0] && r === st.obstacle[1]) inner = pic('box');
      else if (c === st.start[0] && r === st.start[1]) cls = ' home';
      if (m && m.bad) inner += '<span class="trace bad"></span>';
      else if (m) inner += `<span class="trace">${pic('arrow', m.d)}</span>`;
      cells += `<div class="cell${cls}">${inner}</div>`;
    }
    const slots = Array.from({ length: 6 }, (_, i) => {
      const d = st.program[i];
      return `<span class="${d ? '' : 'slot'}${i === st.step ? ' run' : ''}">${d ? pic('arrow', d) : ''}</span>`;
    }).join('');
    const center = K.kids === 2 ? `<button class="pbtn" data-act="erase" aria-label="Borrar">${pic('erase')}</button><button class="pbtn" data-act="play" aria-label="Probar">${pic('play')}${needsGuide('robot') && st.program.length >= 2 ? guideHand(true) : ''}</button>` : '';
    stage.innerHTML = `<div class="robotWrap"><div class="grid box" id="grid" style="grid-template-columns:repeat(${st.cols}, auto)">${cells}<div class="bot" id="bot"></div></div><div class="program">${slots}${center}</div></div>`;
    placeBot(st);
  }
  function placeBot(st) {
    const grid = q('#grid'), bot = q('#bot'); if (!grid || !bot) return;
    const cell = q('.cell', grid);
    const size = cell.offsetWidth, gap = 6, pad = 8 + 4;
    bot.style.width = size + 'px'; bot.style.height = size + 'px';
    bot.style.left = (pad - 4 + st.pos[0] * (size + gap)) + 'px';
    bot.style.top = (pad - 4 + st.pos[1] * (size + gap)) + 'px';
    bot.innerHTML = pic('robot', { mood: st.mood === 'dizzy' ? 'dizzy' : 'ok' }) + (st.got ? `<div style="position:absolute;right:-20%;top:-20%;width:55%;height:55%">${pic('ing', { id: st.item })}</div>` : '');
  }

  function renderBelt(stage, st) {
    const fill = Array.from({ length: st.target }, (_, i) => `<span class="${st.caught[i] ? '' : 'slot'}">${pic('fruit', st.caught[i] || 'apple')}</span>`).join('');
    stage.innerHTML = `<div class="beltWrap"><div class="beltLane" id="lane"><div class="beltArt">${pic('belt', null, { par: 'none' })}</div><div class="frame" id="frame"></div></div>
      <div class="bowlBox"><div class="bowlArt">${pic('bowl')}</div><div class="fill" id="bowlFill">${fill}</div></div></div>`;
    for (const f of st.fruits) { f.el = null; }
    st.fruits = [];
  }

  function renderPattern(stage, st) {
    const firstMissing = st.seq.length - st.missing;
    const decos = st.seq.map((d, i) => {
      if (i < firstMissing + st.filled) return `<span>${decoArt(d)}</span>`;
      return `<span class="miss${i === firstMissing + st.filled ? ' now' : ''}"></span>`;
    }).join('');
    stage.innerHTML = `<div class="counterArt"></div><div class="patternWrap"><div class="cakeArt">${pic('cakeBase')}</div><div class="decos">${decos}</div></div>`;
  }

  // ---------- input ----------
  function bindInput() {
    const root = app;
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('pointerdown', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.hold !== undefined) { e.preventDefault(); holdDown(b, e); return; }
      if (b.dataset.holdall !== undefined) { e.preventDefault(); holdAllForTesting(b.dataset.holdall); return; }
      if (b.dataset.shoo !== undefined) { e.preventDefault(); shoo(+b.dataset.shoo, b); return; }
      if (b.dataset.act) { e.preventDefault(); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 110); act(b.dataset.act, b); }
    });
    root.addEventListener('pointerup', holdUp);
    root.addEventListener('pointercancel', holdUp);
    root.addEventListener('click', e => {
      // keyboard activation (Enter/Space) arrives as a click without a pointer
      const b = e.target.closest('button');
      if (!b || e.detail !== 0) return;
      if (b.dataset.act) act(b.dataset.act, b);
      else if (b.dataset.hold !== undefined) { const o = ovenFor(b); if (o) { const k = +b.dataset.hold; o.latch[k] = !o.latch[k]; refreshHolds(); } }
    });
  }

  function blocked() { return overlayMode === 'handsUp' || overlayMode === 'waiting' || overlayMode === 'arrival' || overlayMode === 'final' || overlayMode === 'celebrate'; }

  function act(name, btn) {
    if (blocked() || busy || !order) return;
    const st = station();
    if (overlayMode === 'allAtOnce') return;
    if (name === 'ing') return tapIngredient(st, btn.dataset.id, btn);
    if (name === 'peek') { if (st.memory) { st.revealUntil = now() + 2200; order.left -= order.patience * .1; Sfx.tap(); renderBubble(); renderSides(); } return; }
    if (name === 'mold') return repeatMold(st, btn);
    if (name === 'dial') return repeatDial(st);
    if (name === 'lever') return repeatLever(st);
    if (name === 'arrow') return robotArrow(st, btn.dataset.dir);
    if (name === 'erase') return robotErase(st);
    if (name === 'play') return robotPlay(st);
    if (name === 'catch') return beltCatch(st, +btn.dataset.kid, btn);
    if (name === 'deco') return patternTap(st, btn.dataset.id, btn);
  }

  // counter
  function tapIngredient(st, ing, btn) {
    if (st.type !== 'counter' && st.type !== 'memory') return;
    if (st.memory && now() < st.revealUntil) return;
    const want = st.recipe[st.placed];
    if (ing === want) {
      st.placed++;
      Sfx.plop();
      markGuided(st.memory ? 'memory' : 'counter');
      renderCounter(q('#stage'), st, true);
      renderBubble(); renderSides();
      if (st.placed >= st.recipe.length) { busy = true; setTimeout(() => { busy = false; stationDone(); }, 650); }
    } else {
      bounceOff(btn, pic('ing', { id: ing }));
      mistake();
      // Memory: after two wrong tries the card shows again, so they learn to remember instead of guessing.
      if (st.memory) {
        st.wrong = (st.wrong || 0) + 1;
        if (st.wrong >= 2) {
          st.wrong = 0;
          setTimeout(() => {
            if (station() !== st) return;
            st.revealUntil = now() + 2600 + st.recipe.length * 300;
            st.revealShown = true;
            renderBubble(); renderSides();
          }, 500);
        }
      }
    }
  }
  function bounceOff(btn, art) {
    const a = btn.getBoundingClientRect();
    const t = (q('#plateStack') || q('#stage')).getBoundingClientRect();
    const f = document.createElement('div');
    f.className = 'fly';
    f.innerHTML = art;
    Object.assign(f.style, { left: t.left + t.width / 2 - a.width / 2 + 'px', top: t.top + 'px', width: a.width + 'px', height: a.width + 'px' });
    document.body.appendChild(f);
    requestAnimationFrame(() => f.classList.add('bounce'));
    setTimeout(() => f.remove(), 850);
  }

  // repeat machine
  function repeatMold(st, btn) {
    if (st.type !== 'repeat' || st.working) return;
    if (st.inMold) { btn.classList.add('dim'); setTimeout(() => btn.classList.remove('dim'), 300); Sfx.tick(); return; }
    st.inMold = true; Sfx.plop();
    renderStage(); renderSides();
  }
  function repeatDial(st) {
    if (st.type !== 'repeat' || st.working) return;
    st.dial = st.dial % 6 + 1;
    Sfx.tick();
    renderStage(); renderSides();
  }
  function repeatLever(st) {
    if (st.type !== 'repeat' || st.working) return;
    const lever = q('#leverArt');
    if (lever) lever.classList.add('pulled');
    Sfx.clunk();
    if (!st.inMold) {
      const m = q('#machineArt'); if (m) { m.classList.add('shake'); setTimeout(() => m.classList.remove('shake'), 650); }
      setTimeout(() => lever && lever.classList.remove('pulled'), 400);
      return;
    }
    st.working = true;
    markGuided('repeat');
    let made = 0;
    const tick = () => {
      if (made >= st.dial) {
        st.working = false;
        if (lever) lever.classList.remove('pulled');
        if (st.tray === st.target) { busy = true; setTimeout(() => { busy = false; stationDone(); }, 700); }
        else if (st.tray > st.target) {
          mistake();
          setTimeout(() => { st.tray = 0; renderStage(); renderSides(); }, 900);
        }
        renderSides();
        return;
      }
      made++; st.tray++;
      Sfx.pop(made);
      const row = q('#trayRow');
      if (row) {
        const slots = Array.from({ length: Math.max(st.target, st.tray) }, (_, i) => `<span class="${i < st.tray ? (i === st.tray - 1 ? 'new' : '') : 'slot'}">${i < st.tray ? pic('ing', { id: st.item }) : ''}</span>`).join('');
        row.innerHTML = slots;
      }
      setTimeout(tick, 260);
    };
    setTimeout(tick, 250);
  }

  // robot
  function robotArrow(st, d) {
    if (st.type !== 'robot' || st.running || st.got) return;
    if (st.program.length >= 6) return;
    st.program.push(d); Sfx.tap();
    renderStage(); renderSides();
  }
  function robotErase(st) {
    if (st.type !== 'robot' || st.running || st.got) return;
    st.program.pop(); Sfx.tick();
    renderStage(); renderSides();
  }
  function robotPlay(st) {
    if (st.type !== 'robot' || st.running || st.got || !st.program.length) return;
    st.running = true; st.pos = st.start.slice(); st.mood = 'ok';
    markGuided('robot');
    const D = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
    let i = 0;
    const back = (fail) => {
      setTimeout(() => {
        st.pos = st.start.slice(); st.mood = 'ok'; st.step = -1; st.running = false;
        renderStage();
      }, fail ? 1300 : 1100);
    };
    const step = () => {
      if (blocked()) { setTimeout(step, 300); return; }
      if (i >= st.program.length) {
        st.step = -1;
        Sfx.yuck(); setMood('wait', 1200);
        back(false);
        return;
      }
      st.step = i;
      const [dc, dr] = D[st.program[i]];
      const n = [st.pos[0] + dc, st.pos[1] + dr];
      const out = n[0] < 0 || n[1] < 0 || n[0] >= st.cols || n[1] >= st.rows;
      const hit = st.obstacle && n[0] === st.obstacle[0] && n[1] === st.obstacle[1];
      renderStage();
      if (out || hit) {
        st.mood = 'dizzy'; Sfx.bump();
        const bot = q('#bot'); placeBot(st); if (bot) bot.classList.add('bump');
        mistake();
        back(true);
        return;
      }
      st.pos = n; Sfx.step();
      placeBot(st);
      if (n[0] === st.fridge[0] && n[1] === st.fridge[1]) {
        st.got = true; st.step = -1;
        setTimeout(() => { Sfx.ding(); renderStage(); setTimeout(() => { st.running = false; stationDone(); }, 900); }, 350);
        return;
      }
      i++;
      setTimeout(step, 520);
    };
    renderStage();
    setTimeout(step, 300);
  }

  // fruit belt
  function fruitInFrame(st) {
    const frame = q('#frame'); const lane = q('#lane');
    if (!frame || !lane) return null;
    const fr = frame.getBoundingClientRect();
    for (const f of st.fruits) {
      if (f.state !== 'move' || !f.el) continue;
      const r = f.el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      if (cx > fr.left && cx < fr.right) return f;
    }
    return null;
  }
  function beltCatch(st, k, btn) {
    if (st.type !== 'belt') return;
    const f = fruitInFrame(st);
    if (!f) { btn.classList.add('dim'); setTimeout(() => btn.classList.remove('dim'), 250); Sfx.tick(); return; }
    markGuided('belt');
    if (f.kid === k) {
      f.state = 'caught';
      st.caught.push(f.id);
      Sfx.pop(st.caught.length % 6);
      const bowl = q('#bowlFill');
      if (bowl && f.el) {
        const a = f.el.getBoundingClientRect(), b = bowl.getBoundingClientRect();
        f.el.style.transition = 'transform .45s ease-in, opacity .45s';
        f.el.style.transform = `translate(${f.x + (b.left + b.width / 2) - (a.left + a.width / 2)}px, ${b.top - a.top}px) scale(.4)`;
        f.el.style.opacity = '0';
        const e = f.el; setTimeout(() => e.remove(), 500);
      }
      setTimeout(() => {
        const fill = q('#bowlFill');
        if (fill) fill.innerHTML = Array.from({ length: st.target }, (_, i) => `<span class="${st.caught[i] ? '' : 'slot'}">${pic('fruit', st.caught[i] || 'apple')}</span>`).join('');
        renderBubble();
      }, 450);
      if (st.caught.length >= st.target) { busy = true; setTimeout(() => { busy = false; stationDone(); }, 900); }
    } else {
      f.state = 'splat';
      if (f.el) f.el.innerHTML = pic('splat', Draw.FRUIT_COLOR[f.id] === 'green' ? 'green' : Draw.FRUIT_COLOR[f.id] === 'yellow' ? 'yellow' : 'red');
      Sfx.splat();
      mistake();
      const e = f.el; setTimeout(() => e && e.remove(), 700);
    }
  }
  function beltTick(st, dt) {
    const lane = q('#lane'); if (!lane) return;
    const w = lane.clientWidth;
    st.speed = w / (4600 - K.skill * 350);
    st.spawnIn -= dt;
    if (st.spawnIn <= 0 && st.caught.length + st.fruits.filter(f => f.state === 'move').length < st.target + 3) {
      st.spawnIn = 1500 - K.skill * 120 + rnd(-200, 300);
      let kid = ri(0, K.kids - 1);
      if (kid === st.lastColor && Math.random() < .5) kid = ri(0, K.kids - 1);
      st.lastColor = kid;
      const id = pick(KID_FRUITS[kid]);
      const e = document.createElement('div');
      e.className = 'fruit';
      e.style.setProperty('--fc', FRUIT_TINT[kid]);
      e.innerHTML = pic('fruit', id);
      lane.appendChild(e);
      const f = { id, kid, el: e, x: w, state: 'move' };
      e.style.transform = `translateX(${w}px)`;
      st.fruits.push(f);
    }
    // The fruit inside the dashed frame grows and glows in its colour: that is the one to catch now.
    const frame = q('#frame');
    const fl = frame ? frame.offsetLeft - frame.offsetWidth / 2 : -1, fr = frame ? fl + frame.offsetWidth : -1;
    for (const f of st.fruits) {
      if (f.state !== 'move' || !f.el) continue;
      f.x -= st.speed * dt;
      f.el.style.transform = `translateX(${f.x}px)`;
      const cx = f.x + f.el.offsetWidth / 2;
      f.el.classList.toggle('inFrame', cx > fl && cx < fr);
      if (f.x < -f.el.offsetWidth) { f.state = 'gone'; f.el.remove(); }
    }
    st.fruits = st.fruits.filter(f => f.state === 'move' || f.state === 'caught' || f.state === 'splat');
    if (st.fruits.length > 30) st.fruits = st.fruits.slice(-30);
  }

  // pattern
  function patternTap(st, d, btn) {
    if (st.type !== 'pattern') return;
    const need = st.seq[st.seq.length - st.missing + st.filled];
    if (d === need) {
      st.filled++; Sfx.plop();
      renderStage(); renderSides();
      if (st.filled >= st.missing) { busy = true; setTimeout(() => { busy = false; stationDone(); }, 700); }
    } else { bounceOff(btn, decoArt(d)); mistake(); }
  }

  // oven holds
  function ovenFor(btn) {
    if (btn.dataset.ctx === 'all') return allOven;
    const st = station();
    return st && st.type === 'oven' ? st.ctl : null;
  }
  const pointerOwner = new Map();
  function holdDown(btn, e) {
    if (blocked() && overlayMode !== 'allAtOnce') return;
    const o = ovenFor(btn); if (!o || o.state === 'burnt' || o.state === 'done') return;
    const k = +btn.dataset.hold;
    if (e.pointerType === 'mouse') { o.latch[k] = !o.latch[k]; }
    else {
      o.holds[k].add(e.pointerId);
      pointerOwner.set(e.pointerId, { o, k });
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    Sfx.tap();
    refreshHolds();
  }
  function holdUp(e) {
    const p = pointerOwner.get(e.pointerId);
    if (!p) return;
    pointerOwner.delete(e.pointerId);
    p.o.holds[p.k].delete(e.pointerId);
    refreshHolds();
  }
  // Test rooms (anything but the school's "1ro") get a button that presses every kid's side at once,
  // so the oven can be tried from a computer without a touch screen.
  const TEST_ROOM = Net.sala !== '1ro';
  function flamesHTML(ctx) {
    const test = TEST_ROOM ? `<button class="testBoth" data-holdall="${ctx}">${pic('hand', '#ffd2c4')}${pic('hand', '#cfe2fb')}<small>prueba: apretar todos</small></button>` : '';
    return `<div class="flames" data-ctx="${ctx}">${Array.from({ length: K.kids }, (_, k) => `<span data-k="${k}" style="--c:var(--kid${k})"></span>`).join('')}</div>${test}`;
  }
  function holdAllForTesting(ctx) {
    const o = ctx === 'all' ? allOven : (station() && station().type === 'oven' ? station().ctl : null);
    if (!o || o.state === 'done') return;
    const on = !o.latch.slice(0, K.kids).every(Boolean);
    for (let k = 0; k < K.kids; k++) o.latch[k] = on;
    Sfx.tap();
    refreshHolds();
  }
  function refreshHolds() {
    for (const b of qa('[data-hold]')) {
      const o = ovenFor(b); const k = +b.dataset.hold;
      b.classList.toggle('on', Boolean(o && (o.holds[k].size || o.latch[k])));
    }
    for (const f of qa('.flames span')) {
      const ctx = f.parentNode.dataset.ctx;
      const o = ctx === 'all' ? allOven : (station() && station().type === 'oven' ? station().ctl : null);
      const k = +f.dataset.k;
      f.classList.toggle('lit', Boolean(o && (o.holds[k].size || o.latch[k] || o.state === 'done')));
    }
  }
  const stationOvenCb = {
    cooking(on) { const box = q('#ovenBox'); if (box) box.classList.toggle('cooking', on); },
    done() { markGuided('oven'); Sfx.ding(); refreshHolds(); const st = station(); renderOven(q('#stage'), st); busy = true; setTimeout(() => { busy = false; stationDone(); }, 800); },
    burnt() { mistake(); refreshHolds(); const st = station(); renderOven(q('#stage'), st); },
    reset() { const st = station(); if (st && st.type === 'oven') renderOven(q('#stage'), st); },
    raw() { const box = q('#ovenBox'); if (box) { box.classList.remove('cooking'); } Sfx.tick(); }
  };

  // ---------- mice ----------
  function miceActive() {
    const ev = srv && srv.event;
    return ev && ev.type === 'mice' && Date.now() < Net.localTime(ev.until);
  }
  function spawnMouse() {
    const e = document.createElement('div');
    e.className = 'mouseRun';
    e.innerHTML = pic('mouse');
    mouse = { el: e, at: now(), presses: [0, 0, 0] };
    const stage = q('#stage'); if (stage) stage.appendChild(e);
    Sfx.squeak();
    renderShoo();
  }
  function renderShoo() {
    for (let k = 0; k < K.kids; k++) {
      const s = sideEl(k); if (!s) continue;
      let sh = q('.shoo', s);
      if (!mouse) { if (sh) sh.remove(); continue; }
      if (!sh) { sh = document.createElement('div'); sh.className = 'shoo'; s.appendChild(sh); }
      const on = now() - mouse.presses[k] < 900;
      sh.innerHTML = `<button data-shoo="${k}" class="${on ? 'on' : ''}" aria-label="Espantar">${shooArt(k)}</button>`;
    }
  }
  function shooArt(k) {
    return Draw.custom('-70 -70 140 140', g => {
      g.at(-14, -12, .9, () => Draw.ART.hand(g, ['#ffd2c4', '#cfe2fb', '#cdeccf'][k]), -18);
      g.l('M34 -44 q8 -8 16 0 M40 -30 q8 -8 16 0 M28 -58 q8 -8 16 0', null, 3);
      g.at(20, 44, .5, () => Draw.ART.mouse(g));
    });
  }
  function shoo(k) {
    if (!mouse) return;
    const t = now();
    mouse.presses[k] = t;
    Sfx.tap();
    const all = Array.from({ length: K.kids }, (_, i) => t - mouse.presses[i] < 900).every(Boolean);
    if (all) {
      const m = mouse; mouse = null;
      m.el.classList.add('flee'); Sfx.squeak(); Sfx.go();
      setTimeout(() => m.el.remove(), 700);
      Net.send({ type: 'miceShooed', gid: K.gid, n: 1 });
      nextMouseAt = t + rnd(5000, 9000);
      renderShoo();
    } else { renderShoo(); setTimeout(renderShoo, 950); }
  }
  function mouseTick(t) {
    if (!miceActive()) {
      if (mouse) { mouse.el.remove(); mouse = null; renderShoo(); }
      return;
    }
    if (!mouse && t > nextMouseAt && order && !busy) spawnMouse();
    if (mouse && t - mouse.at > 8000) {
      const m = mouse; mouse = null;
      if (order && order.patience !== Infinity) order.left -= order.patience * .15;
      m.el.classList.add('flee'); Sfx.squeak();
      setTimeout(() => m.el.remove(), 700);
      nextMouseAt = t + rnd(5000, 9000);
      renderShoo();
    }
  }

  // ---------- overlays ----------
  function overlay(html, cls) {
    const o = q('#overlay'); if (!o) return;
    o.className = 'overlay' + (cls ? ' ' + cls : '');
    o.innerHTML = html;
    o.hidden = false;
  }
  function closeOverlay() { const o = q('#overlay'); if (o) { o.hidden = true; o.innerHTML = ''; } overlayMode = null; }

  function showArrival(phase) {
    overlayMode = 'arrival';
    overlay(`<div class="art drop">${pic('gift', { k: 'kid1' })}</div>`);
    Sfx.whoosh();
    setTimeout(() => {
      if (overlayMode !== 'arrival') return;
      overlay(`<div class="art open">${pic('machineIcon', phase)}</div><div class="sparkles" id="sparkles"></div>`);
      Sfx.fanfare();
      sparkles();
    }, 1300);
    setTimeout(() => {
      if (overlayMode !== 'arrival') return;
      closeOverlay();
      featurePhase = phase;
      // Replace the current order if nobody touched it yet, so the new machine shows up now.
      if (order && !busy && order.idx === 0 && untouched(station())) newOrder();
      afterOverlay();
    }, 3600);
  }
  function untouched(st) {
    if (!st) return true;
    if (st.type === 'counter' || st.type === 'memory') return st.placed === 0;
    if (st.type === 'oven') return st.ctl.needle === 0;
    if (st.type === 'repeat') return !st.inMold && st.tray === 0;
    if (st.type === 'robot') return !st.program.length;
    if (st.type === 'belt') return !st.caught.length;
    if (st.type === 'pattern') return st.filled === 0;
    return false;
  }
  function sparkles() {
    const s = q('#sparkles'); if (!s) return;
    s.innerHTML = Array.from({ length: 10 }, () => `<span style="left:${rnd(15, 85)}%;top:${rnd(15, 80)}%;animation-delay:${rnd(0, .8)}s">${pic('sparkle')}</span>`).join('');
  }
  function confetti(n) {
    const c = document.createElement('div');
    c.className = 'confetti';
    const keys = ['kid0', 'kid1', 'kid2', 'yellow', 'pink', 'purple'];
    c.innerHTML = Array.from({ length: n || 50 }, () => `<span style="left:${rnd(0, 100)}%;animation-duration:${rnd(2, 3.6)}s;animation-delay:${rnd(0, .8)}s">${pic('confettiStar', pick(keys))}</span>`).join('');
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 4800);
  }

  function showAllAtOnce(ev) {
    if (!allOven || allOven.evStart !== ev.startedAt) {
      allOven = makeOven([.5, .72]);
      allOven.sweep = 5000;
      allOven.evStart = ev.startedAt;
      allOven.sent = Boolean(K.allSent[ev.startedAt]);
      if (allOven.sent) allOven.state = 'done';
      allOven.view = null;
    }
    overlayMode = 'allAtOnce';
    const goLocal = Net.localTime(ev.goAt);
    const left = Math.ceil((goLocal - Date.now()) / 1000);
    let viewKey;
    if (ev.complete) viewKey = 'complete';
    else if (allOven.state === 'done') viewKey = 'waitOthers';
    else if (left > 0) viewKey = 'count' + left;
    else viewKey = 'hold';
    if (allOven.view === viewKey && viewKey === 'hold') { setNeedle(q('#overlay'), allOven); return; }
    if (allOven.view === viewKey) return;
    allOven.view = viewKey;
    const doneTeams = new Set(ev.done || []);
    const teams = (srv.groups || []).filter(g => g.online).map(g => `<span class="${doneTeams.has(g.id) ? '' : 'off'}">${pic('team', { id: g.id, mood: 'happy' })}</span>`).join('');
    if (viewKey === 'complete') {
      overlay(`<div class="art open">${giantArt(true)}</div><div class="row">${teams}</div>`);
      confetti(70); Sfx.fanfare();
      return;
    }
    if (viewKey === 'waitOthers') {
      overlay(`<div class="art">${pic('check')}</div><div class="row">${teams}</div>`);
      return;
    }
    if (viewKey.startsWith('count')) {
      overlay(`<div class="countdown">${left}</div><div class="art" style="width:min(40vw,34vh)">${pic('oven', { hot: false })}</div><div class="row">${teams}</div>`);
      Sfx.tick();
      return;
    }
    const holds = Array.from({ length: K.kids }, (_, k) => `<button class="ctl big" style="--c:var(--kid${k})" data-hold="${k}" data-ctx="all" aria-label="Mantener apretado">${pic('hand', ['#ffd2c4', '#cfe2fb', '#cdeccf'][k])}</button>`).join('');
    overlay(`<div class="ovenStack">${gaugeHTML(allOven.zone)}<div class="ovenBox" id="allOvenBox">${pic('oven', { hot: true })}<div class="glow"></div></div>${flamesHTML('all')}</div><div class="holds">${holds}</div>`);
    refreshHolds();
    Sfx.go();
    setNeedle(q('#overlay'), allOven);
    refreshHolds();
  }
  const allOvenCb = {
    cooking(on) { const b = q('#allOvenBox'); if (b) b.classList.toggle('cooking', on); },
    done() {
      Sfx.ding(); confetti(30);
      const ev = srv && srv.event;
      if (ev && ev.type === 'allAtOnce') { K.allSent[ev.startedAt] = true; persist(); }
      Net.send({ type: 'allAtOnceDone', gid: K.gid });
      allOven.view = null;
      if (ev) showAllAtOnce(ev);
    },
    burnt() { allOven.view = null; const b = q('#allOvenBox'); if (b) b.insertAdjacentHTML('beforeend', `<div class="smoke">${pic('smoke')}</div>`); refreshHolds(); },
    reset() { allOven.view = null; },
    raw() { Sfx.tick(); }
  };

  function showFinal() {
    overlayMode = 'final';
    const heads = K.servedLog.slice(-36).map(g => `<span>${pic('guestHead', { id: g, mood: 'happy' })}</span>`).join('');
    overlay(`<div class="art open" style="aspect-ratio:1;width:min(30vw,30vh)">${pic('team', { id: K.gid, mood: 'happy' })}</div><div class="row">${heads}</div><div class="big">${srv ? srv.plates : ''}</div>`);
    confetti(80); Sfx.fanfare();
    setTimeout(() => confetti(60), 1500);
  }

  function afterOverlay() {
    // Re-evaluate what should be on screen after an overlay closes.
    if (srv) onState(srv);
    else renderAll();
  }

  // ---------- server state ----------
  // A new class on the server (automatic reset or the teacher's restart) clears this kitchen's progress.
  // If the team was dropped, the new kids pick their animal again.
  function resetLocalProgress() {
    K.table = { size: 5, seated: [], trophies: 0 };
    K.servedLog = []; K.skill = 0; K.seenPhase = 0; K.guided = []; K.doneCount = {};
    K.giantSent = {}; K.allSent = {}; K.lastPhase = 1;
  }
  function onState(s) {
    srv = s;
    if (s.classId && s.classId !== K.classId) {
      const first = !K.classId;
      K.classId = s.classId;
      if (!first) {
        resetLocalProgress();
        persist();
        if (mode === 'kitchen') {
          const kept = (s.groups || []).some(g => g.id === K.gid);
          if (!kept) { changeTeam(); return; }
          order = null;
          buildKitchen();
        }
      } else persist();
    }
    if (mode === 'pick') { renderPicker(); return; }
    if (mode !== 'kitchen') return;
    offlineSince = 0;
    if (s.phase !== K.lastPhase) { K.lastPhase = s.phase; persist(); }
    if (!K.seenPhase) { K.seenPhase = s.phase; persist(); }

    if (s.final) { if (overlayMode !== 'final') showFinal(); return; }
    if (overlayMode === 'final') closeOverlay();

    if (s.handsUp) {
      if (overlayMode !== 'handsUp') { overlayMode = 'handsUp'; overlay(`<div class="art">${pic('raisedHands')}</div>`); Sfx.tick(); }
      return;
    }
    if (overlayMode === 'handsUp') closeOverlay();

    if (!s.started) {
      if (overlayMode !== 'waiting') { overlayMode = 'waiting'; overlay(`<div class="art open" style="aspect-ratio:1;width:min(34vw,34vh)">${pic('team', { id: K.gid, mood: 'happy' })}</div><div class="sub">Esperando al profe</div>`); }
      return;
    }
    if (overlayMode === 'waiting') closeOverlay();

    if (overlayMode === 'arrival') return;
    if (s.phase > K.seenPhase) {
      K.seenPhase = s.phase; persist();
      const PHASE_STATION = { 2: 'oven', 3: 'repeat', 4: 'memory', 5: 'robot', 6: 'belt' };
      if (s.phase >= 2 && !offStations().has(PHASE_STATION[s.phase])) { showArrival(s.phase); return; }
    }

    const ev = s.event;
    if (ev && ev.type === 'allAtOnce') { showAllAtOnce(ev); return; }
    if (overlayMode === 'allAtOnce') { closeOverlay(); allOven = null; }

    if (ev && ev.type === 'giant' && ev.complete && !celebrateFor[ev.startedAt]) {
      celebrateFor[ev.startedAt] = true;
      overlayMode = 'celebrate';
      const teams = (s.groups || []).filter(g => g.online).map(g => `<span>${pic('team', { id: g.id, mood: 'happy' })}</span>`).join('');
      overlay(`<div class="art open">${giantArt(true)}</div><div class="row">${teams}</div>`);
      confetti(70); Sfx.fanfare();
      setTimeout(() => { if (overlayMode === 'celebrate') { closeOverlay(); afterOverlay(); } }, 4200);
      return;
    }
    if (overlayMode === 'celebrate') return;

    if (!order) newOrder();
    else if (giantWanted() && !busy && !order.giant && order.idx === 0 && untouched(station())) newOrder();
    renderTop();
  }

  // ---------- main loop ----------
  // Measure the first seconds of play; if this computer draws slowly, switch to light drawings for good.
  const perf = { start: 0, frames: 0, done: document.documentElement.classList.contains('lite') };
  function checkPerf(t) {
    if (perf.done || mode !== 'kitchen' || document.hidden) return;
    if (!perf.start) { perf.start = t; perf.frames = 0; return; }
    perf.frames++;
    if (t - perf.start < 5000) return;
    perf.done = true;
    const fps = perf.frames / ((t - perf.start) / 1000);
    if (fps < 24) {
      document.documentElement.classList.add('lite');
      try { localStorage.setItem('cocina-lite', '1'); } catch (e) { /* ignore */ }
    }
  }
  function frame() {
    const t = now();
    const dt = Math.min(100, t - lastFrame);
    lastFrame = t;
    checkPerf(t);
    if (mode === 'kitchen') {
      // play offline if the server never answered
      if (!srv && offlineSince && Date.now() - offlineSince > 5000 && !order) { closeOverlay(); newOrder(); }
      if (overlayMode === 'allAtOnce' && allOven && srv && srv.event && srv.event.type === 'allAtOnce') {
        showAllAtOnce(srv.event);
        if (allOven.view === 'hold') { ovenTick(allOven, dt, allOvenCb); setNeedle(q('#overlay'), allOven); }
      } else if (!blocked() && order && overlayMode === null) {
        const st = station();
        if (!busy && order.patience !== Infinity) {
          order.left -= dt;
          if (order.left <= 0) { order.left = 0; guestLeaves(); }
        }
        if (st && !busy) {
          if (st.type === 'oven') { ovenTick(st.ctl, dt, stationOvenCb); setNeedle(q('#stage'), st.ctl); }
          if (st.type === 'belt') { beltTick(st, dt); updateTurns(); }
          if (st.memory && st.revealUntil) {
            const bar = q('#revealBar');
            const total = 4000 + st.recipe.length * 400;
            if (bar) bar.style.transform = `scaleX(${Math.max(0, (st.revealUntil - t) / total)})`;
            if (t >= st.revealUntil && st.revealShown !== false) { st.revealShown = false; st.backUntil = t + 500; renderBubble(); renderSides(); }
            if (t < st.revealUntil) st.revealShown = true;
          }
        }
        mouseTick(t);
        if (Math.floor(t / 400) !== Math.floor((t - dt) / 400)) {
          updateCandle();
          const m = currentMood();
          const g = q('#guestArt');
          if (g && !order.giant && g.dataset.mood !== m) renderGuestArt();
        }
      }
    }
    requestAnimationFrame(frame);
  }

  // ---------- picker ----------
  function showPicker() {
    mode = 'pick';
    Net.connect('role=picker&cid=' + K.cid);
    renderPicker();
  }
  function renderPicker() {
    const taken = new Set((srv && srv.groups || []).filter(g => g.online && g.cid !== K.cid).map(g => g.id));
    app.innerHTML = `<div class="pick"><h1>¿Qué equipo son?</h1><div class="teams">${Draw.TEAMS.map(id => `<button class="box${taken.has(id) ? ' taken' : ''}" data-team="${id}" aria-label="${id}">${pic('team', { id, mood: 'happy' })}</button>`).join('')}</div></div>`;
    qa('[data-team]').forEach(b => b.addEventListener('click', () => { K.gid = b.dataset.team; Sfx.plop(); showKidsPick(); }));
  }
  function showKidsPick() {
    mode = 'kids';
    const faces = n => Array.from({ length: n }, (_, i) => `<span class="face">${pic('kid', i)}</span>`).join('');
    app.innerHTML = `<div class="pick"><div class="chosen">${pic('team', { id: K.gid, mood: 'happy' })}</div><h1>¿Cuántos son en esta compu?</h1>
      <div class="kidsPick"><button class="box" data-kids="2" aria-label="Dos">${faces(2)}</button><button class="box" data-kids="3" aria-label="Tres">${faces(3)}</button></div>
      <button class="backBtn" id="back" aria-label="Volver">${pic('arrowBare', 'L', { sw: 3 })}</button></div>`;
    qa('[data-kids]').forEach(b => b.addEventListener('click', () => { K.kids = +b.dataset.kids; Sfx.yum(); enterKitchen(); }));
    q('#back').addEventListener('click', () => { K.gid = null; showPicker(); });
  }
  function changeTeam() {
    K.gid = null; order = null; persist();
    closeOverlay();
    showPicker();
  }
  function enterKitchen() {
    mode = 'kitchen';
    persist();
    buildKitchen();
    offlineSince = Date.now();
    Net.connect(`role=kitchen&gid=${K.gid}&cid=${K.cid}`);
    Net.send({ type: 'join', gid: K.gid, kids: K.kids, cid: K.cid });
    order = null;
    if (srv) onState(srv);
  }

  Net.onState(onState);
  if (K.gid) enterKitchen(); else showPicker();
  requestAnimationFrame(frame);

  // test hook for automated checks
  window.__kitchen = {
    get order() { return order; }, get K() { return K; }, station, get overlay() { return overlayMode; },
    force(id) { forcedTemplate = id; busy = false; newOrder(); }
  };
})();
