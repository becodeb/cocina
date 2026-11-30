// Connection to the classroom server: one SSE stream for state, POST for actions.
// Actions from kitchens are queued in localStorage, so a dropped connection never loses a plate.
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const sala = (params.get('sala') || '1ro').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || '1ro';
  const QKEY = 'cocina-queue-' + sala;

  let es = null;
  let streamQuery = '';
  let retryMs = 1000;
  let retryTimer = null;
  let state = null;
  let online = false;
  const listeners = [];
  const statusListeners = [];

  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
    return val;
  }

  function setOnline(v) {
    if (online === v) return;
    online = v;
    statusListeners.forEach(f => f(v));
  }

  function connect(query) {
    if (query !== undefined) streamQuery = query;
    if (es) { es.close(); es = null; }
    clearTimeout(retryTimer);
    const src = new EventSource('/api/stream?sala=' + encodeURIComponent(sala) + (streamQuery ? '&' + streamQuery : ''));
    es = src;
    src.onopen = () => { retryMs = 1000; setOnline(true); flush(); };
    src.onmessage = e => {
      try {
        const s = JSON.parse(e.data);
        s.recvAt = Date.now();
        state = s;
        setOnline(true);
        listeners.forEach(f => f(s));
      } catch (err) { /* ignore malformed frame */ }
    };
    src.onerror = () => {
      setOnline(false);
      src.close();
      if (es === src) es = null;
      retryTimer = setTimeout(() => connect(), retryMs);
      retryMs = Math.min(retryMs * 2, 15000);
    };
  }

  async function post(body) {
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ sala }, body))
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  let flushing = false;
  let flushTimer = null;
  async function flush() {
    if (flushing) return;
    flushing = true;
    try {
      let q = store(QKEY) || [];
      while (q.length) {
        const item = q[0];
        let r;
        try { r = await post(item); } catch (e) { r = null; }
        if (!r || r.status >= 500) { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 3000); break; }
        q = (store(QKEY) || []).slice(1);
        store(QKEY, q);
      }
    } finally { flushing = false; }
  }

  // Kitchen actions: queued and retried until the server accepts them.
  function send(action) {
    const q = store(QKEY) || [];
    q.push(action);
    if (q.length > 300) q.splice(0, q.length - 300);
    store(QKEY, q);
    flush();
  }

  // Elapsed class seconds, interpolated between server frames.
  function elapsed(s) {
    s = s || state;
    if (!s) return 0;
    if (!s.started || s.paused || s.final) return s.elapsed;
    return s.elapsed + (Date.now() - s.recvAt) / 1000;
  }
  // Server timestamp converted to this computer's clock.
  function localTime(serverTs, s) {
    s = s || state;
    if (!s) return serverTs;
    return serverTs - s.serverNow + s.recvAt;
  }

  setInterval(flush, 5000);

  window.Net = {
    sala, connect, post, send, flush, elapsed, localTime, store,
    onState(f) { listeners.push(f); if (state) f(state); },
    onStatus(f) { statusListeners.push(f); f(online); },
    get state() { return state; },
    get online() { return online; }
  };
})();
