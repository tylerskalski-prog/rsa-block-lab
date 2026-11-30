/* RSA Block Lab - js/ui/view-text.js
 * Text view (route 'text'): textbook per-character RSA and why it leaks, toy random padding,
 * RSAES-OAEP with SHA-256 (full trace), UTF-8 blocks, and "Encrypt again" with fresh randomness.
 * Plan: Requirements F21-F25, sections 5.7-5.9, Views table. Contract: docs/ui-api.md. Views attach nothing to RBL. */
(function (root) {
  'use strict';
  const RBL = root.RBL;
  const MAX_TEXT = 2000;      // characters in the text field
  const MAX_ROWS = 300;       // table rows drawn at most (the rest are summarised)
  const TABS = [
    { id: 'textbook', label: 'Textbook', pad: 'none' },
    { id: 'toy', label: 'Toy padding', pad: 'toy' },
    { id: 'oaep', label: 'OAEP', pad: 'oaep' },
    { id: 'blocks', label: 'Blocks', pad: 'none' },
  ];

  let ctx = null, host = null, refs = {};
  let tab = 'textbook';
  let charCache = { key: null, rows: new Map() };   // textbook rows per character (deterministic for a key)
  let toyRun = null, toyPrev = null;                 // last toy-padding run and the one before "Encrypt again"
  let oaepRun = null, oaepPrev = null;

  const D = () => RBL.dom;
  const B = () => RBL.bigmath;
  const fmtInt = (n) => Number(n).toLocaleString('en-US');
  const short = (n) => B().shorten(n);

  /** How many characters get a per-character private-key operation, by key size (each one is a full decryption). */
  function charBudget(key) {
    if (key.bitsN <= 128) return MAX_TEXT;
    if (key.bitsN <= 512) return 300;
    if (key.bitsN <= 1024) return 80;
    return 40;
  }
  const decryptFast = (c, key) => RBL.rsa.crt(c, key).m;

  /* ---------------- mount ---------------- */
  function mount(h, c) {
    ctx = c; host = h; refs = {};
    const { el } = D();
    tab = ({ toy: 'toy', oaep: 'oaep' })[ctx.state.pad] || (tab === 'blocks' ? 'blocks' : 'textbook');
    const ta = el('textarea', { id: 'textIn', rows: '3', maxlength: String(MAX_TEXT), spellcheck: 'false', 'aria-describedby': 'textCount' });
    ta.value = ctx.state.text;
    ta.addEventListener('input', () => ctx.setState({ text: ta.value.slice(0, MAX_TEXT) }));
    refs.ta = ta;
    refs.count = el('div', { id: 'textCount', class: 'note' });
    const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Encryption mode' });
    refs.tabs = {};
    for (const t of TABS) {
      const b = el('button', { type: 'button', 'aria-pressed': String(t.id === tab) }, t.label);
      b.addEventListener('click', () => selectTab(t.id));
      refs.tabs[t.id] = b; seg.appendChild(b);
    }
    seg.style.flexWrap = 'wrap';
    seg.style.maxWidth = '100%';
    refs.body = el('div', { class: 'view' });
    host.appendChild(el('section', { class: 'card' },
      el('h1', {}, 'Encrypt text'),
      el('p', {}, 'RSA encrypts numbers, so text must first become numbers. How that is done decides whether the ciphertext gives the message away.'),
      el('label', { class: 'field', for: 'textIn' }, el('span', { class: 'label' }, 'Text'), ta),
      refs.count,
      el('div', { class: 'row' }, seg)));
    host.appendChild(refs.body);
  }

  function unmount() { refs = {}; host = null; ctx = null; }

  function selectTab(id) {
    tab = id;
    for (const t of TABS) refs.tabs[t.id].setAttribute('aria-pressed', String(t.id === id));
    const pad = TABS.find((t) => t.id === id).pad;
    if (ctx.state.pad !== pad) ctx.setState({ pad }); else render(ctx.state);
  }

  /* ---------------- update ---------------- */
  function update(state, changed) {
    if (!host) return;
    if (!changed.some((k) => ['route', 'text', 'pad', 'inputs', 'mode', 'key'].includes(k))) return;
    if (changed.includes('pad')) {
      const want = ({ toy: 'toy', oaep: 'oaep' })[state.pad] || (tab === 'blocks' ? 'blocks' : 'textbook');
      if (want !== tab) { tab = want; for (const t of TABS) refs.tabs[t.id].setAttribute('aria-pressed', String(t.id === tab)); }
    }
    if (document.activeElement !== refs.ta && refs.ta.value !== state.text) refs.ta.value = state.text;
    render(state);
  }

  function render(state) {
    const { el, clear } = D();
    const body = refs.body;
    clear(body);
    const text = state.text;
    refs.count.textContent = `${fmtInt(text.length)} / ${fmtInt(MAX_TEXT)} characters · ${fmtInt(new TextEncoder().encode(text).length)} UTF-8 bytes`;
    const key = state.key;
    if (!key) {
      body.appendChild(el('div', { class: 'placeholder' },
        el('p', {}, state.errors.length ? 'The key needs fixing first: ' + state.errors[0].message : 'There is no key yet.'),
        el('button', { class: 'btn', type: 'button', onclick: () => ctx.go('keys') }, 'Open Keys')));
      return;
    }
    if (charCache.key !== key) { charCache = { key, rows: new Map() }; toyRun = toyPrev = oaepRun = oaepPrev = null; }
    if (tab === 'textbook') renderTextbook(body, key, text);
    else if (tab === 'toy') renderToy(body, key, text, false);
    else if (tab === 'oaep') renderOaep(body, key, text, false);
    else renderBlocks(body, key, text);
  }

  /* ---------------- shared pieces ---------------- */
  function tableOf(headers, rows) {
    const { el } = D();
    return el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, headers.map((h) => el('th', { scope: 'col', class: h.l ? 'l' : null }, h.t || h)))),
      el('tbody', {}, rows)));
  }
  function num(n, label) { return D().bigNum(n, { label, noCopy: n < 10n ** 24n }); }
  function shade(tr, token) { for (const td of tr.children) td.style.background = `color-mix(in srgb, var(${token}) 18%, transparent)`; }
  function showCh(ch) { return ch === ' ' ? '␠' : ch; }
  function noAlphabet(body, key) {
    const { el } = D();
    body.appendChild(el('div', { class: 'placeholder' },
      `N = ${short(key.N)} is smaller than 27, so not even the 27 symbols A–Z and space fit below N. Per-character modes are off; choose larger primes in Keys.`));
  }

  /** Hex chip for a byte array: shortened, tap or Enter to expand, Copy. */
  function hexChip(bytes, label) {
    const { el, copyText } = D();
    const full = RBL.sha256.hex(bytes);
    const n = bytes.length;
    const shortTxt = n > 24 ? `${full.slice(0, 24)}…${full.slice(-16)} (${fmtInt(n)} bytes)` : (full || '(empty)');
    const isShort = shortTxt !== full;
    const s = el('span', { class: 'num', tabindex: isShort ? '0' : null, role: isShort ? 'button' : null,
      'aria-label': isShort ? `${label}, ${n} bytes in hex; press to expand` : null }, shortTxt);
    let open = false;
    const toggle = () => { if (!isShort) return; open = !open; s.textContent = open ? full : shortTxt; };
    s.addEventListener('click', toggle);
    s.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
    const copy = el('button', { class: 'copy', type: 'button', 'aria-label': `Copy ${label}` }, 'Copy');
    copy.addEventListener('click', () => copyText(full, s));
    return el('span', { class: 'big' }, s, n ? copy : null);
  }

  function againButton(onClick) {
    const { el } = D();
    const b = el('button', { class: 'btn', type: 'button' }, 'Encrypt again');
    b.addEventListener('click', onClick);
    return b;
  }

  /* ---------------- Textbook ---------------- */
  function textbookRows(key, text) {
    const alphabet = RBL.text.alphabetFor(key.N);
    if (!alphabet) return null;
    const az = alphabet.name === 'az27';
    const seq = []; let dropped = 0;
    for (const raw of Array.from(text)) {
      if (alphabet.encode(raw) === null) { dropped++; continue; }
      seq.push(az ? raw.toUpperCase() : raw);
    }
    // each character's ciphertext is fixed by the key, so compute each distinct character once
    const missing = [...new Set(seq)].filter((ch) => !charCache.rows.has(ch));
    if (missing.length) {
      const r = RBL.text.perChar(missing.join(''), key);
      for (const row of r.rows) charCache.rows.set(row.ch, row);
    }
    const counts = new Map();
    for (const ch of seq) counts.set(ch, (counts.get(ch) || 0) + 1);
    const repeats = [...counts].filter(([, n]) => n > 1).map(([ch, count]) => ({ ch, count })).sort((a, b) => b.count - a.count);
    return { alphabet, rows: seq.map((ch) => charCache.rows.get(ch)), dropped, repeats, counts };
  }

  function renderTextbook(body, key, text) {
    const { el } = D();
    const t = textbookRows(key, text);
    if (!t) { noAlphabet(body, key); return; }
    const rep = new Set(t.repeats.map((r) => r.ch));
    const trs = t.rows.slice(0, MAX_ROWS).map((r, i) => {
      const tr = el('tr', {},
        el('td', {}, String(i + 1)), el('td', { class: 'l' }, el('code', {}, showCh(r.ch))),
        el('td', {}, num(r.m, 'm')), el('td', { class: 'l' }, num(r.c, 'c')), el('td', {}, num(r.back, 'decrypted')),
        el('td', { class: 'l' }, [rep.has(r.ch) ? `repeat ×${t.counts.get(r.ch)}` : '', r.fixed ? (rep.has(r.ch) ? ' · ' : '') + 'fixed point: c = m' : ''].join('')));
      if (r.fixed) shade(tr, '--cut'); else if (rep.has(r.ch)) shade(tr, '--tile-3');
      return tr;
    });
    const fixedN = t.rows.filter((r) => r.fixed).length;
    const card = el('section', { class: 'card' },
      el('h2', {}, 'Textbook RSA, one character at a time'),
      el('p', { class: 'note' }, t.alphabet.name === 'ascii95'
        ? 'Alphabet: printable ASCII, space = 0, ! = 1, …, ~ = 94 (N ≥ 95). Each character is encrypted on its own as c = mᵉ mod N.'
        : 'Alphabet: A–Z and space, space = 0, A = 1, …, Z = 26 (27 ≤ N < 95; lower case is folded to upper case). Each character is encrypted on its own as c = mᵉ mod N.'),
      t.dropped ? el('p', { class: 'flag' }, `${fmtInt(t.dropped)} character${t.dropped === 1 ? ' is' : 's are'} outside this alphabet and ${t.dropped === 1 ? 'was' : 'were'} skipped.`) : null,
      t.rows.length ? tableOf(['#', { t: 'Char', l: 1 }, 'm', { t: 'c = mᵉ mod N', l: 1 }, 'cᵈ mod N', { t: 'Note', l: 1 }], trs)
        : el('p', { class: 'placeholder' }, 'Type some text above.'),
      t.rows.length > MAX_ROWS ? el('p', { class: 'note' }, `Showing the first ${MAX_ROWS} of ${fmtInt(t.rows.length)} characters.`) : null,
      el('p', { class: 'note' }, 'Shading: yellow = a character that repeats; red = a fixed point (the ciphertext equals the message).'));
    body.appendChild(card);
    body.appendChild(leakCard(key, t, fixedN));
  }

  function leakCard(key, t, fixedN) {
    const { el } = D();
    // the attack: encrypt every symbol with the public key and look each ciphertext up
    const book = new Map();
    for (let v = 0; v < t.alphabet.K; v++) book.set(B().modPow(BigInt(v), key.e, key.N).toString(), t.alphabet.decode(v));
    const recovered = t.rows.map((r) => book.get(r.c.toString()) || '?').join('');
    const distinct = t.counts.size;
    const items = [
      el('li', {}, `Same letter, same ciphertext. ${fmtInt(t.rows.length)} characters use only ${fmtInt(distinct)} different ciphertexts. `,
        t.repeats.length ? `Repeats: ${t.repeats.slice(0, 8).map((r) => `“${showCh(r.ch)}” ×${r.count}`).join(', ')}${t.repeats.length > 8 ? ', …' : ''}. Letter frequencies survive encryption, which is how simple substitution ciphers are broken.` : 'No character repeats in this text, but a longer text would show the pattern.'),
      el('li', {}, `Anyone can build the code book. e and N are public, so an eavesdropper encrypts all ${t.alphabet.K} symbols and matches the ciphertexts, without knowing d. Done here, it recovers: `,
        el('code', {}, recovered.length > 120 ? recovered.slice(0, 120) + '…' : recovered || '(nothing)'),
        recovered === t.rows.map((r) => r.ch).join('') ? ' (all of it).' : '.'),
      el('li', {}, `Fixed points. This key has ${short(key.fixedPoints)} messages with c = m; ${fmtInt(fixedN)} of the characters above are among them and are not hidden at all.`),
      el('li', {}, 'Encrypting the same text twice gives the same ciphertext, so an observer sees when a message is repeated. Random padding (the next two tabs) fixes all of these.'),
    ];
    return el('section', { class: 'card' },
      el('h2', {}, 'Why textbook RSA leaks'),
      el('p', {}, 'RSA by itself is deterministic: one input always gives one output. With only a few possible inputs per block, that is fatal.'),
      el('ul', {}, items));
  }

  /* ---------------- Toy padding ---------------- */
  function runToy(key, text) {
    const alphabet = RBL.text.alphabetFor(key.N);
    if (!alphabet) return { alphabet: null };
    const K = BigInt(alphabet.K);
    const az = alphabet.name === 'az27';
    const all = [];
    for (const raw of Array.from(text)) { const v = alphabet.encode(raw); if (v !== null) all.push({ ch: az ? raw.toUpperCase() : raw, m: BigInt(v) }); }
    const budget = charBudget(key);
    const work = all.slice(0, budget);
    const rows = [];
    let info = null;
    for (const a of work) {
      const p = RBL.text.toyPad(a.m, K, key.N);
      if (!p.ok) return { alphabet, error: p.errors[0], total: all.length };
      info = p;
      const c = RBL.rsa.encrypt(p.x, key);
      const x2 = decryptFast(c, key);
      const m2 = RBL.text.toyUnpad(x2, K);
      rows.push({ ch: a.ch, m: a.m, r: p.r, x: p.x, c, tb: RBL.rsa.encrypt(a.m, key), x2, m2, back: alphabet.decode(m2) });
    }
    if (!info && work.length === 0) {
      const probe = RBL.text.toyPad(0n, K, key.N);
      if (!probe.ok) return { alphabet, error: probe.errors[0], total: 0 };
      info = probe;
    }
    return { alphabet, K, rows, total: all.length, budget, R: info.R, bitsLo: info.bitsLo, bitsHi: info.bitsHi, exactPow2: info.exactPow2, text, key };
  }

  function renderToy(body, key, text, again) {
    const { el } = D();
    if (again || !toyRun || toyRun.text !== text || toyRun.key !== key) {
      toyPrev = again ? toyRun : null;
      toyRun = runToy(key, text);
    }
    const t = toyRun;
    if (!t.alphabet) { noAlphabet(body, key); return; }
    if (t.error) {
      body.appendChild(el('section', { class: 'card' }, el('h2', {}, 'Toy random padding'),
        el('p', { class: 'flag bad' }, t.error.message), el('p', { class: 'note' }, t.error.fix)));
      return;
    }
    const prevC = toyPrev && toyPrev.rows.length === t.rows.length ? toyPrev.rows.map((r) => r.c) : null;
    const counts = new Map();
    for (const r of t.rows) counts.set(r.ch, (counts.get(r.ch) || 0) + 1);
    const trs = t.rows.slice(0, MAX_ROWS).map((r, i) => {
      const changed = prevC ? prevC[i] !== r.c : null;
      const tr = el('tr', {},
        el('td', {}, String(i + 1)), el('td', { class: 'l' }, el('code', {}, showCh(r.ch))),
        el('td', {}, num(r.m, 'm')), el('td', {}, num(r.r, 'r')), el('td', {}, num(r.x, 'x')),
        el('td', { class: 'l' }, num(r.c, 'c')), el('td', { class: 'l' }, num(r.tb, 'textbook c')),
        el('td', {}, num(r.x2, 'decrypted x')), el('td', { class: 'l' }, el('code', {}, showCh(r.back)), r.back === r.ch ? ' ✓' : ' ✗'),
        el('td', { class: 'l' }, changed === null ? '' : changed ? 'changed' : 'same'));
      if (counts.get(r.ch) > 1) shade(tr, '--tile-3');
      return tr;
    });
    // same letter, different ciphertexts
    const byCh = new Map();
    for (const r of t.rows) { if (!byCh.has(r.ch)) byCh.set(r.ch, new Set()); byCh.get(r.ch).add(r.c.toString()); }
    const reps = [...counts].filter(([, n]) => n > 1);
    const allOk = t.rows.every((r) => r.back === r.ch);
    const nChanged = prevC ? t.rows.filter((r, i) => r.c !== prevC[i]).length : null;
    const randomness = t.exactPow2
      ? `exactly ${t.bitsLo} bits of randomness`
      : `between ${t.bitsLo} and ${t.bitsHi} bits of randomness`;
    body.appendChild(el('section', { class: 'card' },
      el('h2', {}, 'Toy random padding: x = m + K·r'),
      el('p', {}, `Before encrypting, each character value m (0 ≤ m < K = ${t.K}) gets a random multiple of K added: x = m + K·r with r drawn uniformly from 0 to R − 1, R = ⌊N / K⌋, so x < N. Decryption gives x back, and x mod K recovers m.`),
      el('dl', { class: 'kv' },
        el('dt', {}, 'K'), el('dd', {}, String(t.K)),
        el('dt', {}, 'R = ⌊N / K⌋'), el('dd', {}, num(t.R, 'R')),
        el('dt', {}, 'Randomness per character'), el('dd', {}, `R choices: ${randomness} (⌊log₂ R⌋ = ${t.bitsLo}, ⌈log₂ R⌉ = ${t.bitsHi})`)),
      el('p', { class: 'flag' }, 'An illustration, not a secure scheme: with a small N there are few choices of r, and an attacker can still try them all.'),
      t.total > t.rows.length ? el('p', { class: 'note' }, `This ${key.bitsN}-bit key needs a full private-key operation per character, so only the first ${fmtInt(t.rows.length)} of ${fmtInt(t.total)} characters are padded here.`) : null,
      t.rows.length ? tableOf(['#', { t: 'Char', l: 1 }, 'm', 'r', 'x', { t: 'c = xᵉ mod N', l: 1 }, { t: 'Textbook c', l: 1 }, 'cᵈ mod N', { t: 'x mod K', l: 1 }, { t: 'vs last run', l: 1 }], trs)
        : el('p', { class: 'placeholder' }, 'Type some text above.'),
      t.rows.length > MAX_ROWS ? el('p', { class: 'note' }, `Showing the first ${MAX_ROWS} of ${fmtInt(t.rows.length)} rows.`) : null,
      el('p', { class: allOk ? 'flag good' : 'flag bad' }, allOk ? 'Every character decrypts back correctly.' : 'Some characters did not decrypt correctly.'),
      reps.length ? el('p', {}, 'Same letter, different ciphertexts: ' + reps.slice(0, 8).map(([ch, n]) => `“${showCh(ch)}” appears ${n} times with ${byCh.get(ch).size} different ciphertexts`).join('; ') + '. The textbook column shows the old, repeating values.') : null,
      nChanged !== null ? el('p', { class: 'flag good', 'aria-live': 'polite' }, `Encrypted again with fresh r: ${fmtInt(nChanged)} of ${fmtInt(t.rows.length)} ciphertexts changed, and the text still decrypts to the same characters.`) : null,
      el('div', { class: 'row' }, againButton(() => { const b = refs.body; D().clear(b); renderToy(b, ctx.state.key, ctx.state.text, true); }))));
  }

  /* ---------------- OAEP ---------------- */
  function runOaep(key, text) {
    const M = RBL.sha256.utf8 ? RBL.sha256.utf8(text) : new TextEncoder().encode(text);
    const k = B().byteLength(key.N);
    const enc = RBL.oaep.encrypt(M, key);
    let dec = null;
    if (enc.ok) dec = RBL.oaep.decrypt(enc.C, key);
    return { text, key, M, k, enc, dec };
  }

  function renderOaep(body, key, text, again) {
    const { el } = D();
    if (again || !oaepRun || oaepRun.text !== text || oaepRun.key !== key) {
      oaepPrev = again ? oaepRun : null;
      oaepRun = runOaep(key, text);
    }
    const o = oaepRun, k = o.k, limit = k - 66;
    const card = el('section', { class: 'card' },
      el('h2', {}, 'RSAES-OAEP with SHA-256 (RFC 8017 §7.1)'),
      el('p', {}, 'OAEP is the padding real systems use. It hides the message under a 32-byte random seed using two hash-based masks, so every encryption looks fresh and any tampering is detected.'),
      el('dl', { class: 'kv' },
        el('dt', {}, 'k (bytes in N)'), el('dd', {}, `${fmtInt(k)} (N has ${fmtInt(key.bitsN)} bits)`),
        el('dt', {}, 'Message'), el('dd', {}, `${fmtInt(o.M.length)} UTF-8 bytes`),
        el('dt', {}, 'Limit'), el('dd', {}, limit >= 0 ? `k − 2·32 − 2 = ${fmtInt(limit)} bytes` : `k − 66 = ${fmtInt(limit)}: no message fits`)));
    body.appendChild(card);
    if (!o.enc.ok) {
      const e = o.enc.errors[0];
      card.appendChild(el('p', { class: 'flag bad' }, e.message));
      if (e.code === 'k too small') {
        card.appendChild(el('p', { class: 'note' }, `OAEP with SHA-256 needs k ≥ 66 bytes even for an empty message, and k ≥ 67 bytes (N of at least 529 bits) for one byte or more. This key has k = ${k}.`));
        card.appendChild(el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', onclick: () => ctx.go('keys') }, 'Open Keys to make a bigger key')));
      } else {
        card.appendChild(el('p', { class: 'note' }, `RFC 8017 §7.1.1 step 1b rejects any message longer than k − 66 = ${fmtInt(limit)} bytes ("message too long"). Shorten the text, or use the Blocks tab.`));
      }
      return;
    }
    const tr = o.enc.trace;
    const H = RBL.sha256.hex;
    const rows = [
      ['lHash = SHA-256(empty label)', hexChip(tr.lHash, 'lHash')],
      ['PS (zero bytes)', `${fmtInt(tr.PS.length)} bytes of 0x00 (k − mLen − 66)`],
      ['DB = lHash ‖ PS ‖ 0x01 ‖ M', hexChip(tr.DB, 'DB')],
      ['seed (32 random bytes)', hexChip(tr.seed, 'seed')],
      ['dbMask = MGF1(seed, k − 33)', hexChip(tr.dbMask, 'dbMask')],
      ['maskedDB = DB ⊕ dbMask', hexChip(tr.maskedDB, 'maskedDB')],
      ['seedMask = MGF1(maskedDB, 32)', hexChip(tr.seedMask, 'seedMask')],
      ['maskedSeed = seed ⊕ seedMask', hexChip(tr.maskedSeed, 'maskedSeed')],
      ['EM = 0x00 ‖ maskedSeed ‖ maskedDB', hexChip(tr.EM, 'EM')],
      ['C = I2OSP(EMᵉ mod N, k)', hexChip(o.enc.C, 'ciphertext C')],
    ];
    card.appendChild(el('h3', {}, 'Encryption trace (hex)'));
    card.appendChild(el('dl', { class: 'kv' }, rows.map(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])));
    const d = o.dec;
    const back = d.ok ? new TextDecoder().decode(d.M) : null;
    const ok = d.ok && back === text;
    card.appendChild(el('h3', {}, 'Decryption'));
    card.appendChild(el('p', { class: ok ? 'flag good' : 'flag bad' }, ok
      ? `Decrypted: unmasked the seed and DB, checked the first byte 0x00, lHash and the 0x01 separator, and got back the same ${fmtInt(d.M.length)} bytes: “${back.length > 80 ? back.slice(0, 80) + '…' : back}”.`
      : `Decryption failed: ${d.error}${d.message ? ' (' + d.message + ')' : ''}.`));

    if (oaepPrev && oaepPrev.enc.ok) {
      const a = oaepPrev.enc.C, b = o.enc.C;
      let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
      card.appendChild(el('p', { class: 'flag good', 'aria-live': 'polite' },
        `Encrypted again with a fresh seed: ${fmtInt(diff)} of ${fmtInt(b.length)} ciphertext bytes changed (old C ${H(a).slice(0, 16)}…, new C ${H(b).slice(0, 16)}…), and it still decrypts to the same text.`));
    }

    const tamperOut = el('div', { 'aria-live': 'polite' });
    const tamper = el('button', { class: 'btn ghost', type: 'button' }, 'Flip one bit of C and decrypt');
    tamper.addEventListener('click', () => {
      const C2 = o.enc.C.slice(); C2[C2.length - 1] ^= 1;
      const r = RBL.oaep.decrypt(C2, key);
      D().clear(tamperOut);
      tamperOut.appendChild(el('p', { class: r.ok ? 'flag' : 'flag bad' }, r.ok
        ? 'Unexpectedly, the changed ciphertext decoded.'
        : `Result: "${r.error}". Teaching detail: ${r.message} Real code must report only "decryption error" and take the same time whichever check fails, or an attacker can learn from the difference (Manger's attack).`));
    });
    card.appendChild(el('div', { class: 'row' }, againButton(() => { const b = refs.body; D().clear(b); renderOaep(b, ctx.state.key, ctx.state.text, true); }), tamper));
    card.appendChild(tamperOut);
  }

  /* ---------------- Blocks ---------------- */
  function renderBlocks(body, key, text) {
    const { el } = D();
    const k = B().byteLength(key.N);
    const card = el('section', { class: 'card' }, el('h2', {}, 'UTF-8 blocks'));
    body.appendChild(card);
    if (k < 3) {
      card.appendChild(el('p', { class: 'placeholder' }, `N = ${short(key.N)} has only ${k} byte${k === 1 ? '' : 's'}; block mode needs k ≥ 3 bytes so a block holds at least 2 bytes.`));
      return;
    }
    const blocks = RBL.text.toBlocks(text, k);
    const rows = blocks.map((b) => { const c = RBL.rsa.encrypt(b.x, key); return { len: b.len, x: b.x, c, back: decryptFast(c, key) }; });
    const round = RBL.text.fromBlocks(rows.map((r) => ({ len: r.len, x: r.back })));
    const seen = new Map();
    for (const r of rows) { const s = r.x.toString() + ':' + r.len; seen.set(s, (seen.get(s) || 0) + 1); }
    const repeated = [...seen.values()].filter((n) => n > 1).reduce((a, n) => a + n, 0);
    card.appendChild(el('p', {}, `The text becomes ${fmtInt(new TextEncoder().encode(text).length)} UTF-8 bytes, cut into blocks of k − 1 = ${fmtInt(k - 1)} bytes. Each block is read as one big-endian number x (OS2IP), which is below 256^(k−1) ≤ N, and encrypted as c = xᵉ mod N. The block lengths travel in the clear so leading zero bytes survive.`));
    const trs = rows.slice(0, MAX_ROWS).map((r, i) => {
      const tr = el('tr', {}, el('td', {}, String(i + 1)), el('td', {}, String(r.len)),
        el('td', {}, num(r.x, 'block x')), el('td', { class: 'l' }, num(r.c, 'block c')), el('td', {}, num(r.back, 'decrypted block')),
        el('td', { class: 'l' }, r.back === r.x ? '✓' : '✗'));
      if (seen.get(r.x.toString() + ':' + r.len) > 1) shade(tr, '--tile-3');
      return tr;
    });
    card.appendChild(rows.length ? tableOf(['#', 'Bytes', 'x', { t: 'c = xᵉ mod N', l: 1 }, 'cᵈ mod N', { t: 'OK', l: 1 }], trs)
      : el('p', { class: 'placeholder' }, 'Type some text above.'));
    if (rows.length > MAX_ROWS) card.appendChild(el('p', { class: 'note' }, `Showing the first ${MAX_ROWS} of ${fmtInt(rows.length)} blocks.`));
    card.appendChild(el('p', { class: round === text ? 'flag good' : 'flag bad' }, round === text
      ? `All ${fmtInt(rows.length)} block${rows.length === 1 ? '' : 's'} decrypt, and joining them gives back the text exactly.`
      : 'The decrypted blocks do not give back the text.'));
    card.appendChild(el('p', { class: 'note' }, repeated
      ? `${fmtInt(repeated)} blocks repeat (shaded), and their ciphertexts repeat too: blocks are still textbook RSA, deterministic and unpadded.`
      : 'Blocks hide single letters better, but they are still textbook RSA: equal blocks give equal ciphertexts, and there is no randomness. Use OAEP for real.'));
  }

  RBL.ui.registerView('text', { mount, update, unmount });
})(typeof globalThis !== 'undefined' ? globalThis : this);
