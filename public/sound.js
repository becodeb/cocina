// Tiny WebAudio synth: every sound is generated, nothing to download.
(function () {
  'use strict';
  let ac = null;
  let muted = false;
  function ctx() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    return ac;
  }
  document.addEventListener('pointerdown', () => { const a = ctx(); if (a && a.state === 'suspended') a.resume(); }, true);

  function tone(f, dur, type, vol, when, to) {
    if (muted) return;
    const a = ctx(); if (!a) return;
    const t0 = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || .12, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0); o.stop(t0 + dur + .05);
  }
  function noise(dur, vol, when, freq) {
    if (muted) return;
    const a = ctx(); if (!a) return;
    const t0 = a.currentTime + (when || 0);
    const len = Math.max(1, Math.floor(a.sampleRate * dur));
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1200;
    const g = a.createGain(); g.gain.value = vol || .2;
    src.connect(f).connect(g).connect(a.destination);
    src.start(t0);
  }

  window.Sfx = {
    set muted(v) { muted = v; },
    get muted() { return muted; },
    plop() { tone(320, .12, 'sine', .2, 0, 640); },
    tap() { tone(600, .05, 'triangle', .06); },
    yuck() { tone(190, .35, 'sawtooth', .07, 0, 110); },
    yum() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .18, 'triangle', .12, i * .08)); },
    sad() { tone(440, .3, 'sine', .1, 0, 300); tone(300, .45, 'sine', .1, .3, 190); },
    bump() { tone(150, .2, 'square', .08, 0, 80); noise(.12, .15, 0, 400); },
    splat() { noise(.25, .3, 0, 700); tone(200, .15, 'sine', .1, 0, 90); },
    sizzle() { noise(.5, .06, 0, 3000); },
    ding() { tone(1320, .4, 'sine', .14); tone(1760, .5, 'sine', .08, .06); },
    burnt() { noise(.6, .2, 0, 500); tone(220, .5, 'sawtooth', .06, .1, 110); },
    clunk() { tone(140, .12, 'square', .1); noise(.08, .2, 0, 900); },
    pop(i) { tone(500 + (i || 0) * 90, .1, 'sine', .14, 0, 900 + (i || 0) * 90); },
    step() { tone(420, .06, 'triangle', .05); },
    squeak() { tone(1500, .1, 'square', .04, 0, 2200); tone(1600, .09, 'square', .03, .13, 2400); },
    whoosh() { noise(.35, .12, 0, 1800); },
    fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, .22, 'triangle', .13, i * .13)); },
    tick() { tone(900, .05, 'square', .05); },
    go() { tone(660, .15, 'triangle', .15); tone(990, .3, 'triangle', .15, .15); }
  };
})();
