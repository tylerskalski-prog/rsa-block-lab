/* RSA Block Lab - js/ui/view-keys.js
 * Keys view (plan F01-F07, UI "Views" table): p, q, e fields with field-level errors and one-tap fixes, the Generate
 * panel (size, e choice, live progress, Cancel), the φ/λ switch, the results grid, flags, presets, and a link to the
 * machine. Key generation runs through RBL.work.run (blob: Worker or 50 ms chunks), so the page never freezes on it. */
(function (root) {
  'use strict';
  const RBL = root.RBL;

  const SIZES = [16, 32, 64, 128, 256, 512, 768, 1024, 2048, 4096];
  const E_CHOICES = [
    { v: '3', label: 'e = 3' }, { v: '17', label: 'e = 17' }, { v: '65537', label: 'e = 65537' },
    { v: 'random', label: 'Random coprime e' }, { v: 'typed', label: 'Type e…' },
  ];
  const FIELDS = ['p', 'q', 'e'];
  const FIELD_NAMES = { p: 'Prime p', q: 'Prime q', e: 'Public exponent e' };

  function fmtInt(n) { return Number(n).toLocaleString('en-US'); }
  /** Layout for this view's own wrappers. css/app.css is the coordinator's; element.style from JS is allowed (ui-api 2). */
  function css(node, styles) { Object.assign(node.style, styles); return node; }

  /** Hex chip with the same behaviour as RBL.dom.bigNum: shortened, tap/Enter to expand, Copy. */
  function hexNum(n, label) {
    const { el, copyText } = RBL.dom;
    const h = n.toString(16).toUpperCase();
    const full = '0x' + h;
    const short = h.length <= 24 ? full : `0x${h.slice(0, 10)}…${h.slice(-10)} (${fmtInt(h.length)} hex digits)`;
    const can = short !== full;
    const num = el('span', { class: 'num', tabindex: can ? '0' : null, role: can ? 'button' : null,
      'aria-label': can ? `${label}, ${h.length} hex digits; press to expand` : null }, short);
    let open = false;
    const toggle = () => { if (!can) return; open = !open; num.textContent = open ? full : short; };
    num.addEventListener('click', toggle);
    num.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
    const copy = el('button', { class: 'copy', type: 'button', 'aria-label': `Copy ${label}` }, 'Copy');
    copy.addEventListener('click', () => copyText(full, num));
    return el('span', { class: 'big' }, num, copy);
  }

  let ctx = null, refs = null, job = null, typingTimer = 0, offs = [];

  function numChip(n, label) {
    return refs && refs.radix === 'hex' ? hexNum(n, label) : RBL.dom.bigNum(n, { label });
  }

  /* ---------------- fields ---------------- */
  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 2 + 'px';
  }
  function readInputs() { return { p: refs.inputs.p.value.trim(), q: refs.inputs.q.value.trim(), e: refs.inputs.e.value.trim() }; }
  function commitInputs() {
    clearTimeout(typingTimer); typingTimer = 0;
    if (!ctx || !refs) return; // a blur can fire while the view is being torn down
    const next = readInputs(), cur = ctx.state.inputs || {};
    if (next.p === cur.p && next.q === cur.q && next.e === cur.e) return;
    ctx.setState({ inputs: next });
  }
  function setField(name, value) {
    const ta = refs.inputs[name];
    if (ta.value !== value) { ta.value = value; autoGrow(ta); }
    renderHint(name);
  }
  function renderHint(name) {
    const v = RBL.bigmath.parseUInt(refs.inputs[name].value);
    refs.hints[name].textContent = v === null || v === 0n ? '' : `${fmtInt(RBL.bigmath.bitLength(v))} bits · ${fmtInt(RBL.bigmath.digits(v))} digits`;
  }
  function useValue(field, value) {
    const cur = Object.assign({}, ctx.state.inputs);
    cur[field] = value.toString();
    ctx.setState({ inputs: cur });
    const ta = refs.inputs[field]; if (ta) ta.focus();
  }

  function buildField(name) {
    const { el } = RBL.dom;
    const id = 'kf-' + name;
    const ta = el('textarea', { id, rows: '1', inputmode: 'numeric', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      'aria-describedby': `${id}-hint ${id}-err` });
    ta.addEventListener('input', () => {
      autoGrow(ta); renderHint(name);
      clearTimeout(typingTimer); typingTimer = setTimeout(commitInputs, 350);
    });
    ta.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); commitInputs(); } });
    ta.addEventListener('change', commitInputs);
    ta.addEventListener('blur', commitInputs);
    const hint = el('span', { class: 'note', id: `${id}-hint` });
    const err = el('div', { class: 'error', id: `${id}-err`, 'aria-live': 'polite' });
    refs.inputs[name] = ta; refs.hints[name] = hint; refs.errs[name] = err;
    return el('div', { class: 'field kf-field' },
      el('label', { class: 'label', for: id }, FIELD_NAMES[name]), ta, hint, err);
  }

  function renderErrors(state) {
    const { el, clear } = RBL.dom;
    for (const f of FIELDS) { clear(refs.errs[f]); refs.inputs[f].removeAttribute('aria-invalid'); }
    const errs = state.errors || [];
    for (const e of errs) {
      // 'pq' (no usable e) belongs to the pair: show it under q and mark both.
      const target = e.field === 'pq' ? 'q' : FIELDS.includes(e.field) ? e.field : null;
      if (!target) continue;
      if (e.field === 'pq') refs.inputs.p.setAttribute('aria-invalid', 'true');
      refs.inputs[target].setAttribute('aria-invalid', 'true');
      const box = refs.errs[target];
      box.appendChild(el('div', {}, e.message));
      if (e.fix) box.appendChild(el('div', { class: 'kf-fix' }, e.fix));
      const actions = el('div', { class: 'row kf-actions' });
      if (e.suggest !== undefined && e.suggest !== null) {
        const list = Array.isArray(e.suggest) ? e.suggest : [e.suggest];
        const fieldFor = e.field === 'pq' ? 'q' : e.field;
        for (const s of list) {
          actions.appendChild(el('button', { class: 'btn ghost', type: 'button', onclick: () => useValue(fieldFor, s) },
            list.length > 1 ? `Use ${RBL.bigmath.shorten(s)}` : 'Use suggestion'));
        }
      }
      if (e.code === 'no-usable-e') {
        actions.appendChild(el('button', { class: 'btn ghost', type: 'button', onclick: () => loadPreset(smallestPreset()) }, 'Load the smallest preset'));
      }
      if (actions.childNodes.length) box.appendChild(actions);
    }
  }

  /* ---------------- presets ---------------- */
  function smallestPreset() {
    return RBL.presets.reduce((a, b) => (BigInt(a.p) * BigInt(a.q) <= BigInt(b.p) * BigInt(b.q) ? a : b));
  }
  function loadPreset(pr) {
    cancelJob();
    ctx.setState({ inputs: { p: pr.p, q: pr.q, e: pr.e } });
    RBL.dom.toast('Preset loaded');
  }
  function renderPresets(state) {
    const { el, clear } = RBL.dom;
    const box = refs.presets; clear(box);
    if (!RBL.presets) { box.appendChild(el('p', { class: 'note' }, 'Presets are not available.')); return; }
    const inp = state.inputs || {};
    const buttons = RBL.presets.map((pr) => {
      const active = inp.p === pr.p && inp.q === pr.q && inp.e === pr.e;
      const b = el('button', { class: 'btn ghost kf-preset', type: 'button', 'aria-pressed': active ? 'true' : 'false',
        onclick: () => loadPreset(pr) }, pr.small ? `p=${pr.p}, q=${pr.q}, e=${pr.e}` : `${pr.id === 'fixed-512' ? 512 : 2048}-bit, e=65537`);
      return { pr, b };
    });
    for (const x of buttons) box.appendChild(x.b);
    // Labels come from deriveKey (the large keys take a moment), so fill them in one per tick after first paint.
    const mode = state.mode;
    let i = 0;
    const next = () => {
      if (!refs || refs.presets !== box || i >= buttons.length) return;
      const { pr, b } = buttons[i++];
      b.textContent = RBL.presets.describe(pr, mode).label;
      refs.presetTimer = setTimeout(next, 0);
    };
    clearTimeout(refs.presetTimer);
    refs.presetTimer = setTimeout(next, 0);
  }

  /* ---------------- generate ---------------- */
  function selectedSize() { return Number(refs.size.value); }
  function syncEChoices() {
    const nlen = selectedSize();
    const opt65537 = refs.eSel.querySelector('option[value="65537"]');
    const tooSmall = nlen < 24;
    opt65537.disabled = tooSmall;
    opt65537.textContent = tooSmall ? 'e = 65537 (needs N of 24 bits or more)' : 'e = 65537';
    if (tooSmall && refs.eSel.value === '65537') refs.eSel.value = '17';
    refs.eTypedWrap.hidden = refs.eSel.value !== 'typed';
    renderFipsNote();
  }
  function renderFipsNote() {
    const nlen = selectedSize(), ev = refs.eSel.value;
    const parts = [];
    if (nlen < 2048) parts.push(`N below 2,048 bits`);
    if (ev === '3' || ev === '17' || ev === 'random') parts.push('e below 2¹⁶');
    refs.genFips.textContent = parts.length
      ? `Not FIPS 186-5 conformant (${parts.join(', ')}). Fine for learning; never for real secrets.`
      : 'Meets the FIPS 186-5 size and exponent rules, but this app is for learning only: never use its keys for real secrets.';
  }
  function chooseE() {
    const v = refs.eSel.value, nlen = selectedSize(), B = RBL.bigmath;
    if (v === 'typed') {
      const e = B.parseUInt(refs.eTyped.value);
      if (e === null) return { error: 'e must be a whole number, digits only.' };
      return { e };
    }
    if (v === 'random') {
      // Odd e from 3 up to 2^min(16, nlen/2 - 2) - 1. Generation then makes it coprime: it keeps only primes p, q
      // with gcd(e, p - 1) = gcd(e, q - 1) = 1, so gcd(e, φ) = gcd(e, λ) = 1.
      const bits = Math.min(16, nlen / 2 - 2);
      const hi = (1n << BigInt(bits)) - 1n;
      return { e: B.randomBetween(3n, hi) | 1n };
    }
    return { e: BigInt(v) };
  }
  function progressText(v, path) {
    const phase = v.phase === 'q' ? 'Drawing q' : 'Drawing p';
    return `${phase}: ${fmtInt(v.candidates)} candidates · ${fmtInt(v.trialRejects)} trial-division rejects · ` +
      `${fmtInt(v.mrRounds)} Miller–Rabin rounds · ${fmtInt(Math.round(v.ms))} ms` + (path ? ` (${path === 'worker' ? 'background worker' : 'main thread, 50 ms slices'})` : '');
  }
  function setBusy(busy) {
    refs.genBtn.disabled = busy;
    refs.cancelBtn.hidden = !busy;
    refs.size.disabled = busy; refs.eSel.disabled = busy; refs.eTyped.disabled = busy;
  }
  function cancelJob() { if (job) { job.ctrl.abort(); } }

  function generate() {
    if (job) return;
    const { el, clear } = RBL.dom;
    clear(refs.genErr);
    const pick = chooseE();
    if (pick.error) { refs.genErr.appendChild(el('div', {}, pick.error)); refs.eTyped.focus(); return; }
    const nlen = selectedSize(), e = pick.e, mode = ctx.state.mode;
    const ctrl = new AbortController();
    const me = { ctrl };
    job = me;
    setBusy(true);
    refs.genStatus.textContent = `Generating a ${fmtInt(nlen)}-bit key with e = ${RBL.bigmath.shorten(e)} (${mode === 'phi' ? 'φ' : 'λ'} mode)…`;
    refs.genProgress.textContent = '';
    RBL.work.run('keygen', { nlen, e, mode }, {
      signal: ctrl.signal,
      onProgress: (v, path) => { if (job === me && refs) refs.genProgress.textContent = progressText(v, path); },
    }).then((r) => {
      if (job !== me) return;
      job = null;
      if (!refs) return;
      setBusy(false);
      if (r.ok) {
        const s = r.stats;
        refs.genStatus.textContent = `Done: ${fmtInt(nlen)}-bit key with e = ${RBL.bigmath.shorten(e)}.`;
        refs.genProgress.textContent = `Found after ${fmtInt(s.candidates)} candidates, ${fmtInt(s.trialRejects)} trial-division rejects, ` +
          `${fmtInt(s.mrRounds)} Miller–Rabin rounds, ${fmtInt(Math.round(s.ms))} ms (one run, n = 1; ${r.path === 'worker' ? 'background worker' : 'main thread, 50 ms slices'}).`;
        ctx.setState({ inputs: { p: r.p.toString(), q: r.q.toString(), e: e.toString() } });
        RBL.dom.toast(`New ${fmtInt(nlen)}-bit key ready`);
      } else {
        const er = (r.errors && r.errors[0]) || { message: 'Key generation failed.' };
        refs.genStatus.textContent = er.code === 'keygen-cancelled' ? 'Cancelled.' : 'Key generation stopped.';
        clear(refs.genErr);
        refs.genErr.appendChild(el('div', {}, er.message));
        if (er.fix) refs.genErr.appendChild(el('div', { class: 'kf-fix' }, er.fix));
      }
    }, (err) => {
      if (job !== me) return;
      job = null;
      if (!refs) return;
      setBusy(false);
      refs.genStatus.textContent = 'Key generation stopped.';
      refs.genErr.appendChild(el('div', {}, `Key generation failed: ${err && err.message}`));
    });
  }

  /* ---------------- results ---------------- */
  const FLAG_TEXT = {
    ownExponentLambda: (k) => `e² ≡ 1 (mod λ): e undoes itself modulo λ, so d (λ form) = ${RBL.bigmath.shorten(k.dLambda)} = e mod λ. ` +
      'Encrypting twice gives the message back. In φ mode d can still differ from e.',
    closePrimes: () => 'p and q are too close together (|p − q| ≤ 2^(b − 100)). Fermat’s method factors N quickly when the primes are this close.',
    eIsThree: () => 'e = 3: without padding, any message m with m³ < N never wraps round N, so the ordinary cube root of c gives m back. Use padding (Text view).',
  };

  function renderResults(state) {
    const { el, clear } = RBL.dom;
    const box = refs.results; clear(box);
    const k = state.key;
    refs.openMachine.disabled = !k;
    if (!k) {
      box.appendChild(el('p', { class: 'note' }, (state.errors && state.errors.length)
        ? 'Fix the highlighted field to see the key.' : 'Enter p, q and e, load a preset, or generate a key.'));
      clear(refs.flags);
      refs.fips.textContent = ''; refs.fips.hidden = true;
      return;
    }
    const B = RBL.bigmath;
    const sym = k.mode === 'phi' ? 'φ' : 'λ';
    const rows = [
      ['N = p·q', numChip(k.N, 'N')],
      ['Size of N', el('span', { class: 'num' }, `${fmtInt(k.bitsN)} bits · ${fmtInt(k.digitsN)} digits`)],
      ['φ(N) = (p−1)(q−1)', numChip(k.phi, 'phi of N')],
      ['λ(N) = lcm(p−1, q−1)', numChip(k.lambda, 'lambda of N')],
      ['gcd(p−1, q−1)', numChip(k.g, 'gcd of p minus 1 and q minus 1')],
      [`M (${sym} mode)`, numChip(k.M, 'M')],
      ['e', numChip(k.e, 'e')],
      ['d (φ form) = e⁻¹ mod φ', numChip(k.dPhi, 'd, phi form')],
      ['d (λ form) = e⁻¹ mod λ', numChip(k.dLambda, 'd, lambda form')],
      ['dP = d mod (p−1)', numChip(k.dP, 'dP')],
      ['dQ = d mod (q−1)', numChip(k.dQ, 'dQ')],
      ['qInv = q⁻¹ mod p', numChip(k.qInv, 'qInv')],
      ['Fixed points (mᵉ = m)', el('span', {}, numChip(k.fixedPoints, 'fixed-point count'), ' ',
        el('span', { class: 'note' }, `of ${B.shorten(k.N)} messages`))],
      ['Machine steps K', el('span', { class: 'num' }, `${fmtInt(k.machine.K)} (${k.machine.K % 2 ? 'odd: d = M − B' : 'even: d = B'})`)],
    ];
    const dl = el('dl', { class: 'kv kf-kv' });
    for (const [dt, dd] of rows) dl.appendChild(css(el('div', { class: 'kf-row' }, el('dt', {}, dt), el('dd', {}, dd)), { display: 'contents' }));
    css(dl, { margin: '0 0 12px' });
    box.appendChild(dl);
    box.appendChild(el('p', { class: 'note' }, `The machine uses d (${sym} form). dP, dQ and qInv come from that d.`));

    clear(refs.flags);
    const on = Object.keys(FLAG_TEXT).filter((f) => k.flags && k.flags[f]);
    if (!on.length) refs.flags.appendChild(el('li', { class: 'flag good' }, 'No warnings for this key.'));
    for (const f of on) refs.flags.appendChild(el('li', { class: 'flag bad' }, FLAG_TEXT[f](k)));
    const parts = [];
    if (k.bitsN < 2048) parts.push(`N has ${fmtInt(k.bitsN)} bits, below 2,048`);
    if (k.e < 65536n) parts.push('e is below 2¹⁶');
    refs.fips.textContent = parts.length ? `Not FIPS 186-5 conformant: ${parts.join('; ')}. Fine for learning; never for real secrets.` : '';
    refs.fips.hidden = !parts.length;
  }

  function renderMode(state) {
    for (const b of refs.modeBtns) b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode));
  }

  /* ---------------- view ---------------- */
  function mount(host, c) {
    ctx = c;
    const { el } = RBL.dom;
    refs = { inputs: {}, hints: {}, errs: {}, radix: 'dec', presetTimer: 0 };

    // Key card
    const fieldRow = css(el('div', { class: 'kf-fields' }, FIELDS.map(buildField)), { display: 'grid', gap: '12px', margin: '12px 0' });
    refs.modeBtns = ['phi', 'lambda'].map((m) => el('button', { type: 'button', dataset: { mode: m }, 'aria-pressed': 'false',
      onclick: () => { if (ctx.state.mode !== m) ctx.setState({ mode: m }); } }, m === 'phi' ? 'φ(N)' : 'λ(N)'));
    const modeSeg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Machine modulus M' }, refs.modeBtns);
    const keyCard = el('section', { class: 'card kf-card', 'aria-labelledby': 'kf-h' },
      el('h1', { id: 'kf-h' }, 'Keys'),
      el('p', { class: 'note' }, 'Type two primes p, q and a public exponent e as decimal whole numbers of any size, or load a preset.'),
      fieldRow,
      el('div', { class: 'row kf-mode' },
        el('div', {}, el('span', { class: 'label', id: 'kf-mode-l' }, 'Machine modulus M'), modeSeg),
        el('p', { class: 'note kf-mode-note' }, 'φ(N) = (p−1)(q−1) is the textbook choice; λ(N) = lcm(p−1, q−1) is the PKCS #1 choice and gives a smaller d.')));

    // Presets
    refs.presets = css(el('div', { class: 'kf-presets' }), { display: 'flex', flexWrap: 'wrap', gap: '8px' });
    const presetCard = el('section', { class: 'card', 'aria-labelledby': 'kf-ph' },
      el('h2', { id: 'kf-ph' }, 'Presets'), refs.presets);

    // Generate card
    refs.size = el('select', { id: 'kf-size' }, SIZES.map((s) => el('option', { value: String(s), selected: s === 512 }, `${fmtInt(s)} bits`)));
    refs.eSel = el('select', { id: 'kf-esel' }, E_CHOICES.map((o) => el('option', { value: o.v, selected: o.v === '65537' }, o.label)));
    refs.eTyped = el('input', { id: 'kf-etyped', type: 'text', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false', value: '65537' });
    refs.eTypedWrap = el('div', { class: 'field', hidden: true }, el('label', { class: 'label', for: 'kf-etyped' }, 'Your e (odd, at least 3)'), refs.eTyped);
    refs.size.addEventListener('change', syncEChoices);
    refs.eSel.addEventListener('change', syncEChoices);
    refs.genBtn = el('button', { class: 'btn', type: 'button', onclick: generate }, 'Generate');
    refs.cancelBtn = el('button', { class: 'btn ghost', type: 'button', hidden: true, onclick: cancelJob }, 'Cancel');
    refs.genStatus = el('p', { class: 'kf-status', 'aria-live': 'polite' });
    refs.genProgress = el('p', { class: 'note num kf-progress' });
    refs.genErr = el('div', { class: 'kf-generr', role: 'alert' });
    refs.genFips = el('p', { class: 'note' });
    const genCard = el('section', { class: 'card', 'aria-labelledby': 'kf-gh' },
      el('h2', { id: 'kf-gh' }, 'Generate a key'),
      el('div', { class: 'row' },
        el('div', { class: 'field' }, el('label', { class: 'label', for: 'kf-size' }, 'Size of N'), refs.size),
        el('div', { class: 'field' }, el('label', { class: 'label', for: 'kf-esel' }, 'Public exponent'), refs.eSel),
        refs.eTypedWrap),
      el('div', { class: 'row kf-genrow' }, refs.genBtn, refs.cancelBtn),
      refs.genFips, refs.genStatus, refs.genProgress, refs.genErr);

    // Results card
    refs.radixBtns = ['dec', 'hex'].map((r) => el('button', { type: 'button', dataset: { radix: r }, 'aria-pressed': String(r === 'dec'),
      onclick: () => { refs.radix = r; for (const b of refs.radixBtns) b.setAttribute('aria-pressed', String(b.dataset.radix === r)); renderResults(ctx.state); } },
      r === 'dec' ? 'Decimal' : 'Hex'));
    refs.results = el('div', { class: 'kf-results' });
    refs.flags = css(el('ul', { class: 'kf-flags', 'aria-label': 'Warnings' }), { listStyle: 'none', padding: '0', margin: '0 0 12px', display: 'grid', gap: '8px' });
    refs.fips = el('p', { class: 'flag', hidden: true });
    refs.openMachine = el('button', { class: 'btn', type: 'button', onclick: () => ctx.go('machine') }, 'Open the machine');
    const resCard = el('section', { class: 'card', 'aria-labelledby': 'kf-rh' },
      css(el('div', { class: 'row kf-reshead' }, el('h2', { id: 'kf-rh' }, 'Your key'),
        el('div', { class: 'seg', role: 'group', 'aria-label': 'Number base' }, refs.radixBtns)),
      { justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }),
      refs.results,
      el('h3', {}, 'Warnings'), refs.flags, refs.fips,
      el('div', { class: 'row' }, refs.openMachine));

    host.appendChild(el('div', { class: 'grid-2 kf-grid' },
      css(el('div', { class: 'kf-col' }, keyCard, genCard, presetCard), { display: 'grid', gap: 'var(--gap)', alignContent: 'start', minWidth: '0' }),
      css(el('div', { class: 'kf-col' }, resCard), { display: 'grid', gap: 'var(--gap)', alignContent: 'start', minWidth: '0' })));

    syncEChoices();
    const onResize = () => { if (refs) for (const f of FIELDS) autoGrow(refs.inputs[f]); };
    root.addEventListener('resize', onResize);
    offs.push(() => root.removeEventListener('resize', onResize));
  }

  function update(state, changed) {
    if (!refs) return;
    const all = changed.includes('route');
    if (all || changed.includes('inputs')) {
      const inp = state.inputs || {};
      for (const f of FIELDS) setField(f, inp[f] === undefined ? '' : String(inp[f]));
    }
    if (all || changed.includes('inputs') || changed.includes('mode') || changed.includes('key') || changed.includes('errors')) {
      renderErrors(state);
      renderResults(state);
      renderPresets(state);
    }
    if (all || changed.includes('mode')) renderMode(state);
  }

  function unmount() {
    cancelJob();
    job = null;
    clearTimeout(typingTimer); typingTimer = 0;
    if (refs) clearTimeout(refs.presetTimer);
    for (const off of offs) off();
    offs = [];
    refs = null;
    ctx = null;
  }

  RBL.ui.registerView('keys', { mount, update, unmount });
})(typeof globalThis !== 'undefined' ? globalThis : this);
