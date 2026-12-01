/* RSA Block Lab - js/ui/view-machine.js
 * Machine view (plan: "UI and visual design" Views table; "3D scene and renderer"): the stepper bound to state.step,
 * the 3D block scene with camera controls and the Slot A / Slot B towers, the live step sentence, the whole-run strip,
 * the matrix panel (Q_k, P_k, R_k), the final line (1 = s·M + t·e => d), the ledger with invariant checks, and the
 * step-count census. Every number comes from RBL.machine.run / checkInvariants / distributionSteps (BigInt or exact). */
(function (root) {
  'use strict';
  const RBL = root.RBL;

  const STRIP_MAX = 6;            // K > 6: first 3 + last 3
  const LEDGER_HEAD = 50;         // K > 100: first 50 + last 50 + "Show all"
  const CENSUS_AUTO = 1000000n;   // run the census at once up to this M; above it, on request
  const CENSUS_CEILING = 100000000n;
  const ANIM_MS = 400;

  let ctx = null, refs = null, cur = null, offs = [];
  let liveCam = null, drag = null, rafId = 0, anim = null, census = null, stripCamKey = '';
  const pointers = new Map();

  /* ---------------- small helpers ---------------- */
  const short = (n) => RBL.bigmath.shorten(n, { head: 6, tail: 6, max: 16 });
  const cell = (n) => RBL.bigmath.shorten(n, { head: 4, tail: 4, max: 12 });
  const fmtInt = (n) => Number(n).toLocaleString('en-US');
  const css = (node, styles) => { Object.assign(node.style, styles); return node; };
  const plural = (n, one, many) => (n === 1n || n === 1 ? one : many);
  const reducedMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const inField = (t) => !!(t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
  const modeName = () => (cur && cur.key.mode === 'lambda' ? 'λ' : 'φ');

  function on(target, type, fn, opts) { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); }

  /* ---------------- mount / update / unmount ---------------- */
  function mount(host, c) {
    ctx = c;
    refs = { host };
    cur = null;
    on(root, 'keydown', onKey);
    if (root.matchMedia) {
      const mq = root.matchMedia('(prefers-color-scheme: dark)');
      const fn = () => { if (ctx.state.theme === 'system') themeChanged(); };
      if (mq.addEventListener) { mq.addEventListener('change', fn); offs.push(() => mq.removeEventListener('change', fn)); }
    }
    build();
  }

  function update(state, changed) {
    if (!refs) return;
    if (!cur || state.key !== cur.key || changed.includes('inputs') || changed.includes('mode')) { build(); return; }
    if (changed.includes('theme')) { themeChanged(); }
    if (changed.includes('step')) showStep(clampStep(state.step), true);
    if (changed.includes('camera') && !drag) { renderMain(); maybeRenderStrip(); syncCameraButtons(); }
  }

  function unmount() {
    stopAnim();
    if (rafId) { root.cancelAnimationFrame(rafId); rafId = 0; }
    cancelCensus();
    for (const off of offs) { try { off(); } catch (_) { /* ignore */ } }
    offs = [];
    if (refs && refs.ro) refs.ro.disconnect();
    pointers.clear(); drag = null; liveCam = null;
    refs = null; cur = null; ctx = null;
  }

  function themeChanged() {
    RBL.scene3d.invalidateColors();
    if (!cur) return;
    renderMain(); renderStrip(); if (cur.dist) renderHistogram(cur.dist);
  }

  /* ---------------- build ---------------- */
  function build() {
    const { el, clear } = RBL.dom;
    stopAnim(); cancelCensus();
    if (refs.ro) { refs.ro.disconnect(); refs.ro = null; }
    clear(refs.host);
    const key = ctx.state.key;
    if (!key || !key.machine) { cur = null; refs.host.appendChild(noKeyCard()); return; }
    const tr = key.machine;
    const inv = RBL.machine.checkInvariants(key.M, key.e, tr);
    const badSteps = new Map();
    for (const f of inv.failures) badSteps.set(f.k, (badSteps.get(f.k) || []).concat(f.invariant));
    cur = { key, tr, inv, badSteps, idx: -1, scenes: new Map(), ledgerAll: false, rows: new Map(), dist: null };

    refs.host.appendChild(stepperCard());
    refs.host.appendChild(sceneCard());
    refs.host.appendChild(stripCard());
    refs.host.appendChild(el('div', { class: 'grid-2' }, matrixCard(), finalCard()));
    refs.host.appendChild(ledgerCard());
    refs.host.appendChild(censusCard());

    if (root.ResizeObserver) {
      let lastW = 0;
      refs.ro = new root.ResizeObserver(() => {
        const w = refs && refs.sceneWrap ? refs.sceneWrap.clientWidth : 0;
        if (w && Math.abs(w - lastW) > 1) { lastW = w; renderMain(); }
      });
      refs.ro.observe(refs.sceneWrap);
    }
    showStep(clampStep(ctx.state.step), false);
    renderStrip();
    syncCameraButtons();
    if (key.M <= CENSUS_AUTO) startCensus();
  }

  function noKeyCard() {
    const { el } = RBL.dom;
    const errs = ctx.state.errors || [];
    return el('section', { class: 'card' },
      el('h1', {}, 'Block machine'),
      el('div', { class: 'placeholder' },
        el('p', {}, errs.length
          ? `There is no valid key to run yet: ${errs[0].message}`
          : 'There is no key to run yet. Choose two primes p and q and a public exponent e in the Keys view, and the machine will build d here, one block at a time.'),
        el('button', { class: 'btn', type: 'button', onclick: () => ctx.go('keys') }, 'Open the Keys view')));
  }

  function clampStep(s) {
    const K = cur ? cur.tr.K : 1;
    const n = Number.isFinite(s) ? Math.trunc(s) : 0;
    return Math.min(K - 1, Math.max(0, n));
  }
  function goStep(i) { if (!cur) return; const j = clampStep(i); if (j !== ctx.state.step) ctx.setState({ step: j }); }

  /* ---------------- stepper ---------------- */
  function stepperCard() {
    const { el } = RBL.dom;
    const K = cur.tr.K, key = cur.key;
    const btn = (label, aria, fn) => el('button', { class: 'btn ghost', type: 'button', 'aria-label': aria, onclick: fn }, label);
    refs.first = btn('First', 'First step', () => goStep(0));
    refs.prev = btn('Prev', 'Previous step', () => goStep(ctx.state.step - 1));
    refs.next = btn('Next', 'Next step', () => goStep(ctx.state.step + 1));
    refs.last = btn('Last', 'Last step', () => goStep(K - 1));
    refs.range = el('input', { type: 'range', min: '1', max: String(K), step: '1', value: '1', 'aria-label': 'Step' });
    css(refs.range, { flex: '1 1 140px', minHeight: '44px', minWidth: '0', accentColor: 'var(--accent)' });
    refs.range.addEventListener('input', () => goStep(Number(refs.range.value) - 1));
    refs.stepOut = el('output', { class: 'num', 'aria-live': 'off' }, '');
    css(refs.stepOut, { alignSelf: 'center', whiteSpace: 'nowrap' });
    refs.sentence = el('p', { 'aria-live': 'polite' }, '');
    css(refs.sentence, { marginTop: '12px', marginBottom: '0' });
    const M = key.mode === 'lambda' ? 'λ' : 'φ';
    return el('section', { class: 'card' },
      el('h1', {}, 'Block machine'),
      el('p', { class: 'note' }, `Board ${M} × e = `, RBL.dom.bigNum(key.M, { label: M, noCopy: true }), ' × ', RBL.dom.bigNum(key.e, { label: 'e', noCopy: true }),
        `. Each step cuts the largest squares from the board; the sliver left over turns 90° and becomes the next board. ${fmtInt(K)} ${plural(K, 'step', 'steps')} in all.`),
      css(el('div', { class: 'row' }, refs.first, refs.prev, refs.range, refs.next, refs.last, refs.stepOut), { alignItems: 'center' }),
      refs.sentence);
  }

  function sentenceFor(idx) {
    const st = cur.tr.steps[idx], K = cur.tr.K, last = idx === K - 1;
    const sq = st.q === 1n ? 'square' : 'squares';
    let s = `Step ${st.k} of ${K}: the ${short(st.W)} × ${short(st.H)} board holds ${short(st.q)} ${sq} of side ${short(st.H)}, leaving a sliver ${short(st.r)} wide. `;
    if (last) {
      const rule = K % 2 === 0 ? 'K is even, so d = B' : `K is odd, so d = ${modeName()} − B`;
      s += `The sliver is 1 wide, so gcd = 1 and the machine stops. Slot A takes the old B: A = ${short(st.A)}. Slot B = ${short(st.Aold)} + ${short(st.q)}·${short(st.Bold)} = ${short(st.B)}. ${rule} = ${short(cur.key.d)}.`;
    } else {
      s += `The sliver turns 90° and becomes the ${short(st.H)} × ${short(st.r)} board. Slot A takes the old B: A = ${short(st.A)}. Slot B = ${short(st.Aold)} + ${short(st.q)}·${short(st.Bold)} = ${short(st.B)}.`;
    }
    return s;
  }

  /* ---------------- scene ---------------- */
  function sceneCard() {
    const { el } = RBL.dom;
    const S = RBL.svg;
    refs.svg = S.s('svg', { class: 'scene', role: 'img', 'aria-label': 'Block machine scene', focusable: 'false' });
    refs.sceneWrap = el('div', {}, refs.svg);
    css(refs.sceneWrap, { position: 'relative', minWidth: '0' });
    bindPointer(refs.svg);
    const preset = (name, label) => el('button', { type: 'button', 'aria-pressed': 'false', dataset: { preset: name }, onclick: () => applyPreset(name) }, label);
    refs.presets = el('div', { class: 'seg', role: 'group', 'aria-label': 'Camera presets' },
      preset('iso', 'Iso'), preset('top', 'Top'), preset('front', 'Front'), preset('reset', 'Reset'));
    const zoomBtn = (label, aria, f) => el('button', { class: 'btn ghost', type: 'button', 'aria-label': aria, onclick: () => zoomBy(f) }, label);
    refs.zoomOut = zoomBtn('−', 'Zoom out', 1 / 1.25);
    refs.zoomIn = zoomBtn('+', 'Zoom in', 1.25);
    css(refs.zoomOut, { minWidth: '44px' }); css(refs.zoomIn, { minWidth: '44px' });
    refs.slots = el('dl', { class: 'kv' });
    css(refs.slots, { marginTop: '12px', marginBottom: '0' });
    return el('section', { class: 'card', 'aria-label': 'Machine scene' },
      refs.sceneWrap,
      css(el('div', { class: 'row' }, refs.presets, el('div', { class: 'row', role: 'group', 'aria-label': 'Zoom' }, refs.zoomOut, refs.zoomIn)), { marginTop: '12px', alignItems: 'center' }),
      el('p', { class: 'note' }, 'Drag or swipe to orbit, wheel or pinch to zoom. Keys: Q / E turn, R / F tilt, ← / → step.'),
      refs.slots);
  }

  function sceneFor(idx) {
    let sc = cur.scenes.get(idx);
    if (!sc) { sc = RBL.scene3d.sceneForStep(cur.tr, idx, { mode: cur.key.mode }); cur.scenes.set(idx, sc); }
    return sc;
  }
  function sceneSize() {
    const w = Math.max(240, Math.round(refs.sceneWrap.clientWidth || 600));
    const h = Math.round(Math.min(520, Math.max(280, w * (w < 600 ? 0.9 : 0.55))));
    return { w, h };
  }
  function camNow() { return RBL.scene3d.clampCamera(liveCam || ctx.state.camera); }
  function renderMain() {
    if (!cur || !refs || anim) return null;
    const { w, h } = sceneSize();
    const r = RBL.scene3d.render(refs.svg, sceneFor(cur.idx), camNow(), { width: w, height: h });
    refs.lastRender = r;
    return r;
  }

  function showStep(idx, animate) {
    const prev = cur.idx;
    cur.idx = idx;
    const st = cur.tr.steps[idx], K = cur.tr.K;
    refs.range.value = String(idx + 1);
    refs.stepOut.textContent = `Step ${fmtInt(idx + 1)} of ${fmtInt(K)}`;
    refs.first.disabled = refs.prev.disabled = idx === 0;
    refs.next.disabled = refs.last.disabled = idx === K - 1;
    const sent = sentenceFor(idx);
    refs.sentence.textContent = sent;
    refs.svg.setAttribute('aria-label', `3D view of step ${st.k} of ${K}. ${sent} ${idx === K - 1 ? 'A gold d block sits on top of the Slot B tower.' : ''}`.trim());
    renderSlots(idx);
    renderMatrix(idx);
    highlightLedger(idx);
    highlightStrip(idx);
    if (animate && prev >= 0 && idx === prev + 1 && !reducedMotion()) startAnim(prev, idx);
    else { stopAnim(); renderMain(); }
  }

  function renderSlots(idx) {
    const { el, clear, bigNum } = RBL.dom;
    const st = cur.tr.steps[idx], last = idx === cur.tr.K - 1;
    clear(refs.slots);
    refs.slots.appendChild(el('dt', {}, 'Slot A'));
    refs.slots.appendChild(el('dd', {}, bigNum(st.A, { label: 'Slot A' }), el('span', { class: 'note' }, ' (the old B)')));
    refs.slots.appendChild(el('dt', {}, 'Slot B'));
    refs.slots.appendChild(el('dd', {}, bigNum(st.B, { label: 'Slot B' }),
      el('span', { class: 'note' }, ` = ${short(st.Aold)} grey (old A) + ${short(st.q)} × ${short(st.Bold)} green (q × old B)`)));
    const tw = sceneFor(idx).towers;
    if (tw.mode !== 'unit') {
      refs.slots.appendChild(el('dt', {}, 'Towers'));
      refs.slots.appendChild(el('dd', { class: 'note' }, tw.mode === 'scaled'
        ? `1 cube = ${tw.n} units; a short cube holds the remainder (fewer than ${tw.n} units).`
        : 'Columns on a log₁₀ scale, with a tick at each power of 10; the grey share of Slot B is drawn in proportion to its value.'));
    }
    if (last) {
      refs.slots.appendChild(el('dt', {}, 'd'));
      refs.slots.appendChild(el('dd', {}, bigNum(cur.key.d, { label: 'd' }),
        el('span', { class: 'note' }, cur.tr.K % 2 === 0 ? ' = B (K even)' : ` = ${modeName()} − B (K odd)`)));
    }
  }

  /* ---------------- motion ---------------- */
  function startAnim(fromIdx, toIdx) {
    stopAnim();
    const S3 = RBL.scene3d;
    const { w, h } = sceneSize();
    const cs = camNow(), cam = S3.camera(cs.yaw, cs.pitch);
    const sc = sceneFor(fromIdx);
    const fit = S3.fitScene(sc, cam, w, h, 24, cs.zoom, sc.badges.length * 17);
    const t0 = root.performance.now();
    anim = { toIdx, id: 0 };
    const frame = (now) => {
      if (!anim || !refs) return;
      const t = Math.min(1, (now - t0) / ANIM_MS);
      if (t >= 1) { anim = null; renderMain(); return; }
      S3.render(refs.svg, sc, cs, { width: w, height: h, anim: { t, fit } });
      anim.id = root.requestAnimationFrame(frame);
    };
    anim.id = root.requestAnimationFrame(frame);
  }
  function stopAnim() { if (anim) { root.cancelAnimationFrame(anim.id); anim = null; } }

  /* ---------------- camera controls ---------------- */
  function setCamera(c) { ctx.setState({ camera: RBL.scene3d.clampCamera(c) }); }
  function applyPreset(name) {
    const p = RBL.scene3d.PRESETS[name];
    setCamera(Object.assign({}, ctx.state.camera, p));
  }
  function zoomBy(f) { const c = camNow(); setCamera(Object.assign({}, c, { zoom: c.zoom * f })); }
  function syncCameraButtons() {
    if (!refs || !refs.presets) return;
    const c = camNow();
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    for (const b of refs.presets.querySelectorAll('button')) {
      const p = RBL.scene3d.PRESETS[b.dataset.preset];
      const match = b.dataset.preset !== 'reset' && near(c.yaw, ((p.yaw % 360) + 360) % 360) && near(c.pitch, p.pitch);
      b.setAttribute('aria-pressed', match ? 'true' : 'false');
    }
    refs.zoomOut.disabled = c.zoom <= RBL.scene3d.LIMITS.zoomMin + 1e-9;
    refs.zoomIn.disabled = c.zoom >= RBL.scene3d.LIMITS.zoomMax - 1e-9;
  }

  function onKey(ev) {
    if (!cur || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || inField(ev.target)) return;
    const c = camNow();
    let handled = true;
    switch (ev.key) {
      case 'ArrowLeft': goStep(ctx.state.step - 1); break;
      case 'ArrowRight': goStep(ctx.state.step + 1); break;
      case 'q': case 'Q': setCamera(Object.assign({}, c, { yaw: c.yaw - 15 })); break;
      case 'e': case 'E': setCamera(Object.assign({}, c, { yaw: c.yaw + 15 })); break;
      case 'r': case 'R': setCamera(Object.assign({}, c, { pitch: c.pitch + 5 })); break;
      case 'f': case 'F': setCamera(Object.assign({}, c, { pitch: c.pitch - 5 })); break;
      case '+': case '=': zoomBy(1.25); break;
      case '-': case '_': zoomBy(1 / 1.25); break;
      default: handled = false;
    }
    if (handled) ev.preventDefault();
  }

  function bindPointer(svg) {
    svg.addEventListener('pointerdown', (ev) => {
      if (!cur) return;
      try { svg.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const c = camNow();
      liveCam = Object.assign({}, c);
      drag = { start: Object.assign({}, c), x: ev.clientX, y: ev.clientY, moved: false, pinch: null };
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        drag.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: c.zoom };
      }
      ev.preventDefault();
    });
    const move = (ev) => {
      if (!drag || !pointers.has(ev.pointerId)) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pointers.size >= 2 && drag.pinch) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        liveCam = RBL.scene3d.clampCamera(Object.assign({}, liveCam, { zoom: drag.pinch.zoom * d / drag.pinch.d }));
      } else {
        const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        liveCam = RBL.scene3d.clampCamera({ yaw: drag.start.yaw - dx * 0.5, pitch: drag.start.pitch + dy * 0.4, zoom: liveCam.zoom });
      }
      drag.moved = drag.moved || pointers.size >= 2;
      if (!rafId) rafId = root.requestAnimationFrame(() => { rafId = 0; stopAnim(); renderMain(); });
    };
    const end = (ev) => {
      if (!pointers.has(ev.pointerId)) return;
      pointers.delete(ev.pointerId);
      if (pointers.size > 0) {   // pinch ended: continue as a one-finger orbit from here
        const [p] = [...pointers.values()];
        drag = { start: Object.assign({}, liveCam), x: p.x, y: p.y, moved: drag.moved, pinch: null };
        return;
      }
      const moved = drag && drag.moved, cam = liveCam;
      drag = null; liveCam = null;
      if (moved && cam) setCamera(cam);       // drag ended: commit; the strip redraws now
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('wheel', (ev) => {
      if (!cur) return;
      ev.preventDefault();
      const c = camNow();
      setCamera(Object.assign({}, c, { zoom: c.zoom * Math.exp(-ev.deltaY * 0.0015) }));
    }, { passive: false });
  }

  /* ---------------- whole-run strip ---------------- */
  function stripCard() {
    const { el } = RBL.dom;
    refs.strip = el('div', {});
    css(refs.strip, { display: 'flex', alignItems: 'stretch', gap: '6px', padding: '8px', width: 'max-content' });
    const wrap = el('div', { class: 'table-wrap' }, refs.strip);
    return el('section', { class: 'card', 'aria-label': 'Whole run' },
      el('h2', {}, 'Whole run'),
      el('p', { class: 'note' }, cur.tr.K > STRIP_MAX
        ? `Every board from the same camera, with its towers below (first 3 and last 3 of ${fmtInt(cur.tr.K)} steps). Tap a panel to jump to that step.`
        : 'Every board from the same camera, with its towers below. Tap a panel to jump to that step.'),
      wrap);
  }
  function stripSteps() {
    const K = cur.tr.K;
    if (K <= STRIP_MAX) return Array.from({ length: K }, (_, i) => i);
    return [0, 1, 2, null, K - 3, K - 2, K - 1];
  }
  function maybeRenderStrip() {
    const c = camNow();
    if (`${c.yaw},${c.pitch}` !== stripCamKey) renderStrip();
  }
  function renderStrip() {
    if (!cur || !refs.strip) return;
    const { el, clear } = RBL.dom;
    const S = RBL.svg, S3 = RBL.scene3d;
    const c = camNow();
    stripCamKey = `${c.yaw},${c.pitch}`;
    clear(refs.strip);
    refs.stripPanels = new Map();
    const list = stripSteps();
    list.forEach((idx, n) => {
      if (n > 0) refs.strip.appendChild(arrow(list[n - 1] === null || idx === null));
      if (idx === null) {
        const hidden = cur.tr.K - 6;
        refs.strip.appendChild(css(el('div', { class: 'note' }, `… ${fmtInt(hidden)} more ${plural(hidden, 'step', 'steps')} …`),
          { alignSelf: 'center', padding: '0 8px', whiteSpace: 'nowrap' }));
        return;
      }
      const st = cur.tr.steps[idx];
      const boardSvg = S.s('svg', { 'aria-hidden': 'true', focusable: 'false' });
      const towerSvg = S.s('svg', { 'aria-hidden': 'true', focusable: 'false' });
      css(boardSvg, { width: '132px', height: '78px', display: 'block' });
      css(towerSvg, { width: '132px', height: '70px', display: 'block' });
      S3.render(boardSvg, S3.sceneForStep(cur.tr, idx, { towers: false }), { yaw: c.yaw, pitch: c.pitch, zoom: 1 },
        { width: 132, height: 78, margin: 6, labels: false, badges: false });
      S3.render(towerSvg, S3.sceneForStep(cur.tr, idx, { board: false, mode: cur.key.mode }), { yaw: c.yaw, pitch: c.pitch, zoom: 1 },
        { width: 132, height: 70, margin: 6, labels: false, badges: false });
      const cap = el('span', { class: 'note' }, `${st.k}: ${cell(st.W)} × ${cell(st.H)}`);
      const cap2 = el('span', { class: 'note' }, `A ${cell(st.A)} · B ${cell(st.B)}`);
      const b = el('button', { class: 'btn ghost', type: 'button',
        'aria-label': `Step ${st.k}: ${short(st.W)} by ${short(st.H)} board, ${short(st.q)} ${plural(st.q, 'square', 'squares')}, sliver ${short(st.r)}; A = ${short(st.A)}, B = ${short(st.B)}. Show this step.`,
        onclick: () => goStep(idx) }, boardSvg, towerSvg, cap, cap2);
      css(b, { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '6px', fontWeight: '400' });
      refs.stripPanels.set(idx, b);
      refs.strip.appendChild(b);
    });
    highlightStrip(cur.idx);
  }
  function arrow(gap) {
    const { el } = RBL.dom;
    const S = RBL.svg;
    const svg = S.s('svg', { viewBox: '0 0 40 16', 'aria-hidden': 'true', focusable: 'false' },
      S.s('path', { d: 'M2 8 H34 M28 3 L35 8 L28 13', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    css(svg, { width: '40px', height: '16px', display: 'block' });
    const box = el('div', { class: 'note' }, svg, gap ? null : el('span', {}, 'slice squares & rotate 90°'));
    css(box, { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '76px', textAlign: 'center', fontSize: '0.75rem', lineHeight: '1.2' });
    return box;
  }
  function highlightStrip(idx) {
    if (!refs.stripPanels) return;
    for (const [i, b] of refs.stripPanels) {
      const on = i === idx;
      b.setAttribute('aria-current', on ? 'step' : 'false');
      b.style.borderColor = on ? 'var(--accent)' : '';
      b.style.boxShadow = on ? 'inset 0 0 0 1px var(--accent)' : '';
    }
  }

  /* ---------------- matrices ---------------- */
  function matrixCard() {
    const { el } = RBL.dom;
    refs.matrix = el('div', {});
    return el('section', { class: 'card', 'aria-label': 'Matrices' }, el('h2', {}, 'Matrices at this step'), refs.matrix);
  }
  function matTable(m, caption) {
    const { el } = RBL.dom;
    const t = el('table', { 'aria-label': caption },
      el('tbody', {}, m.map((row) => el('tr', {}, row.map((x) => el('td', { class: 'num' }, cell(x)))))));
    css(t, { width: 'auto' });
    return css(el('div', { class: 'table-wrap' }, t), { width: 'fit-content', maxWidth: '100%' });
  }
  const det2 = (m) => m[0][0] * m[1][1] - m[0][1] * m[1][0];
  function renderMatrix(idx) {
    const { el, clear } = RBL.dom;
    const st = cur.tr.steps[idx], k = st.k;
    const Q = [[st.q, 1n], [1n, 0n]];
    const sg = k % 2 ? '−1' : '+1';
    clear(refs.matrix);
    const block = (title, m, detText) => css(el('div', {}, el('h3', {}, title), matTable(m, title), el('p', { class: 'note' }, detText)), { minWidth: '0' });
    const grid = el('div', {},
      block(`Q${sub(k)} = [[q, 1], [1, 0]]`, Q, `det Q${sub(k)} = −1`),
      block(`P${sub(k)} = Q${sub(k)} ⋯ Q₁`, st.P, `det P${sub(k)} = ${det2(st.P)} = (−1)^${k} = ${sg}. Its first column is (B, A) = (${short(st.B)}, ${short(st.A)}).`),
      block(`R${sub(k)} = [[s${sub(k - 1)}, t${sub(k - 1)}], [s${sub(k)}, t${sub(k)}]]`, st.R, `det R${sub(k)} = ${det2(st.R)} = (−1)^${k}. Row k: ${short(st.s)}·M + ${short(st.t)}·e = ${short(st.r)}.`));
    css(grid, { display: 'grid', gap: '8px' });
    refs.matrix.appendChild(grid);
    refs.matrix.appendChild(el('p', { class: 'note' },
      `The determinant alone does not fix the sign of t${sub(k)}: it constrains the pair of rows, and swapping the sign of both t values leaves it unchanged. Invariant I3 does: sign(t${sub(k)}) = (−1)^${k}, so t${sub(k)} ${k % 2 ? '< 0' : '> 0'} and |t${sub(k)}| = B${sub(k)} (I2).`));
  }
  function sub(n) { return String(n).replace(/[0-9]/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]); }

  /* ---------------- final line ---------------- */
  function finalCard() {
    const { el, bigNum } = RBL.dom;
    const tr = cur.tr, K = tr.K, key = cur.key, last = tr.steps[K - 1];
    const Mn = modeName();
    const even = K % 2 === 0;
    const finalFails = cur.inv.failures.filter((f) => ['I6', 'bound', 'd', 'inverse'].includes(f.invariant));
    const lines = [
      el('p', {}, `Row K = ${fmtInt(K)} reads 1 = s${sub(K)}·${Mn} + t${sub(K)}·e:`),
      el('p', { class: 'num' }, `1 = (${short(last.s)})·${short(key.M)} + (${short(last.t)})·${short(key.e)}`),
      el('p', {}, `So t${sub(K)}·e ≡ 1 (mod ${Mn}) and d = t${sub(K)} mod ${Mn}. `,
        even ? `K is even, so t${sub(K)} = +B${sub(K)} > 0 and d = B${sub(K)}.` : `K is odd, so t${sub(K)} = −B${sub(K)} < 0 and d = ${Mn} − B${sub(K)}.`),
      el('dl', { class: 'kv' },
        el('dt', {}, `B${sub(K)}`), el('dd', {}, bigNum(last.B, { label: 'B_K' })),
        el('dt', {}, 'd'), el('dd', {}, bigNum(key.d, { label: 'd' }))),
      el('p', { class: 'note' }, `Bound: 2·B${sub(K)} ≤ ${Mn} − 1, so 1 ≤ d ≤ ${Mn} − 1. Here 2·B${sub(K)} = ${short(2n * last.B)} and ${Mn} − 1 = ${short(key.M - 1n)}.`),
      el('p', { class: finalFails.length ? 'flag bad' : 'flag good' }, finalFails.length
        ? `Check failed: ${finalFails.map((f) => f.invariant).join(', ')}.`
        : `Checked: e·d mod ${Mn} = 1, the bound holds, and a step K + 1 would reach ${Mn} (I6).`),
    ];
    return el('section', { class: 'card', 'aria-label': 'Final line' }, el('h2', {}, 'The final line gives d'), lines);
  }

  /* ---------------- ledger ---------------- */
  function ledgerCard() {
    const { el } = RBL.dom;
    refs.ledgerBody = el('tbody', {});
    const head = el('thead', {}, el('tr', {}, ['Step', 'W × H', 'q', 'Leftover r', 'A', 'B', 's', 't', 'Checks'].map((h) => el('th', { scope: 'col' }, h))));
    refs.ledgerNote = el('p', { class: 'note' });
    refs.ledgerAllBtn = el('button', { class: 'btn ghost', type: 'button', onclick: () => { cur.ledgerAll = true; renderLedger(); } }, `Show all ${fmtInt(cur.tr.K)} rows`);
    const card = el('section', { class: 'card', 'aria-label': 'Ledger' },
      el('h2', {}, 'Ledger'),
      el('p', { class: 'note' }, 'One row per step, straight from the machine trace. Checks: invariants I1–I5 for that row (RBL.machine.checkInvariants). Select a row to show that step.'),
      el('div', { class: 'table-wrap' }, el('table', {}, head, refs.ledgerBody)),
      refs.ledgerNote, refs.ledgerAllBtn);
    renderLedger();
    return card;
  }
  function renderLedger() {
    const { el, clear } = RBL.dom;
    const K = cur.tr.K;
    clear(refs.ledgerBody);
    cur.rows = new Map();
    const partial = K > 100 && !cur.ledgerAll;
    const idxs = partial ? [...Array(LEDGER_HEAD).keys(), null, ...Array.from({ length: LEDGER_HEAD }, (_, i) => K - LEDGER_HEAD + i)]
      : [...Array(K).keys()];
    for (const i of idxs) {
      if (i === null) {
        const td = el('td', { class: 'l note', colspan: '9' }, `… ${fmtInt(K - 2 * LEDGER_HEAD)} rows hidden …`);
        refs.ledgerBody.appendChild(el('tr', {}, td));
        continue;
      }
      refs.ledgerBody.appendChild(ledgerRow(i));
    }
    refs.ledgerNote.textContent = partial ? `Showing the first ${LEDGER_HEAD} and last ${LEDGER_HEAD} of ${fmtInt(K)} rows.` : '';
    refs.ledgerAllBtn.hidden = !partial;
    highlightLedger(cur.idx);
  }
  function ledgerRow(i) {
    const { el } = RBL.dom;
    const st = cur.tr.steps[i];
    const bad = cur.badSteps.get(st.k);
    const tr = el('tr', { tabindex: '0', dataset: { step: String(i) }, 'aria-label': `Step ${st.k}; select to show it` },
      el('td', {}, String(st.k)),
      el('td', { class: 'num' }, `${cell(st.W)} × ${cell(st.H)}`),
      el('td', { class: 'num' }, cell(st.q)),
      el('td', { class: 'num' }, cell(st.r)),
      el('td', { class: 'num' }, cell(st.A)),
      el('td', { class: 'num' }, cell(st.B)),
      el('td', { class: 'num' }, cell(st.s)),
      el('td', { class: 'num' }, cell(st.t)),
      el('td', { 'aria-label': bad ? `fails ${bad.join(', ')}` : 'all checks pass' }, bad ? `✗ ${bad.join(', ')}` : '✓'));
    tr.style.cursor = 'pointer';
    tr.addEventListener('click', () => goStep(i));
    tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); goStep(i); } });
    cur.rows.set(i, tr);
    return tr;
  }
  function highlightLedger(idx) {
    if (!cur || !cur.rows) return;
    for (const [i, tr] of cur.rows) {
      const on = i === idx;
      tr.classList.toggle('current', on);
      if (on) tr.setAttribute('aria-current', 'step'); else tr.removeAttribute('aria-current');
    }
  }

  /* ---------------- step-count census ---------------- */
  function censusCard() {
    const { el } = RBL.dom;
    const key = cur.key, Mn = modeName();
    refs.census = el('div', { 'aria-live': 'polite' });
    refs.censusBtn = el('button', { class: 'btn', type: 'button', onclick: startCensus }, 'Count steps for every e');
    refs.censusCancel = el('button', { class: 'btn ghost', type: 'button', onclick: () => cancelCensus(true), hidden: true }, 'Cancel');
    refs.hist = el('div', {});
    const over = key.M > CENSUS_CEILING;
    const body = [
      el('p', {}, `This key takes exactly K = ${fmtInt(cur.tr.K)} ${plural(cur.tr.K, 'step', 'steps')} (${cur.tr.K % 2 ? 'odd, so d = ' + Mn + ' − B' : 'even, so d = B'}).`),
    ];
    if (over) {
      body.push(el('p', { class: 'flag' }, `${Mn} = ${short(key.M)} is over the ceiling of 10⁸ for an exhaustive census, so the distribution of K over every e is not computed for this key.`));
    } else {
      body.push(el('p', { class: 'note' }, `The census runs the machine for every e with 1 < e < ${Mn} and gcd(e, ${Mn}) = 1 (${Mn} = ${short(key.M)}), in 50 ms slices.`));
      body.push(el('div', { class: 'row' }, refs.censusBtn, refs.censusCancel));
      body.push(refs.census, refs.hist);
    }
    return el('section', { class: 'card', 'aria-label': 'Step count' }, el('h2', {}, 'How many steps?'), body);
  }
  function startCensus() {
    if (!cur || cur.key.M > CENSUS_CEILING || !refs.census) return;
    cancelCensus();
    const { el, clear } = RBL.dom;
    const key = cur.key;
    const ac = new root.AbortController();
    census = { ac };
    refs.censusBtn.hidden = true;
    refs.censusCancel.hidden = false;
    clear(refs.hist);
    refs.census.textContent = 'Counting…';
    const t0 = root.performance.now();
    RBL.dom.runChunked(RBL.machine.distributionSteps(key.M), {
      sliceMs: 50, signal: ac.signal,
      onProgress: (p) => { if (census && census.ac === ac && refs) refs.census.textContent = `Counting… e = ${fmtInt(p.done)} of ${fmtInt(p.total)}`; },
    }).then((res) => {
      if (!census || census.ac !== ac || !refs || !cur || cur.key !== key) return;
      census = null;
      refs.censusCancel.hidden = true;
      refs.censusBtn.hidden = false;
      if (!res || res.ok === false) {
        refs.census.textContent = res && res.code === 'aborted' ? 'Census cancelled.' : 'The census did not run.';
        return;
      }
      cur.dist = res;
      const ms = root.performance.now() - t0;
      clear(refs.census);
      const m = res.meanExact;
      refs.census.appendChild(el('dl', { class: 'kv' },
        el('dt', {}, 'Coprime e counted (n)'), el('dd', { class: 'num' }, fmtInt(res.n)),
        el('dt', {}, 'Mean K (exact)'), el('dd', { class: 'num' }, `${m.num}/${m.den} = ${res.meanText} (rounded to 4 places)`),
        el('dt', {}, 'Fewest steps'), el('dd', { class: 'num' }, fmtInt(res.min)),
        el('dt', {}, 'Most steps'), el('dd', { class: 'num' }, fmtInt(res.max)),
        el('dt', {}, 'Odd K (d = ' + modeName() + ' − B)'), el('dd', { class: 'num' }, fmtInt(res.odd)),
        el('dt', {}, 'This key'), el('dd', { class: 'num' }, `K = ${fmtInt(cur.tr.K)}, shared by ${fmtInt(res.hist[cur.tr.K] || 0)} of the ${fmtInt(res.n)} exponents`)));
      refs.census.appendChild(el('p', { class: 'note' }, `Computed in ${Math.round(ms).toLocaleString('en-US')} ms (n = 1 run, performance.now).`));
      refs.censusBtn.textContent = 'Count again';
      renderHistogram(res);
    }, (err) => {
      if (refs && refs.census) refs.census.textContent = `The census failed: ${err && err.message}`;
      census = null;
    });
  }
  function cancelCensus(user) {
    if (!census) return;
    census.ac.abort();
    if (!user) census = null;
    if (refs && refs.censusCancel) {
      refs.censusCancel.hidden = true;
      if (user) refs.census.textContent = 'Cancelling…';
    }
  }
  function renderHistogram(res) {
    const S = RBL.svg;
    const { clear } = RBL.dom;
    if (!refs || !refs.hist) return;
    clear(refs.hist);
    const ks = Object.keys(res.hist).map(Number).sort((a, b) => a - b);
    if (!ks.length) return;
    const lo = ks[0], hi = ks[ks.length - 1];
    let peak = 0; for (const k of ks) peak = Math.max(peak, res.hist[k]);
    const W = 600, H = 200, pad = 28, n = hi - lo + 1, bw = (W - 2 * pad) / n;
    const svg = S.svgRoot(W, H, `Histogram of the step count K over ${res.n} exponents: K from ${lo} to ${hi}; this key has K = ${cur.tr.K}.`);
    css(svg, { width: '100%', maxWidth: '600px', height: 'auto', display: 'block', marginTop: '8px' });
    const accent = S.token('--accent'), gold = S.token('--gold'), muted = S.token('--muted'), line = S.token('--line');
    const font = S.token('--font-ui');
    svg.appendChild(S.line([pad, H - pad], [W - pad, H - pad], { stroke: line, 'stroke-width': 1 }));
    for (let k = lo; k <= hi; k++) {
      const c = res.hist[k] || 0;
      const h = peak ? (H - 2 * pad) * c / peak : 0;
      const x = pad + (k - lo) * bw;
      svg.appendChild(S.s('rect', { x: S.r2(x + 1), y: S.r2(H - pad - h), width: S.r2(Math.max(1, bw - 2)), height: S.r2(h),
        fill: k === cur.tr.K ? gold : accent }, S.s('title', { text: `K = ${k}: ${c} exponents` })));
      if (n <= 30 || (k - lo) % Math.ceil(n / 30) === 0) {
        svg.appendChild(S.text(x + bw / 2, H - pad + 14, String(k), { 'font-size': 11, 'text-anchor': 'middle', fill: muted, 'font-family': font }));
      }
    }
    svg.appendChild(S.text(pad, 12, `peak ${peak.toLocaleString('en-US')} exponents · gold bar: this key's K`, { 'font-size': 11, fill: muted, 'font-family': font }));
    refs.hist.appendChild(svg);
  }

  /* ---------------- testing hook: time one drag redraw ---------------- */
  /** Renders the main scene at camera c without committing it (what a drag frame does) and returns the elapsed ms. */
  function timeDragRedraw(c) {
    if (!cur || !refs) return null;
    liveCam = RBL.scene3d.clampCamera(c);
    const t0 = root.performance.now();
    renderMain();
    const ms = root.performance.now() - t0;
    liveCam = null;
    return ms;
  }

  RBL.ui.registerView('machine', { mount, update, unmount, timeDragRedraw });
})(typeof globalThis !== 'undefined' ? globalThis : this);
