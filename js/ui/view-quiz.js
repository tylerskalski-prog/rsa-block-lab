/* RSA Block Lab - js/ui/view-quiz.js
 * Quiz view (route 'quiz'): settings (question types Q1-Q9, difficulty), one question at a time from RBL.quiz.generate with
 * a fresh seed, answer checking with a worked solution, "Show this in the app", streak, best streak, per-type accuracy
 * and the last 20 results. The next type is drawn with weight max(0.1, 1 - accuracy), so weak types come up more often.
 * Progress is saved through RBL.store key 'quiz': { version: 1, streak, best, perType, recent }. The draw uses
 * RBL.quiz.newSeed (the secure random source), never Math.random. */
(function (root) {
  'use strict';
  const RBL = root.RBL;

  const D = () => RBL.dom;
  const fmtInt = (n) => Number(n).toLocaleString('en-US');
  function css(node, styles) { Object.assign(node.style, styles); return node; }

  const DIFFS = ['easy', 'medium', 'hard'];
  const NAMES = {
    Q1: 'Squares in a cut', Q2: 'Leftover strip', Q3: 'Swap and stack', Q4: 'The odd/even rule for d', Q5: 'Is e usable?',
    Q6: 'λ(N)', Q7: 'Encrypt by hand', Q8: 'CRT recombination', Q9: 'Fixed points',
  };
  const PROMPTS = {
    Q1: (g) => `A board is ${g.W} wide and ${g.H} tall. How many squares of side ${g.H} fit across its width?`,
    Q2: (g) => `A board is ${g.W} wide and ${g.H} tall. After cutting as many squares of side ${g.H} as fit across the width, how wide is the leftover strip?`,
    Q3: (g) => (g.k !== undefined
      ? `The machine runs on M = ${g.M} and e = ${g.e}. The slots start at A = 0 and B = 1. What is the height of Slot B after step ${g.k}?`
      : `Slot A is ${g.A} and Slot B is ${g.B}. The next step cuts q = ${g.q} squares. What is the new height of Slot B? (A′ = B, B′ = A + q·B.)`),
    Q4: (g) => `For e = ${g.e} and M = ${g.M} the machine runs K = ${g.K} steps and ends with Slot B = ${g.B}. What is the private exponent d?`,
    Q5: (g) => `With p = ${g.p} and q = ${g.q}, so φ = (p − 1)(q − 1), is e = ${g.e} a usable public exponent? That is, does gcd(e, φ) equal 1?`,
    Q6: (g) => `For p = ${g.p} and q = ${g.q}, what is λ(N) = lcm(p − 1, q − 1)?`,
    Q7: (g) => `Encrypt the message m = ${g.m} with e = ${g.e} and N = ${g.N}. What is c = m^e mod N?`,
    Q8: (g) => `CRT decryption with p = ${g.p}, q = ${g.q}, qInv = ${g.qInv}, m₁ = ${g.m1} and m₂ = ${g.m2}. Recombine with Garner's formula. What is m?`,
    Q9: (g) => `Textbook RSA with p = ${g.p}, q = ${g.q} and e = ${g.e}. How many messages m with 0 ≤ m < N satisfy m^e ≡ m (mod N)?`,
  };

  let ctx = null, refs = null;
  let prog = null;                                   // saved progress
  let enabled = new Set(RBL.quiz ? RBL.quiz.TYPES : []);   // settings live for the session
  let difficulty = 'medium';
  let cur = null;                                    // { q, answered }
  let askReset = false;

  /* ---------------- progress ---------------- */
  function freshProgress() {
    const perType = {};
    for (const t of RBL.quiz.TYPES) perType[t] = { n: 0, correct: 0 };
    return { version: 1, streak: 0, best: 0, perType, recent: [] };
  }
  function loadProgress() {
    const s = RBL.store.get('quiz', null), p = freshProgress();
    if (!s || s.version !== 1) return p;
    const nat = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
    p.streak = nat(s.streak); p.best = Math.max(nat(s.best), p.streak);
    for (const t of RBL.quiz.TYPES) {
      const v = s.perType && s.perType[t];
      if (v) { p.perType[t].n = nat(v.n); p.perType[t].correct = Math.min(nat(v.correct), p.perType[t].n); }
    }
    if (Array.isArray(s.recent)) {
      p.recent = s.recent.filter((r) => r && RBL.quiz.TYPES.includes(r.type) && DIFFS.includes(r.difficulty) && typeof r.correct === 'boolean')
        .map((r) => ({ type: r.type, difficulty: r.difficulty, correct: r.correct, seed: nat(r.seed) })).slice(-20);
    }
    return p;
  }
  function saveProgress() { RBL.store.set('quiz', prog); }

  /* ---------------- choosing the next question ---------------- */
  /** Integer weight 1000·max(0.1, 1 − accuracy); a type never answered has accuracy 0. Exact integer arithmetic. */
  function weightOf(t) {
    const v = prog.perType[t];
    if (!v.n) return 1000;
    return Math.max(100, Math.floor(1000 * (v.n - v.correct) / v.n));
  }
  function pickType() {
    const types = RBL.quiz.TYPES.filter((t) => enabled.has(t));
    const ws = types.map(weightOf);
    const total = ws.reduce((a, b) => a + b, 0);
    let r = RBL.quiz.newSeed() % total;
    for (let i = 0; i < types.length; i++) { if (r < ws[i]) return types[i]; r -= ws[i]; }
    return types[types.length - 1];
  }
  function newQuestion() {
    const type = pickType();
    cur = { q: RBL.quiz.generate(type, difficulty, RBL.quiz.newSeed()), answered: false };
    renderQuestion();
  }

  /* ---------------- show in the app ---------------- */
  const SMALL_PRIMES = (() => { const out = []; for (let n = 2; n < 1000; n++) { let ok = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { ok = false; break; } if (ok) out.push(BigInt(n)); } return out; })();
  /** Two primes p < q below 1000 with (p − 1)(q − 1) = phi, or null. */
  function primesForPhi(phi) {
    for (let i = 0; i < SMALL_PRIMES.length; i++) {
      for (let j = i + 1; j < SMALL_PRIMES.length; j++) if ((SMALL_PRIMES[i] - 1n) * (SMALL_PRIMES[j] - 1n) === phi) return [SMALL_PRIMES[i], SMALL_PRIMES[j]];
    }
    return null;
  }
  function primesForN(N) {
    for (let i = 0; i < SMALL_PRIMES.length; i++) {
      for (let j = i + 1; j < SMALL_PRIMES.length; j++) if (SMALL_PRIMES[i] * SMALL_PRIMES[j] === N) return [SMALL_PRIMES[i], SMALL_PRIMES[j]];
    }
    return null;
  }
  /** What the "Show this in the app" button does for the question: { label, apply } or null. */
  function appAction(q) {
    const g = q.given, R = RBL.rsa;
    const load = (p, qq, e, mode, route, extra) => () => {
      ctx.setState(Object.assign({ inputs: { p: p.toString(), q: qq.toString(), e: e.toString() }, mode }, extra || {}));
      ctx.go(route);
    };
    const coprimeE = (p, qq, mode) => {
      const M = mode === 'phi' ? (p - 1n) * (qq - 1n) : RBL.bigmath.lcm(p - 1n, qq - 1n);
      return R.nearestCoprime(3n, M) || 3n;
    };
    switch (q.type) {
      case 'Q1': case 'Q2':
        return { label: 'Open the Machine view', note: 'This question is about one board, not a whole key, so no key is loaded.', apply: () => ctx.go('machine') };
      case 'Q3': case 'Q4': {
        const M = g.M, pq = M !== undefined ? primesForPhi(M) : null;
        if (!pq) return { label: 'Open the Machine view', note: 'This question is about one step, not a whole key, so no key is loaded.', apply: () => ctx.go('machine') };
        return { label: 'Show this in the app', apply: load(pq[0], pq[1], g.e, 'phi', 'machine', {}) };
      }
      case 'Q5': return { label: 'Show this in the app', apply: load(g.p, g.q, g.e, 'phi', 'keys') };
      case 'Q6': return { label: 'Show this in the app', apply: load(g.p, g.q, coprimeE(g.p, g.q, 'lambda'), 'lambda', 'keys') };
      case 'Q7': {
        const pq = primesForN(g.N);
        if (!pq) return null;
        const usable = R.deriveKey(pq[0], pq[1], g.e, 'phi').ok;   // e need not be coprime to φ in this question type
        return { label: 'Show this in the app', note: usable ? null : 'This e shares a factor with φ, so the Keys view shows why there is no key.',
          apply: load(pq[0], pq[1], g.e, 'phi', usable ? 'crypto' : 'keys', { message: g.m.toString() }) };
      }
      case 'Q8': return { label: 'Show this in the app', apply: load(g.p, g.q, coprimeE(g.p, g.q, 'phi'), 'phi', 'crypto', { message: q.answer.toString() }) };
      case 'Q9': return { label: 'Show this in the app', apply: load(g.p, g.q, g.e, 'phi', 'keys') };
      default: return null;
    }
  }

  /* ---------------- answering ---------------- */
  function record(correct) {
    const q = cur.q, v = prog.perType[q.type];
    v.n++; if (correct) v.correct++;
    prog.streak = correct ? prog.streak + 1 : 0;
    prog.best = Math.max(prog.best, prog.streak);
    prog.recent.push({ type: q.type, difficulty: q.difficulty, correct, seed: q.seed });
    if (prog.recent.length > 20) prog.recent = prog.recent.slice(-20);
    saveProgress();
    renderStats();
  }
  function submit(input) {
    if (!cur || cur.answered) return;
    const { el, clear } = D();
    const q = cur.q;
    if (typeof q.answer !== 'boolean' && RBL.bigmath.parseUInt(String(input)) === null) {
      clear(refs.feedback);
      refs.feedback.appendChild(el('p', { class: 'flag' }, 'Enter the answer as a whole number, digits only.'));
      refs.input.focus();
      return;
    }
    const res = RBL.quiz.check(q, typeof q.answer === 'boolean' ? input : String(input));
    cur.answered = true;
    clear(refs.feedback);
    const shown = typeof q.answer === 'boolean' ? (q.answer ? 'Yes' : 'No') : q.answer.toString();
    refs.feedback.appendChild(el('p', { class: res.correct ? 'flag good' : 'flag bad' },
      res.correct ? `Correct. The answer is ${shown}.` : `Not quite. The answer is ${shown}.`));
    refs.feedback.appendChild(el('h3', {}, 'Worked solution'));
    refs.feedback.appendChild(el('ol', {}, q.solution.map((s) => el('li', {}, s))));
    const act = appAction(q);
    const row = el('div', { class: 'row' });
    if (act) row.appendChild(el('button', { class: 'btn ghost', type: 'button', onclick: act.apply }, act.label));
    refs.nextBtn = el('button', { class: 'btn', type: 'button', onclick: newQuestion }, 'Next question');
    row.appendChild(refs.nextBtn);
    refs.feedback.appendChild(row);
    if (act && act.note) refs.feedback.appendChild(el('p', { class: 'note' }, act.note));
    setAnswering(false);
    record(res.correct);
    refs.nextBtn.focus();
  }
  function setAnswering(on) {
    refs.input.disabled = !on; refs.checkBtn.disabled = !on; refs.yes.disabled = !on; refs.no.disabled = !on;
  }

  /* ---------------- rendering ---------------- */
  function renderQuestion() {
    const { el, clear } = D();
    const q = cur.q, isBool = typeof q.answer === 'boolean';
    refs.card.dataset.type = q.type; refs.card.dataset.seed = String(q.seed); refs.card.dataset.difficulty = q.difficulty;
    refs.qTitle.textContent = `${q.type} · ${NAMES[q.type]} · ${q.difficulty}`;
    refs.qText.textContent = PROMPTS[q.type](q.given);
    refs.seedNote.textContent = `Question seed ${q.seed}: the same type, difficulty and seed always give the same question.`;
    clear(refs.feedback);
    refs.input.value = '';
    refs.numeric.hidden = isBool; refs.yesno.hidden = !isBool;
    setAnswering(true);
    (isBool ? refs.yes : refs.input).focus({ preventScroll: true });
  }
  function pct(v) { return v.n ? `${v.correct} of ${v.n} (${RBL.bigmath.ratioText(BigInt(v.correct) * 100n, BigInt(v.n), 0)}%)` : 'not tried yet'; }
  function renderStats() {
    const { el, clear } = D();
    refs.streak.textContent = fmtInt(prog.streak);
    refs.best.textContent = fmtInt(prog.best);
    clear(refs.accBody);
    for (const t of RBL.quiz.TYPES) {
      refs.accBody.appendChild(el('tr', {}, el('th', { class: 'l', scope: 'row' }, `${t} ${NAMES[t]}`), el('td', {}, pct(prog.perType[t]))));
    }
    clear(refs.recent);
    if (!prog.recent.length) refs.recent.appendChild(el('li', { class: 'note' }, 'No answers yet.'));
    for (const r of prog.recent.slice().reverse()) {
      refs.recent.appendChild(css(el('li', { class: 'num', 'aria-label': `${r.type} ${r.difficulty}: ${r.correct ? 'correct' : 'wrong'}` }, `${r.correct ? '✓' : '✗'} ${r.type} ${r.difficulty}`),
        { color: r.correct ? 'var(--ok)' : 'var(--cut)', border: '1px solid var(--line)', borderRadius: '999px', padding: '2px 10px', whiteSpace: 'nowrap' }));
    }
    renderReset();
  }
  function renderReset() {
    const { el, clear } = D();
    clear(refs.resetBox);
    if (!askReset) {
      refs.resetBox.appendChild(el('button', { class: 'btn ghost', type: 'button', onclick: () => { askReset = true; renderReset(); refs.resetBox.querySelector('button').focus(); } }, 'Reset progress'));
      return;
    }
    refs.resetBox.appendChild(el('div', { class: 'flag bad', role: 'alert' },
      el('p', {}, 'Clear the streak, best streak, accuracy and the list of recent answers? This cannot be undone.'),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: () => {
          prog = freshProgress(); RBL.store.remove('quiz'); askReset = false; renderStats(); D().toast('Progress cleared');
        } }, 'Yes, clear it'),
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { askReset = false; renderReset(); } }, 'Keep it'))));
  }
  function renderSettings() {
    for (const b of refs.typeBtns) {
      const on = enabled.has(b.dataset.type);
      b.setAttribute('aria-pressed', String(on));
      b.firstChild.textContent = on ? '✓ ' : '○ ';
      css(b, { borderColor: on ? 'var(--accent)' : '', borderWidth: on ? '2px' : '', color: on ? 'var(--ink)' : 'var(--muted)', textAlign: 'left' });
    }
    for (const b of refs.diffBtns) b.setAttribute('aria-pressed', String(b.dataset.diff === difficulty));
  }

  /* ---------------- view ---------------- */
  function mount(host, c) {
    ctx = c;
    const { el } = D();
    prog = loadProgress();
    askReset = false;
    refs = {};

    // settings
    refs.typeBtns = RBL.quiz.TYPES.map((t) => el('button', { class: 'btn ghost', type: 'button', dataset: { type: t }, 'aria-pressed': 'true',
      'aria-label': `${t} ${NAMES[t]}`, onclick: () => {
        if (enabled.has(t)) { if (enabled.size === 1) { D().toast('Keep at least one question type on.'); return; } enabled.delete(t); } else enabled.add(t);
        renderSettings();
      } }, '', el('span', { class: 'num' }, t), ' ', NAMES[t]));
    refs.diffBtns = DIFFS.map((d) => el('button', { type: 'button', dataset: { diff: d }, 'aria-pressed': 'false',
      onclick: () => { difficulty = d; renderSettings(); newQuestion(); } }, d[0].toUpperCase() + d.slice(1)));
    const settings = el('section', { class: 'card', 'aria-labelledby': 'quiz-sh' },
      el('h2', { id: 'quiz-sh' }, 'Settings'),
      el('p', { class: 'note' }, 'Choose the question types and the difficulty. A new difficulty starts a new question. Types you answer less often correctly are asked more often.'),
      el('div', { class: 'label' }, 'Difficulty'),
      el('div', { class: 'seg', role: 'group', 'aria-label': 'Difficulty' }, refs.diffBtns),
      css(el('div', { class: 'label' }, 'Question types'), { marginTop: '12px' }),
      css(el('div', { role: 'group', 'aria-label': 'Question types' }, refs.typeBtns), { display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 160px), 1fr))' }));

    // question
    refs.qTitle = el('h2', { id: 'quiz-qh' });
    refs.qText = el('p', { class: 'num' });
    css(refs.qText, { fontSize: '1.0625rem', maxWidth: '60ch' });
    refs.seedNote = el('p', { class: 'note' });
    refs.input = el('input', { id: 'quiz-ans', type: 'text', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your answer', 'aria-describedby': 'quiz-fb' });
    refs.input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); submit(refs.input.value.trim()); } });
    refs.checkBtn = el('button', { class: 'btn', type: 'button', onclick: () => submit(refs.input.value.trim()) }, 'Check');
    refs.numeric = el('div', { class: 'row' }, el('div', { class: 'field' }, el('label', { class: 'label', for: 'quiz-ans' }, 'Your answer'), refs.input), refs.checkBtn);
    refs.yes = el('button', { class: 'btn', type: 'button', onclick: () => submit(true) }, 'Yes');
    refs.no = el('button', { class: 'btn', type: 'button', onclick: () => submit(false) }, 'No');
    refs.yesno = el('div', { class: 'row', role: 'group', 'aria-label': 'Answer' }, refs.yes, refs.no);
    refs.feedback = el('div', { id: 'quiz-fb', 'aria-live': 'polite' });
    refs.card = el('section', { class: 'card', 'aria-labelledby': 'quiz-qh' }, refs.qTitle, refs.qText, refs.numeric, refs.yesno, refs.feedback, refs.seedNote);

    // progress
    refs.streak = el('span', { class: 'num' }); refs.best = el('span', { class: 'num' });
    refs.accBody = el('tbody');
    refs.recent = css(el('ol', { 'aria-label': 'Last 20 results, newest first' }), { listStyle: 'none', padding: '0', margin: '0', display: 'flex', flexWrap: 'wrap', gap: '6px' });
    refs.resetBox = el('div');
    const stats = el('section', { class: 'card', 'aria-labelledby': 'quiz-ph' },
      el('h2', { id: 'quiz-ph' }, 'Your progress'),
      RBL.store.available() ? null : el('p', { class: 'note' }, 'Storage is blocked in this browser, so progress is kept only until you close the page.'),
      el('dl', { class: 'kv' }, el('dt', {}, 'Streak'), el('dd', {}, refs.streak), el('dt', {}, 'Best streak'), el('dd', {}, refs.best)),
      css(el('h3', {}, 'Accuracy by type'), { marginTop: '12px' }),
      el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', { class: 'l', scope: 'col' }, 'Type'), el('th', { scope: 'col' }, 'Correct'))), refs.accBody)),
      css(el('h3', {}, 'Last 20 results'), { marginTop: '12px' }), refs.recent,
      css(refs.resetBox, { marginTop: '12px' }));

    host.appendChild(el('h1', {}, 'Quiz'));
    host.appendChild(el('div', { class: 'grid-2' },
      css(el('div', {}, refs.card), { minWidth: '0' }),
      css(el('div', {}, settings, css(stats, { marginTop: 'var(--gap)' })), { minWidth: '0' })));
    renderSettings();
    renderStats();
    if (!cur || cur.answered || !cur.q) newQuestion(); else { renderQuestion(); }
  }

  function update() {}

  function unmount() { refs = null; ctx = null; }

  RBL.ui.registerView('quiz', { mount, update, unmount });
})(typeof globalThis !== 'undefined' ? globalThis : this);
