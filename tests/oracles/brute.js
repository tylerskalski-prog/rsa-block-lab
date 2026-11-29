'use strict';
/*
 * Independent brute-force oracles for RSA Block Lab tests.
 * Deliberately written differently from the planned core (js/core/*):
 *   - gcd by Stein's binary method, not Euclid's remainders
 *   - quotient and remainder by repeated subtraction
 *   - d by Euler's theorem (e^(phi(M)-1) mod M, totient by trial division) or by direct search
 *   - lcm by searching multiples, CRT by scanning every m, fixed points by direct count
 *   - modular powers right-to-left (the planned core is left-to-right)
 * No dependencies beyond Node's built-in crypto (for SHA-256). No Math.random.
 * Number arithmetic is used only where every product stays below 2^53.
 */
const crypto = require('crypto');

const SAFE = 94906265; // floor(sqrt(2^53)): products of two values below this are exact

// ---------- primitives ----------
function isPrimeTrial(n) {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}
function primesBelow(n) {
  const out = [];
  for (let i = 2; i < n; i++) if (isPrimeTrial(i)) out.push(i);
  return out;
}
function gcdBinary(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  if (a === 0) return b;
  if (b === 0) return a;
  let shift = 0;
  while (a % 2 === 0 && b % 2 === 0) { a /= 2; b /= 2; shift++; }
  while (a % 2 === 0) a /= 2;
  while (b !== 0) {
    while (b % 2 === 0) b /= 2;
    if (a > b) { const t = a; a = b; b = t; }
    b -= a;
  }
  return a * 2 ** shift;
}
function gcdByTrial(a, b) { // slowest, most literal: largest common divisor
  let g = 1;
  for (let k = 2; k <= Math.min(a, b); k++) if (a % k === 0 && b % k === 0) g = k;
  return g;
}
function lcmBySearch(a, b) { let m = a; while (m % b !== 0) m += a; return m; }
function divBySubtraction(W, H) { let q = 0, r = W; while (r >= H) { r -= H; q++; } return { q, r }; }
function totient(n) {
  let result = n, x = n;
  for (let f = 2; f * f <= x; f++) {
    if (x % f === 0) { while (x % f === 0) x /= f; result -= result / f; }
  }
  if (x > 1) result -= result / x;
  return result;
}
function modPowNum(b, e, m) { // right-to-left binary, Number, m < SAFE
  if (m >= SAFE) throw new RangeError('modPowNum: modulus too large for exact Number math');
  if (m === 1) return 0;
  let r = 1; b %= m; let x = e;
  while (x > 0) { if (x % 2 === 1) r = (r * b) % m; b = (b * b) % m; x = Math.floor(x / 2); }
  return r;
}
function modPowBig(b, e, m) { // right-to-left, BigInt
  b = BigInt(b); e = BigInt(e); m = BigInt(m);
  if (m === 1n) return 0n;
  let r = 1n; b %= m;
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; }
  return r;
}
function powByRepeatedMult(m, e, n) { let c = 1 % n; for (let i = 0; i < e; i++) c = (c * m) % n; return c; }

// ---------- inverses ----------
function dEuler(e, M) { // requires gcd(e, M) = 1
  if (M === 1) return 0;
  return modPowNum(e % M, totient(M) - 1, M);
}
function dSearch(e, M) { for (let d = 1; d < M; d++) if ((e * d) % M === 1) return d; return null; }

// ---------- key model ----------
function keyModel(p, q) {
  const N = p * q, phi = (p - 1) * (q - 1), lambda = lcmBySearch(p - 1, q - 1);
  return { p, q, N, phi, lambda };
}

// ---------- machine trace (independent re-implementation) ----------
function machineTrace(M, e) {
  let W = M, H = e, A = 0, B = 1, sPrev = 1, s = 0, tPrev = 0, t = 1;
  // P = Q_k ... Q_1 with Q = [[q,1],[1,0]]; starts as identity
  let P = [[1, 0], [0, 1]];
  const steps = [];
  for (;;) {
    const { q, r } = divBySubtraction(W, H);
    if (r === 0) {
      return { steps, K: steps.length, g: H, next: { q, s: sPrev - q * s, t: tPrev - q * t, B: A + q * B, A: B } };
    }
    const Aold = A, Bold = B;
    A = Bold; B = Aold + q * Bold;
    const sNew = sPrev - q * s, tNew = tPrev - q * t;
    sPrev = s; s = sNew; tPrev = t; t = tNew;
    P = [[q * P[0][0] + P[1][0], q * P[0][1] + P[1][1]], [P[0][0], P[0][1]]];
    steps.push({ k: steps.length + 1, W, H, q, r, Aold, Bold, A, B, s, t, sPrev, tPrev, P: [P[0].slice(), P[1].slice()] });
    W = H; H = r;
  }
}

/** Check I1-I6, the bound and the d rule. Returns { ok, K, B, d, failures: [...] }. */
function checkInvariants(M, e) {
  const tr = machineTrace(M, e), fail = [];
  for (const st of tr.steps) {
    const sg = st.k % 2 ? -1 : 1;
    if (st.s * M + st.t * e !== st.r) fail.push(`I1 k=${st.k}`);
    if (Math.abs(st.t) !== st.B) fail.push(`I2 k=${st.k}`);
    if (Math.sign(st.t) !== sg) fail.push(`I3 k=${st.k}`);
    if (st.sPrev * st.t - st.s * st.tPrev !== sg) fail.push(`I4 k=${st.k}`);
    const detP = st.P[0][0] * st.P[1][1] - st.P[0][1] * st.P[1][0];
    if (st.P[0][0] !== st.B || st.P[1][0] !== st.A || detP !== sg) fail.push(`I5 k=${st.k}`);
  }
  if (tr.g !== 1) return { ok: false, K: tr.K, g: tr.g, failures: ['gcd != 1'] };
  if (tr.K === 0) return { ok: false, K: 0, failures: ['no steps (e = 1 or e >= M?)'] };
  const last = tr.steps[tr.K - 1];
  if (Math.abs(tr.next.t) !== M || tr.next.B !== M) fail.push('I6');
  if (!(2 * last.B <= M - 1)) fail.push('bound');
  const d = tr.K % 2 === 0 ? last.B : M - last.B;
  const dRef = dEuler(e, M);
  if (d !== dRef) fail.push(`d rule (${d} vs ${dRef})`);
  return { ok: fail.length === 0, K: tr.K, B: last.B, d, failures: fail };
}

