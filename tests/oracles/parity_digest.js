'use strict';
/*
 * Parity digest from the independent brute-force oracles (Node side of test T4).
 * Builds the same lines as tests/oracles/v2_digest.py ("p,q,e,d,c,m" for every
 * p < q < 100, 1 < e < phi, gcd(e, phi) = 1, m = 2 mod N, sorted by p, q, e) and
 * prints the same two lines. The SHA-256 must equal the Python script's.
 *
 * Run:  node tests/oracles/parity_digest.js
 */
const { v3_digest, bruteDcm } = require('./brute.js');

const { lines, sha256 } = v3_digest(bruteDcm);
console.log(`lines ${lines}`);
console.log(`sha256 ${sha256}`);
