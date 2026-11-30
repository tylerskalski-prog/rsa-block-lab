/* RSA Block Lab - js/ui/dom.js
 * DOM helpers shared by every view. This is the only file allowed to assign innerHTML (plan, Security: code rules);
 * it does so only through html(), whose interpolated values pass through esc(). */
(function (root) {
  'use strict';
  const doc = root.document;

  function esc(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  /** Tagged template: html`<b>${x}</b>` escapes every value. Use raw(x) for trusted markup. */
  function raw(s) { return { __raw: String(s) }; }
  function html(strings, ...vals) {
    let out = strings[0];
    vals.forEach((v, i) => {
      if (v && v.__raw !== undefined) out += v.__raw;
      else if (Array.isArray(v)) out += v.map((x) => (x && x.__raw !== undefined ? x.__raw : esc(x))).join('');
      else out += esc(v === undefined || v === null ? '' : v);
      out += strings[i + 1];
    });
    return raw(out);
  }
  function setHTML(node, frag) { node.innerHTML = frag && frag.__raw !== undefined ? frag.__raw : esc(frag); return node; }

  /** el('div', {class:'card', onclick: fn, 'aria-label': 'x'}, child, 'text', [more]) */
  function el(tag, attrs, ...kids) {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'dataset') Object.assign(n.dataset, v);
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, String(v));
    }
    append(n, kids);
    return n;
  }
  function append(n, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k === undefined || k === null || k === false) continue;
      n.appendChild(typeof k === 'object' && k.nodeType ? k : doc.createTextNode(String(k)));
    }
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  const $ = (sel, scope) => (scope || doc).querySelector(sel);

  /** Big-number chip: shortened per the UI rule, tap or Enter to expand, Copy button with a selection fallback. */
  function bigNum(n, opts) {
    const o = opts || {};
    const B = root.RBL.bigmath;
    const full = typeof n === 'bigint' ? n.toString() : String(n);
    const short = typeof n === 'bigint' ? B.shorten(n) : full;
    const num = el('span', { class: 'num', tabindex: short === full ? null : '0', role: short === full ? null : 'button',
      'aria-label': short === full ? null : `${o.label || 'Number'}, ${full.replace('-', '').length} digits; press to expand` }, short);
    let expanded = false;
    const toggle = () => { if (short === full) return; expanded = !expanded; num.textContent = expanded ? full : short; };
    num.addEventListener('click', toggle);
    num.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
    const copy = el('button', { class: 'copy', type: 'button', 'aria-label': `Copy ${o.label || 'number'}` }, 'Copy');
    copy.addEventListener('click', () => copyText(full, num));
    return el('span', { class: 'big' }, num, o.noCopy ? null : copy);
  }
  function copyText(text, fallbackNode) {
    const done = () => toast('Copied');
    const fallback = () => {
      try { const r = doc.createRange(); r.selectNodeContents(fallbackNode); const s = root.getSelection(); s.removeAllRanges(); s.addRange(r); toast('Selected: press Ctrl+C to copy'); } catch (_) { toast('Copy is not available here'); }
    };
    try {
      if (root.navigator && root.navigator.clipboard) root.navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    } catch (_) { fallback(); }
  }
  let toastTimer = 0;
  function toast(msg) {
    const t = doc.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.hidden = false; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }
  /** Run a generator in slices of at most `sliceMs`, yielding to the event loop between slices. */
  function runChunked(gen, opts) {
    const o = Object.assign({ sliceMs: 50 }, opts || {});
    return new Promise((resolve, reject) => {
      function slice() {
        try {
          const t0 = performance.now(); let r;
          do { r = gen.next(); if (r.done) return resolve(r.value); if (o.onProgress) o.onProgress(r.value); }
          while (performance.now() - t0 < o.sliceMs);
          if (o.signal && o.signal.aborted) { try { gen.return(); } catch (_) {} return resolve({ ok: false, code: 'aborted' }); }
          setTimeout(slice, 0);
        } catch (e) { reject(e); }
      }
      slice();
    });
  }

  const api = { esc, raw, html, setHTML, el, append, clear, $, bigNum, copyText, toast, runChunked };
  root.RBL = Object.assign(root.RBL || {}, { dom: api });

  /* View registry. Lives here (loaded before every view) so views can register before app.js runs. */
  const ui = root.RBL.ui = root.RBL.ui || {};
  ui.views = ui.views || {};
  ui.registerView = function (name, view) { ui.views[name] = view; if (typeof ui.onRegister === 'function') ui.onRegister(name); };
})(typeof globalThis !== 'undefined' ? globalThis : this);
