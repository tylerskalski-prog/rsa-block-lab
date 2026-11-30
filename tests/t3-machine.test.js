'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const RBL = require('./load');
const { bigmath: B, machine: MC } = RBL;
const brute = require('./oracles/brute.js');

function keyMs(P, mode) {
  const ps = brute.primesBelow(P), out = [];
  for (const p of ps) for (const q of ps) {
    if (p >= q) continue;
    const km = brute.keyModel(p, q);
    out.push(km[mode]);
  }
  return out;
}
const sortedKeys = (h) => Object.keys(h).map(Number).sort((a, b) => a - b);
const EXPECT = {
  phi: { keys: 156219, ratio: [4223, 8448], hist: { 1: 945, 2: 3810, 3: 10193, 4: 18010, 5: 25559, 6: 29845, 7: 27239, 8: 20088, 9: 12130, 10: 5577, 11: 2047, 12: 612, 13: 146, 14: 18 } },
  lambda: { keys: 54119, ratio: [1967, 3936], hist: { 1: 658, 2: 2690, 3: 5895, 4: 8691, 5: 10684, 6: 10021, 7: 7408, 8: 4610, 9: 2279, 10: 838, 11: 268, 12: 60, 13: 17 } },
};

for (const mode of ['phi', 'lambda']) {
  test(`T3 every key p<q<100, ${mode}: I1-I6, bound, e*d=1, d = modInv, counts, max B/M, histogram`, () => {
    const ex = EXPECT[mode];
    let keys = 0, maxB = 0, maxM = 1;
    const hist = {}, bhist = {};
    for (const Mn of keyMs(100, mode)) {
      if (Mn < 3) continue;
      const M = BigInt(Mn);
      for (let en = 2; en < Mn; en++) {
        if (brute.gcdBinary(en, Mn) !== 1) continue;
        const e = BigInt(en);
        keys++;
        const r = MC.run(M, e);
        const c = MC.checkInvariants(M, e, r);
        if (!c.ok) assert.fail(`M=${Mn} e=${en}: ${JSON.stringify(c.failures, (k, v) => typeof v === 'bigint' ? v.toString() : v)}`);
        assert.equal(r.g, 1n);
        assert.equal(r.d, B.modInv(e, M), `d vs modInv M=${Mn} e=${en}`);
        assert.equal(r.d, BigInt(brute.dEuler(en, Mn)), `d vs oracle M=${Mn} e=${en}`);
        assert.equal(r.d * e % M, 1n);
        assert.equal(MC.stepCount(M, e), r.K);
        hist[r.K] = (hist[r.K] || 0) + 1;
        const Bk = Number(r.steps[r.K - 1].B);
        if (Bk * maxM > maxB * Mn) { maxB = Bk; maxM = Mn; }
        // oracle trace agrees on K and B
        if (en % 17 === 0) {
          const tr = brute.machineTrace(Mn, en);
          assert.equal(tr.K, r.K);
          assert.equal(BigInt(tr.steps[tr.K - 1].B), r.steps[r.K - 1].B);
        }
      }
    }
    assert.equal(keys, ex.keys);
    assert.deepEqual(hist, ex.hist);
    assert.equal(maxB * ex.ratio[1], ex.ratio[0] * maxM);
    assert.equal(maxB * ex.ratio[1], ex.ratio[0] * maxM);
    // histogram must also equal the independent oracle's
    const oh = {};
    for (const Mn of keyMs(100, mode)) for (let en = 2; en < Mn; en++) {
      if (brute.gcdBinary(en, Mn) !== 1) continue;
      const K = brute.machineTrace(Mn, en).K; oh[K] = (oh[K] || 0) + 1;
    }
    assert.deepEqual(hist, oh);
  });
}

test('T3 atlas(100, phi) and atlas(100, lambda): runs, histogram, max B/M', () => {
  for (const mode of ['phi', 'lambda']) {
    const a = MC.atlas(100, mode), ex = EXPECT[mode];
    assert.equal(a.runs, ex.keys);
    assert.deepEqual(a.hist, ex.hist);
    assert.equal(a.maxB * ex.ratio[1], ex.ratio[0] * a.maxM);
    assert.deepEqual(a.maxBoverM, RBL.bigmath.ratio(ex.ratio[0], ex.ratio[1]));
  }
});

