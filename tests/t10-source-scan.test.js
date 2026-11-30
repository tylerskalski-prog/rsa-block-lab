/* RSA Block Lab - tests/t10-source-scan.test.js
 * T10 source scan (plan: Security, Code rules; docs/ui-api.md Section 2). Scans js/**\/*.js, sw.js and index.html for
 * prohibited constructs and fails with file:line for each hit. Comments are ignored; string contents are ignored except
 * where the rule is about strings (string setTimeout, style= / on*= in HTML strings). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

/* ---------- a small JS lexer: blanks comments and string contents, keeps line numbers ---------- */
function lex(src) {
  const code = src.split('');
  const strings = []; // { text, line }
  let i = 0, line = 1, lastSig = '';
  const blank = (a, b) => { for (let k = a; k < b; k++) if (code[k] !== '\n') code[k] = ' '; };
  const regexAllowedAfter = (c, before) => c === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(c) || /\b(return|typeof|case|do|else|in|of|void|yield|await)$/.test(before);
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && n === '/') { const j = src.indexOf('\n', i); const e = j < 0 ? src.length : j; blank(i, e); i = e; continue; }
    if (c === '/' && n === '*') { const j = src.indexOf('*/', i + 2); const e = j < 0 ? src.length : j + 2; for (let k = i; k < e; k++) if (src[k] === '\n') line++; blank(i, e); i = e; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const startLine = line; let j = i + 1, text = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\') { text += src[j] + (src[j + 1] || ''); j += 2; continue; }
        if (src[j] === '\n') line++;
        text += src[j]; j++;
      }
      strings.push({ text, line: startLine, quote: c });
      blank(i + 1, j); i = j + 1; lastSig = c; continue;
    }
    if (c === '/' && regexAllowedAfter(lastSig, src.slice(Math.max(0, i - 8), i).trimEnd())) {
      let j = i + 1, inClass = false;
      while (j < src.length && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') inClass = true; else if (src[j] === ']') inClass = false; else if (src[j] === '/' && !inClass) break;
        j++;
      }
      blank(i + 1, j); i = j + 1; lastSig = '/'; continue;
    }
    if (!/\s/.test(c)) lastSig = /[\w$]/.test(c) ? 'w' : c;
    i++;
  }
  return { code: code.join(''), strings };
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const JS_RULES = [
  { id: 'eval', re: /(^|[^\w$.])eval\s*\(/g },
  { id: 'new Function', re: /\bnew\s+Function\b/g },
  { id: 'string setTimeout/setInterval', re: /\bset(Timeout|Interval)\s*\(\s*['"`]/g },
  { id: 'document.write', re: /\bdocument\s*\.\s*write(ln)?\b/g },
  { id: 'Math.random', re: /\bMath\s*\.\s*random\b/g },
  { id: 'fetch(', re: /(^|[^\w$])fetch\s*\(/g, allow: ['sw.js'] },
  { id: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/g },
  { id: 'innerHTML/outerHTML assignment', re: /\.\s*(innerHTML|outerHTML)\s*(\+?=)(?!=)/g, allow: ['js/ui/dom.js'] },
  { id: 'insertAdjacentHTML', re: /\binsertAdjacentHTML\b/g, allow: ['js/ui/dom.js'] },
  { id: 'importScripts from a URL', re: /\bimportScripts\s*\(/g },
];
const STRING_RULES = [
  { id: 'style= attribute in an HTML string', re: /<[a-zA-Z][^>]*\sstyle\s*=/ },
  { id: 'on*= attribute in an HTML string', re: /<[a-zA-Z][^>]*\son[a-z]+\s*=/ },
  { id: 'javascript: URL', re: /^\s*javascript:/i },
];

function scanJs(rel, src) {
  const hits = [];
  const { code, strings } = lex(src);
  for (const r of JS_RULES) {
    if (r.allow && r.allow.includes(rel)) continue;
    r.re.lastIndex = 0;
    let m;
    while ((m = r.re.exec(code))) hits.push(`${rel}:${lineOf(code, m.index + (m[1] && /^[^\w$]?$/.test(m[1]) ? m[1].length : 0))}: ${r.id}`);
  }
  for (const s of strings) for (const r of STRING_RULES) if (r.re.test(s.text)) hits.push(`${rel}:${s.line}: ${r.id}`);
  return hits;
}

function scanHtml(rel, src) {
  const hits = [];
  const noComments = src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  const rules = [
    { id: 'inline <script> (no src or with content)', re: /<script\b(?![^>]*\bsrc=)[^>]*>|<script\b[^>]*\bsrc=[^>]*>[^<\s]/gi },
    { id: 'inline <style> element', re: /<style\b/gi },
    { id: 'style= attribute', re: /<[a-zA-Z][^>]*\sstyle\s*=/g },
    { id: 'on*= attribute', re: /<[a-zA-Z][^>]*\son[a-z]+\s*=/g },
    { id: 'javascript: URL', re: /\b(href|src|action)\s*=\s*["']?\s*javascript:/gi },
  ];
  for (const r of rules) { let m; r.re.lastIndex = 0; while ((m = r.re.exec(noComments))) hits.push(`${rel}:${lineOf(noComments, m.index)}: ${r.id}`); }
  return hits;
}

function listJs(dirRel) {
  const out = [];
  const abs = path.join(ROOT, dirRel);
  if (!fs.existsSync(abs)) return out;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = `${dirRel}/${ent.name}`;
    if (ent.isDirectory()) out.push(...listJs(rel)); else if (ent.name.endsWith('.js')) out.push(rel);
  }
  return out.sort();
}

test('T10 scanner self-check: each rule fires on a bad sample and not on a clean one', () => {
  const bad = [
    'eval("1")', 'x = new Function("a", "b")', 'setTimeout("go()", 5)', 'document.write("x")', 'const r = Math.random();',
    'fetch("/x")', 'new XMLHttpRequest()', 'n.innerHTML = s', 'n.innerHTML += s', 'n.insertAdjacentHTML("beforeend", s)',
    'const t = `<div style="color:red">`', "const t = '<b onclick=\"x()\">'",
  ];
  for (const b of bad) assert.ok(scanJs('js/ui/x.js', b).length > 0, `not caught: ${b}`);
  const clean = [
    '// eval( Math.random() fetch( in a comment', '/* document.write */ let a = 1;', 'const s = "fetch( eval( Math.random";',
    "s.replace(/'/g, '&#39;'); const y = 2 / 3; // fetch(", 'setTimeout(fn, 5); node.style.left = "3px";',
    'if (n.innerHTML === s) {}', 'el("div", { onclick: fn })', 'const html = `<div class="card">${x}</div>`',
  ];
  for (const c of clean) assert.deepStrictEqual(scanJs('js/ui/x.js', c), [], `false positive: ${c}`);
  assert.deepStrictEqual(scanJs('sw.js', 'return fetch(req);'), []);
  assert.deepStrictEqual(scanJs('js/ui/dom.js', 'node.innerHTML = s;'), []);
  assert.ok(scanJs('js/ui/x.js', 'a\nb\n  eval(c)')[0].startsWith('js/ui/x.js:3:'));
  assert.ok(scanHtml('i.html', '<script>alert(1)</script>').length > 0);
  assert.ok(scanHtml('i.html', '<div style="x"></div>').length > 0);
  assert.ok(scanHtml('i.html', '<button onclick="x()">').length > 0);
  assert.deepStrictEqual(scanHtml('i.html', '<!-- <script>x</script> -->\n<script defer src="a.js"></script>'), []);
});

test('T10: no prohibited constructs in js/**/*.js, sw.js and index.html', () => {
  const targets = listJs('js');
  if (fs.existsSync(path.join(ROOT, 'sw.js'))) targets.push('sw.js');
  assert.ok(targets.length > 0, 'nothing to scan');
  const hits = [];
  for (const rel of targets) hits.push(...scanJs(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8')));
  const html = path.join(ROOT, 'index.html');
  if (fs.existsSync(html)) hits.push(...scanHtml('index.html', fs.readFileSync(html, 'utf8')));
  assert.deepStrictEqual(hits, [], `Prohibited constructs found:\n  ${hits.join('\n  ')}`);
});

module.exports = { scanJs, scanHtml };
