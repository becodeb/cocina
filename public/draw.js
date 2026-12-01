// Hand-drawn crayon art for La cocina de 1ro.
// Every picture is built as a list of shapes and painted in three passes:
// crayon fill (grainy), diagonal hatch texture, and a wobbly ink outline.
(function () {
  'use strict';
  // Light mode for slow computers: the crayon filters are the heaviest part of every drawing.
  // It turns on with ?lite (or by itself when a kitchen measures a slow frame rate) and ?lite=0 turns it off.
  try {
    const lp = new URLSearchParams(location.search).get('lite');
    if (lp === '0') localStorage.removeItem('cocina-lite');
    else if (lp !== null) localStorage.setItem('cocina-lite', '1');
    if (localStorage.getItem('cocina-lite') === '1') document.documentElement.classList.add('lite');
  } catch (e) { /* storage blocked: keep full drawings */ }

  const PAL = {
    ink: '#3b3631', paper: '#fbf7ee', white: '#ffffff', cream: '#fffaf0',
    kid0: '#ff7d63', kid1: '#5b9cf0', kid2: '#5fbf6a',
    bread: '#f2c27b', crust: '#d9a25a', crumb: '#f8deb0', seed: '#fff6e0',
    cheese: '#ffd65a', cheeseDark: '#f0b429', tomato: '#f26b5b', tomatoIn: '#ff9a8a',
    lettuce: '#8fd16a', lettuceDark: '#5fae46', patty: '#8a5238', raw: '#f0a3a3',
    sponge: '#f7d79a', choco: '#8a5a3c', chocoDark: '#6b4430', straw: '#f2607a', strawLeaf: '#6fbf5a',
    cookie: '#e0a660', chip: '#6b4430', cupcake: '#ffb3c1', cup: '#8cc4f0',
    wood: '#e7bb8c', woodDark: '#c99464', steel: '#dfe5ea', steelDark: '#aab6c1', glass: '#5a4a42',
    fire: '#ffb03b', flame: '#ffd65a', smoke: '#b9b4ae',
    red: '#f26b5b', green: '#8fd16a', yellow: '#ffd65a', pink: '#ffb3c1', blush: '#ff9aa2',
    blue: '#8cc4f0', purple: '#c59be6', orange: '#ffa552', brown: '#b9875c', grey: '#cfcac2', dark: '#4a4440',
    mouth: '#e0605a', tongue: '#ff9aa2'
  };

  // ---------- builder ----------
  function builder() {
    const S = [];
    let tf = '';
    const g = {
      S,
      at(x, y, s, fn, rot) {
        const prev = tf;
        tf = prev + ` translate(${x} ${y})` + (rot ? ` rotate(${rot})` : '') + (s && s !== 1 ? ` scale(${s})` : '');
        fn();
        tf = prev;
        return g;
      },
      add(tag, attrs, k) { S.push([tag, attrs + (tf ? ` transform="${tf.trim()}"` : ''), k]); return g; },
      c(cx, cy, r, k) { return g.add('circle', `cx="${cx}" cy="${cy}" r="${r}"`, k); },
      e(cx, cy, rx, ry, k) { return g.add('ellipse', `cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"`, k); },
      r(x, y, w, h, rx, k) { return g.add('rect', `x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"`, k); },
      p(d, k) { return g.add('path', `d="${d}"`, k); },
      l(d, color, w) { return g.add('path', `d="${d}"`, 'line' + (color ? ':' + color : ':') + (w ? ':' + w : '')); },
      dot(cx, cy, r) { return g.add('circle', `cx="${cx}" cy="${cy}" r="${r}"`, 'dot'); },
      pf(d) { return g.add('path', `d="${d}"`, 'dot'); }
    };
    return g;
  }

  // colour key: palette name or #hex, optional flags: "!" no texture, "~" no outline
  function parseKey(k) {
    if (k.startsWith('line')) {
      const [, color, w] = k.split(':');
      return { line: true, color: color || PAL.ink, w: w ? Number(w) : 0 };
    }
    if (k === 'dot') return { dot: true };
    const noTex = k.includes('!');
    const noLine = k.includes('~');
    const name = k.replace(/[!~]/g, '');
    return { fill: PAL[name] || name, noTex, noLine };
  }

  function paint(S, pass, sw) {
    let out = '';
    for (const [tag, attrs, k] of S) {
      const o = parseKey(k);
      if (pass === 'fill') {
        if (o.line) continue;
        out += `<${tag} ${attrs} fill="${o.dot ? PAL.ink : o.fill}"/>`;
      } else if (pass === 'tex') {
        if (o.line || o.dot || o.noTex) continue;
        out += `<${tag} ${attrs} fill="url(#crayonHatch)"/>`;
      } else {
        if (o.dot || o.noLine) continue;
        const w = o.line && o.w ? o.w : sw;
        const color = o.line ? o.color : PAL.ink;
        out += `<${tag} ${attrs} fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
      }
    }
    return out;
  }

  function render(S, vb, opts) {
    const o = opts || {};
    const sw = o.sw || 3;
    const cls = o.cls ? ` class="${o.cls}"` : '';
    const dots = S.filter(s => s[2] === 'dot');
    return `<svg${cls} viewBox="${vb}" aria-hidden="true" focusable="false" preserveAspectRatio="${o.par || 'xMidYMid meet'}">` +
      `<g filter="url(#crayonFill)">${paint(S, 'fill', sw)}</g>` +
      `<g>${paint(S, 'tex', sw)}</g>` +
      `<g filter="url(#crayonWobble)">${paint(S, 'line', sw)}${paint(dots, 'fill', sw)}</g></svg>`;
  }

  const cache = new Map();
  function pic(name, param, opts) {
    const key = name + '|' + JSON.stringify(param === undefined ? null : param) + '|' + JSON.stringify(opts || {});
    if (cache.has(key)) return cache.get(key);
    const art = ART[name];
    if (!art) throw new Error('no art ' + name);
    const g = builder();
    const vb = art(g, param) || '-60 -60 120 120';
    const svg = render(g.S, (opts && opts.vb) || vb, opts);
    cache.set(key, svg);
    return svg;
  }

  // Free drawing for dynamic pictures.
  function custom(vb, fn, opts) {
    const g = builder();
    fn(g);
    return render(g.S, vb, opts);
  }

  function defs() {
    if (document.getElementById('crayonDefs')) return;
    const d = document.createElement('div');
    d.innerHTML = `<svg id="crayonDefs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      <filter id="crayonWobble" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter>
      <filter id="crayonFill" x="-6%" y="-6%" width="112%" height="112%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="2" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1 1.2" result="holes"/><feComposite in="SourceGraphic" in2="holes" operator="in" result="c"/><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="7"/><feDisplacementMap in="c" scale="3"/></filter>
      <pattern id="crayonHatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><line x1="0" y1="0" x2="0" y2="9" stroke="#fff" stroke-opacity=".3" stroke-width="2.5"/></pattern>
    </defs></svg>`;
    document.body.prepend(d.firstChild);
  }

  // ---------- face helpers ----------
  function eyes(g, mood, y, sp, r) {
    r = r || 5;
    if (mood === 'happy') {
      g.l(`M${-sp - 7} ${y + 3} Q${-sp} ${y - 7} ${sp * -1 + 7} ${y + 3}`);
      g.l(`M${sp - 7} ${y + 3} Q${sp} ${y - 7} ${sp + 7} ${y + 3}`);
    } else if (mood === 'yuck') {
      g.l(`M${-sp - 6} ${y - 5} L${-sp + 5} ${y} L${-sp - 6} ${y + 5}`);
      g.l(`M${sp + 6} ${y - 5} L${sp - 5} ${y} L${sp + 6} ${y + 5}`);
    } else {
      g.dot(-sp, y, r); g.dot(sp, y, r);
      g.c(-sp + r * .35, y - r * .35, r * .32, 'white!~');
      g.c(sp + r * .35, y - r * .35, r * .32, 'white!~');
      if (mood === 'wait') {
        g.l(`M${-sp - 8} ${y - 12} L${-sp + 6} ${y - 9}`);
        g.l(`M${sp + 8} ${y - 12} L${sp - 6} ${y - 9}`);
      }
      if (mood === 'sad') {
        g.l(`M${-sp - 8} ${y - 9} L${-sp + 6} ${y - 13}`);
        g.l(`M${sp + 8} ${y - 9} L${sp - 6} ${y - 13}`);
        g.p(`M${sp + 3} ${y + 7} Q${sp + 9} ${y + 16} ${sp + 3} ${y + 19} Q${sp - 3} ${y + 16} ${sp + 3} ${y + 7} Z`, 'blue');
      }
    }
  }
  function mouth(g, mood, y, w) {
    w = w || 10;
    if (mood === 'happy') {
      g.p(`M${-w} ${y} Q0 ${y + w * 1.5} ${w} ${y} Z`, 'mouth');
      g.p(`M${-w * .45} ${y + w * .75} Q0 ${y + w * .35} ${w * .45} ${y + w * .75} Q0 ${y + w * 1.15} ${-w * .45} ${y + w * .75} Z`, 'tongue~');
    } else if (mood === 'yuck') {
      g.p(`M${-w * .2} ${y + 2} Q${w * .1} ${y + w * 1.4} ${w * .5} ${y + 2} Z`, 'tongue');
      g.l(`M${-w} ${y + 2} Q${-w * .66} ${y - 4} ${-w * .33} ${y + 2} T${w * .33} ${y + 2} T${w} ${y + 2}`);
    } else if (mood === 'sad') {
      g.l(`M${-w * .7} ${y + 5} Q0 ${y - 4} ${w * .7} ${y + 5}`);
    } else if (mood === 'wait') {
      g.l(`M${-w * .6} ${y + 2} L${w * .6} ${y + 2}`);
    } else {
      g.l(`M${-w * .7} ${y} Q0 ${y + w * .7} ${w * .7} ${y}`);
    }
  }
  function cheeks(g, y, sp, mood) {
    const k = mood === 'yuck' ? '#b5dd8a~' : 'blush~';
    g.c(-sp, y, 7, k); g.c(sp, y, 7, k);
  }
  function star(g, x, y, r, k) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 ? r * .45 : r;
      pts.push(`${(x + Math.cos(a) * rr).toFixed(1)} ${(y + Math.sin(a) * rr).toFixed(1)}`);
    }
    g.p('M' + pts.join(' L') + ' Z', k || 'yellow');
  }
  function petals(n, r1, r2, cx, cy) {
    let d = '';
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + .5) / n) * Math.PI * 2, a2 = ((i + 1) / n) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1];
      const p1 = [cx + Math.cos(a1) * r2, cy + Math.sin(a1) * r2];
      const p2 = [cx + Math.cos(a2) * r1, cy + Math.sin(a2) * r1];
      d += (i === 0 ? `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}` : '') + ` Q${p1[0].toFixed(1)} ${p1[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d + ' Z';
  }

  // ---------- team animals ----------
  const TEAM = {
    fox(g, m) {
      g.p('M-40 -14 L-34 -52 L-8 -32 Z', '#f28c38'); g.p('M-32 -22 L-30 -42 L-16 -31 Z', '#7a3f22~');
      g.p('M40 -14 L34 -52 L8 -32 Z', '#f28c38'); g.p('M32 -22 L30 -42 L16 -31 Z', '#7a3f22~');
      g.p('M-46 -12 Q-42 -38 0 -38 Q42 -38 46 -12 Q42 20 0 42 Q-42 20 -46 -12 Z', '#f28c38');
      g.p('M-34 4 Q-16 14 0 12 Q16 14 34 4 Q24 34 0 42 Q-24 34 -34 4 Z', 'white~');
      eyes(g, m, -8, 17); g.e(0, 22, 7, 5, 'ink'); mouth(g, m, 30, 7);
    },
    frog(g, m) {
      g.c(-22, -26, 17, '#7fcf6a'); g.c(22, -26, 17, '#7fcf6a');
      g.e(0, 6, 48, 34, '#7fcf6a');
      g.c(-22, -26, 10, 'white!'); g.c(22, -26, 10, 'white!');
      if (m === 'happy') { g.l('M-29 -24 Q-22 -32 -15 -24'); g.l('M15 -24 Q22 -32 29 -24'); }
      else { g.dot(-21, -25, 5); g.dot(23, -25, 5); }
      g.l('M-26 10 Q0 30 26 10'); cheeks(g, 10, 34, m);
      g.dot(-6, -2, 2); g.dot(6, -2, 2);
    },
    panda(g, m) {
      g.c(-32, -32, 15, 'dark'); g.c(32, -32, 15, 'dark');
      g.c(0, 0, 44, 'white');
      g.at(-17, -4, 1, () => g.e(0, 0, 11, 15, 'dark~'), -28);
      g.at(17, -4, 1, () => g.e(0, 0, 11, 15, 'dark~'), 28);
      if (m === 'happy') { g.l('M-22 -3 Q-17 -10 -12 -3', '#ffffff', 3); g.l('M12 -3 Q17 -10 22 -3', '#ffffff', 3); }
      else { g.c(-16, -4, 4.5, 'white!~'); g.c(16, -4, 4.5, 'white!~'); }
      g.e(0, 14, 7, 5, 'ink'); mouth(g, m, 22, 7); cheeks(g, 16, 28, m);
    },
    chick(g, m) {
      g.p('M-4 -42 Q-8 -56 4 -56 Q0 -48 6 -44 Q10 -56 18 -50 Q8 -46 8 -40 Z', '#ffc93c');
      g.c(0, 2, 44, '#ffd84a');
      g.p('M-11 6 L11 6 L0 20 Z', '#ff9b3d');
      eyes(g, m, -8, 17); cheeks(g, 10, 28, m);
      if (m === 'happy' || m === 'yuck' || m === 'sad') mouth(g, m === 'happy' ? 'neutral' : m, 26, 6);
    },
    octopus(g, m) {
      for (const x of [-30, -10, 10, 30]) g.p(`M${x - 8} 18 Q${x - 12} 40 ${x} 48 Q${x + 4} 42 ${x + 2} 36 Q${x + 9} 30 ${x + 8} 18 Z`, '#c58be0');
      g.p('M-42 24 Q-46 -46 0 -46 Q46 -46 42 24 Z', '#c58be0');
      g.c(-22, -28, 5, '#e3c3f2~'); g.c(24, -32, 4, '#e3c3f2~'); g.c(8, -38, 3, '#e3c3f2~');
      eyes(g, m, -2, 15); mouth(g, m, 10, 7); cheeks(g, 6, 28, m);
    },
    lion(g, m) {
      g.p(petals(12, 40, 54, 0, 0), '#e8923a');
      g.c(-26, -26, 10, '#ffd36b'); g.c(26, -26, 10, '#ffd36b');
      g.c(0, 2, 34, '#ffd36b');
      g.e(0, 16, 17, 12, '#fff1c9');
      eyes(g, m, -6, 13, 4.5); g.p('M-6 8 L6 8 L0 15 Z', 'dark'); mouth(g, m, 20, 6);
    },
    rabbit(g, m) {
      g.e(-17, -34, 10, 22, '#f3efe9'); g.e(-17, -32, 5, 15, 'pink~');
      g.e(17, -34, 10, 22, '#f3efe9'); g.e(17, -32, 5, 15, 'pink~');
      g.e(0, 8, 40, 35, '#f3efe9');
      eyes(g, m, 0, 15); g.e(0, 14, 5, 4, 'pink'); cheeks(g, 18, 26, m);
      g.r(-6, 22, 12, 9, 3, 'white!'); g.l('M0 22 V31');
      if (m !== 'neutral' && m !== 'happy') mouth(g, m, 34, 6);
    },
    turtle(g, m) {
      g.p('M-52 52 Q-50 10 0 8 Q50 10 52 52 Z', '#8bbf5a');
      g.l('M-30 50 L-22 26 L0 20 L22 26 L30 50 M-22 26 L-40 34 M22 26 L40 34 M0 20 V8');
      g.c(0, -14, 32, '#a6d77a');
      eyes(g, m, -18, 12, 4.5); mouth(g, m, -2, 7); cheeks(g, -6, 22, m);
    },
    dino(g, m) {
      for (const x of [-24, -8, 8, 24]) g.p(`M${x - 8} -34 L${x} -52 L${x + 8} -34 Z`, '#ffb04d');
      g.p('M-42 -4 Q-42 -40 0 -40 Q42 -40 42 -4 L42 16 Q42 42 0 42 Q-42 42 -42 16 Z', '#6cc4a1');
      eyes(g, m, -14, 17); g.dot(-7, 8, 2.5); g.dot(7, 8, 2.5);
      if (m === 'happy') { g.p('M-24 20 Q0 38 24 20 Z', 'mouth'); g.p('M-14 22 L-10 28 L-6 23 Z M6 23 L10 28 L14 22 Z', 'white!~'); }
      else mouth(g, m, 22, 12);
      cheeks(g, 6, 30, m);
    },
    cat(g, m) {
      g.p('M-40 -14 L-34 -50 L-10 -34 Z', '#b9b1a8'); g.p('M-32 -22 L-30 -40 L-18 -32 Z', 'pink~');
      g.p('M40 -14 L34 -50 L10 -34 Z', '#b9b1a8'); g.p('M32 -22 L30 -40 L18 -32 Z', 'pink~');
      g.e(0, 4, 45, 38, '#b9b1a8');
      g.l('M-8 -32 L-6 -22 M0 -34 V-23 M8 -32 L6 -22');
      eyes(g, m, -4, 17); g.p('M-6 10 L6 10 L0 16 Z', 'pink'); mouth(g, m, 20, 7);
      g.l('M-14 14 L-40 8 M-14 20 L-40 22 M14 14 L40 8 M14 20 L40 22');
    },
    monkey(g, m) {
      g.c(-42, 0, 15, '#a8714a'); g.c(-42, 0, 8, '#f1d2a8~');
      g.c(42, 0, 15, '#a8714a'); g.c(42, 0, 8, '#f1d2a8~');
      g.c(0, 0, 38, '#a8714a');
      g.p('M0 -10 Q-14 -28 -27 -12 Q-33 6 -24 20 Q-12 36 0 36 Q12 36 24 20 Q33 6 27 -12 Q14 -28 0 -10 Z', '#f1d2a8');
      eyes(g, m, -2, 12, 4.5); g.dot(-3, 12, 2); g.dot(3, 12, 2); mouth(g, m, 20, 9);
    },
    owl(g, m) {
      g.p('M-42 46 Q-50 -26 -34 -44 L-22 -32 Q0 -40 22 -32 L34 -44 Q50 -26 42 46 Z', '#a7825c');
      g.p('M-24 46 Q-28 14 0 12 Q28 14 24 46 Z', '#e9d3b0~');
      g.l('M-12 26 l4 4 l4 -4 M4 26 l4 4 l4 -4 M-4 36 l4 4 l4 -4');
      g.c(-17, -8, 16, 'white!'); g.c(17, -8, 16, 'white!');
      if (m === 'happy') { g.l('M-24 -6 Q-17 -14 -10 -6'); g.l('M10 -6 Q17 -14 24 -6'); }
      else if (m === 'yuck') { eyes(g, 'yuck', -8, 17); }
      else { g.dot(-16, -8, 6.5); g.dot(18, -8, 6.5); g.c(-14, -10, 2, 'white!~'); g.c(20, -10, 2, 'white!~'); }
      g.p('M-6 4 L6 4 L0 16 Z', '#ff9b3d');
    },
    bee(g, m) {
      g.at(-30, -26, 1, () => g.e(0, 0, 13, 20, '#e3f2ff'), -30);
      g.at(30, -26, 1, () => g.e(0, 0, 13, 20, '#e3f2ff'), 30);
      g.l('M-10 -38 Q-16 -50 -22 -54'); g.l('M10 -38 Q16 -50 22 -54'); g.dot(-22, -54, 4); g.dot(22, -54, 4);
      g.c(0, 4, 40, '#ffd84a');
      g.p('M-38 -8 Q0 -22 38 -8 L39 4 Q0 -10 -39 4 Z', 'dark~');
      eyes(g, m, 10, 14); mouth(g, m, 22, 7); cheeks(g, 20, 26, m);
    }
  };

  // ---------- guests (customers) ----------
  const GUEST = {
    bear(g, m) {
      g.c(-30, -32, 15, '#cf9f70'); g.c(30, -32, 15, '#cf9f70'); g.c(-30, -32, 7, '#a8784c~'); g.c(30, -32, 7, '#a8784c~');
      g.c(0, 0, 42, '#cf9f70'); g.e(0, 16, 18, 14, '#f3dfc4');
      eyes(g, m, -8, 16); g.e(0, 9, 6, 4.5, 'ink'); mouth(g, m, 18, 7); cheeks(g, 8, 28, m);
    },
    pig(g, m) {
      g.p('M-40 -18 L-34 -46 L-14 -34 Z', '#ffb3c1'); g.p('M40 -18 L34 -46 L14 -34 Z', '#ffb3c1');
      g.c(0, 0, 42, '#ffc4cf');
      g.e(0, 12, 15, 11, '#ff9fb3'); g.e(-5, 12, 2.5, 4, 'dark~'); g.e(5, 12, 2.5, 4, 'dark~');
      eyes(g, m, -10, 16); mouth(g, m, 28, 7); cheeks(g, 6, 30, m);
    },
    cow(g, m) {
      g.p('M-26 -32 Q-34 -50 -24 -52 Q-20 -42 -18 -34 Z', '#f3e6c8'); g.p('M26 -32 Q34 -50 24 -52 Q20 -42 18 -34 Z', '#f3e6c8');
      g.e(-42, -14, 12, 6, 'white'); g.e(42, -14, 12, 6, 'white');
      g.e(0, 0, 38, 42, 'white');
      g.p('M-34 -20 Q-20 -36 -8 -24 Q-14 -8 -30 -6 Z', 'dark~'); g.p('M18 -30 Q32 -28 34 -12 Q24 -10 16 -20 Z', 'dark~');
      g.e(0, 22, 26, 17, '#ffc4cf'); g.e(-9, 22, 3, 4.5, 'dark~'); g.e(9, 22, 3, 4.5, 'dark~');
      eyes(g, m, -6, 15); if (m !== 'neutral') mouth(g, m, 32, 6);
    },
    elephant(g, m) {
      g.c(-36, -6, 20, '#a9b4c2'); g.c(36, -6, 20, '#a9b4c2'); g.c(-36, -6, 11, '#ffc4cf~'); g.c(36, -6, 11, '#ffc4cf~');
      g.c(0, -6, 36, '#b8c3d0');
      g.p('M-9 10 Q-12 34 -2 46 Q8 52 14 42 Q4 40 6 28 L9 10 Z', '#b8c3d0');
      eyes(g, m, -12, 14); cheeks(g, 4, 24, m);
      if (m !== 'neutral') mouth(g, m === 'happy' ? 'neutral' : m, 18, 6);
    },
    penguin(g, m) {
      g.e(0, 2, 40, 44, 'dark');
      g.p('M0 -14 Q-14 -32 -28 -16 Q-36 4 -24 24 Q-12 38 0 38 Q12 38 24 24 Q36 4 28 -16 Q14 -32 0 -14 Z', 'white');
      eyes(g, m, -4, 12, 4.5); g.p('M-8 8 L8 8 L0 18 Z', '#ff9b3d'); cheeks(g, 12, 22, m);
      if (m === 'yuck' || m === 'sad') mouth(g, m, 24, 6);
    },
    giraffe(g, m) {
      g.l('M-14 -36 L-16 -54', null, 4); g.l('M14 -36 L16 -54', null, 4); g.c(-16, -54, 5, '#a8714a'); g.c(16, -54, 5, '#a8714a');
      g.e(-34, -26, 13, 7, '#ffd36b'); g.e(34, -26, 13, 7, '#ffd36b');
      g.e(0, 0, 32, 44, '#ffd36b');
      g.c(-18, -20, 6, '#c98a4b~'); g.c(20, -26, 5, '#c98a4b~'); g.c(22, 6, 4, '#c98a4b~'); g.c(-24, 8, 4, '#c98a4b~');
      g.e(0, 26, 22, 15, '#f6e3b4'); g.dot(-7, 24, 2.5); g.dot(7, 24, 2.5);
      eyes(g, m, -6, 13); if (m !== 'neutral') mouth(g, m, 34, 6);
    },
    koala(g, m) {
      g.c(-36, -20, 20, '#b0aaa6'); g.c(36, -20, 20, '#b0aaa6'); g.c(-36, -20, 11, 'white~'); g.c(36, -20, 11, 'white~');
      g.c(0, 4, 38, '#b0aaa6');
      g.e(0, 12, 11, 15, 'dark');
      eyes(g, m, -6, 18); cheeks(g, 14, 26, m); mouth(g, m, 30, 6);
    },
    sheep(g, m) {
      g.p(petals(11, 34, 46, 0, -6), 'white');
      g.e(-38, -4, 12, 6, '#efe0d0'); g.e(38, -4, 12, 6, '#efe0d0');
      g.e(0, 4, 26, 32, '#efe0d0');
      eyes(g, m, -2, 11, 4.5); g.e(0, 16, 5, 3.5, 'dark'); mouth(g, m, 24, 6); cheeks(g, 12, 18, m);
    }
  };

  const SHIRTS = { bear: '#7fb8e8', pig: '#8fd16a', cow: '#ffd65a', elephant: '#ff9a8a', penguin: '#c59be6', giraffe: '#5fbf6a', koala: '#ffa552', sheep: '#f2607a' };

  // ---------- kids ----------
  function kid(g, i) {
    const skin = ['#f6d2b0', '#d9a77f', '#f2c9a0'][i];
    const hair = ['#7a4a2a', '#2f2a2a', '#e07a3a'][i];
    if (i === 1) { g.c(-38, -6, 12, hair); g.c(38, -6, 12, hair); }
    if (i === 2) g.p(petals(10, 40, 48, 0, -6), hair);
    g.c(0, 4, 36, skin);
    if (i === 0) g.p('M-36 -2 Q-38 -40 0 -40 Q38 -40 36 -2 Q24 -18 10 -14 Q-6 -24 -16 -12 Q-28 -16 -36 -2 Z', hair);
    if (i === 1) g.p('M-35 -4 Q-36 -38 0 -38 Q36 -38 35 -4 Q20 -24 0 -22 Q-20 -24 -35 -4 Z', hair);
    if (i === 2) g.p('M-30 -14 Q-20 -36 0 -34 Q20 -36 30 -14 Q16 -24 0 -20 Q-16 -24 -30 -14 Z', hair);
    eyes(g, 'neutral', 2, 13, 4.5); mouth(g, 'happy', 16, 9); cheeks(g, 12, 24, 'happy');
  }

  // ---------- food ----------
  function layer(g, name, opts) {
    const o = opts || {};
    switch (name) {
      case 'pan': g.r(-50, -10, 100, 20, 9, 'bread'); g.l('M-40 -2 h14 M-10 -2 h14 M20 -2 h14', PAL.crust, 2); break;
      case 'bunBottom': g.p('M-52 -10 H52 V2 Q52 16 38 16 H-38 Q-52 16 -52 2 Z', 'bread'); break;
      case 'bunTop':
        g.p('M-52 14 C-52 -26 -26 -40 0 -40 C26 -40 52 -26 52 14 Z', 'bread');
        for (const [a, b] of [[-24, -18], [2, -28], [24, -12], [-4, -6], [32, 2], [-34, 2]]) g.e(a, b, 4.5, 2.6, 'seed!');
        break;
      case 'queso': g.p('M-54 -8 H54 V4 H34 L28 18 L22 4 H-6 L-12 20 L-18 4 H-54 Z', 'cheese'); break;
      case 'tomate': for (const x of [-32, 0, 32]) { g.e(x, 0, 18, 8, 'tomato'); g.e(x, 0, 10, 4, 'tomatoIn~'); } break;
      case 'lechuga': g.p('M-54 6 Q-48 -10 -38 -2 Q-30 -14 -20 -2 Q-10 -14 0 -2 Q10 -14 20 -2 Q30 -14 40 -2 Q48 -12 54 6 Z', 'lettuce'); break;
      case 'carne': g.r(-50, -11, 100, 22, 11, o.raw ? 'raw' : 'patty'); if (!o.raw) g.l('M-30 -2 l10 6 M-4 -4 l10 6 M22 -2 l10 6', PAL.chocoDark, 2); break;
      case 'bizcochuelo': g.r(-52, -14, 104, 28, 7, 'sponge'); g.l('M-40 0 h10 M-16 4 h10 M10 -2 h10 M32 3 h10', PAL.crust, 2); break;
      case 'crema': g.p('M-52 8 Q-46 -10 -36 0 Q-26 -12 -16 0 Q-6 -12 4 0 Q14 -12 24 0 Q34 -12 44 0 Q52 -8 52 8 Z', 'cream'); break;
      case 'frutilla': for (const x of [-34, 0, 34]) { g.p(`M${x - 12} -6 Q${x} -10 ${x + 12} -6 Q${x + 8} 12 ${x} 14 Q${x - 8} 12 ${x - 12} -6 Z`, 'straw'); g.p(`M${x - 8} -7 L${x} -14 L${x + 8} -7 Z`, 'strawLeaf~'); } break;
      case 'chocolate': g.p('M-52 -10 H52 V2 Q46 14 40 2 Q32 16 24 2 Q14 14 6 2 Q-4 16 -14 2 Q-24 12 -32 2 Q-42 16 -52 2 Z', 'choco'); break;
    }
  }

  const ICON = {
    pan(g) {
      g.p('M-38 40 L-38 -10 Q-50 -22 -40 -36 Q-24 -50 0 -46 Q24 -50 40 -36 Q50 -22 38 -10 L38 40 Z', 'crust');
      g.p('M-30 34 L-30 -12 Q-40 -22 -32 -30 Q-18 -40 0 -37 Q18 -40 32 -30 Q40 -22 30 -12 L30 34 Z', 'crumb');
    },
    bun(g) { g.at(0, 4, 1, () => { layer(g, 'bunTop'); }); g.at(0, 24, .95, () => layer(g, 'bunBottom')); },
    queso(g) {
      g.p('M-50 30 V-2 L34 -40 L52 -26 V30 Z', 'cheese'); g.p('M-50 -2 L34 -40 L52 -26 L-32 8 Z', '#ffe58a');
      for (const [a, b, r] of [[-26, 16, 7], [8, 4, 5], [32, 16, 8], [36, -16, 4]]) g.c(a, b, r, 'cheeseDark');
    },
    tomate(g) {
      g.c(0, 6, 42, 'tomato');
      g.p('M0 -32 L-14 -46 L-4 -32 L-22 -30 L0 -26 L22 -30 L4 -32 L14 -46 Z', 'lettuce');
      g.e(-16, -6, 8, 5, 'white!~');
    },
    lechuga(g) {
      g.p('M0 -46 C26 -42 42 -24 46 -2 C50 22 32 44 0 46 C-32 44 -50 22 -46 -2 C-42 -24 -26 -42 0 -46 Z', 'lettuce');
      g.l('M0 38 V-34 M0 0 L-20 -18 M0 16 L22 -4 M0 -16 L16 -30 M0 26 L-18 12', PAL.lettuceDark, 2.5);
    },
    carne(g, p) { g.e(0, 0, 46, 30, p && p.raw ? 'raw' : 'patty'); if (!(p && p.raw)) g.l('M-24 -10 l14 10 M-4 -14 l14 10 M16 -8 l12 8', PAL.chocoDark, 2.5); },
    bizcochuelo(g) {
      g.e(0, 18, 46, 14, 'sponge'); g.r(-46, -14, 92, 32, 4, 'sponge!~'); g.l('M-46 18 V-14 M46 18 V-14');
      g.e(0, -14, 46, 14, '#fbe6bb');
    },
    crema(g) {
      g.p('M-34 34 Q-46 18 -26 10 Q-36 -8 -12 -10 Q-14 -30 4 -36 Q4 -20 20 -14 Q40 -10 28 10 Q48 20 34 34 Z', 'cream');
      g.l('M-20 18 Q0 10 20 18 M-10 0 Q4 -6 14 0', PAL.grey, 2);
    },
    frutilla(g) {
      g.p('M-34 -16 Q0 -28 34 -16 Q30 22 0 44 Q-30 22 -34 -16 Z', 'straw');
      g.p('M-22 -20 L-12 -36 L-2 -24 L8 -38 L14 -22 L26 -28 L20 -14 Z', 'strawLeaf');
      for (const [a, b] of [[-16, -2], [0, 4], [16, -2], [-8, 18], [8, 18], [0, 32]]) g.e(a, b, 2, 3, '#ffe58a!~');
    },
    chocolate(g) {
      g.r(-40, -30, 80, 60, 6, 'choco');
      g.l('M-40 -10 H40 M-40 10 H40 M-13 -30 V30 M13 -30 V30', PAL.chocoDark, 2.5);
    },
    cookie(g) {
      g.c(0, 0, 40, 'cookie');
      for (const [a, b] of [[-16, -14], [12, -18], [-4, 4], [18, 10], [-18, 18], [4, 24]]) g.e(a, b, 5, 4, 'chip');
    },
    cupcake(g) {
      g.p('M-30 4 L30 4 L22 42 L-22 42 Z', 'cup'); g.l('M-14 6 L-10 40 M0 6 V40 M14 6 L10 40', PAL.ink, 2);
      g.p('M-36 6 Q-40 -12 -22 -16 Q-20 -34 0 -32 Q20 -34 22 -16 Q40 -12 36 6 Z', 'cupcake');
      g.c(0, -36, 7, 'straw');
    },
    tostado(g) { ICON.pan(g); g.l('M-18 -10 L18 26 M18 -10 L-18 26', PAL.crust, 4); }
  };

  const FRUIT = {
    apple(g) { g.c(0, 6, 40, 'red'); g.l('M0 -30 Q2 -40 8 -46', PAL.ink, 4); g.p('M4 -36 Q22 -50 30 -36 Q18 -28 4 -36 Z', 'lettuce'); g.e(-16, -6, 7, 5, 'white!~'); },
    strawberry(g) { ICON.frutilla(g); },
    cherry(g) {
      g.l('M-14 10 Q-6 -30 10 -44 M14 14 Q12 -20 10 -44', PAL.lettuceDark, 4);
      g.c(-16, 22, 18, 'red'); g.c(16, 24, 18, 'red'); g.e(-22, 16, 4, 3, 'white!~');
    },
    pear(g) { g.p('M0 -36 Q16 -36 16 -10 Q40 6 32 30 Q20 48 0 46 Q-20 48 -32 30 Q-40 6 -16 -10 Q-16 -36 0 -36 Z', 'green'); g.l('M0 -36 Q2 -44 6 -50', PAL.ink, 4); },
    grapes(g) {
      for (const [a, b] of [[-18, -18], [0, -20], [18, -18], [-10, -2], [10, -2], [-18, 14], [0, 14], [18, 14], [-8, 30], [8, 30], [0, 44]]) g.c(a, b * .9, 11, 'green');
      g.l('M0 -34 Q4 -44 12 -48', PAL.ink, 4);
    },
    kiwi(g) { g.c(0, 0, 40, '#8d6b4a'); g.c(0, 0, 32, '#a5d86e'); g.c(0, 0, 10, '#f4f6d8~'); for (let i = 0; i < 10; i++) { const a = i * .628; g.dot(Math.cos(a) * 19, Math.sin(a) * 19, 2.2); } },
    banana(g) { g.p('M-40 -20 Q-30 30 30 32 Q44 30 42 22 Q0 22 -26 -26 Z', 'yellow'); g.l('M-40 -20 L-36 -32', PAL.ink, 5); },
    lemon(g) { g.p('M-44 0 Q-40 -34 0 -34 Q40 -34 44 0 Q40 34 0 34 Q-40 34 -44 0 Z', '#fff07a'); g.e(-50, 0, 6, 4, '#fff07a'); g.e(50, 0, 6, 4, '#fff07a'); g.e(-14, -14, 8, 4, 'white!~'); }
  };
  const FRUIT_COLOR = { apple: 'red', strawberry: 'red', cherry: 'red', pear: 'green', grapes: 'green', kiwi: 'green', banana: 'yellow', lemon: 'yellow' };

  // ---------- art catalogue ----------
  const ART = {
    team(g, p) { TEAM[p.id](g, p.mood || 'neutral'); },
    guestHead(g, p) { GUEST[p.id](g, p.mood || 'neutral'); },
    guest(g, p) {
      g.p('M-46 80 Q-46 40 0 40 Q46 40 46 80 Z', SHIRTS[p.id] || 'blue');
      g.l('M-10 46 L0 58 L10 46');
      GUEST[p.id](g, p.mood || 'neutral');
      return '-62 -62 124 142';
    },
    kid(g, i) { kid(g, i); },
    ing(g, p) { (ICON[p.id] || ICON.pan)(g, p); },
    layer(g, p) { layer(g, p.id, p); return '-58 -44 116 66'; },
    fruit(g, id) { FRUIT[id](g); },
    star(g, k) { star(g, 0, 0, 50, k || 'yellow'); },
    check(g) { g.c(0, 0, 44, '#bfe8a8'); g.l('M-22 2 L-6 18 L24 -18', PAL.ink, 6); },
    plate(g) { g.e(0, 6, 56, 16, 'white'); g.e(0, 4, 38, 9, '#f4efe6~'); return '-60 -20 120 44'; },
    smoke(g) { g.p(petals(8, 22, 32, -18, 6), 'smoke'); g.p(petals(8, 18, 28, 20, -10), 'smoke'); g.p(petals(7, 14, 22, 4, -30), 'smoke'); },
    splat(g, k) { g.p(petals(9, 26, 46, 0, 0), k || 'red'); g.c(-44, 30, 6, k || 'red'); g.c(40, -36, 5, k || 'red'); },
    sparkle(g) { g.p('M0 -50 Q6 -6 50 0 Q6 6 0 50 Q-6 6 -50 0 Q-6 -6 0 -50 Z', 'yellow'); },
    hand(g, k) {
      g.p('M-26 46 Q-36 20 -40 2 Q-44 -10 -34 -10 Q-28 -10 -24 4 L-22 -30 Q-22 -40 -14 -40 Q-6 -40 -6 -30 L-6 -44 Q-6 -52 2 -52 Q10 -52 10 -44 L10 -36 Q10 -44 18 -44 Q26 -44 26 -34 L26 -22 Q26 -30 33 -30 Q40 -30 40 -20 L38 20 Q36 40 26 46 Z', k || 'white');
      g.l('M-14 -2 V-20 M2 -6 V-28 M18 -2 V-20', PAL.ink, 2);
    },
    pointer(g) {
      g.p('M-8 50 Q-22 30 -30 14 Q-34 4 -26 2 Q-20 0 -14 12 L-12 -40 Q-12 -50 -2 -50 Q8 -50 8 -40 L8 -4 Q10 -12 18 -10 Q24 -8 24 0 Q26 -8 32 -6 Q38 -4 38 6 L36 30 Q32 48 22 50 Z', '#fff3e6');
    },
    raisedHands(g) {
      for (const sx of [-1, 1]) {
        g.at(sx * 52, 8, 1, () => {
          g.r(-14, 20, 28, 70, 12, sx < 0 ? 'kid0' : 'kid1');
          g.at(0, -14, .7, () => ART.hand(g, '#f6d2b0'));
        }, sx * 10);
      }
      g.c(0, 52, 34, '#f6d2b0'); g.p('M-34 46 Q-34 10 0 10 Q34 10 34 46 Q20 30 0 32 Q-20 30 -34 46 Z', '#7a4a2a');
      eyes(g, 'happy', 52, 12); mouth(g, 'happy', 64, 9);
      return '-100 -60 200 160';
    },
    mouse(g) {
      g.l('M40 18 Q64 20 66 0 Q68 -16 80 -14', PAL.ink, 4);
      g.e(6, 12, 40, 22, '#b8b2ae');
      g.c(-24, -10, 12, '#b8b2ae'); g.c(-24, -10, 6, 'pink~');
      g.p('M-34 6 Q-58 10 -54 18 Q-46 26 -26 22 Z', '#b8b2ae');
      g.c(-56, 15, 4, 'pink'); g.dot(-36, 6, 3.5);
      g.l('M-50 18 L-70 12 M-50 20 L-70 24');
      g.l('M-14 30 L-18 38 M24 30 L28 38', PAL.ink, 4);
      return '-80 -36 170 82';
    },
    gift(g, p) {
      g.r(-46, -20, 92, 66, 6, p && p.k ? p.k : 'kid0'); g.r(-8, -20, 16, 66, 0, 'yellow');
      if (!(p && p.open)) {
        g.r(-52, -40, 104, 24, 6, p && p.k ? p.k : 'kid0'); g.r(-8, -40, 16, 24, 0, 'yellow');
        g.p('M0 -40 Q-30 -66 -34 -48 Q-30 -38 0 -40 Q30 -38 34 -48 Q30 -66 0 -40 Z', 'yellow');
      }
    },
    arrow(g, dir) {
      g.r(-40, -46, 80, 92, 12, 'white');
      const rot = { R: 0, D: 90, L: 180, U: 270 }[dir];
      g.at(0, 0, 1, () => g.p('M-26 -10 L4 -10 L4 -26 L30 0 L4 26 L4 10 L-26 10 Z', 'ink'), rot);
    },
    arrowBare(g, dir) {
      const rot = { R: 0, D: 90, L: 180, U: 270 }[dir];
      g.at(0, 0, 1.4, () => g.p('M-26 -10 L4 -10 L4 -26 L30 0 L4 26 L4 10 L-26 10 Z', 'white'), rot);
    },
    play(g) { g.c(0, 0, 46, 'green'); g.p('M-14 -24 L26 0 L-14 24 Z', 'white'); },
    erase(g) { g.c(0, 0, 46, 'pink'); g.p('M-26 0 L-8 -20 L26 -20 L26 20 L-8 20 Z', 'white'); g.l('M0 -8 L14 8 M14 -8 L0 8', PAL.ink, 4); },
    eye(g) { g.p('M-46 0 Q0 -40 46 0 Q0 40 -46 0 Z', 'white'); g.c(0, 0, 16, 'blue'); g.dot(0, 0, 7); g.c(5, -5, 3, 'white!~'); },
    robot(g, p) {
      g.l('M0 -34 V-48', PAL.ink, 3); g.c(0, -50, 6, 'red');
      g.r(-34, -34, 68, 54, 16, '#9ec9e8');
      g.r(-24, -24, 48, 30, 10, '#eef8ff');
      if (p && p.mood === 'dizzy') { g.l('M-16 -14 l8 8 M-8 -14 l-8 8 M8 -14 l8 8 M16 -14 l-8 8', PAL.ink, 3); }
      else { g.dot(-10, -10, 5); g.dot(10, -10, 5); g.l('M-8 0 Q0 6 8 0'); }
      g.r(-26, 20, 52, 18, 6, '#7fb0d6');
      g.c(-20, 42, 9, 'dark'); g.c(20, 42, 9, 'dark');
      g.r(-46, -10, 12, 22, 5, '#9ec9e8'); g.r(34, -10, 12, 22, 5, '#9ec9e8');
    },
    fridge(g, p) {
      g.r(-34, -50, 68, 100, 10, '#eef3f7');
      g.l('M-34 -14 H34');
      g.r(20, -40, 6, 18, 3, 'steelDark'); g.r(20, -4, 6, 26, 3, 'steelDark');
      if (p && p.item) g.at(0, 70, .32, () => (ICON[p.item] || ICON.queso)(g));
      return p && p.item ? '-60 -60 120 150' : '-60 -60 120 120';
    },
    box(g) { g.r(-40, -40, 80, 80, 8, '#d9a066'); g.l('M-40 -10 H40 M-10 -40 V-10', PAL.woodDark, 3); },
    oven(g, p) {
      g.r(-58, -50, 116, 104, 12, '#e9e2d8');
      g.c(-36, -38, 6, 'steelDark'); g.c(-18, -38, 6, 'steelDark'); g.r(10, -44, 40, 12, 6, 'dark');
      g.r(-46, -24, 92, 66, 10, p && p.hot ? '#7a4a30' : 'glass');
      g.r(-30, 52, 12, 8, 3, 'dark'); g.r(18, 52, 12, 8, 3, 'dark');
      return '-64 -60 128 124';
    },
    machine(g) {
      g.p('M-34 -60 L34 -60 L18 -36 L-18 -36 Z', 'steel');
      g.r(-52, -38, 104, 80, 14, '#ffd0a6');
      g.r(-40, 42, 80, 14, 4, 'steelDark');
      g.r(52, -20, 10, 34, 4, 'steelDark');
      return '-66 -64 140 126';
    },
    belt(g) {
      g.r(-150, -14, 300, 28, 14, 'dark');
      for (let x = -134; x <= 134; x += 33.5) g.c(x, 0, 9, 'steelDark');
      g.r(-156, 14, 12, 26, 3, 'steelDark'); g.r(144, 14, 12, 26, 3, 'steelDark');
      return '-160 -20 320 64';
    },
    bowl(g) { g.p('M-56 -10 H56 Q52 40 0 44 Q-52 40 -56 -10 Z', 'blue'); g.e(0, -10, 56, 10, '#cfe6fa'); g.l('M-30 20 Q0 28 30 20', PAL.white, 3); return '-60 -30 120 80'; },
    tray(g) { g.r(-56, -8, 112, 18, 6, 'steelDark'); return '-60 -14 120 28'; },
    cakeBase(g) { g.e(0, 30, 62, 12, 'white'); g.r(-50, -14, 100, 44, 8, 'sponge'); g.p('M-50 -8 Q-40 4 -32 -8 Q-22 4 -14 -8 Q-4 4 4 -8 Q14 4 22 -8 Q32 4 40 -8 Q46 2 50 -8 V-14 H-50 Z', 'cream'); return '-66 -24 132 70'; },
    candleFlame(g) { g.p('M0 -40 Q22 -10 14 12 Q8 26 0 26 Q-8 26 -14 12 Q-22 -10 0 -40 Z', 'fire'); g.p('M0 -14 Q10 4 6 12 Q0 20 -6 12 Q-10 4 0 -14 Z', 'flame~'); },
    machineIcon(g, id) {
      if (id === 1) { g.at(0, 18, .9, () => ART.plate(g)); g.at(0, 8, .8, () => layer(g, 'pan')); g.at(0, -4, .8, () => layer(g, 'queso')); g.at(0, -16, .8, () => layer(g, 'pan')); }
      if (id === 2) g.at(0, 0, .8, () => ART.oven(g, { hot: true }));
      if (id === 3) g.at(0, 0, .75, () => { ART.machine(g); g.c(0, 0, 18, 'white'); g.l('M0 0 L10 -12', PAL.ink, 4); });
      if (id === 4) { g.r(-30, -40, 60, 80, 10, 'kid1'); star(g, 0, 0, 20, 'yellow'); }
      if (id === 5) g.at(0, 0, .9, () => ART.robot(g));
      if (id === 6) { g.at(0, 18, .32, () => ART.belt(g)); g.at(-16, -12, .32, () => FRUIT.apple(g)); g.at(18, -12, .32, () => FRUIT.pear(g)); }
      if (id === 7) { g.at(0, 12, .7, () => ART.cakeBase(g)); g.c(-24, -10, 7, 'straw'); g.c(0, -10, 7, 'choco'); g.c(24, -10, 7, 'straw'); }
    },
    dish(g, id) {
      ART.plate(g);
      const at = (x, y, s, fn) => g.at(x, y, s, fn);
      if (id === 'sandwich' || id === 'toast') {
        at(0, 0, .55, () => layer(g, 'pan')); at(0, -8, .55, () => layer(g, 'lechuga')); at(0, -14, .55, () => layer(g, 'queso')); at(0, -22, .55, () => layer(g, 'pan'));
        if (id === 'toast') g.l('M-14 -26 l6 -6 M2 -26 l6 -6', PAL.crust, 3);
      } else if (id === 'burger') {
        at(0, 0, .55, () => layer(g, 'bunBottom')); at(0, -9, .55, () => layer(g, 'carne')); at(0, -16, .55, () => layer(g, 'queso')); at(0, -26, .55, () => layer(g, 'bunTop'));
      } else if (id === 'cookies') {
        at(-20, -4, .32, () => ICON.cookie(g)); at(18, -4, .32, () => ICON.cookie(g)); at(0, -14, .32, () => ICON.cookie(g));
      } else if (id === 'cupcakes') {
        at(-18, -12, .36, () => ICON.cupcake(g)); at(18, -12, .36, () => ICON.cupcake(g));
      } else if (id === 'cake') {
        at(0, -10, .55, () => ART.cakeBase(g)); at(0, -26, .3, () => ICON.frutilla(g));
      } else if (id === 'fruit') {
        at(0, -8, .5, () => ART.bowl(g)); at(-14, -18, .2, () => FRUIT.apple(g)); at(8, -20, .2, () => FRUIT.pear(g)); at(20, -14, .2, () => FRUIT.banana(g));
      }
      return '-62 -50 124 76';
    },
    thermo(g) { g.r(-14, -120, 28, 220, 14, 'white'); g.c(0, 110, 26, 'red'); return '-40 -130 80 270'; },
    table(g) {
      g.r(-140, 20, 12, 30, 3, 'woodDark'); g.r(128, 20, 12, 30, 3, 'woodDark');
      g.r(-152, -8, 304, 14, 6, 'wood');
      let d = 'M-150 4 H150 V22';
      for (let x = 150; x > -150; x -= 20) d += ` Q${x - 10} 36 ${x - 20} 22`;
      g.p(d + ' Z', '#ff9eb0');
      for (let x = -140; x <= 140; x += 40) g.c(x, 14, 3, 'white!~');
      return '-156 -12 312 62';
    },
    tower(g) { return '-60 -60 120 120'; },
    cloud(g) { g.p(petals(9, 30, 40, 0, 0), 'white'); },
    confettiStar(g, k) { star(g, 0, 0, 50, k); }
  };

  window.Draw = {
    PAL, pic, custom, defs, builder, render, layer, eyes, mouth, star,
    TEAMS: Object.keys(TEAM), GUESTS: Object.keys(GUEST), FRUITS: Object.keys(FRUIT), FRUIT_COLOR,
    ICON, FRUIT, ART
  };
})();
