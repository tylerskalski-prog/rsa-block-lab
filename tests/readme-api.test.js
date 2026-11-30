'use strict';
/* Keeps README Section 5 honest: for every module subsection "### 5.x `RBL.<module>`",
 * the names in the first column of its table must equal the module's actual exports. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RBL = require('./load');

function documentedApi() {
  const md = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const start = md.indexOf('## 5. Core API reference');
  const end = md.indexOf('## 6.', start);
  assert.ok(start >= 0 && end > start, 'README must contain "## 5. Core API reference" followed by "## 6."');
  const section = md.slice(start, end);
  const out = {};
  const parts = section.split(/^### 5\.\d+ `RBL\.(\w+)`.*$/m);   // [pre, name1, body1, name2, body2, ...]
  for (let i = 1; i < parts.length; i += 2) {
    const names = new Set();
    for (const line of parts[i + 1].split('\n')) {
      if (!line.startsWith('| `')) continue;                     // table rows whose first cell is code
      const firstCell = line.split('|')[1];
      for (const m of firstCell.matchAll(/`([A-Za-z_][\w]*)/g)) names.add(m[1]);
    }
    out[parts[i]] = names;
  }
  return out;
}

test('README Section 5 lists exactly the exported names of every core module', () => {
  const doc = documentedApi();
  const modules = ['bigmath', 'primes', 'machine', 'rsa', 'sha256', 'oaep', 'text', 'quiz'];
  assert.deepEqual(Object.keys(doc).sort(), [...modules].sort(), 'one README subsection per core module');
  for (const m of modules) {
    const actual = new Set(Object.keys(RBL[m]));
    const missing = [...actual].filter((n) => !doc[m].has(n));
    const extra = [...doc[m]].filter((n) => !actual.has(n));
    assert.deepEqual({ module: m, missing, extra }, { module: m, missing: [], extra: [] },
      `README 5.x RBL.${m}: undocumented exports ${JSON.stringify(missing)}, documented but not exported ${JSON.stringify(extra)}`);
  }
});
