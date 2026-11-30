'use strict';
/*
 * Runs every oracle check and prints counts and timings. Exit code 1 on any failure.
 * Run:  node tests/oracles/run-all.js
 */
const { spawnSync } = require('child_process');
const path = require('path');
const B = require('./brute.js');

let failures = 0;
const fail = (msg) => { failures++; console.log(`  FAIL ${msg}`); };
const t0 = () => process.hrtime.bigint();
const ms = (s) => (Number(process.hrtime.bigint() - s) / 1e6).toFixed(0) + ' ms';
const primes = B.primesBelow(100);

// A. Exhaustive invariants, scene counts and d (both modes)
console.log('A. Exhaustive machine check, all primes p < q < 100, every coprime e with 1 < e < M');
for (const mode of ['phi', 'lambda']) {
  const s = t0(); let keys = 0, maxRatio = 0, sceneSteps = 0, searchChecked = 0; const hist = {};
  for (const p of primes) for (const q of primes) {
    if (p >= q) continue;
    const km = B.keyModel(p, q), M = km[mode];
    for (let e = 2; e < M; e++) {
      if (B.gcdBinary(e, M) !== 1) continue;
      keys++;
      const r = B.checkInvariants(M, e);
      if (!r.ok) fail(`${mode} p=${p} q=${q} e=${e}: ${r.failures.join(', ')}`);
      hist[r.K] = (hist[r.K] || 0) + 1;
      maxRatio = Math.max(maxRatio, r.B / M);
      const sc = B.checkScene(M, e);
      sceneSteps += sc.steps;
      if (!sc.ok) fail(`${mode} scene p=${p} q=${q} e=${e}: ${sc.failures.join(', ')}`);
      if (M <= 600) { searchChecked++; if (B.dSearch(e, M) !== r.d) fail(`${mode} dSearch p=${p} q=${q} e=${e}`); }
    }
  }
  console.log(`  ${mode}: ${keys} keys, ${sceneSteps} scene steps, max B/M ${maxRatio.toFixed(5)}, d also checked by search on ${searchChecked} keys with M <= 600, ${ms(s)}`);
  console.log(`  ${mode} step histogram ${JSON.stringify(hist)}`);
}

// B. Parity digest: brute oracles vs unchanged v2 Python
console.log('B. Parity digest (T4)');
{
  const s = t0(); const nd = B.v3_digest(B.bruteDcm);
  console.log(`  node brute: lines ${nd.lines} sha256 ${nd.sha256} (${ms(s)})`);
  const script = path.join(__dirname, 'v2_digest.py');
  let py = null;
  for (const [cmd, args] of [['python3', ['-I', script]], ['python', ['-I', script]], ['py', ['-I', script]]]) {
    const r = spawnSync(cmd, args, { encoding: 'utf8' });
    if (r.status === 0) { py = { cmd, out: r.stdout }; break; }
  }
  if (!py) console.log('  python not found: v2 digest not compared (not verified)');
  else {
    const m = /lines (\d+)\s+sha256 ([0-9a-f]{64})/.exec(py.out);
    console.log(`  ${py.cmd} v2:   lines ${m && m[1]} sha256 ${m && m[2]}`);
    if (!m || Number(m[1]) !== nd.lines || m[2] !== nd.sha256) fail('parity digest mismatch');
    else console.log('  digests equal');
  }
}

// C. Fixed-point formula vs direct count, every key with N < 2000, every coprime e
console.log('C. Fixed points: formula vs direct count, N < 2000, every coprime e');
{
  const s = t0(); let n = 0;
  for (const p of primes) for (const q of primes) {
    if (p >= q || p * q >= 2000) continue;
    const phi = (p - 1) * (q - 1);
    for (let e = 2; e < phi; e++) {
      if (B.gcdBinary(e, phi) !== 1) continue;
      n++;
      if (B.fixedPointsCount(e, p, q) !== B.fixedPointsFormula(e, p, q)) fail(`fixed points p=${p} q=${q} e=${e}`);
    }
  }
  console.log(`  ${n} (key, e) pairs, ${ms(s)}`);
}

// D. CRT by scanning + plain round trip, every key with N <= 300, every coprime e, every m
console.log('D. CRT by scanning, N <= 300, every coprime e, every m');
{
  const s = t0(); let n = 0;
  for (const p of primes) for (const q of primes) {
    if (p >= q || p * q > 300) continue;
    const N = p * q, phi = (p - 1) * (q - 1);
    for (let e = 2; e < phi; e++) {
      if (B.gcdBinary(e, phi) !== 1) continue;
      const d = B.dEuler(e, phi);
      const dP = d % (p - 1) || (p - 1), dQ = d % (q - 1) || (q - 1); // plan rule: 0 -> p-1 (only p = 2)
      for (let m = 0; m < N; m++) {
        n++;
        const c = B.modPowNum(m, e, N);
        if (B.modPowNum(c, d, N) !== m) fail(`round trip p=${p} q=${q} e=${e} m=${m}`);
        const back = B.crtScan(B.modPowNum(c, dP, p), B.modPowNum(c, dQ, q), p, q);
        if (back !== m) fail(`crt scan p=${p} q=${q} e=${e} m=${m}`);
      }
    }
  }
  console.log(`  ${n} (key, e, m) round trips, ${ms(s)}`);
}

