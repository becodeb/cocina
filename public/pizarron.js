// Projector board plus the teacher's control panel.
(function () {
  'use strict';
  Draw.defs();
  const pic = Draw.pic;
  const q = s => document.querySelector(s);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];

  const TEAM_COLOR = {
    fox: '#f28c38', frog: '#7fcf6a', panda: '#9aa3ad', chick: '#ffd84a', octopus: '#c58be0', lion: '#e8923a', rabbit: '#ffb3c1',
    turtle: '#8bbf5a', dino: '#6cc4a1', cat: '#b9b1a8', monkey: '#a8714a', owl: '#a7825c', bee: '#f5c400'
  };
  const PHASE_NAMES = ['Mesada', 'Horno de a dos', 'Máquina de repetir', 'Receta de memoria', 'Robot ayudante', 'Cinta de frutas', 'Todo mezclado'];
  // Machines the teacher can switch off (index in PHASE_NAMES / machine icon number, station id).
  const SWITCHES = [[2, 'oven'], [3, 'repeat'], [4, 'memory'], [5, 'robot'], [6, 'belt'], [7, 'pattern']];
  const SWITCH_NAMES = { pattern: '¿Cómo sigue?' };

  const TKEY = 'cocina-teacher-' + Net.sala;
  let token = Net.store(TKEY);
  if (!token) { token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); Net.store(TKEY, token); }
  let isTeacher = false;
  let s = null;
  let lastPhase = 0;
  let lastPlates = -1;
  let evKey = '';
  let celebrated = {};
  let confirmRestart = false;

  async function claim(force) {
    try {
      const r = await Net.post({ type: 'claimTeacher', token, force: Boolean(force) });
      isTeacher = Boolean(r.data && r.data.ok);
    } catch (e) { isTeacher = false; }
    renderPanel();
  }

  async function teacher(type, extra) {
    if (!isTeacher) await claim();
    try { await Net.post(Object.assign({ type, token }, extra || {})); } catch (e) { /* the SSE update will show the result */ }
    Sfx.tap();
  }

  // ---------- render ----------
  // State can arrive many times a second; drawing at most once a second keeps an old projector computer responsive.
  let renderTimer = null, lastRender = 0;
  function render() {
    if (!s || renderTimer) return;
    renderTimer = setTimeout(() => { renderTimer = null; lastRender = Date.now(); renderNow(); }, Math.max(0, 1000 - (Date.now() - lastRender)));
  }
  function renderNow() {
    if (!s) return;
    renderMachines();
    renderParty();
    renderThermo();
    renderTeams();
    renderEvent();
    q('#handsBadge').hidden = !s.handsUp;
    if (s.handsUp) q('#handsBadge').innerHTML = pic('raisedHands');
    if (!q('#panel').hidden) renderPanel();
  }

  let lastOffKey = '';
  function renderMachines() {
    const offKey = (s.disabled || []).join();
    if (s.phase === lastPhase && offKey === lastOffKey && q('#machines').children.length) return;
    lastOffKey = offKey;
    const prev = lastPhase;
    lastPhase = s.phase;
    q('#machines').innerHTML = [1, 2, 3, 4, 5, 6, 7].map(i => `<span class="${i > s.phase ? 'locked' : ''}${i === s.phase && prev && prev < s.phase ? ' new' : ''}" title="${PHASE_NAMES[i - 1]}" data-off="${SWITCHES.some(([n, id]) => n === i && (s.disabled || []).includes(id)) ? 1 : 0}">${pic('machineIcon', i)}</span>`).join('');
    if (prev && prev < s.phase) Sfx.fanfare();
  }

  function renderParty() {
    if (s.plates === lastPlates) return;
    lastPlates = s.plates;
    const recent = s.recent || [];
    const row = q('#guestsRow');
    const fit = Math.max(3, Math.floor(row.clientWidth / (row.clientHeight * 1.08)));
    const guests = [];
    for (let i = recent.length - 1; i >= 0 && guests.length < fit; i--) guests.push(recent[i].guest);
    q('#guestsRow').innerHTML = guests.reverse().map(g => Draw.GUESTS.includes(g) ? `<span>${pic('guestHead', { id: g, mood: 'happy' })}</span>` : '').join('');
    if (!q('#bigTable').innerHTML) q('#bigTable').innerHTML = pic('table', null, { par: 'none' });
    const grid = q('#platesGrid');
    const cols = Math.max(1, Math.floor(grid.clientWidth / Math.max(70, grid.clientWidth / 12)));
    const rowsFit = Math.max(1, Math.floor(grid.clientHeight / ((grid.clientWidth / cols) * 76 / 124 + 8)));
    const show = recent.slice(-cols * rowsFit);
    grid.innerHTML = show.map(p => `<span style="--c:${TEAM_COLOR[p.gid] || '#ccc'}">${pic('dish', p.dish)}</span>`).join('');
  }

  // The thermometer fills per class size (about 25 plates per connected kitchen). When it is full the
  // class earns a big star, the tube empties and starts again, so it never stalls at the top.
  let lastFulls = null;
  function renderThermo() {
    const teams = Math.max(1, (s.groups || []).filter(g => g.online).length);
    const max = Math.max(50, Math.min(400, Math.round(teams * 25 / 10) * 10));
    const fulls = Math.floor(s.plates / max);
    const level = (s.plates - fulls * max) / max;
    const box = q('#thermo');
    if (!box.innerHTML) {
      box.innerHTML = `<div class="fulls" id="fulls"></div><div class="tube"><div class="fillBar" id="fillBar"></div><div class="marks" id="marks"></div></div><div class="num" id="tNum"></div>`;
    }
    q('#fillBar').style.height = (level * 100) + '%';
    q('#tNum').textContent = s.plates;
    q('#marks').innerHTML = [.25, .5, .75].map(m => `<span class="${level >= m ? 'on' : ''}" style="bottom:${m * 100}%">${pic('star', 'yellow')}</span>`).join('');
    q('#fulls').innerHTML = Array.from({ length: Math.min(fulls, 6) }, () => `<span>${pic('star', 'yellow')}</span>`).join('');
    if (lastFulls !== null && fulls > lastFulls) { confetti(120); Sfx.fanfare(); }
    lastFulls = fulls;
  }

  let lastTeamsKey = '';
  function renderTeams() {
    const key = (s.groups || []).map(g => `${g.id}:${g.online ? 1 : 0}:${g.plates}`).join(',');
    if (key === lastTeamsKey) return;
    lastTeamsKey = key;
    const byId = Object.fromEntries((s.groups || []).map(g => [g.id, g]));
    q('#teamsRow').innerHTML = Draw.TEAMS.map(id => {
      const g = byId[id];
      const on = g && g.online;
      return `<div class="t${on ? '' : ' off'}"><div class="f">${pic('team', { id, mood: 'happy' })}</div>${g ? g.plates : ''}</div>`;
    }).join('');
  }

  function onlineTeams() { return (s.groups || []).filter(g => g.online); }

  function renderEvent() {
    const o = q('#evOverlay');
    const ev = s.event;
    let key = 'none';
    if (s.final) key = 'final';
    else if (ev && ev.type === 'giant') key = 'giant-' + (ev.complete ? 'done' : (ev.done || []).length + '-' + onlineTeams().length);
    else if (ev && ev.type === 'mice') key = 'mice-' + ev.shooed;
    else if (ev && ev.type === 'allAtOnce') {
      const left = Math.ceil((Net.localTime(ev.goAt) - Date.now()) / 1000);
      key = 'all-' + (ev.complete ? 'done' : left > 0 ? 'c' + left : 'go-' + (ev.done || []).length);
    }
    if (key === evKey) return;
    evKey = key;
    if (key === 'none') { o.hidden = true; o.innerHTML = ''; return; }
    o.hidden = false;
    const teams = onlineTeams();
    if (key === 'final') {
      o.innerHTML = `<div class="title">¡Felices vacaciones, 1ro!</div><div class="bigNum">${s.plates}</div>
        <div class="missingRow">${teams.map(g => `<span>${pic('team', { id: g.id, mood: 'happy' })}</span>`).join('')}</div>`;
      if (!celebrated.final) { celebrated.final = true; confetti(100); Sfx.fanfare(); setTimeout(() => confetti(80), 1600); }
      return;
    }
    if (ev.type === 'giant') {
      const done = new Set(ev.done || []);
      const floors = teams.map((g, i) => {
        const has = done.has(g.id);
        const w = 62 - i * (34 / Math.max(1, teams.length));
        const h = Math.min(8, 46 / Math.max(1, teams.length));
        return `<div class="floor${has ? '' : ' miss'}" style="--c:${TEAM_COLOR[g.id]};width:${w}vh;--h:${h}vh">${has ? `<span>${pic('team', { id: g.id, mood: 'happy' })}</span>` : ''}</div>`;
      }).join('');
      const missing = teams.filter(g => !done.has(g.id)).map(g => `<span>${pic('team', { id: g.id, mood: 'wait' })}</span>`).join('');
      if (ev.complete) {
        o.innerHTML = `<div class="title">¡La torta gigante está lista!</div><div class="tower">${floors.replace(/ miss/g, '')}</div>`;
        if (!celebrated[ev.startedAt]) { celebrated[ev.startedAt] = true; confetti(90); Sfx.fanfare(); }
      } else {
        o.innerHTML = `<div class="title">La torta gigante</div><div class="tower"><div class="plate">${pic('plate', null, { par: 'none' })}</div>${floors}</div><div class="missingRow">${missing}</div>`;
        if (done.size) Sfx.plop();
      }
      return;
    }
    if (ev.type === 'mice') {
      o.innerHTML = `<div class="title">¡Ratones en la cocina!</div><div class="mouseBig">${pic('mouse')}</div><div class="bigNum">${ev.shooed}</div>`;
      return;
    }
    if (ev.type === 'allAtOnce') {
      const left = Math.ceil((Net.localTime(ev.goAt) - Date.now()) / 1000);
      const done = new Set(ev.done || []);
      const row = `<div class="missingRow">${teams.map(g => `<span style="${done.has(g.id) ? '' : 'opacity:.25;filter:grayscale(1)'}">${pic('team', { id: g.id, mood: done.has(g.id) ? 'happy' : 'neutral' })}</span>`).join('')}</div>`;
      if (ev.complete) {
        o.innerHTML = `<div class="title">¡Todos juntos!</div><div class="bigArt">${pic('oven', { hot: true })}</div>${row}`;
        if (!celebrated[ev.startedAt]) { celebrated[ev.startedAt] = true; confetti(90); Sfx.fanfare(); }
      } else if (left > 0) {
        o.innerHTML = `<div class="title">Todos a la vez</div><div class="bigNum">${left}</div>${row}`;
        Sfx.tick();
      } else {
        o.innerHTML = `<div class="title">¡Ahora! ¡Todos juntos!</div><div class="bigArt">${pic('oven', { hot: true })}</div>${row}`;
        if (key.endsWith('-0')) Sfx.go(); else Sfx.plop();
      }
    }
  }

  function confetti(n) {
    const c = document.createElement('div');
    c.className = 'confetti';
    const keys = ['kid0', 'kid1', 'kid2', 'yellow', 'pink', 'purple'];
    c.innerHTML = Array.from({ length: n }, () => `<span style="left:${rnd(0, 100)}%;animation-duration:${rnd(2.4, 4)}s;animation-delay:${rnd(0, 1)}s">${pic('confettiStar', pick(keys))}</span>`).join('');
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 5600);
  }

  function tickClock() {
    if (s) {
      // With a real bell time the clock counts down to the end of the class; otherwise it counts up.
      const e = s.endAt && s.started ? Math.max(0, Math.floor((Net.localTime(s.endAt) - Date.now()) / 1000)) : Math.floor(Net.elapsed(s));
      const m = Math.floor(e / 60), sec = e % 60;
      const c = q('#clock');
      c.textContent = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
      c.classList.toggle('paused', !s.started || s.paused);
      if (s.event && s.event.type === 'allAtOnce') renderEvent();
    }
  }

  // ---------- teacher panel ----------
  function renderPanel() {
    const p = q('#panel');
    if (p.hidden) return;
    const origin = location.origin;
    const sala = Net.sala;
    const kitchenUrl = `${origin}/${sala === '1ro' ? '' : '?sala=' + sala}`;
    const boardUrl = `${origin}/pizarron${sala === '1ro' ? '' : '?sala=' + sala}`;
    if (!isTeacher) {
      p.innerHTML = `<button class="close" data-p="close" aria-label="Cerrar">${pic('erase')}</button><h2>Botones del profe</h2>
        <p>Esta sala ya la maneja otra compu.</p>
        <div class="row"><button class="pb main" data-p="takeover">Manejar la clase desde esta compu</button></div>
        <p class="note">O usá una sala nueva: el pizarrón en <code>${origin}/pizarron?sala=otra</code> y las compus en <code>${origin}/?sala=otra</code>.</p>`;
      return;
    }
    const st = s || {};
    const teams = Draw.TEAMS.map(id => { const g = (st.groups || []).find(x => x.id === id); return `<span class="${g && g.online ? '' : 'off'}">${pic('team', { id, mood: 'happy' })}</span>`; }).join('');
    const startBtn = !st.started ? `<button class="pb main" data-p="start">Empezar la clase</button>`
      : st.paused ? `<button class="pb main" data-p="resume">Seguir el reloj</button>` : `<button class="pb" data-p="pause">Pausar el reloj</button>`;
    p.innerHTML = `<button class="close" data-p="close" aria-label="Cerrar">${pic('erase')}</button>
      <h2>Botones del profe</h2>
      <div class="row"><b>Clase</b>${startBtn}
        <button class="pb${st.handsUp ? ' on' : ''}" data-p="hands"><span class="ic">${pic('raisedHands')}</span>${st.handsUp ? 'Seguir jugando' : 'Manos arriba (pausar compus)'}</button></div>
      <div class="row"><b>Máquina</b>${PHASE_NAMES.map((n, i) => `<button class="pb${st.phase === i + 1 ? ' on' : ''}" data-p="phase" data-v="${i + 1}"><span class="ic">${pic('machineIcon', i + 1)}</span>${n}</button>`).join('')}</div>
      <div class="row"><b>Apagar máquinas</b>${SWITCHES.map(([i, id]) => { const off = (st.disabled || []).includes(id); return `<button class="pb${off ? ' offm' : ''}" data-p="toggle" data-v="${id}"><span class="ic">${pic('machineIcon', i)}</span>${SWITCH_NAMES[id] || PHASE_NAMES[i - 1]}${off ? ' (apagada)' : ''}</button>`; }).join('')}</div>
      <div class="row"><b>Eventos</b>
        <button class="pb" data-p="ev" data-v="giant"><span class="ic">${pic('machineIcon', 7)}</span>Torta gigante</button>
        <button class="pb" data-p="ev" data-v="mice"><span class="ic">${pic('mouse')}</span>Ratones</button>
        <button class="pb" data-p="ev" data-v="allAtOnce"><span class="ic">${pic('oven', { hot: true })}</span>Todos a la vez</button>
        <button class="pb" data-p="ev" data-v="final"><span class="ic">${pic('star', 'yellow')}</span>Gran final</button></div>
      <div class="row"><b>Equipos</b><div class="teamsMini">${teams}</div></div>
      <div class="row"><b>Compus</b><code>${kitchenUrl}</code></div>
      <div class="row"><b>Pizarrón</b><code>${boardUrl}</code></div>
      <p class="note">La clase arranca sola cuando entra el primer equipo y se ajusta al timbre (14:15, 15:20 y 16:10): el gran final llega 2 minutos antes y, 3 minutos después, las compus vuelven a elegir animal para el curso siguiente. En el medio llegan solas las máquinas y los eventos. Los botones de arriba sirven para adelantar o repetir algo. Para cambiar el equipo de una compu, tocá tres veces su animal arriba a la izquierda.</p>
      <div class="row"><b>Empezar de cero</b><button class="pb danger${confirmRestart ? ' on' : ''}" data-p="restart">${confirmRestart ? 'Tocá otra vez para reiniciar' : 'Reiniciar la clase'}</button></div>`;
  }

  q('#panel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.p;
    if (a !== 'restart') confirmRestart = false;
    if (a === 'close') { q('#panel').hidden = true; return; }
    if (a === 'takeover') { claim(true); return; }
    if (a === 'start') teacher('start');
    else if (a === 'pause') teacher('pause');
    else if (a === 'resume') teacher('resume');
    else if (a === 'hands') teacher('handsUp', { on: !(s && s.handsUp) });
    else if (a === 'phase') teacher('setPhase', { phase: Number(b.dataset.v) });
    else if (a === 'ev') teacher('trigger', { event: b.dataset.v });
    else if (a === 'toggle') teacher('toggleStation', { station: b.dataset.v });
    else if (a === 'restart') {
      if (!confirmRestart) { confirmRestart = true; renderPanel(); setTimeout(() => { confirmRestart = false; renderPanel(); }, 4000); return; }
      confirmRestart = false;
      teacher('restart');
      celebrated = {};
    }
  });
  q('#teacherBtn').innerHTML = Draw.custom('-60 -60 120 120', g => {
    g.at(0, 0, 1, () => { g.r(-12, -50, 24, 84, 4, 'yellow'); g.p('M-12 34 L12 34 L0 56 Z', 'crumb'); g.p('M-4 48 L4 48 L0 56 Z', 'ink'); g.r(-12, -56, 24, 12, 4, 'pink'); }, 35);
  });
  q('#teacherBtn').addEventListener('click', () => { const p = q('#panel'); p.hidden = !p.hidden; renderPanel(); });

  Net.onState(st => { s = st; render(); });
  Net.connect('role=board');
  claim();
  setInterval(tickClock, 500);
  window.addEventListener('resize', () => { lastPlates = -1; render(); });

  // The class starts on its own, so the panel stays closed until the teacher opens it with the pencil.

  window.__board = { get state() { return s; }, get isTeacher() { return isTeacher; } };
})();
