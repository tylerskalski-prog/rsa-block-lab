'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const RBL = require('./load');
const brute = require('./oracles/brute');
const { primes: P, bigmath: B } = RBL;

/** Independent sieve of Eratosthenes (Uint8Array, Number). */
function sieve(limit) {
  const isP = new Uint8Array(limit).fill(1);
  isP[0] = 0; if (limit > 1) isP[1] = 0;
  for (let i = 2; i * i < limit; i++) if (isP[i]) for (let j = i * i; j < limit; j += i) isP[j] = 0;
  return isP;
}
/** Independent gcd: Stein's binary method on BigInt (bigmath uses Euclid). */
function gcdStein(a, b) {
  if (a < 0n) a = -a; if (b < 0n) b = -b;
  if (a === 0n) return b; if (b === 0n) return a;
  let shift = 0n;
  while (((a | b) & 1n) === 0n) { a >>= 1n; b >>= 1n; shift++; }
  while ((a & 1n) === 0n) a >>= 1n;
  while (b !== 0n) {
    while ((b & 1n) === 0n) b >>= 1n;
    if (a > b) [a, b] = [b, a];
    b -= a;
  }
  return a << shift;
}
function bits(n) { return n.toString(2).length; }

test('T2 constants: SMALL_PRIMES, DET_BASES, PSI13', () => {
  assert.deepEqual(P.SMALL_PRIMES, brute.primesBelow(2000));
  assert.equal(P.SMALL_PRIMES.length, 303);
  assert.deepEqual(P.DET_BASES, [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n]);
  assert.equal(P.PSI13, 3317044064679887385961981n);
});

test('T2 (a) isPrime agrees with a sieve for every n < 10^6 (exhaustive)', () => {
  const LIM = 1000000, s = sieve(LIM);
  let count = 0;
  for (let n = 0; n < LIM; n++) {
    const r = P.isPrime(BigInt(n));
    if (r.prime !== (s[n] === 1)) assert.fail(`n=${n}: isPrime ${r.prime}, sieve ${s[n] === 1}`);
    if (!r.proven || r.method !== 'trial') assert.fail(`n=${n}: expected proven trial verdict`);
    if (r.prime) count++;
  }
  assert.equal(count, 78498);
});

test('T2 trialDivision decides every n < 2000^2 and reports the small primes as prime', () => {
  const LIM = 2000 * 2000, s = sieve(LIM);
  for (let n = 0; n < LIM; n++) {
    const r = P.trialDivision(BigInt(n));
    if (r !== (s[n] ? 'prime' : 'composite')) assert.fail(`n=${n}: ${r}`);
  }
  for (const p of P.SMALL_PRIMES) assert.equal(P.trialDivision(BigInt(p)), 'prime');
  assert.equal(P.trialDivision(4000037n * 4000037n), 'unknown'); // no factor below 2000, beyond 2000^2
  assert.equal(P.trialDivision(4000037n), 'unknown');
  assert.equal(P.trialDivision(1999n * 4000037n), 'composite');
});

test('T2 (b) strong test called directly with base 2: Carmichaels fail, spsp(2) pass', () => {
  for (const n of [561n, 1105n, 1729n, 2465n, 2821n, 6601n, 8911n, 41041n, 825265n]) {
    assert.equal(brute.strongProbablePrime(n, 2n), false, `oracle ${n}`);
    assert.equal(P.strongProbablePrime(n, 2n), false, `Carmichael ${n} must fail base 2`);
    assert.equal(P.isPrime(n).prime, false);
  }
  for (const n of [2047n, 3277n, 4033n, 4681n, 8321n]) {
    assert.equal(brute.strongProbablePrime(n, 2n), true, `oracle ${n}`);
    assert.equal(P.strongProbablePrime(n, 2n), true, `spsp(2) ${n} must pass base 2`);
    assert.equal(P.isPrime(n).prime, false);
  }
  // Every base 2..n-2 agrees with the oracle on the Carmichael 561 and spsp 2047
  for (const n of [561n, 2047n]) for (let a = 2n; a <= n - 2n; a++) {
    assert.equal(P.strongProbablePrime(n, a), brute.strongProbablePrime(n, a), `n=${n} a=${a}`);
  }
  assert.throws(() => P.strongProbablePrime(9n, 1n), RangeError);
  assert.throws(() => P.strongProbablePrime(9n, 8n), RangeError);
  assert.throws(() => P.strongProbablePrime(10n, 2n), RangeError);
  assert.throws(() => P.strongProbablePrime(9, 2n), TypeError);
});

