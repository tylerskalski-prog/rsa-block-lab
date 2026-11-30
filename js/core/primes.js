/* RSA Block Lab - js/core/primes.js
 * Primality (plan 5.2) and key-prime generation (plan 5.3). BigInt only; randomness from RBL.bigmath.
 * Classic script: attaches to globalThis.RBL.primes; under Node also sets module.exports.
 */
(function (root) {
  'use strict';

  function bm() {
    const b = root.RBL && root.RBL.bigmath;
    if (!b) throw new Error('primes: RBL.bigmath is not loaded');
    return b;
  }
  function now() {
    return (root.performance && typeof root.performance.now === 'function') ? root.performance.now() : Date.now();
  }

  /** The 303 primes below 2000 (simple sieve at load time; Number is fine here). */
  const SMALL_PRIMES = (function () {
    const LIM = 2000, comp = new Uint8Array(LIM), out = [];
    for (let i = 2; i < LIM; i++) {
      if (comp[i]) continue;
      out.push(i);
      for (let j = i * i; j < LIM; j += i) comp[j] = 1;
    }
    return out;
  })();
  const SMALL_BIG = SMALL_PRIMES.map(BigInt);
  const TRIAL_LIMIT_SQ = 2000n * 2000n;

  const DET_BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
  /** psi_13 (Sorenson & Webster 2015): the 13 bases 2..41 decide every n below it. */
  const PSI13 = 3317044064679887385961981n;

  function checkBig(n, name) {
    if (typeof n !== 'bigint') throw new TypeError((name || 'n') + ' must be a BigInt');
  }

  /** Trial division by the 303 primes below 2000 (5.2 step 1).
   *  'prime' | 'composite' are exact; 'unknown' only when n >= 2000^2 and no small factor divides n. */
  function trialDivision(n) {
    checkBig(n);
    if (n < 2n) return 'composite';
    for (let i = 0; i < SMALL_BIG.length; i++) {
      const p = SMALL_BIG[i];
      if (p * p > n) return 'prime';
      if (n % p === 0n) return n === p ? 'prime' : 'composite';
    }
    return n < TRIAL_LIMIT_SQ ? 'prime' : 'unknown';
  }

  /** Smallest prime factor below 2000, or null (used for the "p = 221 is not prime (13 x 17)" message). */
  function smallFactor(n) {
    checkBig(n);
    for (const p of SMALL_BIG) { if (p >= n) return null; if (n % p === 0n) return p; }
    return null;
  }

  /** One strong (Miller-Rabin) test: odd n >= 5, 2 <= a <= n - 2. */
  function strongProbablePrime(n, a) {
    checkBig(n); checkBig(a, 'a');
    if (n < 5n || (n & 1n) === 0n) throw new RangeError('strongProbablePrime: n must be odd and >= 5');
    if (a < 2n || a > n - 2n) throw new RangeError('strongProbablePrime: base must be in [2, n - 2]');
    const B = bm();
    const nm1 = n - 1n;
    let d = nm1, s = 0;
    while ((d & 1n) === 0n) { d >>= 1n; s++; }
    let x = B.modPow(a, d, n);
    if (x === 1n || x === nm1) return true;
    for (let j = 1; j < s; j++) {
      x = x * x % n;
      if (x === nm1) return true;
      if (x === 1n) return false;
    }
    return false;
  }

  /** Random base by rejection sampling (FIPS 186-5 B.3.1 4.1-4.2): bitLength(n) bits, redraw if b <= 1 or b >= n - 1. */
  function randomBase(n) {
    const B = bm(), bits = B.bitLength(n);
    for (;;) { const b = B.randomBits(bits); if (b > 1n && b < n - 1n) return b; }
  }

  /** Generator core of isPrime: yields after every strong-test round, returns the verdict. */
  function* isPrimeIter(n, opts) {
    const rounds = (opts && opts.rounds !== undefined) ? opts.rounds : 40;
    const td = trialDivision(n);
    if (td !== 'unknown') return { prime: td === 'prime', proven: true, method: 'trial', rounds: 0 };
    // n >= 2000^2 and odd here, so every fixed base satisfies 2 <= a <= n - 2.
    let used = 0;
    if (n < PSI13) {
      for (const a of DET_BASES) {
        used++;
        const ok = strongProbablePrime(n, a);
        yield used;
        if (!ok) return { prime: false, proven: true, method: 'deterministic', rounds: used };
      }
      return { prime: true, proven: true, method: 'deterministic', rounds: used };
    }
    for (let i = 0; i < rounds; i++) {
      used++;
      const ok = strongProbablePrime(n, randomBase(n));
      yield used;
      if (!ok) return { prime: false, proven: false, method: 'probabilistic', rounds: used };
    }
    return { prime: true, proven: false, method: 'probabilistic', rounds: used };
  }

  /** isPrime(n, opts?) -> { prime, proven, method: 'trial'|'deterministic'|'probabilistic', rounds }. */
  function isPrime(n, opts) {
    checkBig(n);
    const it = isPrimeIter(n, opts);
    for (;;) { const r = it.next(); if (r.done) return r.value; }
  }

  // ---------- key generation (5.3) ----------

  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function err(field, code, message, fix) { return { ok: false, errors: [{ field, code, message, fix }] }; }

  function validate(nlen, e, mode) {
    if (typeof nlen !== 'number' || !Number.isInteger(nlen)) throw new TypeError('nlen must be an integer Number');
    checkBig(e, 'e');
    if (mode !== 'phi' && mode !== 'lambda') throw new TypeError("mode must be 'phi' or 'lambda'");
    if (nlen % 2 !== 0 || nlen < 16 || nlen > 4096) {
      return err('nlen', 'keygen-nlen', 'Key size must be an even number of bits from 16 to 4,096; got ' + fmt(nlen) + '.', 'Use 2048 bits');
    }
    if (e < 3n || (e & 1n) === 0n) {
      return err('e', 'keygen-e', 'Key generation needs an odd e of at least 3.', 'Use e = 65537');
    }
    return null;
  }

  /** Fresh b-bit candidate with the top two bits and bit 0 set (5.3 step 1). */
  function candidate(b) {
    const B = bm(), bb = BigInt(b);
    return B.randomBits(b) | (3n << (bb - 2n)) | 1n;
  }

  /** generateKeySteps(nlen, e, mode, opts?): generator; yields progress { phase, candidates, trialRejects, mrRounds, ms },
   *  returns the same result as generateKeySync. opts.signal (AbortSignal-like) cancels between rounds. */
  function* generateKeySteps(nlen, e, mode, opts) {
    const bad = validate(nlen, e, mode);
    if (bad) return bad;
    const B = bm(), o = opts || {}, t0 = now();
    const b = nlen / 2;
    const stats = { candidates: 0, trialRejects: 0, mrRounds: 0, ms: 0 };
    const snap = (phase) => ({ phase, candidates: stats.candidates, trialRejects: stats.trialRejects, mrRounds: stats.mrRounds, ms: now() - t0 });
    const cancelled = () => o.signal && o.signal.aborted;
    const cancelErr = () => Object.assign(
      err('keygen', 'keygen-cancelled', 'Key generation cancelled after ' + fmt(stats.candidates) + ' candidates.', null),
      { stats: Object.assign({}, stats, { ms: now() - t0 }) });
    const closeBound = b > 100 ? (1n << BigInt(b - 100)) : null;

    // Draws one prime of b bits with gcd(e, prime - 1) = 1, using at most `cap` candidates (counted in `count`).
    function* drawPrime(phase, counter, cap, accept) {
      while (counter.n < cap) {
        if (cancelled()) return null;
        counter.n++; stats.candidates++;
        const c = candidate(b);
        if (B.gcd(e, c - 1n) !== 1n) { yield snap(phase); continue; }
        if (accept && !accept(c, true)) { yield snap(phase); continue; } // cheap pre-checks (q = p, |p - q|)
        if (trialDivision(c) === 'composite') { stats.trialRejects++; yield snap(phase); continue; }
        const it = isPrimeIter(c);
        let r;
        for (;;) {
          r = it.next();
          if (r.done) break;
          stats.mrRounds++;
          yield snap(phase);
          if (cancelled()) return null;
        }
        if (!r.value.prime) continue;
        if (accept && !accept(c, false)) { yield snap(phase); continue; } // e < M
        return c;
      }
      return undefined; // cap reached
    }

    const pc = { n: 0 }, qc = { n: 0 };
    const pCap = 5 * nlen, qCap = 10 * nlen;
    const p = yield* drawPrime('p', pc, pCap, null);
    if (p === null) return cancelErr();
    if (p === undefined) {
      return Object.assign(err('keygen', 'keygen-cap', 'Key generation failed after ' + fmt(pCap) + ' candidates for p.', 'Try again'),
        { stats: Object.assign({}, stats, { ms: now() - t0 }) });
    }
    const acceptQ = (q, pre) => {
      if (pre) {
        if (q === p) return false;
        if (closeBound !== null && B.abs(p - q) <= closeBound) return false;
        return true;
      }
      const M = mode === 'phi' ? (p - 1n) * (q - 1n) : B.lcm(p - 1n, q - 1n);
      return e < M;
    };
    const q = yield* drawPrime('q', qc, qCap, acceptQ);
    if (q === null) return cancelErr();
    if (q === undefined) {
      return Object.assign(err('keygen', 'keygen-cap', 'Key generation failed after ' + fmt(qCap) + ' candidates for q.', 'Try again'),
        { stats: Object.assign({}, stats, { ms: now() - t0 }) });
    }
    stats.ms = now() - t0;
    return { ok: true, p, q, stats };
  }

  /** generateKeySync(nlen, e, mode, opts?) -> { ok: true, p, q, stats } | { ok: false, errors }. opts.onProgress(stats) optional. */
  function generateKeySync(nlen, e, mode, opts) {
    const o = opts || {};
    const it = generateKeySteps(nlen, e, mode, o);
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
      if (typeof o.onProgress === 'function') o.onProgress(r.value);
    }
  }

  const api = { SMALL_PRIMES, DET_BASES, PSI13, trialDivision, smallFactor, strongProbablePrime, isPrime,
    generateKeySync, generateKeySteps };
  root.RBL = Object.assign(root.RBL || {}, { primes: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
