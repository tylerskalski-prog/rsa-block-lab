/* RSA Block Lab - tests/t12-lessons.test.js
 * T12: the eight lessons. Every checkpoint answer is computed from the example key through the core and compared with the
 * value the plan gives; every example key passes rsa.deriveKey; no lesson body carries an estimate or an underivable number. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const RBL = require('./load');
require('../js/ui/presets.js');
const lessons = require('../js/ui/lessons.js');

const B = RBL.bigmath;
const byId = (id) => lessons.find((l) => l.id === id);

test('there are eight lessons L1-L8 with complete fields', () => {
  assert.deepStrictEqual(lessons.map((l) => l.id), ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8']);
  for (const l of lessons) {
    for (const f of ['title', 'goal']) assert.ok(typeof l[f] === 'string' && l[f].length > 5, `${l.id}.${f}`);
    assert.ok(Array.isArray(l.body) && l.body.length > 3, `${l.id}.body`);
    assert.ok(l.example && l.example.inputs && l.example.mode && l.example.route, `${l.id}.example`);
    assert.ok(typeof l.checkpoint.question === 'string' && typeof l.checkpoint.explain === 'string', `${l.id}.checkpoint`);
    assert.strictEqual(typeof l.compute, 'function');
    const w = lessons.wordCount(l);
    assert.ok(w >= 250 && w <= 400, `${l.id} body has ${w} words`);
  }
});

test('checkpoint answers are computed through the core and equal the plan values', () => {
  const want = { L1: 13n, L2: 1n, L3: 7n, L4: 23n, L5: 17n, L6: 1234n };
  for (const [id, v] of Object.entries(want)) {
    assert.strictEqual(byId(id).compute().answer, v, id);
    assert.strictEqual(byId(id).checkpoint.answer, v, id);
  }
});

test('independent recomputation of L1-L6', () => {
  assert.strictEqual(B.modPow(2n, 11n, 55n), 13n);
  const k4 = RBL.rsa.deriveKey(5n, 11n, 7n, 'phi').key;
  assert.strictEqual(k4.machine.K, 3);
  assert.strictEqual(k4.M - k4.machine.steps[2].B, 23n);
  assert.strictEqual(k4.d, 23n);
  const t = RBL.rsa.powSteps(1234n, 65537n, 8633n);
  assert.strictEqual(t.squarings + t.multiplies, 17);
  const k6 = RBL.rsa.deriveKey(97n, 89n, 5n, 'phi').key;
  const c = RBL.rsa.encrypt(1234n, k6), r = RBL.rsa.crt(c, k6);
  assert.deepStrictEqual([r.m1, r.m2, r.qInv, r.m], [70n, 77n, 12n, 1234n]);
  const k3 = RBL.rsa.deriveKey(5n, 11n, 11n, 'phi').key;
  assert.strictEqual(k3.machine.steps[0].q, 3n);
  assert.strictEqual(k3.machine.steps[1].W, 11n);
  assert.strictEqual(k3.machine.steps[1].H, 7n);
});

test('L7: the two Ls encrypt to the same number because textbook RSA is deterministic', () => {
  const k = RBL.rsa.deriveKey(97n, 89n, 5n, 'phi').key;
  const text = 'HELLO RSA';
  const L = BigInt(RBL.text.alphabetFor(k.N).encode('L'));
  const c1 = RBL.rsa.encrypt(L, k), c2 = RBL.rsa.encrypt(L, k);
  assert.strictEqual(c1, c2);
  const rows = RBL.text.perChar(text, k).rows.filter((r) => r.ch === 'L');
  assert.strictEqual(rows.length, 2);
  assert.ok(rows.every((r) => r.c === c1));
  const cp = byId('L7').checkpoint;
  assert.strictEqual(cp.answer, 'deterministic');
  assert.ok(cp.question.includes(String(c1)));
  assert.strictEqual(lessons.checkAnswer(cp, 'Deterministic').correct, true);
  assert.strictEqual(lessons.checkAnswer(cp, 'it is not random').correct, true);
  assert.strictEqual(lessons.checkAnswer(cp, 'fast').correct, false);
  assert.strictEqual(byId('L7').example.text, text);
  assert.strictEqual(byId('L7').example.route, 'text');
});

test('L8: the answer is the exact step count of the 2048-bit / 65537 preset in lambda mode', () => {
  const pr = Array.from(RBL.presets).find((x) => x.id === 'fixed-2048');
  const k = RBL.rsa.deriveKey(pr.p, pr.q, pr.e, 'lambda').key;
  const K = RBL.machine.stepCount(k.M, k.e);
  assert.strictEqual(K, k.machine.K);
  const L8 = byId('L8');
  assert.strictEqual(L8.checkpoint.answer, BigInt(K));
  assert.strictEqual(L8.example.mode, 'lambda');
  assert.strictEqual(L8.example.route, 'machine');
  assert.strictEqual(L8.example.inputs.p, pr.p);
  assert.strictEqual(B.bitLength(k.p), 1024);
  assert.ok(B.bitLength(RBL.primes.PSI13) <= 82, 'psi13 is below 2^82 as the body says');
  assert.ok(B.bitLength(k.p) > 82 && B.bitLength(k.q) > 82);
});

test('every example key passes rsa.deriveKey in its own mode', () => {
  for (const l of lessons) {
    const x = l.example.inputs;
    const r = RBL.rsa.deriveKey(x.p, x.q, x.e, l.example.mode);
    assert.ok(r.ok, `${l.id}: ${r.ok ? '' : r.errors[0].message}`);
  }
});

test('the checkpoint checker accepts the computed answer and rejects others', () => {
  for (const l of lessons) {
    const cp = l.checkpoint;
    assert.deepStrictEqual(lessons.checkAnswer(cp, ''), { correct: false, empty: true });
    if (typeof cp.answer === 'bigint') {
      assert.strictEqual(lessons.checkAnswer(cp, cp.answer.toString()).correct, true, l.id);
      assert.strictEqual(lessons.checkAnswer(cp, (cp.answer + 1n).toString()).correct, false, l.id);
      assert.strictEqual(lessons.checkAnswer(cp, 'abc').correct, false, l.id);
    }
  }
});

test('no estimates, and every number of three or more digits in a body is derivable', () => {
  const allowed = new Set(['65537', '2048', '1024', '186', '8017', '180', '1509', '00864', '0x01', '0x00', '256', '100']);
  const add = (n) => allowed.add(n.toString());
  add(RBL.primes.PSI13);
  add(B.bitLength(RBL.primes.PSI13));
  for (const l of lessons) {
    const x = l.example.inputs;
    const r = RBL.rsa.deriveKey(x.p, x.q, x.e, l.example.mode);
    const k = r.key;
    if (l.example.message !== undefined) add(l.example.message);
    if (k.bitsN <= 64) for (const v of [k.p, k.q, k.e, k.N, k.phi, k.lambda, k.M, k.d, k.dP, k.dQ, k.qInv]) add(v);
  }
  add(2n ** 16n); add(2n ** 256n);
  allowed.add((5n).toString(2)); // 101, the binary form of e = 5 in Lesson 5
  for (const l of lessons) {
    const text = l.body.map((b) => (typeof b === 'string' ? b : b.f)).join('\n');
    for (const w of ['≈', 'about', 'roughly', 'approximately', 'around', 'nearly', 'estimate', 'on average']) {
      assert.ok(!new RegExp(w, 'i').test(text), `${l.id} contains "${w}"`);
    }
    const nums = text.replace(/(\d),(?=\d{3})/g, '$1').match(/\d{3,}/g) || [];
    for (const n of nums) assert.ok(allowed.has(n) || allowed.has('0x' + n), `${l.id}: "${n}" is not a derivable number`);
    const cp = l.checkpoint;
    assert.ok(!/≈|approximately|roughly|\babout\b/i.test(cp.question + cp.explain), `${l.id} checkpoint text`);
  }
});