/** Which DET_BASES pass, computed by the oracle. */
function passing(n) { return P.DET_BASES.filter((a) => brute.strongProbablePrime(n, a)); }

test('T2 (c) full isPrime rejects psi5, psi7 and the real psi12 (factors all above 2000)', () => {
  const cases = [
    { n: 2152302898747n, f: [6763n, 10627n, 29947n], firstFail: 13n },
    { n: 341550071728321n, f: [10670053n, 32010157n], firstFail: 23n },
    { n: 318665857834031151167461n, f: [399165290221n, 798330580441n], firstFail: 41n },
  ];
  for (const { n, f, firstFail } of cases) {
    assert.equal(f.reduce((a, b) => a * b, 1n), n, `factors of ${n}`);
    for (const x of f) assert.ok(x > 2000n);
    assert.equal(P.trialDivision(n), 'unknown');
    // oracle: passes every base before firstFail, fails firstFail
    for (const a of P.DET_BASES) {
      if (a < firstFail) assert.equal(brute.strongProbablePrime(n, a), true, `${n} oracle base ${a}`);
    }
    assert.equal(brute.strongProbablePrime(n, firstFail), false);
    for (const a of P.DET_BASES) assert.equal(P.strongProbablePrime(n, a), brute.strongProbablePrime(n, a), `${n} base ${a}`);
    const r = P.isPrime(n);
    assert.deepEqual(r, { prime: false, proven: true, method: 'deterministic', rounds: P.DET_BASES.indexOf(firstFail) + 1 });
  }
  assert.equal(passing(318665857834031151167461n).length, 12);
});

test('T2 (d) psi13 passes all 13 fixed bases, yet isPrime rejects it via the random path', () => {
  const psi13 = 3317044064679887385961981n;
  assert.equal(1287836182261n * 2575672364521n, psi13);
  assert.equal(passing(psi13).length, 13);
  for (const a of P.DET_BASES) assert.equal(P.strongProbablePrime(psi13, a), true, `base ${a}`);
  for (let i = 0; i < 20; i++) {
    const r = P.isPrime(psi13);
    assert.equal(r.prime, false);
    assert.equal(r.proven, false);
    assert.equal(r.method, 'probabilistic');
    assert.ok(r.rounds >= 1 && r.rounds <= 40);
  }
  // Just below PSI13 the deterministic path is used
  let below = psi13 - 2n;
  while (P.trialDivision(below) !== 'unknown') below -= 2n;
  assert.equal(P.isPrime(below).method, 'deterministic');
  assert.equal(P.isPrime(below).proven, true);
});

test('T2 (e) Mersenne primes 2^127-1, 2^521-1; 2^128+1 composite', () => {
  for (const n of [(1n << 127n) - 1n, (1n << 521n) - 1n]) {
    for (const a of P.DET_BASES) assert.equal(brute.strongProbablePrime(n, a), true);
    const r = P.isPrime(n);
    assert.deepEqual(r, { prime: true, proven: false, method: 'probabilistic', rounds: 40 });
    assert.equal(P.isPrime(n, { rounds: 5 }).rounds, 5);
  }
  const f = (1n << 128n) + 1n; // = 59649589127497217 x 5704689200685129054721
  assert.equal(59649589127497217n * 5704689200685129054721n, f);
  assert.equal(P.isPrime(f).prime, false);
  // a proven prime below PSI13 (2^61 - 1)
  assert.deepEqual(P.isPrime((1n << 61n) - 1n), { prime: true, proven: true, method: 'deterministic', rounds: 13 });
});

