/* RSA Block Lab - js/core/machine.js
 * The block machine: board W x H starts at M x e; each step q = floor(W/H), r = W - qH,
 * the board then becomes H x r. Stops when r = 0 (H = gcd).
 * Classic script: attaches to globalThis.RBL.machine; under Node also sets module.exports.
 */
(function (root) {
  'use strict';

  const SAFE = Number.MAX_SAFE_INTEGER; // fast path needs M < 2^53 (all values stay below M)
  const CEILING = 100000000;

  function need(cond, msg) { if (!cond) throw new TypeError('machine: ' + msg); }

  /** Full trace for any 1 < e < M (BigInt). */
  function run(M, e) {
    need(typeof M === 'bigint' && typeof e === 'bigint', 'M and e must be BigInt');
    need(e > 1n && e < M, 'need 1 < e < M');
    let W = M, H = e, A = 0n, B = 1n;
    let sPrev = 1n, s = 0n, tPrev = 0n, t = 1n;
    let P = [[1n, 0n], [0n, 1n]];
    const steps = [];
    for (;;) {
      const q = W / H, r = W - q * H;
      const sNew = sPrev - q * s, tNew = tPrev - q * t;
      if (r === 0n) {
        const g = H;
        const K = steps.length;
        const d = g === 1n ? (K % 2 === 0 ? B : M - B) : null;
        return { steps, K, g, d, next: { q, s: sNew, t: tNew, A: B, B: A + q * B } };
      }
      const Aold = A, Bold = B;
      A = Bold; B = Aold + q * Bold;
      sPrev = s; s = sNew; tPrev = t; t = tNew;
      P = [[q * P[0][0] + P[1][0], q * P[0][1] + P[1][1]], [P[0][0], P[0][1]]];
      steps.push({
        k: steps.length + 1, W, H, q, r, Aold, Bold, A, B, s, t,
        R: [[sPrev, tPrev], [s, t]],
        P: [P[0].slice(), P[1].slice()],
      });
      W = H; H = r;
    }
  }

  /** I1-I5 at every step; I6, the bound and e*d = 1 (mod M) once at the end. */
  function checkInvariants(M, e, result) {
    const failures = [];
    const bad = (k, invariant, detail) => failures.push({ k, invariant, detail });
    for (const st of result.steps) {
      const k = st.k, sg = k % 2 ? -1n : 1n;
      if (st.s * M + st.t * e !== st.r) bad(k, 'I1', 's*M + t*e != r');
      const at = st.t < 0n ? -st.t : st.t;
      if (at !== st.B) bad(k, 'I2', '|t| != B');
      if ((st.t < 0n ? -1n : 1n) !== sg) bad(k, 'I3', 'sign(t) != (-1)^k');
      const R = st.R, detR = R[0][0] * R[1][1] - R[0][1] * R[1][0];
      if (detR !== sg) bad(k, 'I4', 'det R != (-1)^k');
      const P = st.P, detP = P[0][0] * P[1][1] - P[0][1] * P[1][0];
      if (P[0][0] !== st.B || P[1][0] !== st.A || detP !== sg) bad(k, 'I5', '(B,A) != P(1,0) or det P != (-1)^k');
    }
    const K = result.K;
    if (result.g === 1n) {
      const nx = result.next, nt = nx.t < 0n ? -nx.t : nx.t;
      if (nt !== M || nx.B !== M) bad(K + 1, 'I6', 'would-be step K+1 does not reach M');
      const BK = K > 0 ? result.steps[K - 1].B : 1n;
      if (2n * BK > M - 1n) bad(K, 'bound', 'B_K > (M-1)/2');
      const d = K % 2 === 0 ? BK : M - BK;
      if (result.d !== d) bad(K, 'd', 'd != B_K (K even) or M - B_K (K odd)');
      if (result.d === null || (e * result.d) % M !== 1n) bad(K, 'inverse', 'e*d != 1 (mod M)');
    } else if (result.d !== null) bad(K, 'd', 'd must be null when g != 1');
    return { ok: failures.length === 0, failures };
  }

  /** Internal Number loop: {K, g, B} for 1 < e < M < 2^53. B is B_K. */
  function fast(M, e) {
    let W = M, H = e, A = 0, B = 1, K = 0;
    for (;;) {
      const r = W % H;
      if (r === 0) return { K, g: H, B };
      const q = (W - r) / H, nb = A + q * B;
      A = B; B = nb; K++;
      W = H; H = r;
    }
  }

  function stepCount(M, e) {
    need(typeof M === 'bigint' && typeof e === 'bigint', 'M and e must be BigInt');
    need(e > 1n && e < M, 'need 1 < e < M');
    if (M < BigInt(SAFE)) return fast(Number(M), Number(e)).K;
    let W = M, H = e, K = 0;
    while (H !== 0n) { const r = W % H; if (r === 0n) break; K++; W = H; H = r; }
    return K;
  }

  function gen_distribution(M) {
    return (function* () {
      const Mn = typeof M === 'bigint' ? Number(M) : M;
      const out = { n: 0, sum: 0, mean: 0, min: 0, max: 0, odd: 0, hist: {} };
      let min = Infinity;
      const CH = 20000;
      for (let e = 2; e < Mn; e++) {
        const r = fast(Mn, e);
        if (r.g === 1) {
          out.n++; out.sum += r.K; if (r.K % 2) out.odd++;
          if (r.K < min) min = r.K;
          if (r.K > out.max) out.max = r.K;
          out.hist[r.K] = (out.hist[r.K] || 0) + 1;
        }
        if (e % CH === 0) yield { done: e, total: Mn };
      }
      out.min = out.n ? min : 0;
      // Exact mean as a reduced fraction plus exactly rounded text; no floating-point division.
      const BM = root.RBL.bigmath;
      out.meanExact = out.n ? BM.ratio(out.sum, out.n) : { num: 0n, den: 1n };
      out.meanText = BM.ratioText(out.meanExact.num, out.meanExact.den, 4);
      delete out.mean;
      return out;
    })();
  }

  /** Generator version: yields {done,total} progress, returns the distribution (or an error object). */
  function distributionSteps(M) {
    const Mb = typeof M === 'bigint' ? M : BigInt(M);
    if (Mb > BigInt(CEILING)) return (function* () { return { ok: false, code: 'over-ceiling' }; })();
    return gen_distribution(Number(Mb));
  }

  function distribution(M, opts) {
    const o = opts || {};
    const it = distributionSteps(M);
    for (;;) {
      if (o.signal && o.signal.aborted) return { ok: false, code: 'aborted' };
      const x = it.next();
      if (x.done) return x.value;
      if (o.onProgress) o.onProgress(x.value);
    }
  }

  function primesBelow(P) {
    const sieve = new Uint8Array(P), out = [];
    for (let i = 2; i < P; i++) {
      if (sieve[i]) continue;
      out.push(i);
      for (let j = i * i; j < P; j += i) sieve[j] = 1;
    }
    return out;
  }
  function gcdN(a, b) { while (b) { const t = a % b; a = b; b = t; } return a; }

  /** Every key with primes p < q < P and every coprime e, 1 < e < M. */
  function atlas(P, mode, opts) {
    need(Number.isInteger(P) && P >= 2 && P <= 300, 'P must be an integer in 2..300');
    need(mode === 'phi' || mode === 'lambda', "mode must be 'phi' or 'lambda'");
    const o = opts || {};
    const ps = primesBelow(P);
    const hist = {};
    let runs = 0, maxB = 0, maxM = 1;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i] - 1, b = ps[j] - 1;
        const M = mode === 'phi' ? a * b : a / gcdN(a, b) * b;
        for (let e = 2; e < M; e++) {
          const r = fast(M, e);
          if (r.g !== 1) continue;
          runs++;
          hist[r.K] = (hist[r.K] || 0) + 1;
          if (r.B * maxM > maxB * M) { maxB = r.B; maxM = M; }
        }
      }
      if (o.onProgress) o.onProgress({ done: i + 1, total: ps.length });
    }
    const BM = root.RBL.bigmath;
    const maxBoverM = BM.ratio(maxB, maxM);   // exact fraction, e.g. 4223/8448
    return { runs, hist, maxB, maxM, maxBoverM, maxBoverMText: BM.ratioText(maxBoverM.num, maxBoverM.den, 5) };
  }

  const api = { run, checkInvariants, stepCount, distribution, distributionSteps, atlas };
  root.RBL = Object.assign(root.RBL || {}, { machine: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