/** What the 3D scene must show at each step (the counts the reference image got wrong). */
function sceneExpect(M, e) {
  const tr = machineTrace(M, e);
  return tr.steps.map((st) => ({
    step: st.k,
    board: [st.W, st.H],
    squares: st.q,          // tiles of size H x H
    sliver: st.r,           // leftover width; becomes the next board
    finalSliver: st.r === 1,
    towerA: st.A,           // = old B
    towerB: st.B,
    grey: st.Aold,          // old A part of the new B
    green: st.q * st.Bold,  // q copies of old B
    gold: st.k === tr.K,    // d block only after the last step
  }));
}
function checkScene(M, e) {
  const sc = sceneExpect(M, e), fail = [];
  sc.forEach((x, i) => {
    if (x.grey + x.green !== x.towerB) fail.push(`grey+green != B at ${x.step}`);
    if (i > 0 && x.towerA !== sc[i - 1].towerB) fail.push(`A != old B at ${x.step}`);
    if (i > 0 && (x.board[0] !== sc[i - 1].board[1] || x.board[1] !== sc[i - 1].sliver)) fail.push(`board != rotated sliver at ${x.step}`);
    if (x.gold !== (i === sc.length - 1)) fail.push(`gold misplaced at ${x.step}`);
    if (x.board[0] !== x.squares * x.board[1] + x.sliver) fail.push(`area split wrong at ${x.step}`);
  });
  return { ok: fail.length === 0, steps: sc.length, failures: fail };
}

// ---------- RSA pieces ----------
function fixedPointsCount(e, p, q) {
  const N = p * q; let n = 0;
  for (let m = 0; m < N; m++) if (modPowNum(m, e, N) === m) n++;
  return n;
}
function fixedPointsFormula(e, p, q) { return (1 + gcdBinary(e - 1, p - 1)) * (1 + gcdBinary(e - 1, q - 1)); }
function crtScan(m1, m2, p, q) {
  for (let m = 0; m < p * q; m++) if (m % p === m1 && m % q === m2) return m;
  return null;
}

// ---------- Miller-Rabin oracle data ----------
function strongProbablePrime(n, a) { // BigInt strong test to base a
  n = BigInt(n); a = BigInt(a);
  if (n % 2n === 0n) return n === 2n;
  if (a % n === 0n) return true;
  let d = n - 1n, s = 0;
  while (d % 2n === 0n) { d /= 2n; s++; }
  let x = modPowBig(a, d, n);
  if (x === 1n || x === n - 1n) return true;
  for (let j = 1; j < s; j++) { x = (x * x) % n; if (x === n - 1n) return true; }
  return false;
}

// ---------- quiz answers by direct definitions ----------
const quiz = {
  Q1: (W, H) => divBySubtraction(W, H).q,
  Q2: (W, H) => divBySubtraction(W, H).r,
  Q3: (A, B, q) => { let x = A; for (let i = 0; i < q; i++) x += B; return x; },
  Q4: (e, M) => dSearch(e, M),
  Q5: (e, p, q) => gcdByTrial(e, (p - 1) * (q - 1)) === 1,
  Q6: (p, q) => lcmBySearch(p - 1, q - 1),
  Q7: (m, e, N) => powByRepeatedMult(m, e, N),
  Q8: (m1, m2, p, q) => crtScan(m1, m2, p, q),
  Q9: (e, p, q) => fixedPointsCount(e, p, q),
};

// ---------- v2/v3 parity digest ----------
function digestLines(lines) {
  const text = lines.join('\n') + '\n';
  return { lines: lines.length, sha256: crypto.createHash('sha256').update(text, 'ascii').digest('hex') };
}
/** Same line set and format as tests/oracles/v2_digest.py; dcm(p, q, e) -> {d, c, m}. */
function v3_digest(dcm) {
  const primes = primesBelow(100), lines = [];
  for (const p of primes) for (const q of primes) {
    if (p >= q) continue;
    const { N, phi } = keyModel(p, q);
    if (N <= 2) continue;
    for (let e = 2; e < phi; e++) {
      if (gcdBinary(e, phi) !== 1) continue;
      const { d, c, m } = dcm(p, q, e);
      lines.push(`${p},${q},${e},${d},${c},${m}`);
    }
  }
  return digestLines(lines);
}
function bruteDcm(p, q, e) {
  const N = p * q, phi = (p - 1) * (q - 1), m = 2 % N;
  return { d: dEuler(e, phi), c: modPowNum(m, e, N), m };
}

// ---------- seeded PRNG for sampled checks (not for keys) ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

module.exports = {
  isPrimeTrial, primesBelow, gcdBinary, gcdByTrial, lcmBySearch, divBySubtraction, totient,
  modPowNum, modPowBig, powByRepeatedMult, dEuler, dSearch, keyModel,
  machineTrace, checkInvariants, sceneExpect, checkScene,
  fixedPointsCount, fixedPointsFormula, crtScan, strongProbablePrime, quiz,
  digestLines, v3_digest, bruteDcm, mulberry32,
};
