'use strict';
/* Re-measures the timings in README Section 9 with the v3 core.
 * Run: node tests/oracles/bench.js     (about 30 s on the cloud session)
 * Timings vary by machine and load; each result prints its sample size n, median, min and max. */
const RBL = require('../load.js');
const { primes: PR, rsa: RS, machine: MC, bigmath: B } = RBL;

const now = () => Number(process.hrtime.bigint()) / 1e6;
function stats(label, xs, extra) {
  const s = [...xs].sort((a, b) => a - b);
  const f = (x) => x.toFixed(x < 10 ? 2 : 0);
  console.log(`${label}: median ${f(s[s.length >> 1])} ms (range ${f(s[0])}-${f(s.at(-1))} ms, n = ${s.length})${extra || ''}`);
  return s[s.length >> 1];
}

console.log(`node ${process.version}, ${require('os').cpus().length} CPUs, ${new Date().toISOString()}`);

const keys = {};
for (const [nlen, n] of [[2048, 6], [4096, 3]]) {
  const t = [];
  for (let i = 0; i < n; i++) {
    const t0 = now(); const k = PR.generateKeySync(nlen, 65537n, 'phi'); t.push(now() - t0);
    if (!k.ok) throw new Error('keygen failed: ' + JSON.stringify(k.errors));
    keys[nlen] = k;
  }
  stats(`key pair, N = ${nlen} bits`, t);
}

const g = keys[2048], key = RS.deriveKey(g.p, g.q, 65537n, 'phi');
if (!key.ok) throw new Error('deriveKey failed');
const K = key.key, plain = [], crt = [];
for (let i = 0; i < 20; i++) {
  const m = B.randomBelow(K.N), c = RS.encrypt(m, K);
  let t0 = now(); const a = RS.decrypt(c, K); plain.push(now() - t0);
  t0 = now(); const b = RS.crt(c, K).m; crt.push(now() - t0);
  if (a !== m || b !== m) throw new Error('round trip failed');
}
const mp = stats('decryption, 2048 bits, direct c^d mod N', plain);
const mc = stats('decryption, 2048 bits, CRT', crt);
console.log(`  ratio of medians: ${(mp / mc).toFixed(2)}`);

const mt = [], steps = [];
for (let i = 0; i < 20; i++) {
  let e; do { e = B.randomBits(2047) | 1n; } while (B.gcd(e, K.phi) !== 1n || e >= K.phi);
  const t0 = now(); const r = MC.run(K.phi, e); mt.push(now() - t0); steps.push(r.K);
}
const ss = [...steps].sort((a, b) => a - b);
stats('block machine, 2048-bit phi, random e', mt, `; steps median ${ss[ss.length >> 1]} (range ${ss[0]}-${ss.at(-1)})`);

let t0 = now(); const d = MC.distribution(99380952);
console.log(`every coprime e for M = 99,380,952: ${((now() - t0) / 1000).toFixed(1)} s (n = 1; ${d.n} values)`);
t0 = now(); const at = MC.atlas(300, 'phi');
console.log(`atlas p < q < 300, phi mode: ${((now() - t0) / 1000).toFixed(2)} s (n = 1; ${at.runs} runs)`);
