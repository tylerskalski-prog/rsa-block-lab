'use strict';
/* T4 v2 parity: the v3 core writes the same "p,q,e,d,c,m" lines as the unchanged v2 Python file
 * and the brute-force oracle (tests/oracles/parity_digest.js), and the SHA-256 digests match. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const RBL = require('./load');
const brute = require('./oracles/brute.js');

const EXPECTED_LINES = 156219;
const EXPECTED_SHA = 'e19032147a95c757aea59d6b1b2482c8567f8b6066b0f2e57b2861012e99a71f';
const ROOT = path.join(__dirname, '..');

// ---- temporary shims, used ONLY while the real modules are absent ----
if (!RBL.primes) {
  const bases = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
  RBL.primes = { __shim: true, isPrime(n) {
    if (n < 2n) return { prime: false };
    for (const b of bases) { if (n === b) return { prime: true }; if (n % b === 0n) return { prime: false }; }
    return { prime: bases.every((a) => brute.strongProbablePrime(n, a)) };
  } };
}
if (!RBL.machine) {
  RBL.machine = { __shim: true, run(M, e) {
    let W = M, H = e, A = 0n, Bv = 1n, K = 0;
    for (;;) { const q = W / H, r = W - q * H; if (r === 0n) break; [A, Bv] = [Bv, A + q * Bv]; [W, H] = [H, r]; K++; }
    return { steps: [], K, g: H, d: H === 1n ? (K % 2 === 0 ? Bv : M - Bv) : null, next: null };
  } };
}

function v3Lines() {
  const R = RBL.rsa, primes = brute.primesBelow(100).map(BigInt), lines = [];
  for (const p of primes) for (const q of primes) {
    if (p >= q) continue;
    const N = p * q, phi = (p - 1n) * (q - 1n);
    if (N <= 2n) continue;
    const m = 2n % N;
    for (let e = 2n; e < phi; e++) {
      const r = R.deriveKey(p, q, e, 'phi');
      if (!r.ok) { assert.equal(r.errors[0].code, 'e-not-coprime', `p=${p} q=${q} e=${e}`); continue; }
      const c = R.encrypt(m, r.key);
      lines.push(`${p},${q},${e},${r.key.d},${c},${R.decrypt(c, r.key)}`);
    }
  }
  return lines;
}
const sha = (lines) => crypto.createHash('sha256').update(lines.join('\n') + '\n', 'ascii').digest('hex');

let v3 = null;
test('T4 v3 core writes the 156,219 parity lines with the measured SHA-256', () => {
  assert.ok(RBL.rsa, 'js/core/rsa.js must load');
  const lines = v3Lines();
  v3 = { lines: lines.length, sha256: sha(lines) };
  assert.equal(v3.lines, EXPECTED_LINES);
  assert.equal(v3.sha256, EXPECTED_SHA);
});

test('T4 brute-force oracle digest equals the v3 digest', () => {
  const b = brute.v3_digest(brute.bruteDcm);
  assert.equal(b.lines, EXPECTED_LINES);
  assert.equal(b.sha256, EXPECTED_SHA);
  if (v3) assert.deepEqual(v3, b);
});

function findPython() {
  for (const cmd of ['python3', 'python', 'py']) {
    const r = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
    if (!r.error && r.status === 0 && /Python 3/.test(r.stdout + r.stderr)) return cmd;
  }
  return null;
}
const py = findPython();
test('T4 unchanged v2 Python file gives the same digest', { skip: py ? false : 'Python 3 not found', timeout: 60000 }, () => {
  const r = spawnSync(py, ['-I', path.join(ROOT, 'tests', 'oracles', 'v2_digest.py')], { encoding: 'utf8', timeout: 55000 });
  assert.equal(r.status, 0, r.stderr);
  const lines = Number(/^lines (\d+)$/m.exec(r.stdout)[1]);
  const digest = /^sha256 ([0-9a-f]{64})$/m.exec(r.stdout)[1];
  assert.equal(lines, EXPECTED_LINES);
  assert.equal(digest, EXPECTED_SHA);
  if (v3) assert.deepEqual(v3, { lines, sha256: digest });
});

test('T4 reports which dependency modules were real', () => {
  const real = ['primes', 'machine'].filter((n) => RBL[n] && !RBL[n].__shim);
  console.log(`# T4 real modules: ${real.join(', ') || 'none'}; loaded ${RBL.__loaded.join(', ')}`);
  assert.ok(true);
});
