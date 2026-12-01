/* RSA Block Lab - js/ui/view-crypto.js
 * Crypto view (route 'crypto'): message m, c = m^e mod N, m = c^d mod N, square-and-multiply tables,
 * remainder clock, lap count, fixed points, and CRT decryption with exact operation counts and live timings.
 * Plan: Requirements F15-F20, section 5.6, Views table. Contract: docs/ui-api.md. Views attach nothing to RBL. */
(function (root) {
  'use strict';
  const RBL = root.RBL;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const HEAD_ROWS = 64, TAIL_ROWS = 64;   // long square-and-multiply tables: first 64 + last 64 + "Show all"
  const TIMING_N = 20;                    // timing samples per path

  let ctx = null, host = null;
  let refs = {};                          // DOM nodes kept between updates
  let cur = null;                         // current computation { key, m, c, back, ... }
  let timingRun = 0;                      // incremented to cancel a running measurement
  let timingTimer = 0;
  let mql = null;
  const onScheme = () => drawClock();

  const D = () => RBL.dom;
  const B = () => RBL.bigmath;
  const fmtInt = (n) => Number(n).toLocaleString('en-US');
  const short = (n) => B().shorten(n);

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  /* ---------------- mount ---------------- */
  function mount(h, c) {
    ctx = c; host = h; refs = {};
    const { el } = D();
    const input = el('input', {
      id: 'cryptoMsg', type: 'text', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false',
      'aria-describedby': 'cryptoMsgNote', value: ctx.state.message,
    });
    input.addEventListener('input', () => ctx.setState({ message: input.value.trim() }));
    refs.input = input;
    refs.msgNote = el('div', { id: 'cryptoMsgNote', class: 'note', 'aria-live': 'polite' });
    refs.body = el('div', { class: 'view' });

    host.appendChild(el('section', { class: 'card' },
      el('h1', {}, 'Encrypt and decrypt'),
      el('p', {}, 'Type a message as a whole number m. Encryption raises it to the public exponent e and keeps the remainder after dividing by N; decryption does the same with the private exponent d.'),
      el('div', { class: 'row' },
        el('label', { class: 'field', for: 'cryptoMsg' }, el('span', { class: 'label' }, 'Message m (decimal)'), input)),
      refs.msgNote));
    host.appendChild(refs.body);

    if (root.matchMedia) {
      mql = root.matchMedia('(prefers-color-scheme: dark)');
      if (mql.addEventListener) mql.addEventListener('change', onScheme);
    }
  }

  function unmount() {
    timingRun++; clearTimeout(timingTimer);
    if (mql && mql.removeEventListener) mql.removeEventListener('change', onScheme);
    mql = null; refs = {}; cur = null; host = null; ctx = null;
  }

  /* ---------------- update ---------------- */
  function update(state, changed) {
    if (!host) return;
    const relevant = ['route', 'message', 'inputs', 'mode', 'key'];
    // app.js applies data-theme after the views are told, so redraw once the new colours are in force
    if (changed.includes('theme')) setTimeout(drawClock, 0);
    if (changed.includes('theme') && !changed.some((k) => relevant.includes(k))) return;
    if (!changed.some((k) => relevant.includes(k))) return;
    if (refs.input && document.activeElement !== refs.input && refs.input.value !== state.message) refs.input.value = state.message;
    render(state, changed.some((k) => k !== 'message'));
  }

  function render(state, keyChanged) {
    const { el, clear } = D();
    const body = refs.body;
    clear(body); clear(refs.msgNote);
    refs.input.removeAttribute('aria-invalid');
    const key = state.key;
    if (!key) {
      timingRun++;
      body.appendChild(el('div', { class: 'placeholder' },
        el('p', {}, state.errors.length ? 'The key needs fixing before you can encrypt: ' + state.errors[0].message : 'There is no key yet.'),
        el('button', { class: 'btn', type: 'button', onclick: () => ctx.go('keys') }, 'Open Keys')));
      cur = null;
      return;
    }
    if (state.message === '') {
      refs.msgNote.textContent = `Enter a whole number from 0 to N − 1 = ${short(key.N - 1n)}.`;
      body.appendChild(el('div', { class: 'placeholder' }, 'Enter a message number above to see it encrypted.'));
      cur = null;
      return;
    }
    const w = RBL.rsa.wrapMessage(state.message, key.N);
    if (w.ok === false) {
      refs.input.setAttribute('aria-invalid', 'true');
      refs.msgNote.appendChild(el('span', { class: 'error' }, w.errors[0].message));
      body.appendChild(el('div', { class: 'placeholder' }, 'Enter a whole number such as 2 or 42.'));
      cur = null;
      return;
    }
    if (w.wrapped) refs.msgNote.appendChild(el('div', { class: 'flag' }, w.note));
    else refs.msgNote.textContent = `Any whole number from 0 to N − 1 = ${short(key.N - 1n)} works directly.`;

    const m = w.m;
    const c = RBL.rsa.encrypt(m, key);
    const back = RBL.rsa.decrypt(c, key);
    const prevKey = cur && cur.key;
    cur = { key, m, c, back };

    body.appendChild(el('div', { class: 'grid-2' }, encryptCard(), decryptCard()));
    body.appendChild(el('div', { class: 'grid-2' }, clockCard(), fixedCard()));
    body.appendChild(crtCard());
    drawClock();

    if (keyChanged || prevKey !== key || !refs.timingDone) startTiming();
    else renderTiming(refs.timingResult);
  }

  /* ---------------- encrypt / decrypt cards ---------------- */
  function encryptCard() {
    const { el, bigNum } = D();
    const { key, m, c } = cur;
    return el('section', { class: 'card' },
      el('h2', {}, 'Encrypt: c = mᵉ mod N'),
      el('dl', { class: 'kv' },
        el('dt', {}, 'm'), el('dd', {}, bigNum(m, { label: 'm' })),
        el('dt', {}, 'e'), el('dd', {}, bigNum(key.e, { label: 'e' })),
        el('dt', {}, 'N'), el('dd', {}, bigNum(key.N, { label: 'N' })),
        el('dt', {}, 'c'), el('dd', {}, bigNum(c, { label: 'ciphertext c' }))),
      stepsDetails('Square-and-multiply for mᵉ mod N', m, key.e, key.N, 'm', 'e'));
  }

  function decryptCard() {
    const { el, bigNum } = D();
    const { key, m, c, back } = cur;
    const ok = back === m;
    return el('section', { class: 'card' },
      el('h2', {}, 'Decrypt: m = cᵈ mod N'),
      el('dl', { class: 'kv' },
        el('dt', {}, 'c'), el('dd', {}, bigNum(c, { label: 'c' })),
        el('dt', {}, 'd'), el('dd', {}, bigNum(key.d, { label: 'd' })),
        el('dt', {}, 'cᵈ mod N'), el('dd', {}, bigNum(back, { label: 'decrypted m' }))),
      el('p', { class: ok ? 'flag good' : 'flag bad' }, ok
        ? 'Match: decrypting c gives back the message m.'
        : `No match: cᵈ mod N = ${short(back)}, but m = ${short(m)}.`),
      stepsDetails('Square-and-multiply for cᵈ mod N', c, key.d, key.N, 'c', 'd'));
  }

  /** Collapsible square-and-multiply table; rows are built only when opened. */
  function stepsDetails(title, base, x, N, baseName, expName) {
    const { el } = D();
    const bits = B().bitLength(x), pop = B().popcount(x);
    const sq = bits - 1, mul = Math.max(0, pop - 1);
    const summary = el('summary', {}, el('strong', {}, title),
      ` · ${fmtInt(bits)} bit${bits === 1 ? '' : 's'} of ${expName}: ${fmtInt(sq)} squarings + ${fmtInt(mul)} multiplies = ${fmtInt(sq + mul)} modular multiplications`);
    summary.style.cursor = 'pointer';
    summary.style.minHeight = '44px';
    summary.style.paddingBlock = '10px';
    const det = el('details', {}, summary);
    det.style.marginTop = '12px';
    const slot = el('div', {});
    det.appendChild(slot);
    let built = false;
    det.addEventListener('toggle', () => {
      if (!det.open || built) return;
      built = true;
      buildSteps(slot, base, x, N, baseName, expName, false);
    });
    return det;
  }

  function buildSteps(slot, base, x, N, baseName, expName, showAll) {
    const { el, clear, bigNum } = D();
    clear(slot);
    const t = RBL.rsa.powSteps(base, x, N);
    slot.appendChild(el('p', { class: 'note' },
      `Read the ${fmtInt(t.bits)} bits of ${expName} from left to right. The first bit loads ${baseName}; every later bit squares the running value, and a 1 bit also multiplies by ${baseName}. `,
      `Counted: ${fmtInt(t.squarings)} squarings (bit length − 1) and ${fmtInt(t.multiplies)} multiplies (number of 1 bits − 1), all mod N.`));
    const rows = t.rows;
    const long = rows.length > HEAD_ROWS + TAIL_ROWS;
    const shown = !long || showAll ? rows : rows.slice(0, HEAD_ROWS).concat([null], rows.slice(-TAIL_ROWS));
    const tbody = el('tbody', {});
    for (const r of shown) {
      if (r === null) {
        const btn = el('button', { class: 'btn ghost', type: 'button' }, `Show all ${fmtInt(rows.length)} rows`);
        btn.addEventListener('click', () => buildSteps(slot, base, x, N, baseName, expName, true));
        tbody.appendChild(el('tr', {}, el('td', { class: 'l', colspan: '5' },
          `${fmtInt(rows.length - HEAD_ROWS - TAIL_ROWS)} rows hidden `, btn)));
        continue;
      }
      tbody.appendChild(el('tr', {},
        el('td', {}, String(r.i)),
        el('td', {}, String(r.bit)),
        el('td', { class: 'l' }, r.sq === null ? 'load ' + baseName : bigNum(r.sq, { label: 'square', noCopy: true })),
        el('td', { class: 'l' }, r.i === 0 ? '—' : r.bit ? '× ' + baseName : 'no'),
        el('td', { class: 'l' }, bigNum(r.after, { label: 'value', noCopy: r.after < 10n ** 24n }))));
    }
    slot.appendChild(el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, 'Step'), el('th', { scope: 'col' }, 'Bit'),
        el('th', { scope: 'col', class: 'l' }, 'Square (mod N)'), el('th', { scope: 'col', class: 'l' }, 'Multiply'),
        el('th', { scope: 'col', class: 'l' }, 'Value'))),
      tbody)));
    slot.appendChild(el('p', { class: 'note' }, `Result: ${short(t.result)}.`));
  }

  /* ---------------- remainder clock and lap count ---------------- */
  function clockCard() {
    const { el, bigNum } = D();
    const { key, m, c } = cur;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 260 260');
    svg.setAttribute('role', 'img');
    svg.style.width = '100%';
    svg.style.maxWidth = '300px';
    svg.style.display = 'block';
    svg.style.margin = '0 auto';
    refs.clock = svg;

    const lap = RBL.rsa.lapCount(m, key.e, key.N);
    const lapBox = el('div', {});
    if (lap.exact && lap.power !== undefined) {
      lapBox.appendChild(el('dl', { class: 'kv' },
        el('dt', {}, 'mᵉ'), el('dd', {}, bigNum(lap.power, { label: 'm to the e' })),
        el('dt', {}, 'Full laps ⌊mᵉ / N⌋'), el('dd', {}, bigNum(lap.laps, { label: 'laps' })),
        el('dt', {}, 'Lands on'), el('dd', {}, bigNum(lap.landing, { label: 'landing' }))));
      lapBox.appendChild(el('p', { class: 'note' },
        `Counting from 0 in steps of 1, the number mᵉ (${fmtInt(lap.digits)} digit${lap.digits === 1n ? '' : 's'}) goes round the clock of size N exactly ${short(lap.laps)} full time${lap.laps === 1n ? '' : 's'} and stops at ${short(lap.landing)}, which is c.`));
    } else if (lap.exact) {
      lapBox.appendChild(el('p', {},
        `mᵉ has exactly ${short(lap.digits)} digits, too many to write out (more than 2,000), so the full lap count is not shown. It still stops at c = ${short(lap.landing)}.`));
    } else {
      lapBox.appendChild(el('p', {},
        `mᵉ has between ${short(lap.digitsLo)} and ${short(lap.digitsHi)} digits (two proven bounds; they did not meet at this precision). It still stops at c = ${short(lap.landing)}.`));
    }
    return el('section', { class: 'card' },
      el('h2', {}, 'Remainder clock'),
      el('p', { class: 'note' }, 'A clock with N positions, 0 at the top. Taking a remainder mod N is walking round it; m and c are where the walk starts and ends.'),
      svg,
      el('p', { class: 'note', id: 'clockLegend' }),
      lapBox);
  }

  function drawClock() {
    const svg = refs.clock;
    if (!svg || !cur) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const { key, m, c } = cur;
    const N = key.N;
    const col = {
      line: cssVar('--line'), ink: cssVar('--ink'), muted: cssVar('--muted'),
      m: cssVar('--tile-1'), c: cssVar('--cut'), arc: cssVar('--accent'), bg: cssVar('--surface'),
    };
    const cx = 130, cy = 130, R = 92;
    const SCALE = 1000000n;
    // angle: exact BigInt fraction x·10^6 / N, converted to a float only for drawing
    const angle = (x) => (Number((x * SCALE) / N) / 1e6) * 2 * Math.PI;
    const pt = (a, r) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    const mk = (tag, attrs) => {
      const n = document.createElementNS(SVGNS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      svg.appendChild(n); return n;
    };
    mk('circle', { cx, cy, r: R, fill: 'none', stroke: col.line, 'stroke-width': 6 });
    const ticks = N <= 60n ? Number(N) : 12;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * 2 * Math.PI;
      const [x1, y1] = pt(a, R - 9), [x2, y2] = pt(a, R + 9);
      mk('line', { x1, y1, x2, y2, stroke: col.muted, 'stroke-width': i === 0 ? 2.5 : 1 });
    }
    // arc from 0 to c: where the walk m^e stops
    const ac = angle(c);
    if (c !== 0n) {
      const [sx, sy] = pt(0, R), [ex, ey] = pt(ac, R);
      mk('path', { d: `M ${sx} ${sy} A ${R} ${R} 0 ${ac > Math.PI ? 1 : 0} 1 ${ex} ${ey}`, fill: 'none', stroke: col.arc, 'stroke-width': 6, 'stroke-linecap': 'round', opacity: 0.55 });
    }
    const label = (a, text, color, r) => {
      const [x, y] = pt(a, r);
      const t = mk('text', { x, y, fill: color, 'font-size': 15, 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'middle' });
      t.textContent = text;
    };
    const dot = (a, color, r) => { const [x, y] = pt(a, R); mk('circle', { cx: x, cy: y, r, fill: color, stroke: col.bg, 'stroke-width': 2 }); };
    dot(0, col.ink, 5);
    label(0, '0', col.ink, R + 24);
    const am = angle(m);
    if (m === c) {
      dot(am, col.c, 8);
      label(am, 'm = c', col.c, R - 30);
    } else {
      dot(am, col.m, 8);
      dot(ac, col.c, 8);
      label(am, 'm', col.m, R - 26);
      label(ac, 'c', col.c, R + 24);
    }
    // centre caption
    const t1 = mk('text', { x: cx, y: cy - 8, fill: col.muted, 'font-size': 12, 'text-anchor': 'middle' }); t1.textContent = 'N =';
    const t2 = mk('text', { x: cx, y: cy + 10, fill: col.ink, 'font-size': 13, 'font-weight': 600, 'text-anchor': 'middle' });
    t2.textContent = String(N).length > 12 ? `${key.bitsN}-bit` : String(N);
    const words = `Remainder clock with N = ${short(N)} positions and 0 at the top. ` +
      (m === c ? `m and c are the same position, ${short(m)}: this message is a fixed point.` :
        `m = ${short(m)} is marked in blue; c = ${short(c)} is marked in red, with an arc from 0 to c.`);
    svg.setAttribute('aria-label', words);
    const legend = host && host.querySelector('#clockLegend');
    if (legend) legend.textContent = m === c ? 'Red dot: m = c (fixed point). Arc: from 0 to c.' : 'Blue dot: m. Red dot: c. Arc: from 0 to c.';
  }

  /* ---------------- fixed points ---------------- */
  function fixedCard() {
    const { el, bigNum } = D();
    const { key, m, c } = cur;
    const F = key.fixedPoints;
    const g1 = B().gcd(key.e - 1n, key.p - 1n), g2 = B().gcd(key.e - 1n, key.q - 1n);
    return el('section', { class: 'card' },
      el('h2', {}, 'Fixed points'),
      el('p', {}, 'A fixed point is a message that encryption leaves unchanged: mᵉ mod N = m. Every RSA key has some, at least 0, 1 and N − 1.'),
      el('dl', { class: 'kv' },
        el('dt', {}, 'Count'), el('dd', {}, bigNum(F, { label: 'fixed-point count' })),
        el('dt', {}, 'Formula'), el('dd', {}, `(1 + gcd(e − 1, p − 1)) · (1 + gcd(e − 1, q − 1)) = (1 + ${short(g1)}) · (1 + ${short(g2)})`),
        el('dt', {}, 'Share of N'), el('dd', {}, `${short(F)} of ${short(key.N)} messages`)),
      m === c
        ? el('p', { class: 'flag bad' }, `c = m: the message ${short(m)} is a fixed point, so its ciphertext is the message itself.`)
        : el('p', { class: 'flag good' }, 'c ≠ m: this message is not a fixed point.'));
  }

  /* ---------------- CRT ---------------- */
  function crtCard() {
    const { el, bigNum } = D();
    const { key, c, back } = cur;
    const r = RBL.rsa.crt(c, key);
    const same = r.m === back;
    const bm = B();
    const cost = (x) => { const b = bm.bitLength(x); const s = b - 1, mu = Math.max(0, bm.popcount(x) - 1); return { b, s, mu, t: s + mu }; };
    const cd = cost(key.d), cp = cost(key.dP), cq = cost(key.dQ);
    const bitsP = bm.bitLength(key.p), bitsQ = bm.bitLength(key.q);
    const row = (name, x, k, mod, bits) => el('tr', {},
      el('td', { class: 'l' }, name), el('td', {}, fmtInt(k.b)), el('td', {}, fmtInt(k.s)), el('td', {}, fmtInt(k.mu)),
      el('td', {}, fmtInt(k.t)), el('td', { class: 'l' }, `${mod} (${fmtInt(bits)} bits)`));
    // cost model: multiplications × (operand bits)², schoolbook; exact fraction
    const num = BigInt(cd.t) * BigInt(key.bitsN) ** 2n;
    const den = BigInt(cp.t) * BigInt(bitsP) ** 2n + BigInt(cq.t) * BigInt(bitsQ) ** 2n;
    const model = den > 0n ? bm.ratioText(num, den, 2) : null;

    refs.timingOut = el('div', { 'aria-live': 'polite' });
    const again = el('button', { class: 'btn ghost', type: 'button' }, 'Measure again');
    again.addEventListener('click', () => startTiming());
    refs.timingBtn = again;

    return el('section', { class: 'card' },
      el('h2', {}, 'Decrypt faster with the CRT (Garner form)'),
      el('p', {}, 'Whoever holds p and q can decrypt with two half-size powers instead of one full-size power, then glue the halves together with the Chinese Remainder Theorem.'),
      el('div', { class: 'grid-2' },
        el('dl', { class: 'kv' },
          el('dt', {}, 'dP = d mod (p − 1)'), el('dd', {}, bigNum(r.dP, { label: 'dP' })),
          el('dt', {}, 'dQ = d mod (q − 1)'), el('dd', {}, bigNum(r.dQ, { label: 'dQ' })),
          el('dt', {}, 'qInv = q⁻¹ mod p'), el('dd', {}, bigNum(r.qInv, { label: 'qInv' }))),
        el('dl', { class: 'kv' },
          el('dt', {}, 'm₁ = c^dP mod p'), el('dd', {}, bigNum(r.m1, { label: 'm1' })),
          el('dt', {}, 'm₂ = c^dQ mod q'), el('dd', {}, bigNum(r.m2, { label: 'm2' })),
          el('dt', {}, 'h = qInv·(m₁ − m₂) mod p'), el('dd', {}, bigNum(r.h, { label: 'h' })),
          el('dt', {}, 'm = m₂ + h·q'), el('dd', {}, bigNum(r.m, { label: 'm from CRT' })))),
      el('p', { class: same ? 'flag good' : 'flag bad' }, same
        ? 'The CRT result equals the direct result cᵈ mod N.'
        : `Mismatch: CRT gives ${short(r.m)}, direct gives ${short(back)}.`),
      el('h3', {}, 'Exact work'),
      el('div', { class: 'table-wrap' }, el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col', class: 'l' }, 'Exponent'), el('th', { scope: 'col' }, 'Bits'),
          el('th', { scope: 'col' }, 'Squarings'), el('th', { scope: 'col' }, 'Multiplies'),
          el('th', { scope: 'col' }, 'Total'), el('th', { scope: 'col', class: 'l' }, 'Numbers mod'))),
        el('tbody', {},
          row('d (direct)', key.d, cd, 'N', key.bitsN),
          row('dP (CRT)', key.dP, cp, 'p', bitsP),
          row('dQ (CRT)', key.dQ, cq, 'q', bitsQ)))),
      el('p', { class: 'note' },
        `Direct: ${fmtInt(cd.t)} modular multiplications on ${fmtInt(key.bitsN)}-bit numbers. CRT: ${fmtInt(cp.t)} + ${fmtInt(cq.t)} = ${fmtInt(cp.t + cq.t)} on numbers about half as long. `,
        model ? `If one multiplication costs (bits)², as in schoolbook multiplication, the CRT path needs ${model}× less work (exact count; a model, not a measurement).` : ''),
      el('h3', {}, 'Measured on this device'),
      refs.timingOut,
      el('div', { class: 'row' }, again));
  }

  /* ---------------- live timing ---------------- */
  function median(a) {
    const s = a.slice().sort((x, y) => x - y), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  function fmtMs(x) {
    if (x >= 1) return x.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ms';
    return (x * 1000).toLocaleString('en-US', { maximumSignificantDigits: 3 }) + ' µs';
  }

  function startTiming() {
    if (!cur) return;
    const run = ++timingRun;
    clearTimeout(timingTimer);
    refs.timingDone = false;
    refs.timingResult = null;
    const { key, c } = cur;
    const rsa = RBL.rsa;
    if (refs.timingBtn) refs.timingBtn.disabled = true;
    const show = (text) => { if (refs.timingOut) { refs.timingOut.textContent = text; } };
    show('Measuring…');
    // calibrate: repeat each timed call so one sample lasts at least about 2 ms (timer resolution)
    let reps = 1;
    const plain = [], crt = [];
    let mismatches = 0, i = 0;
    const calibrate = () => {
      if (run !== timingRun) return;
      const t0 = performance.now();
      for (let k = 0; k < reps; k++) rsa.decrypt(c, key);
      const dt = performance.now() - t0;
      if (dt < 2 && reps < 65536) { reps *= 2; timingTimer = setTimeout(calibrate, 0); return; }
      timingTimer = setTimeout(sample, 0);
    };
    const timeOne = (fn) => { const t0 = performance.now(); let r; for (let k = 0; k < reps; k++) r = fn(); return [(performance.now() - t0) / reps, r]; };
    const sample = () => {
      if (run !== timingRun) return;
      let a, b;
      if (i % 2 === 0) { a = timeOne(() => rsa.decrypt(c, key)); b = timeOne(() => rsa.crt(c, key).m); }
      else { b = timeOne(() => rsa.crt(c, key).m); a = timeOne(() => rsa.decrypt(c, key)); }
      plain.push(a[0]); crt.push(b[0]);
      if (a[1] !== b[1]) mismatches++;
      i++;
      show(`Measuring… sample ${i} of ${TIMING_N}`);
      if (i < TIMING_N) { timingTimer = setTimeout(sample, 0); return; }
      refs.timingResult = { plain, crt, reps, mismatches, n: TIMING_N, bitsN: key.bitsN };
      refs.timingDone = true;
      renderTiming(refs.timingResult);
    };
    timingTimer = setTimeout(calibrate, 0);
  }

  function renderTiming(res) {
    const out = refs.timingOut;
    if (!out) return;
    const { el, clear } = D();
    clear(out);
    if (refs.timingBtn) refs.timingBtn.disabled = !res;
    if (!res) { out.textContent = 'Measuring…'; return; }
    const stat = (a) => ({ med: median(a), min: Math.min(...a), max: Math.max(...a) });
    const p = stat(res.plain), q = stat(res.crt);
    const ratio = q.med > 0 ? (p.med / q.med).toLocaleString('en-US', { maximumFractionDigits: 2 }) : null;
    out.appendChild(el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', class: 'l' }, 'Path'), el('th', { scope: 'col' }, 'Median'),
        el('th', { scope: 'col' }, 'Min'), el('th', { scope: 'col' }, 'Max'), el('th', { scope: 'col' }, 'n'))),
      el('tbody', {},
        el('tr', {}, el('td', { class: 'l' }, 'Direct cᵈ mod N'), el('td', {}, fmtMs(p.med)), el('td', {}, fmtMs(p.min)), el('td', {}, fmtMs(p.max)), el('td', {}, String(res.n))),
        el('tr', {}, el('td', { class: 'l' }, 'CRT'), el('td', {}, fmtMs(q.med)), el('td', {}, fmtMs(q.min)), el('td', {}, fmtMs(q.max)), el('td', {}, String(res.n)))))));
    out.appendChild(el('p', { class: 'note' },
      `Measured just now with performance.now(): n = ${res.n} samples per path, taken alternately` +
      (res.reps > 1 ? `; each sample times ${fmtInt(res.reps)} runs and is divided by ${fmtInt(res.reps)}, because one run is shorter than the timer resolution` : '') + '. ' +
      (ratio ? `Median direct ÷ median CRT = ${ratio}× on this device.` : '') +
      (res.mismatches ? ` ${res.mismatches} samples gave different results!` : ' Both paths gave the same m in every sample.')));
  }

  RBL.ui.registerView('crypto', { mount, update, unmount });
})(typeof globalThis !== 'undefined' ? globalThis : this);
