'use strict';
/* Reproduces every hard number in README Sections 6.5, 6.6 and 8.3 from the code in this repository.
 * Run: node tests/oracles/provenance.js            (about 30 s on the cloud session)
 * Each line prints a README label, the value computed now, and whether it equals the README value. */
const RBL = require('../load.js');
const { machine: MC } = RBL;

const rows = [];
function report(label, section, got, expect) {
  const ok = String(got) === String(expect);
  rows.push(ok);
  console.log(`${ok ? 'OK  ' : 'DIFF'} [${section}] ${label}: ${got}${ok ? '' : `  (README: ${expect})`}`);
}
const isPrimeN = (n) => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
const gcdN = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
const primesBelow = (P) => { const out = []; for (let n = 2; n < P; n++) if (isPrimeN(n)) out.push(n); return out; };

// ---- 6.5: e = 65537 against lambda for small generated keys -------------------------------------
// Primes of b = nlen/2 bits with the top two bits and bit 0 set and gcd(65537, p - 1) = 1; every pair p < q.
const lambdaExpect = { 24: [39, 7750], 26: [25, 25651], 28: [5, 92665], 30: [0, 309291] };
for (const nlen of [24, 26, 28, 30]) {
  const b = nlen / 2, ps = [];
  for (let p = (3 << (b - 2)) | 1; p < (1 << b); p += 2) if (isPrimeN(p) && gcdN(65537, p - 1) === 1) ps.push(p);
  let pairs = 0, bad = 0;
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    pairs++; const a = ps[i] - 1, c = ps[j] - 1; if (a / gcdN(a, c) * c <= 65537) bad++;
  }
  report(`nlen ${nlen}: pairs with lambda <= 65537 / all pairs`, '6.5', `${bad} of ${pairs}`, `${lambdaExpect[nlen][0]} of ${lambdaExpect[nlen][1]}`);
}

// ---- 6.6: CRT with JavaScript % versus a non-negative residue -----------------------------------
// Set (reviewer R1's): every ordered pair of distinct primes p, q <= 31; every e with 3 <= e < phi and
// gcd(e, phi) = 1; d = e^-1 mod phi; every message 0 <= m < N. Exact in Number (N <= 899).
{
  const P = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];
  const mp = (b, x, n) => { let r = 1 % n; b %= n; while (x > 0) { if (x & 1) r = r * b % n; b = b * b % n; x = Math.floor(x / 2); } return r; };
  const inv = (a, n) => { let [r0, r1, t0, t1] = [n, a % n, 0, 1]; while (r1) { const q = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; } return ((t0 % n) + n) % n; };
  let total = 0, wrongTruncating = 0, wrongResidue = 0;
  for (const p of P) for (const q of P) {
    if (p === q) continue;
    const N = p * q, phi = (p - 1) * (q - 1), qi = inv(q, p);
    for (let e = 3; e < phi; e++) {
      if (gcdN(e, phi) !== 1) continue;
      const d = inv(e, phi); const dP = d % (p - 1) || (p - 1), dQ = d % (q - 1) || (q - 1);
      for (let m = 0; m < N; m++) {
        total++;
        const c = mp(m, e, N), m1 = mp(c, dP, p), m2 = mp(c, dQ, q);
        if (m2 + ((qi * (m1 - m2)) % p) * q !== m) wrongTruncating++;
        if (m2 + ((((qi * (m1 - m2)) % p) + p) % p) * q !== m) wrongResidue++;
      }
    }
  }
  report('CRT cases wrong with JS % / total cases', '6.6', `${wrongTruncating} of ${total}`, '1138675 of 2430562');
  report('CRT cases wrong with the non-negative residue', '6.6', wrongResidue, 0);
}

// ---- 8.3: exhaustive census with the v3 core ------------------------------------------------------
for (const mode of ['phi', 'lambda']) {
  const ps = primesBelow(100); let keys = 0, steps = 0, fails = 0, maxB = 0n, maxM = 1n;
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = BigInt(ps[i] - 1), b = BigInt(ps[j] - 1);
    const M = mode === 'phi' ? a * b : a * b / RBL.bigmath.gcd(a, b);
    for (let e = 2n; e < M; e++) {
      if (RBL.bigmath.gcd(e, M) !== 1n) continue;
      const r = MC.run(M, e); keys++; steps += r.K;
      if (!MC.checkInvariants(M, e, r).ok) fails++;
      const B = r.steps[r.K - 1].B; if (B * maxM > maxB * M) { maxB = B; maxM = M; }
    }
  }
  const expect = mode === 'phi' ? ['156219', '966377', '4223/8448'] : ['54119', '293549', '1967/3936'];
  report(`${mode}: keys (p < q < 100)`, '8.3', keys, expect[0]);
  report(`${mode}: machine steps`, '8.3', steps, expect[1]);
  report(`${mode}: invariant failures`, '8.3', fails, 0);
  const g = RBL.bigmath.gcd(maxB, maxM);
  report(`${mode}: maximum B/M`, '8.3', `${maxB / g}/${maxM / g}`, expect[2]);
}
{
  const t0 = Date.now(); const d = MC.distribution(99380952);
  report('every coprime e for M = 99,380,952: values', '8.3', d.n, 29807999);
  report('every coprime e for M = 99,380,952: exact mean (4 places)', '8.3', d.meanText, '14.9865');
  console.log(`     (distribution took ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
{
  const phi = MC.atlas(300, 'phi'), lam = MC.atlas(300, 'lambda');
  report('atlas p < q < 300, phi runs', '8.3', phi.runs, 10407066);
  report('atlas p < q < 300, lambda runs', '8.3', lam.runs, 3618908);
  report('atlas p < q < 300, both modes', '8.3', phi.runs + lam.runs, 14025974);
}

const bad = rows.filter((x) => !x).length;
console.log(bad ? `${bad} NUMBER(S) DID NOT REPRODUCE` : `ALL ${rows.length} README NUMBERS REPRODUCED`);
process.exit(bad ? 1 : 0);