test('T3 atlas(300) runs for every key and rejects P > 300', () => {
  const a = MC.atlas(300, 'phi');
  assert.ok(a.runs > 156219 && 2n * a.maxBoverM.num < a.maxBoverM.den);
  assert.throws(() => MC.atlas(301, 'phi'));
});

test('T3 distribution(40): 15 values, mean 2.6667, range 1-5, equals brute force', () => {
  const d = MC.distribution(40);
  assert.equal(d.n, 15);
  assert.equal(d.meanText, '2.6667');
  assert.equal(d.min, 1); assert.equal(d.max, 5);
  const oh = {}; let odd = 0;
  for (let e = 2; e < 40; e++) {
    if (brute.gcdBinary(e, 40) !== 1) continue;
    const K = brute.machineTrace(40, e).K; oh[K] = (oh[K] || 0) + 1; if (K % 2) odd++;
  }
  assert.deepEqual(d.hist, oh);
  assert.equal(d.odd, odd);
  assert.equal(d.sum, 40);
});

test('T3 distribution(8448): 2,559 values, mean 7.0840, max 14', () => {
  const d = MC.distribution(8448);
  assert.equal(d.n, 2559);
  assert.equal(d.meanText, '7.0840');
  assert.equal(d.max, 14);
  let n = 0; for (let e = 2; e < 8448; e++) if (brute.gcdBinary(e, 8448) === 1) n++;
  assert.equal(n, 2559);
});

test('T3 distribution(10^6): 399,999 values, mean 11.1104, max 23', () => {
  const d = MC.distribution(1000000);
  assert.equal(d.n, 399999);
  assert.equal(d.meanText, '11.1104');
  assert.equal(d.max, 23);
});

test('T3 distribution ceiling, generator and abort', () => {
  assert.deepEqual(MC.distribution(100000001), { ok: false, code: 'over-ceiling' });
  const it = MC.distributionSteps(100000001);
  assert.deepEqual(it.next(), { done: true, value: { ok: false, code: 'over-ceiling' } });
  let x, ticks = 0; const g = MC.distributionSteps(100000);
  while (!(x = g.next()).done) ticks++;
  assert.ok(ticks > 0);
  assert.deepEqual(x.value, MC.distribution(100000));
  const ac = new AbortController(); ac.abort();
  assert.equal(MC.distribution(1000, { signal: ac.signal }).ok, false);
});

test('T3 stepCount Number path equals BigInt path, and non-coprime e reports g > 1', () => {
  for (let M = 3; M < 300; M++) for (let e = 2; e < M; e++) {
    const r = MC.run(BigInt(M), BigInt(e));
    assert.equal(MC.stepCount(BigInt(M), BigInt(e)), r.K);
    assert.equal(r.K, brute.machineTrace(M, e).K);
    assert.equal(r.g, BigInt(brute.gcdBinary(M, e)));
    if (r.g !== 1n) assert.equal(r.d, null);
  }
  const big = (1n << 60n) + 2n; // above 2^53: BigInt path
  const e = 3n * 7n * 11n * 13n * 1000003n;
  assert.equal(MC.stepCount(big, e), MC.run(big, e).K);
});

test('T3 20 random 2048-bit cases: invariants hold and d = modInv', () => {
  for (let i = 0; i < 20; i++) {
    let M, e;
    for (;;) {
      M = B.randomBits(2048) | (1n << 2047n); M &= ~1n; // even, 2048 bits
      e = B.randomBetween(3n, M - 1n) | 1n;
      if (e < M && B.gcd(e, M) === 1n) break;
    }
    const r = MC.run(M, e);
    const c = MC.checkInvariants(M, e, r);
    assert.deepEqual(c.failures, []);
    assert.equal(r.g, 1n);
    assert.equal(r.d, B.modInv(e, M));
    assert.equal(e * r.d % M, 1n);
    assert.equal(MC.stepCount(M, e), r.K);
  }
});

test('T3 checkInvariants detects tampering', () => {
  const M = 40n, e = 7n, r = MC.run(M, e);
  r.steps[1].t += 1n;
  const c = MC.checkInvariants(M, e, r);
  assert.equal(c.ok, false);
  assert.ok(c.failures.some((f) => f.invariant === 'I1'));
});