/** Independent checks on one generated key. */
function checkKey(r, nlen, e, mode) {
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const { p, q, stats } = r, b = nlen / 2;
  assert.equal(bits(p), b); assert.equal(bits(q), b);
  assert.equal(p >> BigInt(b - 2), 3n, 'top two bits of p'); assert.equal(q >> BigInt(b - 2), 3n, 'top two bits of q');
  assert.equal(p & 1n, 1n); assert.equal(q & 1n, 1n);
  assert.equal(bits(p * q), nlen, 'exact bit length of N');
  assert.notEqual(p, q);
  assert.equal(gcdStein(e, p - 1n), 1n); assert.equal(gcdStein(e, q - 1n), 1n);
  if (b > 100) assert.ok((p > q ? p - q : q - p) > (1n << BigInt(b - 100)), '|p - q| bound');
  const phi = (p - 1n) * (q - 1n), lambda = phi / gcdStein(p - 1n, q - 1n);
  const M = mode === 'phi' ? phi : lambda;
  assert.ok(e < M, `e < M (${mode})`);
  assert.equal(gcdStein(e, M), 1n);
  // primality by independent code
  if (b <= 32) {
    assert.ok(brute.isPrimeTrial(Number(p)) && brute.isPrimeTrial(Number(q)));
  } else {
    for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n]) {
      assert.ok(brute.strongProbablePrime(p, a) && brute.strongProbablePrime(q, a));
    }
  }
  for (const k of ['candidates', 'trialRejects', 'mrRounds', 'ms']) assert.equal(typeof stats[k], 'number');
  assert.ok(stats.candidates >= 2 && stats.trialRejects < stats.candidates);
}

const observed = {};
function record(nlen, s) {
  const o = observed[nlen] || (observed[nlen] = { keys: 0, candidates: 0, trialRejects: 0, mrRounds: 0, ms: 0, maxMs: 0 });
  o.keys++; o.candidates += s.candidates; o.trialRejects += s.trialRejects; o.mrRounds += s.mrRounds; o.ms += s.ms;
  o.maxMs = Math.max(o.maxMs, s.ms);
}

test('T2 (f) 50 generated keys per size at 16, 64, 256, 512 bits in both modes', () => {
  const r16 = new Uint32Array(1);
  for (const nlen of [16, 64, 256, 512]) {
    for (const mode of ['phi', 'lambda']) {
      for (let i = 0; i < 50; i++) {
        let e;
        if (nlen === 16) { require('crypto').webcrypto.getRandomValues(r16); e = BigInt(3 + 2 * (r16[0] % 200)); } // odd 3..401
        else e = i % 5 === 0 ? 3n : 65537n;
        const r = P.generateKeySync(nlen, e, mode);
        if (!r.ok && nlen === 16) { assert.equal(r.errors[0].code, 'keygen-cap'); continue; } // a big e with no fitting prime is allowed to fail
        checkKey(r, nlen, e, mode);
        record(nlen, r.stats);
      }
    }
    assert.ok(observed[nlen].keys >= (nlen === 16 ? 80 : 100), `keys at ${nlen}: ${observed[nlen].keys}`);
  }
});

test('T2 (f) a few keys at 1024 and 2048 bits', () => {
  for (const [nlen, n] of [[1024, 4], [2048, 3]]) {
    for (let i = 0; i < n; i++) {
      const mode = i % 2 ? 'lambda' : 'phi';
      const r = P.generateKeySync(nlen, 65537n, mode);
      checkKey(r, nlen, 65537n, mode);
      record(nlen, r.stats);
    }
  }
  const lines = Object.entries(observed).map(([n, o]) =>
    `${n}-bit: ${o.keys} keys, mean candidates ${(o.candidates / o.keys).toFixed(1)}, trialRejects ${(o.trialRejects / o.keys).toFixed(1)}, ` +
    `mrRounds ${(o.mrRounds / o.keys).toFixed(1)}, ms ${(o.ms / o.keys).toFixed(1)} (max ${o.maxMs.toFixed(1)})`);
  console.log('keygen stats\n' + lines.join('\n'));
});

test('T2 lambda mode with e = 65537 at nlen 24 never returns e >= lambda', () => {
  let ok = 0, fail = 0;
  for (let i = 0; i < 1000; i++) {
    const r = P.generateKeySync(24, 65537n, 'lambda');
    if (!r.ok) { assert.equal(r.errors[0].code, 'keygen-cap'); fail++; continue; }
    checkKey(r, 24, 65537n, 'lambda');
    ok++;
  }
  assert.ok(ok > 900, `ok ${ok}, failed ${fail}`);
});

