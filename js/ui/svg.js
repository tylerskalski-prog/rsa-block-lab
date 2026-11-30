/* RSA Block Lab - js/ui/svg.js
 * Small SVG element helpers (createElementNS wrappers) used by scene3d.js and the views.
 * Attributes are set with setAttribute; never a style attribute (the CSP forbids inline styles). */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  /** s('polygon', { points: '0,0 1,1', fill: '#fff' }, child, 'text') */
  function s(tag, attrs, ...kids) {
    const n = root.document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') n.textContent = String(v);
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, String(v));
    }
    for (const c of kids.flat(Infinity)) {
      if (c === undefined || c === null || c === false) continue;
      n.appendChild(typeof c === 'object' && c.nodeType ? c : root.document.createTextNode(String(c)));
    }
    return n;
  }
  /** An <svg> root with a viewBox; role="img" and an aria-label when a label is given. */
  function svgRoot(w, h, label, cls) {
    return s('svg', { viewBox: `0 0 ${w} ${h}`, class: cls, role: label ? 'img' : null, 'aria-label': label || null,
      'aria-hidden': label ? null : 'true', focusable: 'false', preserveAspectRatio: 'xMidYMid meet' });
  }
  /** Points list "x,y x,y" with coordinates rounded to 0.01 px (pixel coordinates only). */
  function pts(list) {
    let out = '';
    for (let i = 0; i < list.length; i++) out += (i ? ' ' : '') + r2(list[i][0]) + ',' + r2(list[i][1]);
    return out;
  }
  function r2(x) { return Math.round(x * 100) / 100; }
  function poly(list, attrs) { return s('polygon', Object.assign({ points: pts(list) }, attrs || {})); }
  function line(a, b, attrs) { return s('line', Object.assign({ x1: r2(a[0]), y1: r2(a[1]), x2: r2(b[0]), y2: r2(b[1]) }, attrs || {})); }
  function text(x, y, str, attrs) { return s('text', Object.assign({ x: r2(x), y: r2(y), text: str }, attrs || {})); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  /** Read a CSS custom property from the document root (a token such as --tile-1). */
  function token(name) {
    return root.getComputedStyle(root.document.documentElement).getPropertyValue(name).trim();
  }

  root.RBL = Object.assign(root.RBL || {}, { svg: { NS, s, svgRoot, pts, poly, line, text, clear, token, r2 } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
