'use strict';
/* T5 rsa: encrypt, decrypt, CRT, fixed points, square-and-multiply, lap count, warning flags, deriveKey errors.
 * Expected values come from tests/oracles/brute.js or direct definitions, never from js/core/rsa.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const RBL = require('./load');
const brute = require('./oracles/brute.js');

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

const R = RBL.rsa;
const primes = brute.primesBelow(2000);
const keysWhere = (pred) => {
  const out = [];
  for (const p of primes) for (const q of primes) if (p !== q && pred(p, q)) out.push([p, q]);
  return out;
};
const smallSpp = (n) => { // independent primality for test constructions (bases 2..41 strong test)
  for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n]) {
    if (n === a) return true; if (n % a === 0n) return false;
    if (!brute.strongProbablePrime(n, a)) return false;
  }
  return n > 1n;
};

test('T5 every m round-trips both ways for every key with N <= 300, both modes, every coprime e; CRT = c^d mod N', () => {
  let trips = 0;
  for (const [p, q] of keysWhere((p, q) => p * q <= 300)) {
    const km = brute.keyModel(p, q);
    for (const mode of ['phi', 'lambda']) {
      const M = km[mode];
      for (let e = 2; e < M; e++) {
        if (brute.gcdBinary(e, M) !== 1) continue;
        const r = R.deriveKey(BigInt(p), BigInt(q), BigInt(e), mode);
        assert.ok(r.ok, `p=${p} q=${q} e=${e} ${mode}`);
        const key = r.key, N = BigInt(km.N);
        assert.equal(key.d, BigInt(brute.dEuler(e, M)));
        for (let m = 0n; m < N; m++) {
          const c = R.encrypt(m, key);
          assert.equal(c, brute.modPowBig(m, e, N));
          assert.equal(R.decrypt(c, key), m);
          assert.equal(R.encrypt(R.decrypt(m, key), key), m);
          const cr = R.crt(c, key);
          assert.equal(cr.m, brute.modPowBig(c, key.d, N));
          assert.ok(cr.h >= 0n && cr.h < key.p);
          if (mode === 'phi' && p < q && m % 7n === 0n) assert.equal(cr.m, BigInt(brute.crtScan(Number(cr.m1), Number(cr.m2), p, q)));
          trips++;
        }
      }
    }
  }
  assert.ok(trips > 498337, `trips ${trips}`); // the oracle's phi-mode p<q count; both modes and both orders here
});

test('T5 fixed-point formula equals a brute count for every key with N < 2000 and every coprime e', () => {
  let pairs = 0;
  for (const [p, q] of keysWhere((p, q) => p < q && p * q < 2000)) {
    const { phi } = brute.keyModel(p, q);
    for (let e = 2; e < phi; e++) {
      if (brute.gcdBinary(e, phi) !== 1) continue;
      assert.equal(R.fixedPointCount(BigInt(e), BigInt(p), BigInt(q)), BigInt(brute.fixedPointsCount(e, p, q)), `p=${p} q=${q} e=${e}`);
      pairs++;
    }
  }
  assert.ok(pairs >= 37471, `pairs ${pairs}`); // 37,471 for p < q < 100 (oracle README); this covers every prime pair
  const k = R.deriveKey(7n, 13n, 5n, 'phi').key;
  assert.equal(k.fixedPoints, BigInt(brute.fixedPointsCount(5, 7, 13)));
});

test('T5 square-and-multiply rows end at modPow for every b, x < 64, n < 256; counts are exact', () => {
  const B = RBL.bigmath;
  for (let n = 1n; n < 256n; n++) for (let b = 0n; b < 64n; b++) for (let x = 0n; x < 64n; x++) {
    const s = R.powSteps(b, x, n), want = brute.modPowBig(b, x, n);
    assert.equal(s.result, want);
    if (x === 0n) { assert.equal(s.rows.length, 0); assert.equal(s.squarings + s.multiplies, 0); continue; }
    assert.equal(s.rows[s.rows.length - 1].after, want);
    assert.equal(s.rows.length, B.bitLength(x));
    assert.equal(s.squarings, B.bitLength(x) - 1);
    assert.equal(s.multiplies, B.popcount(x) - 1);
    assert.equal(s.squarings + s.multiplies, (x.toString(2).length - 1) + ([...x.toString(2)].filter((c) => c === '1').length - 1));
  }
  const s = R.powSteps(5n, 65537n, 3233n);
  assert.equal(s.squarings + s.multiplies, 17);
});

test('T5 lap count = floor(m^e / N) exactly whenever m^e has at most 15 digits', () => {
  let checks = 0;
  for (const [p, q] of keysWhere((p, q) => p < q && p * q <= 300)) {
    const N = p * q;
    for (let m = 0; m < N; m++) {
      let pow = 1;
      for (let e = 1; e < 200; e++) {
        pow *= m; if (pow >= 1e15) break; // pow stays an exact Number below 2^53
        const lc = R.lapCount(BigInt(m), BigInt(e), BigInt(N));
        assert.equal(lc.exact, true);
        assert.equal(lc.power, BigInt(pow));
        assert.equal(lc.laps, BigInt((pow - (pow % N)) / N), `m=${m} e=${e} N=${N}`);
        assert.equal(lc.landing, BigInt(pow % N));
        checks++;
        if (m <= 1) break;
      }
    }
  }
  assert.ok(checks > 10000);
});

test('T5 lap count above 2,000 digits: digit count from the bracket, exact power-of-ten case', () => {
  const N = 3233n;
  // exact path up to 2,000 digits
  const at = R.lapCount(10n, 1999n, N); assert.equal(at.exact, true); assert.equal(at.power, 10n ** 1999n);
  assert.equal(R.lapCount(10n, 2000n, N).power, undefined);
  // m = 10^j: exactly e·j + 1 digits
  for (const [j, e] of [[1, 2000n], [3, 65537n], [7, 123457n]]) {
    const r = R.lapCount(10n ** BigInt(j), e, N);
    assert.deepEqual([r.exact, r.digits], [true, e * BigInt(j) + 1n]);
  }
  // compare with the true digit count of m^e (computed directly) for many m, e
  let exact = 0;
  for (const m of [2n, 3n, 7n, 11n, 99n, 999n, 1001n, 3232n, 123456789n]) for (const e of [3001n, 4099n, 9973n, 17n * 1009n]) {
    const want = BigInt((m ** e).toString(10).length);
    const r = R.lapCount(m, e, N);
    assert.equal(r.landing, brute.modPowBig(m, e, N));
    if (r.exact) { assert.equal(r.digits, want, `m=${m} e=${e}`); exact++; }
    else assert.ok(r.digitsLo <= want && want <= r.digitsHi && r.digitsHi - r.digitsLo === 1n, `m=${m} e=${e}`);
  }
  assert.ok(exact > 30);
  // huge exponent: still a proven digit count, matching log arithmetic
  const eBig = 2n ** 100n + 277n, big = R.lapCount(65537n, eBig, N);
  const approx = Number(eBig) * Math.log10(65537);
  const got = Number(big.exact ? big.digits : big.digitsLo);
  assert.ok(Math.abs(got - approx) / approx < 1e-12, `digits ${got} vs ${approx}`);
  assert.equal(big.landing, brute.modPowBig(65537n, eBig, N));
});

test('T5 flag e^2 ≡ 1 (mod λ) fires exactly where a brute check says so, over all keys p < q < 100', () => {
  const p100 = brute.primesBelow(100);
  let fired = 0, want = 0, keys = 0;
  for (const p of p100) for (const q of p100) {
    if (p >= q) continue;
    const { phi, lambda } = brute.keyModel(p, q);
    for (const mode of ['phi', 'lambda']) {
      const M = mode === 'phi' ? phi : lambda;
      for (let e = 2; e < M; e++) {
        if (brute.gcdBinary(e, M) !== 1) continue;
        const r = R.deriveKey(BigInt(p), BigInt(q), BigInt(e), mode);
        const brutal = (e * e) % lambda === 1;
        assert.equal(r.key.flags.ownExponentLambda, brutal, `p=${p} q=${q} e=${e}`);
        assert.equal(r.key.flags.closePrimes, false);
        assert.equal(r.key.flags.eIsThree, e === 3);
        if (r.key.flags.ownExponentLambda) fired++;
        if (brutal) want++;
        keys++;
      }
    }
  }
  assert.equal(keys, 156219 + 54119);
  assert.equal(fired, want);
  assert.ok(want > 0);
  const k = R.deriveKey(7n, 13n, 5n, 'phi').key;
  assert.equal(k.flags.ownExponentLambda, true); assert.equal(k.d, 29n);
});

test('T5 close primes (b > 100, |p − q| <= 2^(b−100)) trigger the warning; far or small pairs do not', () => {
  let p = (1n << 127n) + (1n << 126n) + 1n; // 128-bit, top two bits set
  while (!smallSpp(p)) p += 2n;
  let q = p + 2n; while (!smallSpp(q)) q += 2n;
  assert.ok(q - p <= 1n << 28n);
  const close = R.deriveKey(p, q, 65537n, 'lambda');
  assert.ok(close.ok); assert.equal(close.key.flags.closePrimes, true);
  let far = p + (1n << 40n); while (!smallSpp(far)) far += 2n;
  assert.equal(R.deriveKey(p, far, 65537n, 'lambda').key.flags.closePrimes, false);
  // b = 100: the bound is not defined, so no warning even for twin-like primes
  let s = (1n << 99n) + 1n; while (!smallSpp(s)) s += 2n;
  let t = s + 2n; while (!smallSpp(t)) t += 2n;
  assert.equal(R.deriveKey(s, t, 65537n, 'phi').key.flags.closePrimes, false);
  // machine d asserted against modInv on the big key too
  assert.equal(close.key.d, RBL.bigmath.modInv(65537n, close.key.lambda));
});

test('T5 e = 3 sets eIsThree; key fields follow 5.4', () => {
  const k = R.deriveKey(5n, 11n, 3n, 'phi').key;
  assert.equal(k.flags.eIsThree, true);
  assert.deepEqual([k.N, k.phi, k.g, k.lambda, k.M, k.d, k.dPhi, k.dLambda], [55n, 40n, 2n, 20n, 40n, 27n, 27n, 7n]);
  assert.deepEqual([k.dP, k.dQ, k.qInv, k.bitsN, k.digitsN], [3n, 7n, 1n, 6, 2]);
  assert.equal(k.machine.d, k.d);
  const kl = R.deriveKey('5', '11', '3', 'lambda').key;
  assert.equal(kl.d, 7n); assert.equal(kl.dP, k.dP); assert.equal(kl.dQ, k.dQ);
  // dP zero becomes p − 1 (p = 2)
  const k2 = R.deriveKey(2n, 11n, 3n, 'phi').key;
  assert.equal(k2.dP, 1n);
  assert.equal(R.deriveKey(5n, 11n, 7n, 'phi').key.flags.eIsThree, false);
});

test('T5 wrapMessage wraps m >= N with the Appendix C note', () => {
  assert.deepEqual(R.wrapMessage(5n, 55n), { m: 5n, wrapped: false });
  const w = R.wrapMessage(60n, 55n);
  assert.equal(w.m, 5n); assert.equal(w.wrapped, true); assert.equal(w.note, 'm ≥ N, so it wraps: 60 mod 55 = 5.');
  const bad = R.wrapMessage('x1', 55n);
  assert.equal(bad.ok, false); assert.equal(bad.errors[0].message, 'm must be a whole number ≥ 0.');
});

test('T5 nearestCoprime picks the closest usable e, ties to the smaller', () => {
  assert.equal(R.nearestCoprime(4n, 40n), 3n);
  assert.equal(R.nearestCoprime(2n, 2n), null);
  for (let M = 3n; M < 200n; M++) for (let e = 2n; e < M; e++) {
    const c = R.nearestCoprime(e, M);
    assert.equal(brute.gcdBinary(Number(c), Number(M)), 1);
    const dist = c > e ? c - e : e - c;
    for (let x = 2n; x < M; x++) {
      const dx = x > e ? x - e : e - x;
      if (dx < dist) assert.notEqual(brute.gcdBinary(Number(x), Number(M)), 1);
    }
  }
});

test('T5 deriveKey reports each Appendix C row, in the 5.4 order', () => {
  const one = (r) => { assert.equal(r.ok, false); assert.equal(r.errors.length, 1); return r.errors[0]; };
  let e;
  e = one(R.deriveKey('', '11', '3', 'phi'));
  assert.deepEqual([e.field, e.code, e.message], ['p', 'not-integer', 'p must be a whole number, digits only.']);
  e = one(R.deriveKey('5', '1x', '3', 'phi'));
  assert.deepEqual([e.field, e.code, e.message], ['q', 'not-integer', 'q must be a whole number, digits only.']);
  e = one(R.deriveKey('-5', '11', '3', 'phi'));
  assert.equal(e.code, 'not-integer');
  e = one(R.deriveKey(1n, 11n, 3n, 'phi'));
  assert.deepEqual([e.field, e.code, e.message], ['p', 'too-small', 'p must be at least 2.']);
  e = one(R.deriveKey(221n, 0n, 3n, 'phi')); // q < 2 is checked before primality of p
  assert.deepEqual([e.field, e.code], ['q', 'too-small']);
  e = one(R.deriveKey(221n, 11n, 3n, 'phi'));
  assert.deepEqual([e.field, e.code, e.message, e.fix], ['p', 'not-prime', 'p = 221 is not prime (13 × 17).', 'Nearest primes: 211, 223']);
  e = one(R.deriveKey(5n, 1000000n, 3n, 'phi'));
  assert.deepEqual([e.field, e.message, e.fix], ['q', 'q = 1000000 is not prime (2 × 500000).', 'Nearest primes: 999983, 1000003']);
  const bigComposite = (2n ** 127n - 1n) * (2n ** 89n - 1n);
  e = one(R.deriveKey(bigComposite, 11n, 3n, 'phi'));
  assert.equal(e.code, 'not-prime'); assert.equal(e.fix, null);
  e = one(R.deriveKey(13n, 13n, 3n, 'phi'));
  assert.deepEqual([e.field, e.code, e.message, e.fix], ['q', 'same-prime', 'p and q must be two different primes.', 'Next prime after q: 17']);
  e = one(R.deriveKey(2n, 3n, 3n, 'phi'));
  assert.deepEqual([e.code, e.message, e.fix], ['no-usable-e', 'φ(N) = 2 leaves no usable e. Pick larger primes.', 'Load the smallest preset']);
  e = one(R.deriveKey(3n, 2n, 5n, 'lambda'));
  assert.deepEqual([e.code, e.message], ['no-usable-e', 'λ(N) = 2 leaves no usable e. Pick larger primes.']);
  for (const bad of ['', 'x', '1', '40', 1n, 40n, 41n]) {
    e = one(R.deriveKey(5n, 11n, bad, 'phi'));
    assert.deepEqual([e.field, e.code, e.message], ['e', 'e-range', 'e must be a whole number from 2 to M − 1 = 39.']);
  }
  e = one(R.deriveKey(5n, 11n, 21n, 'lambda')); // valid in phi mode (gcd(21, 40) = 1) but e >= λ = 20
  assert.equal(e.message, 'e must be a whole number from 2 to M − 1 = 19.');
  e = one(R.deriveKey(5n, 11n, 4n, 'phi'));
  assert.deepEqual([e.field, e.code, e.message, e.fix, e.suggest],
    ['e', 'e-not-coprime', 'gcd(4, 40) = 4, not 1, so e has no inverse mod M.', 'Nearest usable e: 3', 3n]);
  assert.throws(() => R.deriveKey(5n, 11n, 3n, 'mod'), TypeError);
});

test('T5 reports which dependency modules were real', () => {
  const real = ['primes', 'machine'].filter((n) => RBL[n] && !RBL[n].__shim);
  console.log(`# T5 real modules: ${real.join(', ') || 'none'}`);
});