test('T2 keygen errors are data with Appendix C wording', () => {
  const eMsg = { field: 'e', code: 'keygen-e', message: 'Key generation needs an odd e of at least 3.', fix: 'Use e = 65537' };
  for (const e of [65536n, 2n, 1n, 0n, 4n]) assert.deepEqual(P.generateKeySync(64, e, 'phi'), { ok: false, errors: [eMsg] });
  for (const nlen of [17, 63, 2047, 15, 14, 0, 4098, 8192, -16]) {
    const r = P.generateKeySync(nlen, 65537n, 'phi');
    assert.equal(r.ok, false); assert.equal(r.errors.length, 1);
    assert.equal(r.errors[0].field, 'nlen'); assert.equal(r.errors[0].code, 'keygen-nlen');
    assert.match(r.errors[0].message, /even number of bits from 16 to 4,096/);
  }
  // q cap: at 16 bits phi(N) < 65537 always, so every q is redrawn until the 10*nlen cap
  const rq = P.generateKeySync(16, 65537n, 'phi');
  assert.equal(rq.ok, false);
  assert.deepEqual(rq.errors[0], { field: 'keygen', code: 'keygen-cap', message: 'Key generation failed after 160 candidates for q.', fix: 'Try again' });
  // p cap: e = 3*5*7*29*113 shares a factor with p - 1 for every 8-bit prime with the top two bits set
  for (const p of brute.primesBelow(256).filter((x) => x >= 192)) assert.notEqual(brute.gcdBinary(344085, p - 1), 1);
  const rp = P.generateKeySync(16, 344085n, 'phi');
  assert.deepEqual(rp.errors[0], { field: 'keygen', code: 'keygen-cap', message: 'Key generation failed after 80 candidates for p.', fix: 'Try again' });
  assert.equal(rp.stats.candidates, 80);
  // programmer errors throw
  assert.throws(() => P.generateKeySync(64n, 65537n, 'phi'), TypeError);
  assert.throws(() => P.generateKeySync(64, 65537, 'phi'), TypeError);
  assert.throws(() => P.generateKeySync(64, 65537n, 'euler'), TypeError);
});

test('T2 generateKeySteps yields progress and returns the sync result shape; onProgress and cancel', () => {
  const it = P.generateKeySteps(512, 65537n, 'phi');
  let yields = 0, last, r;
  for (;;) {
    r = it.next();
    if (r.done) break;
    yields++; last = r.value;
    assert.ok(last.phase === 'p' || last.phase === 'q');
  }
  assert.ok(yields > 0);
  checkKey(r.value, 512, 65537n, 'phi');
  assert.ok(r.value.stats.candidates >= last.candidates);
  let calls = 0;
  const s = P.generateKeySync(256, 65537n, 'lambda', { onProgress: (st) => { calls++; assert.equal(typeof st.candidates, 'number'); } });
  assert.equal(s.ok, true); assert.ok(calls > 0);
  // cancel after 41 candidates
  const signal = { aborted: false };
  const c = P.generateKeySync(2048, 65537n, 'phi', { signal, onProgress: (st) => { if (st.candidates >= 41) signal.aborted = true; } });
  assert.equal(c.ok, false);
  assert.deepEqual(c.errors[0], { field: 'keygen', code: 'keygen-cancelled', message: 'Key generation cancelled after 41 candidates.', fix: null });
});

test('T2 isPrime edge cases and argument checks', () => {
  for (const [n, v] of [[0n, false], [1n, false], [2n, true], [3n, true], [4n, false], [1999n, true], [2001n, false], [3999971n, true], [3999999n, false]]) {
    assert.equal(P.isPrime(n).prime, v, String(n));
  }
  assert.throws(() => P.isPrime(7), TypeError);
  assert.throws(() => P.trialDivision(7), TypeError);
  assert.equal(P.smallFactor(221n), 13n);
  assert.equal(P.smallFactor(13n), null);
});
