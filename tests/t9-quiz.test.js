'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const RBL = require('./load');
const Q = RBL.quiz;
const O = require('./oracles/brute.js');

const DIFFS = ['easy', 'medium', 'hard'];
const N10K = 10000;
const num = (x) => Number(x);

/** Brute answer for a generated question; null when the oracle is too slow for this one (sampled by caller). */
function oracle(q) {
  const g = q.given;
  switch (q.type) {
    case 'Q1': return BigInt(O.quiz.Q1(num(g.W), num(g.H)));
    case 'Q2': return BigInt(O.quiz.Q2(num(g.W), num(g.H)));
    case 'Q3':
      if (g.k !== undefined) return BigInt(O.machineTrace(num(g.M), num(g.e)).steps[num(g.k) - 1].B);
      return BigInt(O.quiz.Q3(num(g.A), num(g.B), num(g.q)));
    case 'Q4': return BigInt(O.quiz.Q4(num(g.e), num(g.M)));
    case 'Q5': return O.quiz.Q5(num(g.e), num(g.p), num(g.q));
    case 'Q6': return BigInt(O.quiz.Q6(num(g.p), num(g.q)));
    case 'Q7': return BigInt(O.quiz.Q7(num(g.m), num(g.e), num(g.N)));
    case 'Q8': return BigInt(O.quiz.Q8(num(g.m1), num(g.m2), num(g.p), num(g.q)));
    case 'Q9': return BigInt(O.quiz.Q9(num(g.e), num(g.p), num(g.q)));
  }
  throw new Error('no oracle');
}

for (const type of Q.TYPES) {
  test(`T9 ${type}: ${N10K} questions (mixed difficulty) agree with the brute-force oracle`, () => {
    let slow = 0;
    for (let i = 0; i < N10K; i++) {
      const diff = DIFFS[i % 3];
      const seed = (i * 2654435761 + 12345) >>> 0;
      const q = Q.generate(type, diff, seed);
      assert.equal(q.type, type);
      assert.equal(q.difficulty, diff);
      assert.equal(q.seed, seed);
      assert.ok(Array.isArray(q.solution) && q.solution.length >= 2);
      // N-scanning oracles (Q8, Q9) and d-search (Q4) are slow for hard keys: check every 40th hard one
      if (diff === 'hard' && (type === 'Q8' || type === 'Q9') && i % 120 !== 2) { slow++; continue; }
      if (type === 'Q4' && diff === 'hard' && i % 6 !== 2) { slow++; continue; }
      if (type === 'Q7') {
        const g = q.given;
        assert.ok(g.N < 100n && g.e <= 7n);
        assert.equal(q.answer, BigInt(O.quiz.Q7(num(g.m), num(g.e), num(g.N))));
        continue;
      }
      if (type === 'Q3' && q.given.k === undefined) {
        const g = q.given;
        assert.equal(q.answer, BigInt(O.quiz.Q3(num(g.A), num(g.B), num(g.q))));
        continue;
      }
      assert.equal(q.answer, oracle(q), `${type} ${diff} seed=${seed}`);
    }
    assert.ok(slow < N10K);
  });

  test(`T9 ${type}: replaying a seed gives the identical question; check accepts right, rejects wrong`, () => {
    for (let i = 0; i < 300; i++) {
      const diff = DIFFS[i % 3];
      const seed = Q.newSeed();
      const a = Q.generate(type, diff, seed), b = Q.generate(type, diff, seed);
      assert.deepEqual(a, b);
      if (typeof a.answer === 'boolean') {
        assert.deepEqual(Q.check(a, a.answer), { correct: true, expected: a.answer });
        assert.equal(Q.check(a, !a.answer).correct, false);
      } else {
        assert.equal(Q.check(a, a.answer.toString()).correct, true);
        assert.equal(Q.check(a, ' ' + a.answer + ' ').correct, true);
        assert.equal(Q.check(a, (a.answer + 1n).toString()).correct, false);
        assert.equal(Q.check(a, 'abc').correct, false);
        assert.equal(Q.check(a, '').correct, false);
        assert.equal(Q.check(a, '-1').correct, false);
        assert.equal(Q.check(a, (a.answer + 1n).toString()).expected, a.answer);
      }
    }
  });
}

test('T9 prng is deterministic mulberry32, int stays in range; newSeed is a uint32', () => {
  const a = Q.prng(42), b = Q.prng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const r = Q.prng(7);
  const seen = new Set();
  for (let i = 0; i < 5000; i++) { const v = r.int(3, 9); assert.ok(v >= 3 && v <= 9 && Number.isInteger(v)); seen.add(v); }
  assert.equal(seen.size, 7);
  const ref = O.mulberry32(42), c = Q.prng(42);
  for (let i = 0; i < 20; i++) assert.equal(c.next() / 4294967296, ref());
  for (let i = 0; i < 50; i++) { const s = Q.newSeed(); assert.ok(Number.isInteger(s) && s >= 0 && s < 2 ** 32); }
  assert.deepEqual(Q.TYPES, ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9']);
});

test('T9 difficulty bounds: primes below 20 / 100 / 1000, and p != q', () => {
  const lim = { easy: 20, medium: 100, hard: 1000 };
  for (const type of ['Q5', 'Q6', 'Q8', 'Q9']) for (const diff of DIFFS) for (let s = 0; s < 500; s++) {
    const g = Q.generate(type, diff, s).given;
    assert.ok(g.p < BigInt(lim[diff]) && g.q < BigInt(lim[diff]));
    assert.notEqual(g.p, g.q);
  }
  for (let s = 0; s < 500; s++) { // easy Q4 is at most two steps
    assert.ok(Q.generate('Q4', 'easy', s).given.K <= 2n);
  }
});