// E. Miller-Rabin oracle data (reviewer R2-01): which prime bases each number passes
console.log('E. Strong-probable-prime test: prime bases 2..41 passed');
{
  const bases = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41];
  const show = (n) => bases.filter((a) => B.strongProbablePrime(n, a));
  const carmichael = [561, 1105, 1729, 2465, 2821, 6601, 8911, 41041, 825265];
  const spsp2 = [2047, 3277, 4033, 4681, 8321];
  for (const n of carmichael) { const ok = B.strongProbablePrime(n, 2); console.log(`  Carmichael ${n}: base 2 ${ok ? 'PASS' : 'fail'}; passes [${show(n)}]`); if (ok) fail(`Carmichael ${n} passed base 2`); }
  for (const n of spsp2) { const ok = B.strongProbablePrime(n, 2); console.log(`  spsp(2) ${n}: base 2 ${ok ? 'pass' : 'FAIL'}; passes [${show(n)}]`); if (!ok) fail(`spsp2 ${n} failed base 2`); }
  const psi = [
    ['psi5', 2152302898747n, [6763n, 10627n, 29947n]],
    ['psi7', 341550071728321n, [10670053n, 32010157n]],
    ['psi13', 3317044064679887385961981n, [1287836182261n, 2575672364521n]],
    ['psi12', 318665857834031151167461n, [399165290221n, 798330580441n]],
  ];
  for (const [name, n, factors] of psi) {
    const prod = factors.reduce((a, b) => a * b, 1n);
    console.log(`  ${name} = ${n}: passes [${show(n)}]; factors ${factors.join(' x ')} ${prod === n ? 'multiply back (composite proven)' : 'DO NOT multiply back (factorisation not verified)'}`);
  }
  for (const [n, want] of [[2n ** 127n - 1n, true], [2n ** 521n - 1n, true], [2n ** 128n + 1n, false]]) {
    const all = bases.every((a) => B.strongProbablePrime(n, a));
    console.log(`  ${n === 2n ** 128n + 1n ? '2^128+1' : (n === 2n ** 127n - 1n ? '2^127-1' : '2^521-1')}: passes all 13 bases = ${all}`);
    if (all !== want) fail(`known value ${n}`);
  }
}

// F. Quiz brute answers vs closed forms on seeded samples
console.log('F. Quiz Q1-Q9 brute answers vs closed forms, 2,000 seeded samples per type');
{
  const s = t0(); const rnd = B.mulberry32(20261129);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const small = B.primesBelow(60).filter((x) => x > 2);
  let n = 0;
  for (let i = 0; i < 2000; i++) {
    let p = pick(small), q = pick(small); if (p === q) continue; if (p > q) [p, q] = [q, p];
    const N = p * q, phi = (p - 1) * (q - 1);
    let e = 3 + Math.floor(rnd() * (phi - 4)); while (B.gcdBinary(e, phi) !== 1) e++; if (e >= phi) continue;
    const W = phi, H = e, m = Math.floor(rnd() * N);
    const qq = Math.floor(W / H), A0 = Math.floor(rnd() * 50), B0 = 1 + Math.floor(rnd() * 50);
    const d = B.dEuler(e, phi), dP = d % (p - 1), dQ = d % (q - 1), c = B.modPowNum(m, e, N);
    const m1 = B.modPowNum(c, dP, p), m2 = B.modPowNum(c, dQ, q);
    const qInv = B.dEuler(q % p, p), h = (((qInv * (m1 - m2)) % p) + p) % p;
    const checks = [
      ['Q1', B.quiz.Q1(W, H), qq], ['Q2', B.quiz.Q2(W, H), W % H], ['Q3', B.quiz.Q3(A0, B0, qq), A0 + qq * B0],
      ['Q4', B.quiz.Q4(e, phi), d], ['Q5', B.quiz.Q5(e, p, q), true],
      ['Q6', B.quiz.Q6(p, q), ((p - 1) * (q - 1)) / B.gcdBinary(p - 1, q - 1)],
      ['Q7', B.quiz.Q7(m, e, N), c], ['Q8', B.quiz.Q8(m1, m2, p, q), m2 + h * q],
      ['Q9', B.quiz.Q9(e, p, q), B.fixedPointsFormula(e, p, q)],
    ];
    for (const [name, got, want] of checks) { n++; if (got !== want) fail(`${name} p=${p} q=${q} e=${e}: ${got} vs ${want}`); }
  }
  console.log(`  ${n} comparisons, ${ms(s)}`);
}

console.log(failures === 0 ? 'ALL ORACLE CHECKS PASSED' : `${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
