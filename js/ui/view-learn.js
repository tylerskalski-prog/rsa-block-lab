/* RSA Block Lab - js/ui/view-learn.js
 * Learn view (route 'learn'): the lesson list with done marks, one lesson page (body, "Load this example", checkpoint
 * with a computed answer, previous/next) and the Live lab: five experiments that run on this device with n chosen by
 * the user. Every statistic shown is computed by the experiment that was just run, with its n and the time it ran;
 * the page holds no stored statistic. Progress is saved through RBL.store key 'lessons' ({ done: [ids] }). */
(function (root) {
  'use strict';
  const RBL = root.RBL;

  const D = () => RBL.dom;
  const BM = () => RBL.bigmath;
  const fmtInt = (n) => Number(n).toLocaleString('en-US');
  const fmtNum = (x) => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
  /** Layout for this view's own wrappers; css/app.css is the coordinator's and element.style is allowed (ui-api 2). */
  function css(node, styles) { Object.assign(node.style, styles); return node; }

  const KEY_SIZES = [32, 64, 128, 256, 512, 1024];
  const E_LAB = 65537n;
  const CENSUS_MAX = 100000000n;

  let ctx = null, refs = null;
  let curIdx = 0;
  let done = null;           // Set of finished lesson ids (kept for the session even when storage is blocked)
  let lab = { busy: null };  // the experiment that is running now: { card, ctrl }

  /* ---------------- progress ---------------- */
  function loadDone() {
    if (done) return done;
    const s = RBL.store.get('lessons', { done: [] });
    const ids = RBL.lessons.map((l) => l.id);
    done = new Set(Array.isArray(s && s.done) ? s.done.filter((x) => ids.includes(x)) : []);
    return done;
  }
  function saveDone() { RBL.store.set('lessons', { done: Array.from(done) }); }

  /* ---------------- exact summaries ---------------- */
  /** hist: { value: count } -> { n, min, max, median } with the median as exact text (a half is shown as .5). */
  function histSummary(hist) {
    const ks = Object.keys(hist).map(Number).sort((a, b) => a - b);
    let n = 0; for (const k of ks) n += hist[k];
    const at = (idx) => { let acc = 0; for (const k of ks) { acc += hist[k]; if (idx < acc) return k; } return ks[ks.length - 1]; };
    const lo = at(Math.floor((n - 1) / 2)), hi = at(Math.floor(n / 2));
    return { n, min: ks[0], max: ks[ks.length - 1], median: lo === hi ? String(lo) : BM().ratioText(BigInt(lo + hi), 2n, 1) };
  }
  function histOf(values) { const h = {}; for (const v of values) h[v] = (h[v] || 0) + 1; return h; }
  /** Measured values (timings, counts per key): sorted copy with median, min and max. */
  function measSummary(values) {
    const a = values.slice().sort((x, y) => x - y), n = a.length, m = Math.floor(n / 2);
    return { n, min: a[0], max: a[n - 1], median: n % 2 ? a[m] : (a[m - 1] + a[m]) / 2 };
  }
  function fmtTime(ms) {
    return ms < 1 ? `${fmtNum(Math.round(ms * 100000) / 100)} µs` : `${fmtNum(Math.round(ms * 100) / 100)} ms`;
  }

  /* ---------------- small builders ---------------- */
  function kvList(rows) {
    const { el } = D();
    const dl = css(el('dl', { class: 'kv' }), { margin: '0 0 8px' });
    for (const [dt, dd] of rows) dl.appendChild(css(el('div', {}, el('dt', {}, dt), el('dd', { class: 'num' }, dd)), { display: 'contents' }));
    return dl;
  }
  function tableOf(head, rows) {
    const { el } = D();
    return el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, head.map((h, i) => el('th', { class: i === 0 ? 'l' : null, scope: 'col' }, h)))),
      el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c, i) => el(i === 0 ? 'th' : 'td', { class: i === 0 ? 'l' : null, scope: i === 0 ? 'row' : null }, c)))))));
  }
  /** One row per value: the count as text, plus a bar (decoration only). */
  function histNode(hist, caption, unit) {
    const { el } = D();
    const ks = Object.keys(hist).map(Number).sort((a, b) => a - b);
    let top = 0; for (const k of ks) top = Math.max(top, hist[k]);
    const box = css(el('div', { role: 'group', 'aria-label': caption }), { display: 'grid', gap: '2px', margin: '8px 0' });
    for (const k of ks) {
      const fill = css(el('div', { 'aria-hidden': 'true' }), { height: '14px', background: 'var(--tile-1)', borderRadius: '3px', width: `${Math.max(1, Math.round(hist[k] / top * 1000) / 10)}%` });
      const track = css(el('div', { 'aria-hidden': 'true' }), { flex: '1 1 auto', minWidth: '0' });
      track.appendChild(fill);
      const lab1 = css(el('span', { class: 'num' }, `${unit} ${k}`), { flex: '0 0 5.5em', textAlign: 'right' });
      const cnt = css(el('span', { class: 'num note' }, fmtInt(hist[k])), { flex: '0 0 7em' });
      box.appendChild(css(el('div', {}, lab1, track, cnt), { display: 'flex', alignItems: 'center', gap: '8px' }));
    }
    return box;
  }
  function ranNote(n, t0, extra) {
    const { el } = D();
    return el('p', { class: 'note' },
      `n = ${fmtInt(n)}. Ran on this device on ${new Date().toLocaleString()}, taking ${fmtTime(performance.now() - t0)}${extra ? '; ' + extra : ''}.`);
  }

  /* ---------------- lessons ---------------- */
  function resolveStep(ex, key) {
    if (ex.step === 'last') return key && key.machine ? key.machine.K - 1 : 0;
    return Number.isFinite(ex.step) ? ex.step : 0;
  }
  function loadExample(L) {
    const ex = L.example;
    if (!ex) { D().toast('This example is not available in this build.'); return; }
    const patch = { inputs: { p: ex.inputs.p, q: ex.inputs.q, e: ex.inputs.e }, mode: ex.mode };
    if (ex.message !== undefined) patch.message = ex.message;
    if (ex.text !== undefined) patch.text = ex.text;
    if (ex.pad !== undefined) patch.pad = ex.pad;
    ctx.setState(patch);
    ctx.setState({ step: resolveStep(ex, ctx.state.key) });   // a key change resets the step, so set it afterwards
    ctx.go(ex.route);
  }
  function exampleSummary(L) {
    const ex = L.example;
    if (!ex) return 'The example for this lesson is not available in this build.';
    const sh = (s) => { const v = BM().parseUInt(s); return v === null ? s : BM().shorten(v); };
    const where = { crypto: 'Crypto', machine: 'Machine', text: 'Text', keys: 'Keys' }[ex.route] || ex.route;
    const extra = ex.message !== undefined ? `, message m = ${ex.message}` : ex.text !== undefined ? `, text "${ex.text}"` : '';
    return `Example: p = ${sh(ex.inputs.p)}, q = ${sh(ex.inputs.q)}, e = ${sh(ex.inputs.e)}, ${ex.mode === 'phi' ? 'φ' : 'λ'} mode${extra}. It opens the ${where} view.`;
  }

  function renderList() {
    const { el, clear } = D();
    const L = RBL.lessons;
    clear(refs.list);
    L.forEach((lesson, i) => {
      const isDone = done.has(lesson.id);
      const b = el('button', { class: 'btn ghost', type: 'button', 'aria-current': i === curIdx ? 'true' : null,
        'aria-label': `${lesson.id}: ${lesson.title}${isDone ? ', done' : ''}`, onclick: () => select(i) },
        el('span', { class: 'num' }, lesson.id), ' ', lesson.title, isDone ? el('span', { class: 'num' }, ' ✓') : null);
      css(b, { textAlign: 'left', width: '100%', borderColor: i === curIdx ? 'var(--accent)' : '', borderWidth: i === curIdx ? '2px' : '' });
      refs.list.appendChild(el('li', {}, b));
    });
    const n = L.filter((x) => done.has(x.id)).length;
    refs.progress.textContent = `${n} of ${L.length} lessons done (a lesson counts as done when its checkpoint is answered correctly).`;
  }

  function select(i, focus) {
    curIdx = Math.max(0, Math.min(RBL.lessons.length - 1, i));
    renderList();
    renderLesson();
    if (focus !== false && refs.lessonHead) refs.lessonHead.focus();
  }

  function renderLesson() {
    const { el, clear } = D();
    const lessons = RBL.lessons, L = lessons[curIdx];
    const box = refs.lesson; clear(box);
    refs.lessonHead = el('h2', { id: 'learn-lh', tabindex: '-1' }, `${L.id} · ${L.title}`);
    box.appendChild(refs.lessonHead);
    box.appendChild(el('p', { class: 'note' }, `Goal: ${L.goal}`));
    for (const part of L.body) {
      if (typeof part === 'string') box.appendChild(el('p', {}, part));
      else box.appendChild(css(el('p', { class: 'num' }, part.f), { background: 'var(--bg)', borderLeft: '3px solid var(--accent)', padding: '8px 12px', borderRadius: '6px', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }));
    }
    box.appendChild(el('div', { class: 'flag good' },
      el('p', {}, exampleSummary(L)),
      el('button', { class: 'btn', type: 'button', disabled: !L.example, onclick: () => loadExample(L) }, 'Load this example')));

    // checkpoint
    const cp = L.checkpoint;
    const input = el('input', { id: 'learn-ans', type: 'text', inputmode: cp.accepts ? 'text' : 'numeric', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'learn-fb' });
    const fb = el('div', { id: 'learn-fb', 'aria-live': 'polite' });
    const worked = el('div', { hidden: true });
    const showWorked = () => { clear(worked); worked.appendChild(el('p', {}, el('strong', {}, 'Worked answer. '), cp.explain)); worked.hidden = false; };
    const check = () => {
      clear(fb);
      if (cp.skipped) { fb.appendChild(el('p', { class: 'flag' }, cp.explain)); return; }
      const r = RBL.lessons.checkAnswer(cp, input.value);
      if (r.empty) { fb.appendChild(el('p', { class: 'flag' }, 'Type an answer first.')); return; }
      if (r.correct) {
        fb.appendChild(el('p', { class: 'flag good' }, 'Correct.'));
        showWorked();
        if (!done.has(L.id)) { done.add(L.id); saveDone(); renderList(); }
      } else {
        fb.appendChild(el('p', { class: 'flag bad' }, 'Not yet. Work through the example, then try again, or open the worked answer.'));
      }
    };
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); check(); } });
    box.appendChild(el('section', { class: 'card', 'aria-labelledby': 'learn-cph' },
      el('h3', { id: 'learn-cph' }, 'Checkpoint'),
      el('p', {}, cp.question),
      el('div', { class: 'row' },
        el('div', { class: 'field' }, el('label', { class: 'label', for: 'learn-ans' }, 'Your answer'), input),
        el('button', { class: 'btn', type: 'button', onclick: check }, 'Check'),
        el('button', { class: 'btn ghost', type: 'button', onclick: showWorked }, 'Show the worked answer')),
      fb, worked,
      done.has(L.id) ? el('p', { class: 'note' }, 'You have already completed this checkpoint.') : null));

    box.appendChild(css(el('div', { class: 'row' },
      el('button', { class: 'btn ghost', type: 'button', disabled: curIdx === 0, onclick: () => select(curIdx - 1) }, 'Previous lesson'),
      el('button', { class: 'btn ghost', type: 'button', disabled: curIdx === lessons.length - 1, onclick: () => select(curIdx + 1) }, 'Next lesson')),
      { justifyContent: 'space-between' }));
  }

  /* ---------------- Live lab: running one experiment at a time ---------------- */
  function setBar(c, frac) {
    const f = Math.max(0, Math.min(1, frac || 0));
    c.bar.hidden = false;
    c.fill.style.width = `${Math.round(f * 1000) / 10}%`;
  }
  function syncButtons() {
    if (!refs) return;
    for (const c of refs.cards) {
      const mine = lab.busy && lab.busy.card === c;
      c.run.disabled = !!lab.busy || !!c.blocked;
      c.cancel.hidden = !mine;
    }
  }
  function startExp(c) {
    if (lab.busy || !refs) return;
    const { clear } = D();
    const ctrl = new AbortController();
    const me = { card: c, ctrl };
    lab.busy = me;
    const t0 = performance.now();
    let lastUi = -Infinity;
    clear(c.out);
    c.status.textContent = 'Starting…';
    setBar(c, 0);
    syncButtons();
    const ui = {
      signal: ctrl.signal, t0,
      report(text, frac) {
        const t = performance.now();
        if (t - lastUi < 100) return;               // at most one repaint per 100 ms; the sources report every 50 ms
        lastUi = t; c.status.textContent = text; setBar(c, frac);
      },
    };
    Promise.resolve().then(() => c.def.run(ui)).then((res) => {
      if (lab.busy !== me) return;
      lab.busy = null;
      if (!refs) return;
      c.bar.hidden = true;
      if (res && res.cancelled) c.status.textContent = `Cancelled after ${fmtTime(performance.now() - t0)}; no result was recorded.`;
      else { c.status.textContent = `Finished in ${fmtTime(performance.now() - t0)}.`; if (res && res.node) c.out.appendChild(res.node); }
      syncButtons();
    }, (err) => {
      if (lab.busy !== me) return;
      lab.busy = null;
      if (!refs) return;
      c.bar.hidden = true;
      c.status.textContent = `The experiment stopped: ${(err && err.message) || err}`;
      syncButtons();
    });
  }
  function cancelExp() { if (lab.busy) lab.busy.ctrl.abort(); }

  function makeCard(def) {
    const { el } = D();
    const run = el('button', { class: 'btn', type: 'button' }, 'Run');
    const cancel = el('button', { class: 'btn ghost', type: 'button', hidden: true, 'aria-label': `Cancel experiment ${def.num}` }, 'Cancel');
    const status = el('p', { class: 'note', 'aria-live': 'polite' });
    const fill = css(el('div'), { height: '100%', width: '0%', background: 'var(--accent)', borderRadius: '4px' });
    const bar = css(el('div', { role: 'progressbar', 'aria-label': `Progress of experiment ${def.num}`, 'aria-valuemin': '0', 'aria-valuemax': '100', hidden: true }, fill),
      { height: '8px', background: 'var(--line)', borderRadius: '4px', margin: '4px 0 8px', overflow: 'hidden' });
    const out = el('div', { 'aria-live': 'polite' });
    const hint = el('p', { class: 'note' });
    const c = { def, run, cancel, status, bar, fill, out, hint, blocked: false };
    run.addEventListener('click', () => startExp(c));
    cancel.addEventListener('click', cancelExp);
    c.node = css(el('section', { 'aria-labelledby': `lab-h-${def.num}` },
      el('h3', { id: `lab-h-${def.num}` }, `${def.num}. ${def.title}`),
      el('p', {}, def.intro), hint, ...(def.controls || []),
      el('div', { class: 'row' }, run, cancel), status, bar, out),
      { border: '1px solid var(--line)', borderRadius: 'var(--radius)', padding: '12px', minWidth: '0' });
    return c;
  }

  /* ---------------- Live lab: the five experiments ---------------- */
  function modeSym() { return ctx.state.mode === 'phi' ? 'φ' : 'λ'; }
  function readN() {
    const raw = refs.nInput.value.trim();
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!(n >= 1 && n <= 200)) throw new Error('n must be a whole number from 1 to 200.');
    return n;
  }
  function modulusOf(p, q, mode) {
    return mode === 'phi' ? (p - 1n) * (q - 1n) : BM().lcm(p - 1n, q - 1n);
  }
  /** Generates n fresh keys with e = 65537; collect(result) is called for each. Resolves { cancelled } or { path }. */
  async function genKeys(ui, n, nlen, mode, collect) {
    let path = '';
    for (let i = 0; i < n; i++) {
      const r = await RBL.work.run('keygen', { nlen, e: E_LAB, mode }, {
        signal: ui.signal,
        onProgress: (v) => ui.report(`Key ${i + 1} of ${n} (${nlen}-bit): ${fmtInt(v.candidates)} candidates, ${fmtInt(v.mrRounds)} Miller–Rabin rounds so far`, (i + 0.5) / n),
      });
      if (ui.signal.aborted) return { cancelled: true };
      if (!r.ok) throw new Error((r.errors && r.errors[0] && r.errors[0].message) || 'Key generation failed.');
      path = r.path;
      collect(r);
      ui.report(`Key ${i + 1} of ${n} done`, (i + 1) / n);
    }
    return { path };
  }
  const pathText = (p) => (p === 'worker' ? 'background worker' : 'main thread in 50 ms slices');

  // 1. steps K for e = 65537 over n fresh keys
  const exp1 = {
    num: 1, title: 'Steps for e = 65537 over fresh keys',
    intro: 'Generates n fresh keys of the chosen size on this device, each with e = 65537, and counts the machine steps K of every key with RBL.machine.stepCount in the current modulus mode.',
    async run(ui) {
      const n = readN(), nlen = Number(refs.sizeSel.value), mode = ctx.state.mode, Ks = [];
      const g = await genKeys(ui, n, nlen, mode, (r) => Ks.push(RBL.machine.stepCount(modulusOf(r.p, r.q, mode), E_LAB)));
      if (g.cancelled) return g;
      const { el } = D(), s = histSummary(histOf(Ks));
      return { node: el('div', {},
        kvList([['Experiment', `K for e = 65537, ${nlen}-bit N, ${modeSym()} mode`], ['n (fresh keys)', fmtInt(s.n)], ['Median K', s.median], ['Min K', fmtInt(s.min)], ['Max K', fmtInt(s.max)]]),
        histNode(histOf(Ks), `Number of keys for each step count K, n = ${s.n}`, 'K ='),
        ranNote(n, ui.t0, `keys generated by the ${pathText(g.path)}`)) };
    },
  };

  // 2. exhaustive distribution of K for the current key's M
  const exp2 = {
    num: 2, title: 'Exhaustive step distribution for the current M',
    intro: 'For the current key\'s M, runs the machine for every e from 2 to M − 1 that is coprime to M (RBL.machine.distributionSteps, only while M is at most 10^8) and reports the exact distribution of K.',
    async run(ui) {
      const key = ctx.state.key;
      if (!key) throw new Error('There is no valid key; fix it in the Keys view.');
      const M = key.M;
      if (M > CENSUS_MAX) throw new Error('M is above 10^8, the ceiling for an exhaustive run.');
      const dist = await D().runChunked(RBL.machine.distributionSteps(M), {
        sliceMs: 50, signal: ui.signal,
        onProgress: (v) => ui.report(`Testing e = ${fmtInt(v.done)} of ${fmtInt(v.total)}`, v.done / v.total),
      });
      if (ui.signal.aborted || (dist && dist.code === 'aborted')) return { cancelled: true };
      if (dist && dist.ok === false) throw new Error(`The run was refused (${dist.code}).`);
      const { el } = D(), s = histSummary(dist.hist);
      const me = dist.meanExact;
      return { node: el('div', {},
        kvList([['M', `${BM().shorten(M)} (${modeSym()} mode)`], ['n (coprime e tested)', fmtInt(dist.n)], ['Mean K (exact)', `${me.num}/${me.den} = ${dist.meanText}`],
          ['Median K', s.median], ['Min K', fmtInt(s.min)], ['Max K', fmtInt(s.max)], ['Keys with K odd', fmtInt(dist.odd)]]),
        histNode(dist.hist, `Number of exponents e for each step count K, n = ${dist.n}`, 'K ='),
        ranNote(dist.n, ui.t0, 'main thread in 50 ms slices')) };
    },
  };

  // 3. atlas p < q < P (a chunked version of RBL.machine.atlas, so that it can be cancelled)
  function* atlasSteps(P, mode) {
    const ps = [];
    for (let n = 2; n < P; n++) { let ok = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { ok = false; break; } if (ok) ps.push(n); }
    const gcd = (a, b) => { while (b) { const t = a % b; a = b; b = t; } return a; };
    const hist = {};
    let runs = 0, maxB = 0, maxM = 1, pair = 0;
    const pairs = ps.length * (ps.length - 1) / 2;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i] - 1, b = ps[j] - 1, M = mode === 'phi' ? a * b : a / gcd(a, b) * b;
        for (let e = 2; e < M; e++) {
          let W = M, H = e, A = 0, B = 1, K = 0, r;
          for (;;) {
            r = W % H;
            if (r === 0) break;
            const q = (W - r) / H, nb = A + q * B;
            A = B; B = nb; K++; W = H; H = r;
          }
          if (H !== 1) continue;
          runs++; hist[K] = (hist[K] || 0) + 1;
          if (B * maxM > maxB * M) { maxB = B; maxM = M; }
        }
        pair++;
        yield { done: pair, total: pairs };
      }
    }
    return { runs, hist, maxB, maxM };
  }
  const exp3 = {
    num: 3, title: 'Atlas of every small key',
    intro: 'Runs the machine for every pair of primes p < q < P and every e coprime to M, in the current modulus mode, and reports the exact largest ratio B_K / M. It is the same census as RBL.machine.atlas, run in slices so that Cancel works.',
    async run(ui) {
      const P = Number(refs.pInput.value.trim());
      if (!Number.isInteger(P) || P < 5 || P > 300) throw new Error('P must be a whole number from 5 to 300.');
      const mode = ctx.state.mode;
      const res = await D().runChunked(atlasSteps(P, mode), {
        sliceMs: 50, signal: ui.signal,
        onProgress: (v) => ui.report(`Prime pair ${fmtInt(v.done)} of ${fmtInt(v.total)}`, v.done / v.total),
      });
      if (ui.signal.aborted || (res && res.code === 'aborted')) return { cancelled: true };
      const { el } = D(), s = histSummary(res.hist), ratio = BM().ratio(res.maxB, res.maxM);
      return { node: el('div', {},
        kvList([['Atlas', `p < q < ${P}, ${modeSym()} mode`], ['n (runs: key and e pairs)', fmtInt(res.runs)], ['Median K', s.median], ['Min K', fmtInt(s.min)], ['Max K', fmtInt(s.max)],
          ['Largest B_K / M (exact)', `${ratio.num}/${ratio.den} = ${BM().ratioText(ratio.num, ratio.den, 5)}`]]),
        histNode(res.hist, `Number of runs for each step count K, n = ${res.runs}`, 'K ='),
        ranNote(res.runs, ui.t0, 'main thread in 50 ms slices')) };
    },
  };

  // 4. CRT speed-up: rsa.decrypt versus rsa.crt on the current key
  function* crtSteps(key, c, n, ui) {
    const now = () => performance.now();
    let reps = 1;
    for (;;) {                                  // choose a batch size whose time is well above the timer resolution
      const t0 = now(); for (let i = 0; i < reps; i++) RBL.rsa.decrypt(c, key);
      if (now() - t0 >= 5 || reps >= 4194304) break;
      reps *= 2; yield { phase: 'calibrate', done: 0, total: n };
    }
    const plain = [], crt = [];
    for (let i = 0; i < n; i++) {
      let t0 = now(); let a = 0n;
      for (let j = 0; j < reps; j++) a = RBL.rsa.decrypt(c, key);
      plain.push((now() - t0) / reps);
      t0 = now(); let b = 0n;
      for (let j = 0; j < reps; j++) b = RBL.rsa.crt(c, key).m;
      crt.push((now() - t0) / reps);
      if (a !== b) throw new Error('rsa.crt and rsa.decrypt disagree; the measurement was discarded.');
      yield { phase: 'measure', done: i + 1, total: n };
    }
    return { reps, plain, crt };
  }
  const exp4 = {
    num: 4, title: 'CRT speed-up measured live',
    intro: 'Times RBL.rsa.decrypt (c^d mod N) against RBL.rsa.crt (Garner\'s form) on the current key, n timings each. A timing is the mean of a batch of identical calls, so that it is far above the clock resolution. The two results are compared on every sample.',
    async run(ui) {
      const key = ctx.state.key;
      if (!key) throw new Error('There is no valid key; fix it in the Keys view.');
      const n = readN();
      const parsed = BM().parseUInt(ctx.state.message);
      const m = parsed === null ? 2n % key.N : parsed % key.N;
      const c = RBL.rsa.encrypt(m, key);
      const res = await D().runChunked(crtSteps(key, c, n, ui), {
        sliceMs: 50, signal: ui.signal,
        onProgress: (v) => ui.report(v.phase === 'calibrate' ? 'Choosing a batch size…' : `Timing ${v.done} of ${v.total}`, v.done / v.total),
      });
      if (ui.signal.aborted || (res && res.code === 'aborted')) return { cancelled: true };
      const { el } = D(), a = measSummary(res.plain), b = measSummary(res.crt);
      const ratio = Math.round(a.median / b.median * 100) / 100;
      return { node: el('div', {},
        kvList([['Key', `N has ${fmtInt(key.bitsN)} bits (${modeSym()} mode)`], ['n (timings per method)', fmtInt(n)], ['Calls per timing', fmtInt(res.reps)], ['Message m used', BM().shorten(m)]]),
        tableOf(['Method (time per call)', 'Median', 'Min', 'Max'], [
          ['rsa.decrypt: c^d mod N', fmtTime(a.median), fmtTime(a.min), fmtTime(a.max)],
          ['rsa.crt: Garner', fmtTime(b.median), fmtTime(b.min), fmtTime(b.max)]]),
        el('p', {}, `Measured ratio of medians, decrypt / crt: ${fmtNum(ratio)} (n = ${fmtInt(n)}). A ratio above 1 means the CRT path was faster on this run.`),
        key.bitsN < 512 ? el('p', { class: 'note' }, 'This key is small, so call overhead dominates the timings. Load the 2048-bit preset in the Keys view for a meaningful comparison.') : null,
        ranNote(n, ui.t0, 'main thread in 50 ms slices')) };
    },
  };

  // 5. key generation time and Miller-Rabin work
  const exp5 = {
    num: 5, title: 'Key-generation time and Miller–Rabin work',
    intro: 'Generates n fresh keys of the chosen size with e = 65537 and reports, for each, the time, the candidates drawn, the candidates removed by trial division and the Miller–Rabin rounds run (the counters of RBL.primes.generateKeySteps).',
    async run(ui) {
      const n = readN(), nlen = Number(refs.sizeSel.value), mode = ctx.state.mode, rec = [];
      const g = await genKeys(ui, n, nlen, mode, (r) => rec.push(r.stats));
      if (g.cancelled) return g;
      const { el } = D();
      const rowOf = (label, vals, fmt) => { const s = measSummary(vals); return [label, fmt(s.median), fmt(s.min), fmt(s.max)]; };
      const whole = (x) => fmtNum(x);
      return { node: el('div', {},
        kvList([['Experiment', `${nlen}-bit N, e = 65537, ${modeSym()} mode`], ['n (fresh keys)', fmtInt(n)]]),
        tableOf(['Per key', 'Median', 'Min', 'Max'], [
          rowOf('Time', rec.map((s) => s.ms), fmtTime),
          rowOf('Candidates drawn', rec.map((s) => s.candidates), whole),
          rowOf('Trial-division rejects', rec.map((s) => s.trialRejects), whole),
          rowOf('Miller–Rabin rounds', rec.map((s) => s.mrRounds), whole)]),
        ranNote(n, ui.t0, `keys generated by the ${pathText(g.path)}`)) };
    },
  };

  function refreshLabHints() {
    if (!refs) return;
    const k = ctx.state.key;
    const c2 = refs.cards[1], c4 = refs.cards[3];
    if (!k) { c2.hint.textContent = c4.hint.textContent = 'No valid key at the moment: fix it in the Keys view to run this experiment.'; }
    else {
      c2.hint.textContent = k.M <= CENSUS_MAX ? `Current M = ${BM().shorten(k.M)} (${modeSym()} mode), within the 10^8 ceiling.` : `Current M = ${BM().shorten(k.M)} is above 10^8, the ceiling for this experiment. Load a smaller key.`;
      c4.hint.textContent = `Current key: N has ${fmtInt(k.bitsN)} bits.`;
    }
    c2.blocked = !k || k.M > CENSUS_MAX;
    c4.blocked = !k;
    for (const c of [refs.cards[0], refs.cards[2], refs.cards[4]]) c.hint.textContent = `Uses the current modulus mode: ${modeSym()}(N).`;
    syncButtons();
  }

  function buildLab() {
    const { el } = D();
    refs.nInput = el('input', { id: 'lab-n', type: 'number', min: '1', max: '200', step: '1', value: '20', inputmode: 'numeric' });
    refs.sizeSel = el('select', { id: 'lab-size' }, KEY_SIZES.map((s) => el('option', { value: String(s), selected: s === 128 }, `${s} bits`)));
    refs.pInput = el('input', { id: 'lab-p', type: 'number', min: '5', max: '300', step: '1', value: '100', inputmode: 'numeric' });
    const shared = el('div', { class: 'row' },
      el('div', { class: 'field' }, el('label', { class: 'label', for: 'lab-n' }, 'n (1 to 200)'), refs.nInput),
      el('div', { class: 'field' }, el('label', { class: 'label', for: 'lab-size' }, 'Key size N'), refs.sizeSel),
      el('div', { class: 'field' }, el('label', { class: 'label', for: 'lab-p' }, 'Atlas limit P (5 to 300)'), refs.pInput));
    refs.cards = [exp1, exp2, exp3, exp4, exp5].map(makeCard);
    const grid = css(el('div', {}, refs.cards.map((c) => c.node)), { display: 'grid', gap: 'var(--gap)', marginTop: '12px' });
    return el('section', { class: 'card', 'aria-labelledby': 'learn-lab-h' },
      el('h2', { id: 'learn-lab-h' }, 'Live lab'),
      el('p', {}, 'These experiments run on this device, on the key and settings you choose here. Every result states its n and when it ran; nothing on this page is a stored statistic, so two runs can differ. Only one experiment runs at a time, and Cancel stops it.'),
      shared,
      el('p', { class: 'note' }, 'n applies to experiments 1, 4 and 5. Key size applies to 1 and 5. The atlas limit applies to 3. Experiment 2 and 4 use the current key.'),
      grid);
  }

  /* ---------------- view ---------------- */
  function mount(host, c) {
    ctx = c;
    const { el } = D();
    loadDone();
    refs = {};
    refs.list = css(el('ol', { 'aria-label': 'Lessons' }), { listStyle: 'none', padding: '0', margin: '0 0 12px', display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))' });
    refs.progress = el('p', { class: 'note' });
    refs.lesson = el('section', { class: 'card', 'aria-labelledby': 'learn-lh' });
    host.appendChild(el('section', { class: 'card', 'aria-labelledby': 'learn-h' },
      el('h1', { id: 'learn-h' }, 'Learn'),
      el('p', {}, 'Eight short lessons take you from remainders to a real 2048-bit key. Each one loads a worked example into the app and ends with a checkpoint whose answer is computed from that example.'),
      refs.list, refs.progress,
      RBL.store.available() ? null : el('p', { class: 'note' }, 'Storage is blocked in this browser, so your progress lasts only until you close the page.')));
    host.appendChild(refs.lesson);
    host.appendChild(buildLab());
    select(curIdx, false);
    refreshLabHints();
  }

  function update(state, changed) {
    if (!refs) return;
    if (changed.includes('route') || changed.includes('key') || changed.includes('mode') || changed.includes('inputs')) refreshLabHints();
  }

  function unmount() {
    if (lab.busy) lab.busy.ctrl.abort();
    lab = { busy: null };
    refs = null; ctx = null;
  }

  RBL.ui.registerView('learn', { mount, update, unmount });
})(typeof globalThis !== 'undefined' ? globalThis : this);
