/* RSA Block Lab - js/core/rsa.js
 * Key model, textbook encryption and decryption, CRT, square-and-multiply trace, lap count, fixed points.
 * Plan sections 5.4 and 5.6; error wording from Appendix C.
 * Classic script: attaches to globalThis.RBL.rsa; under Node also sets module.exports.
 * Dependencies are read at call time: RBL.bigmath, RBL.primes (isPrime), RBL.machine (run).
 */
(function (root) {
  'use strict';

  const B = () => root.RBL.bigmath;
  const NEAREST_PRIME_LIMIT = 10n ** 12n; // fixes that search for primes are offered only below this
  const FACTOR_SEARCH_LIMIT = 1n << 20n;  // smallest factor shown when found below this

  // ---------- small helpers ----------
  function err(field, code, message, fix, suggest) {
    const e = { field, code, message, fix: fix === undefined ? null : fix };
    if (suggest !== undefined) e.suggest = suggest;
    return { ok: false, errors: [e] };
  }
  function fmt(n) { return B().shorten(n); }
  function fmtList(n) { return n.toString(10); }

  /** Normalise an input to BigInt. Returns BigInt, or null when it is not a whole number. */
  function toInt(v) {
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number') return Number.isSafeInteger(v) ? BigInt(v) : null;
    if (typeof v === 'string') {
      return B().parseUInt(v);
    }
    return null;
  }

  function isPrimeBig(n) {
    if (n < 2n) return false;
    return root.RBL.primes.isPrime(n).prime;
  }
  function smallestFactor(n) {
    if (n % 2n === 0n) return 2n;
    for (let f = 3n; f < FACTOR_SEARCH_LIMIT && f * f <= n; f += 2n) if (n % f === 0n) return f;
    return null;
  }
  function prevPrime(n) { for (let k = n - 1n; k >= 2n; k--) if (isPrimeBig(k)) return k; return null; }
  function nextPrime(n) { for (let k = n + 1n; ; k++) if (isPrimeBig(k)) return k; }

  // ---------- 5.4 key model ----------
  /** Nearest e' with 1 < e' < M and gcd(e', M) = 1; ties go to the smaller value. null when M < 3. */
  function nearestCoprime(e, M) {
    if (typeof e !== 'bigint' || typeof M !== 'bigint') throw new TypeError('nearestCoprime: BigInt arguments');
    if (M < 3n) return null;
    const lo = 2n, hi = M - 1n;
    const c = e < lo ? lo : e > hi ? hi : e;
    const g = B().gcd;
    for (let dist = 0n; ; dist++) {
      const a = c - dist, b = c + dist;
      if (a < lo && b > hi) return null;
      if (a >= lo && g(a, M) === 1n) return a;
      if (b <= hi && g(b, M) === 1n) return b;
    }
  }

  function fixedPointCount(e, p, q) {
    const g = B().gcd;
    return (1n + g(e - 1n, p - 1n)) * (1n + g(e - 1n, q - 1n));
  }

  function checkPrimeField(name, n) {
    if (isPrimeBig(n)) return null;
    const f = smallestFactor(n);
    const msg = f !== null && f !== n
      ? `${name} = ${fmt(n)} is not prime (${fmt(f)} × ${fmt(n / f)}).`
      : `${name} = ${fmt(n)} is not prime.`;
    let fix = null, suggest;
    if (n < NEAREST_PRIME_LIMIT) {
      const lo = prevPrime(n), hi = nextPrime(n);
      suggest = [lo, hi].filter((x) => x !== null);
      fix = 'Nearest primes: ' + suggest.map(fmtList).join(', ');
    }
    return err(name, 'not-prime', msg, fix, suggest);
  }

  /**
   * deriveKey(p, q, e, mode) -> { ok: true, key } | { ok: false, errors: [{ field, code, message, fix }] }.
   * p, q, e may be BigInt, safe-integer Number, or decimal strings (parsed with bigmath.parseUInt).
   * Checks in the 5.4 order; only the first failure is reported.
   */
  function deriveKey(pIn, qIn, eIn, mode) {
    if (mode === undefined) mode = 'phi';
    if (mode !== 'phi' && mode !== 'lambda') throw new TypeError("deriveKey: mode must be 'phi' or 'lambda'");
    const bm = B();

    // 1. integers >= 2
    const p = toInt(pIn), q = toInt(qIn);
    for (const [name, v] of [['p', p], ['q', q]]) {
      if (v === null) return err(name, 'not-integer', `${name} must be a whole number, digits only.`);
      if (v < 2n) return err(name, 'too-small', `${name} must be at least 2.`);
    }
    // 2. both prime
    for (const [name, v] of [['p', p], ['q', q]]) {
      const r = checkPrimeField(name, v);
      if (r) return r;
    }
    // 3. p != q
    if (p === q) {
      let fix = 'Pick a different prime for q.', suggest;
      if (q < NEAREST_PRIME_LIMIT) { suggest = nextPrime(q); fix = `Next prime after q: ${fmtList(suggest)}`; }
      return err('q', 'same-prime', 'p and q must be two different primes.', fix, suggest);
    }
    // 4. M >= 3
    const N = p * q, phi = (p - 1n) * (q - 1n), g = bm.gcd(p - 1n, q - 1n), lambda = phi / g;
    const M = mode === 'phi' ? phi : lambda;
    const mName = mode === 'phi' ? 'φ(N)' : 'λ(N)';
    if (M < 3n) {
      return err('pq', 'no-usable-e', `${mName} = ${fmtList(M)} leaves no usable e. Pick larger primes.`, 'Load the smallest preset');
    }
    // 5. 1 < e < M
    const e = toInt(eIn);
    if (e === null || e <= 1n || e >= M) {
      return err('e', 'e-range', `e must be a whole number from 2 to M − 1 = ${fmt(M - 1n)}.`);
    }
    // 6. gcd(e, M) = 1
    const ge = bm.gcd(e, M);
    if (ge !== 1n) {
      const near = nearestCoprime(e, M);
      return err('e', 'e-not-coprime', `gcd(${fmt(e)}, ${fmt(M)}) = ${fmt(ge)}, not 1, so e has no inverse mod M.`,
        `Nearest usable e: ${fmtList(near)}`, near);
    }

    const machine = root.RBL.machine.run(M, e);
    const d = machine.d;
    const dRef = bm.modInv(e, M);
    if (d !== dRef) throw new Error(`deriveKey: machine d (${d}) != modInv(e, M) (${dRef})`);
    const dPhi = mode === 'phi' ? d : bm.modInv(e, phi);
    const dLambda = mode === 'lambda' ? d : bm.modInv(e, lambda);
    let dP = d % (p - 1n); if (dP === 0n) dP = p - 1n;
    let dQ = d % (q - 1n); if (dQ === 0n) dQ = q - 1n;
    const qInv = bm.modInv(q, p);

    const b = Math.max(bm.bitLength(p), bm.bitLength(q));
    const diff = p > q ? p - q : q - p;
    const flags = {
      ownExponentLambda: (e * e) % lambda === 1n % lambda,
      closePrimes: b > 100 && diff <= (1n << BigInt(b - 100)),
      eIsThree: e === 3n,
    };
    const key = {
      p, q, e, N, phi, lambda, g, mode, M, d, dPhi, dLambda, dP, dQ, qInv,
      bitsN: bm.bitLength(N), digitsN: bm.digits(N), flags,
      fixedPoints: fixedPointCount(e, p, q), machine,
    };
    return { ok: true, key };
  }

  // ---------- 5.6 encryption, decryption, CRT ----------
  /** m >= N wraps to m mod N with a note. A string that is not digits gives an error result. */
  function wrapMessage(mIn, N) {
    const m = toInt(mIn);
    if (m === null || m < 0n) return err('m', 'm-not-integer', 'm must be a whole number ≥ 0.');
    if (m < N) return { m, wrapped: false };
    const r = m % N;
    return { m: r, wrapped: true, note: `m ≥ N, so it wraps: ${fmt(m)} mod ${fmt(N)} = ${fmt(r)}.` };
  }
  function encrypt(m, key) { return B().modPow(m, key.e, key.N); }
  function decrypt(c, key) { return B().modPow(c, key.d, key.N); }

  function crt(c, key) {
    const bm = B();
    const { p, q, dP, dQ, qInv } = key;
    const m1 = bm.modPow(c, dP, p);
    const m2 = bm.modPow(c, dQ, q);
    const h = bm.mod(qInv * (m1 - m2), p);
    return { dP, dQ, qInv, m1, m2, h, m: m2 + h * q };
  }

  /** Left-to-right square-and-multiply trace. Row 0 loads b (no squaring); each later row squares, then multiplies on a 1 bit. */
  function powSteps(b, x, n) {
    const bm = B();
    if (x < 0n) throw new RangeError('powSteps: negative exponent');
    if (n <= 0n) throw new RangeError('powSteps: modulus must be positive');
    const base = bm.mod(b, n);
    const bitsStr = x === 0n ? '' : x.toString(2);
    const rows = [];
    let r = 1n % n, squarings = 0, multiplies = 0;
    for (let i = 0; i < bitsStr.length; i++) {
      const bit = bitsStr[i] === '1' ? 1 : 0;
      if (i === 0) { r = base; rows.push({ i, bit, sq: null, after: r }); continue; }
      const sq = r * r % n; squarings++;
      r = bit ? (multiplies++, sq * base % n) : sq;
      rows.push({ i, bit, sq, after: r });
    }
    return { bits: bitsStr.length, rows, squarings, multiplies, result: r };
  }

  // ---------- lap count ----------
  /** Bracket log2(m) * 2^F: returns [lo, hi] with lo <= log2(m)·2^F <= hi (BigInt, m >= 1). */
  function log2Bracket(m, F) {
    const bm = B();
    const k = BigInt(bm.bitLength(m) - 1);
    const Fb = BigInt(F);
    const intPart = k << Fb;
    if (m === 1n << k) return [intPart, intPart];
    const P = BigInt(F + 64);
    const one = 1n << P, two = one << 1n;
    // y = m / 2^k in [1, 2), scaled by 2^P, bracketed by [ylo, yhi]
    const num = m << P;
    let ylo = num >> k;
    let yhi = (num & ((1n << k) - 1n)) === 0n ? ylo : ylo + 1n;
    let f = 0n;
    for (let i = 1; i <= F; i++) {
      ylo = (ylo * ylo) >> P;
      const sq = yhi * yhi; yhi = (sq >> P) + ((sq & (one - 1n)) === 0n ? 0n : 1n);
      if (ylo >= two) { f = (f << 1n) | 1n; ylo >>= 1n; yhi = (yhi >> 1n) + (yhi & 1n); }
      else if (yhi < two) { f <<= 1n; }
      else {
        // bit i undecided: the fraction lies in [f, f + 1) · 2^-(i-1)
        const shift = BigInt(F - i + 1);
        const lo = intPart + (f << shift);
        return [lo, lo + (1n << shift)];
      }
    }
    return [intPart + f, intPart + f + 1n];
  }

  /**
   * lapCount(m, e, N): how many times m^e wraps round N.
   * m^e with at most 2,000 digits: { exact: true, power, laps, landing, digits }.
   * Otherwise the digit count of m^e: { exact: true, digits } or { exact: false, digitsLo, digitsHi }, plus landing.
   */
  function lapCount(m, e, N) {
    const bm = B();
    if (m < 0n || e < 0n || N <= 0n) throw new RangeError('lapCount: bad arguments');
    const landing = bm.modPow(m, e, N);
    const exactResult = (power) => ({ exact: true, power, laps: power / N, landing, digits: BigInt(bm.digits(power)) });
    if (m <= 1n || e === 0n) return exactResult(e === 0n ? 1n : m);
    const bl = BigInt(bm.bitLength(m));
    // 2,000 digits < 6,644 bits; m^e has at least e·(bl − 1) + 1 bits
    if (e * (bl - 1n) < 6700n) {
      const power = m ** e;
      if (bm.digits(power) <= 2000) return exactResult(power);
    }
    const s = m.toString(10);
    if (/^10*$/.test(s)) return { exact: true, digits: e * BigInt(s.length - 1) + 1n, landing };
    const F = bm.bitLength(e) + 64;
    const [mLo, mHi] = log2Bracket(m, F);
    const [tLo, tHi] = log2Bracket(10n, F);
    const lower = (e * mLo) / tHi;          // floor of a proven lower bound of e·log10 m
    const upper = (e * mHi) / tLo;          // floor of a proven upper bound
    if (lower === upper) return { exact: true, digits: lower + 1n, landing };
    return { exact: false, digitsLo: lower + 1n, digitsHi: upper + 1n, landing };
  }

  // log2Bracket stays internal to lapCount; it is not part of the public interface.
  const api = { deriveKey, wrapMessage, encrypt, decrypt, crt, powSteps, lapCount, fixedPointCount, nearestCoprime };
  root.RBL = Object.assign(root.RBL || {}, { rsa: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
