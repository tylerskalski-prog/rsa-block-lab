/* RSA Block Lab - js/core/quiz.js
 * Seeded quiz questions Q1-Q9 with worked solutions. Depends only on RBL.bigmath (call time).
 * The PRNG (mulberry32) is the one place a core file may avoid crypto: questions must replay from a seed.
 */
(function (root) {
  'use strict';

  function B() { return root.RBL.bigmath; }

  function prng(seed) {
    let a = (Number(seed) >>> 0);
    function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (t ^ (t >>> 14)) >>> 0;
    }
    function int(lo, hi) { return lo + Math.floor(next() / 4294967296 * (hi - lo + 1)); }
    return { next, int };
  }

  function newSeed() {
    const b = B().randomBytes(4);
    return ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  }

  const TYPES = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9'];
  const BOUND = { easy: 20, medium: 100, hard: 1000 };

  const PRIMES = (function () {
    const out = [];
    for (let n = 2; n < 1000; n++) {
      let ok = true;
      for (let d = 2; d * d <= n; d++) if (n % d === 0) { ok = false; break; }
      if (ok) out.push(n);
    }
    return out;
  })();

  const big = BigInt;
  const str = (x) => x.toString();

  /** Two distinct primes below the difficulty bound (draws with p = q are skipped), p < q. */
  function pickPrimes(rng, diff, accept) {
    const pool = PRIMES.filter((p) => p < BOUND[diff]);
    for (let tries = 0; tries < 10000; tries++) {
      const a = pool[rng.int(0, pool.length - 1)], b = pool[rng.int(0, pool.length - 1)];
      if (a === b) continue;
      const p = Math.min(a, b), q = Math.max(a, b);
      if (accept && !accept(p, q)) continue;
      return [p, q];
    }
    throw new Error('quiz: no prime pair found');
  }

  /** Euclid with the Slot recurrences: A' = B, B' = A + q*B. Steps are the divisions with a non-zero remainder. */
  function euclid(M, e) {
    let W = M, H = e, A = 0n, B1 = 1n;
    const steps = [];
    for (;;) {
      const q = W / H, r = W % H;
      if (r === 0n) break;
      const Aold = A, Bold = B1;
      A = Bold; B1 = Aold + q * Bold;
      steps.push({ k: steps.length + 1, W, H, q, r, Aold, Bold, A, B: B1 });
      W = H; H = r;
    }
    const K = steps.length;
    const d = K === 0 ? null : (K % 2 === 0 ? B1 : M - B1);
    return { steps, K, B: B1, d };
  }

  /** Random e in [2, M-1], coprime to M when `coprime`, else not coprime when possible. */
  function pickE(rng, M, coprime, extra) {
    let last = 2;
    for (let tries = 0; tries < 500; tries++) {
      const e = rng.int(2, Number(M) - 1);
      last = e;
      const g = B().gcd(big(e), M) === 1n;
      if (g === coprime && (!extra || extra(big(e)))) return big(e);
    }
    return big(last);
  }

  const GEN = {
    Q1(rng, diff) {
      const hmax = { easy: 9, medium: 40, hard: 400 }[diff];
      const H = rng.int(2, hmax), qq = rng.int(1, { easy: 9, medium: 30, hard: 250 }[diff]);
      const W = H * qq + rng.int(0, H - 1);
      const q = W / H | 0;
      return { given: { W: big(W), H: big(H) }, answer: big(q), solution: [
        `Count how many squares of side ${H} fit across the width ${W}.`,
        `${H} x ${q} = ${H * q} <= ${W}, and ${H} x ${q + 1} = ${H * (q + 1)} > ${W}.`,
        `q = floor(${W} / ${H}) = ${q}.`] };
    },
    Q2(rng, diff) {
      const hmax = { easy: 9, medium: 40, hard: 400 }[diff];
      const H = rng.int(2, hmax), qq = rng.int(1, { easy: 9, medium: 30, hard: 250 }[diff]);
      const W = H * qq + rng.int(0, H - 1);
      const q = Math.floor(W / H), r = W - H * q;
      return { given: { W: big(W), H: big(H) }, answer: big(r), solution: [
        `Fit ${q} squares of side ${H}: that uses ${H * q} of the width ${W}.`,
        `Leftover width r = ${W} - ${H * q} = ${r}.`,
        `r = ${W} mod ${H} = ${r}.`] };
    },
    Q3(rng, diff) {
      if (diff !== 'hard') {
        const mx = diff === 'easy' ? 9 : 99;
        const Bv = rng.int(1, mx), Av = rng.int(0, Bv), q = rng.int(1, diff === 'easy' ? 9 : 20);
        const ans = big(Av) + big(q) * big(Bv);
        return { given: { A: big(Av), B: big(Bv), q: big(q) }, answer: ans, solution: [
          'New Slot B = A + q x B.',
          `${Av} + ${q} x ${Bv} = ${Av} + ${q * Bv} = ${ans}.`] };
      }
      // hard: run the machine on a real key and ask for Slot B after step k
      for (let tries = 0; tries < 200; tries++) {
        const [p, q] = pickPrimes(rng, diff, (a, b) => (a - 1) * (b - 1) >= 4);
        const M = big((p - 1) * (q - 1));
        const e = pickE(rng, M, true);
        const run = euclid(M, e);
        if (run.K < 2 && tries < 199) continue;
        const k = rng.int(1, run.K);
        const st = run.steps[k - 1];
        const sol = [`Run the machine on M = ${M}, e = ${e}; start with Slot A = 0, Slot B = 1.`];
        for (let i = 0; i < k; i++) {
          const s = run.steps[i];
          sol.push(`Step ${s.k}: ${s.W} = ${s.q} x ${s.H} + ${s.r}; B = ${s.Aold} + ${s.q} x ${s.Bold} = ${s.B}.`);
        }
        sol.push(`Slot B after step ${k} is ${st.B}.`);
        return { given: { M, e, k: big(k) }, answer: st.B, solution: sol };
      }
      throw new Error('quiz: Q3 hard generation failed');
    },
    Q4(rng, diff) {
      const maxK = diff === 'easy' ? 2 : diff === 'medium' ? 4 : 99;
      for (let tries = 0; tries < 400; tries++) {
        const [p, q] = pickPrimes(rng, diff, (a, b) => (a - 1) * (b - 1) >= 4);
        const M = big((p - 1) * (q - 1));
        const e = pickE(rng, M, true);
        const run = euclid(M, e);
        if (run.K < 1 || (run.K > maxK && tries < 399)) continue;
        const even = run.K % 2 === 0;
        return { given: { e, M, K: big(run.K), B: run.B }, answer: run.d, solution: [
          `The machine ran K = ${run.K} steps and ended with Slot B = ${run.B}.`,
          `K is ${even ? 'even, so d = B' : 'odd, so d = M - B'}.`,
          even ? `d = ${run.B}.` : `d = ${M} - ${run.B} = ${run.d}.`] };
      }
      throw new Error('quiz: Q4 generation failed');
    },
    Q5(rng, diff) {
      const wantYes = rng.int(0, 1) === 1;
      const [p, q] = pickPrimes(rng, diff, (a, b) => (a - 1) * (b - 1) >= 4);
      const phi = big((p - 1) * (q - 1));
      const e = pickE(rng, phi, wantYes);
      const g = B().gcd(e, phi);
      const ans = g === 1n;
      return { given: { e, p: big(p), q: big(q), phi, gcd: g }, answer: ans, solution: [
        `phi = (${p} - 1)(${q} - 1) = ${phi}.`,
        `gcd(${e}, ${phi}) = ${g}.`,
        ans ? 'The gcd is 1, so e is usable.' : `The gcd is ${g}, not 1, so e is not usable.`] };
    },
    Q6(rng, diff) {
      const [p, q] = pickPrimes(rng, diff);
      const a = big(p - 1), b = big(q - 1), g = B().gcd(a, b), l = a / g * b;
      return { given: { p: big(p), q: big(q) }, answer: l, solution: [
        `p - 1 = ${a}, q - 1 = ${b}.`,
        `gcd(${a}, ${b}) = ${g}.`,
        `lambda = ${a} x ${b} / ${g} = ${l}.`] };
    },
    Q7(rng, diff) {
      const [p, q] = pickPrimes(rng, diff, (a, b) => a * b < 100);
      const N = big(p * q);
      const emax = diff === 'easy' ? 3 : diff === 'medium' ? 5 : 7;
      const e = big(rng.int(2, emax)), m = big(rng.int(2, p * q - 1));
      const c = B().modPow(m, e, N);
      const sol = [`c = ${m}^${e} mod ${N}.`];
      let acc = 1n;
      for (let i = 1n; i <= e; i++) {
        const prev = acc; acc = acc * m % N;
        sol.push(`${prev} x ${m} mod ${N} = ${acc}.`);
      }
      sol.push(`c = ${c}.`);
      return { given: { m, e, N }, answer: c, solution: sol };
    },
    Q8(rng, diff) {
      const [p, q] = pickPrimes(rng, diff);
      const bm = B(), P = big(p), Q = big(q), N = P * Q;
      const m = big(rng.int(0, p * q - 1));
      const m1 = m % P, m2 = m % Q, qInv = bm.modInv(Q, P);
      const h = bm.mod(qInv * (m1 - m2), P);
      const ans = m2 + Q * h;
      return { given: { m1, m2, qInv, p: P, q: Q }, answer: ans, solution: [
        `h = qInv x (m1 - m2) mod p = ${qInv} x (${m1} - ${m2}) mod ${P} = ${h}.`,
        `m = m2 + q x h = ${m2} + ${Q} x ${h} = ${ans}.`,
        `Check: ${ans} < N = ${N}.`] };
    },
    Q9(rng, diff) {
      for (let tries = 0; tries < 400; tries++) {
        const [p, q] = pickPrimes(rng, diff, (a, b) => (a - 1) * (b - 1) >= 4);
        const phi = big((p - 1) * (q - 1));
        const e = pickE(rng, phi, true);
        if (B().gcd(e, phi) !== 1n) continue;
        const gp = B().gcd(e - 1n, big(p - 1)), gq = B().gcd(e - 1n, big(q - 1));
        const ans = (1n + gp) * (1n + gq);
        return { given: { e, p: big(p), q: big(q) }, answer: ans, solution: [
          `gcd(e - 1, p - 1) = gcd(${e - 1n}, ${p - 1}) = ${gp}.`,
          `gcd(e - 1, q - 1) = gcd(${e - 1n}, ${q - 1}) = ${gq}.`,
          `Fixed points = (1 + ${gp})(1 + ${gq}) = ${ans}.`] };
      }
      throw new Error('quiz: Q9 generation failed');
    },
  };

  function generate(type, difficulty, seed) {
    if (!GEN[type]) throw new RangeError('quiz: unknown type ' + type);
    if (!BOUND[difficulty]) throw new RangeError('quiz: unknown difficulty ' + difficulty);
    const rng = prng(seed);
    const body = GEN[type](rng, difficulty);
    return { type, difficulty, seed: Number(seed) >>> 0, given: body.given, answer: body.answer, solution: body.solution };
  }

  function check(question, input) {
    const expected = question.answer;
    if (typeof expected === 'boolean') return { correct: input === expected, expected };
    const v = typeof input === 'bigint' ? input : B().parseUInt(input);
    return { correct: v !== null && v === expected, expected };
  }

  const api = { prng, newSeed, TYPES, generate, check };
  root.RBL = Object.assign(root.RBL || {}, { quiz: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
