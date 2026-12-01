# RSA Block Lab

RSA Block Lab is an offline, installable web application for teaching the RSA public-key cryptosystem. It presents the derivation of the private exponent as a physical process: the extended Euclidean algorithm is rendered as the repeated slicing of a rectangular board into squares, together with two counter towers whose heights record the running coefficients. The application also covers encryption and decryption, decryption by the Chinese Remainder Theorem (CRT), textbook and padded encodings (including RSAES-OAEP with SHA-256), a set of lessons, and a generated quiz.

The guiding principle of the project is that every value the application displays is either computed exactly from the current inputs or measured on the user's device at the moment it is shown. The application contains no hard-coded statistics and no floating-point approximations of exact quantities.

> **Scope notice.** RSA Block Lab is a teaching instrument. Its arithmetic is not constant-time, and it must not be used to protect real data.

---

## Contents

1. [Project status](#1-project-status)
2. [Repository layout](#2-repository-layout)
3. [Quick start](#3-quick-start)
4. [Architecture](#4-architecture)
5. [Core API reference](#5-core-api-reference)
6. [Mathematical foundations](#6-mathematical-foundations)
7. [Exact-arithmetic policy](#7-exact-arithmetic-policy)
8. [Verification](#8-verification)
9. [Measured performance](#9-measured-performance)
10. [Security model and limitations](#10-security-model-and-limitations)
11. [Delivery to a Windows workstation](#11-delivery-to-a-windows-workstation)
12. [Design record](#12-design-record)
13. [Items not yet verified](#13-items-not-yet-verified)
14. [Licence](#14-licence)

---

## 1. Project status

Development proceeds through eight milestones, each closed by a gate with explicit exit criteria. The authoritative plan is the Claude Docs document *RSA Block Lab v3 Plan*; this README summarises it and records the state of the code.

| Milestone | Scope | Exit criterion (gate) | Status |
|---|---|---|---|
| **M0** Plan | Specification, peer review, decisions | Review closed with no open Blocker or Major findings; decisions 1–6 answered | **Closed** (2026-11-29) |
| **M1** Math core | `js/core/*.js` and unit suites T1–T9 | T1–T9 pass; v2 parity digest matches; exhaustive invariant run has zero failures | **Closed** (2026-11-30); see Section 8 for the evidence |
| M2 | Application shell, Keys view, Machine view (3D scene) | T10, T11 and T11c pass; all colour pairs meet WCAG AA | **Built and checked in the development environment** (2026-12-01): T10, T11, T11c pass; browser check passes. Not yet checked on the owner's devices. |
| M3 | Crypto view and Text view | OAEP interoperates with Node `crypto` at 1024, 2048 and 4096 bits | **Built and checked in the development environment** (2026-12-01) |
| M4 | Lessons, quiz, Live lab | AC09 and AC19 pass | **Built and checked in the development environment** (2026-12-01): T12 passes; every lesson checkpoint and 21 quiz questions checked in the browser |
| M5 | Progressive web app and build | Installs from `http://127.0.0.1:8765` and reloads offline | **Built and checked in the development environment** (2026-12-01): service worker installs and the app reloads offline; `dist/local` is 351 KB |
| M6 | Verification | Playwright suite, screenshots, re-measured performance | Not started |
| M7 | Release | Private link, archive, `SHA256SUMS`, Izzguol handoff | Not started |

### Milestone M1 progress

On 2026-11-30, `node --test` (no directory argument) ran 97 tests in 51.5 s: the 96 tests of suites T1–T9 and the README/API consistency check. All 97 passed, with none failed or skipped. The independent oracle run (`node tests/oracles/run-all.js`) passed. Both parity scripts printed 156,219 lines and the digest `e19032147a95c757aea59d6b1b2482c8567f8b6066b0f2e57b2861012e99a71f`, and `node tests/oracles/provenance.js` reproduced every figure in Sections 6.5, 6.6 and 8.3.

| Module | File | Suites | State |
|---|---|---|---|
| Integer arithmetic | `js/core/bigmath.js` | T1 | Complete; verified |
| Primality and key generation | `js/core/primes.js` | T2 | Complete; verified |
| Block machine | `js/core/machine.js` | T3 | Complete; verified |
| RSA key model and operations | `js/core/rsa.js` | T4, T5 | Complete; verified |
| SHA-256 | `js/core/sha256.js` | T6 | Complete; verified |
| RSAES-OAEP | `js/core/oaep.js` | T7 | Complete; verified |
| Text encodings and toy padding | `js/core/text.js` | T8 | Complete; verified |
| Quiz generation | `js/core/quiz.js` | T9 | Complete; verified |

"Verified" means that the coordinator re-ran the suite independently after the implementing helper reported, and that the file passed a scan for prohibited APIs (Section 10.2).

---

## 2. Repository layout

```text
rsa-block-lab/
├── README.md                     This document
├── js/core/                      Pure computational core (no DOM access)
│   ├── bigmath.js                Exact BigInt arithmetic and helpers
│   ├── primes.js                 Trial division, Miller–Rabin, key generation
│   ├── machine.js                Block machine (extended Euclid), invariants, exhaustive runs
│   ├── rsa.js                    Key model, encryption, CRT, flags
│   ├── sha256.js                 FIPS 180-4 SHA-256
│   ├── oaep.js                   RFC 8017 RSAES-OAEP with SHA-256 and MGF1
│   ├── text.js                   Alphabets, UTF-8 blocks, toy random padding
│   └── quiz.js                   Seeded question generation and checking
├── tests/
│   ├── load.js                   Loads the core in browser order for Node
│   ├── t1-bigmath.test.js … t9-quiz.test.js     Unit suites (node:test)
│   └── oracles/                  Independent brute-force reference implementations
├── python/
│   └── rsa_block_simulator.py    Version 2 command-line simulator (unchanged reference)
└── docs/
    ├── m1-api.md                 Binding API contract for milestone M1
    ├── handoff-rsa-block-lab-v3.md   Draft delivery handoff (completed at M7)
    └── review-fixes-draft.md     Record of the peer-review corrections
```

The application (`index.html`, `css/`, `js/app.js`, `js/ui/`, `manifest.webmanifest`, `sw.js`, `icons/`) and the build script (`tools/build.js`) are complete as of 2026-12-01. `node tools/build.js` writes `dist/local/`, `dist/artifact/`, `SHA256SUMS` and `dist/rsa-block-lab-v3.0.0.zip`; `dist/` is not committed.

---

## 3. Quick start

The commands below assume Windows PowerShell. They need Node.js 18 or later and, for the parity check, Python 3.8 or later.

```powershell
cd C:\path\to\rsa-block-lab

# Run every unit suite. Do not pass a directory argument: on Node 22,
# "node --test tests\" fails with "Cannot find module".
node --test

# Run one suite
node --test tests\t3-machine.test.js

# Independent oracles and the version 2 parity digest
py -I tests\oracles\v2_digest.py
node tests\oracles\parity_digest.js
node tests\oracles\run-all.js
```

The two parity commands must print identical output:

```text
lines 156219
sha256 e19032147a95c757aea59d6b1b2482c8567f8b6066b0f2e57b2861012e99a71f
```

---

## 4. Architecture

### 4.1 Design constraints

| Constraint | Rationale |
|---|---|
| No third-party code and no build-time dependencies | Removes supply-chain risk; every algorithm can be audited in this repository. |
| Classic scripts rather than ES modules | Browsers refuse module imports from `file:///`, and the application must run when opened directly from disk. |
| A pure core with no DOM access | The same files run unchanged in the browser and under Node's test runner. |
| Exact arithmetic throughout | See Section 7. |

### 4.2 Module pattern

Each core file is a classic script that wraps itself in an immediately invoked function, attaches its interface to a single global namespace, `RBL`, and also assigns `module.exports` when it runs under Node:

```js
(function (root) {
  'use strict';
  const api = { /* exported functions */ };
  root.RBL = Object.assign(root.RBL || {}, { bigmath: api });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

A module reads its dependencies through `root.RBL.<name>` at call time, never at load time, so files do not depend on one another's evaluation order. The browser loads the core in the order `bigmath`, `sha256`, `primes`, `machine`, `rsa`, `oaep`, `text`, `quiz`. The file `tests/load.js` reproduces that order for Node.

### 4.3 Run modes

The finished application runs in three ways. All three use the same source files.

| Capability | Opened from disk (`file:///`) | Installed from `http://127.0.0.1:8765` | Private claude.ai link |
|---|---|---|---|
| All views and computations | Yes | Yes | Yes |
| Own window and Start-menu entry | No | Yes | No |
| Offline use | Yes (local files) | Yes (service-worker cache) | No |
| Background computation | `blob:` Worker; 50 ms chunks as fallback | Worker | Worker |

A Worker loaded from a sibling file is refused on `file:///` (SecurityError, verified in Chromium 158), whereas a Worker built from a `blob:` URL runs under the application's Content Security Policy. Consequently, the build embeds worker code as a string.

---

## 5. Core API reference

All integers are `BigInt`. A function that can fail because of user input returns `{ ok: false, errors: [{ field, code, message, fix }] }` rather than throwing; exceptions are reserved for programming errors such as an argument of the wrong type. The full contract appears in `docs/m1-api.md`.

### 5.1 `RBL.bigmath`

| Function | Description |
|---|---|
| `parseUInt(str)` | Parses a non-negative decimal integer; single spaces or underscores between digits are accepted. Returns `null` for any other input. |
| `bitLength(n)`, `byteLength(n)`, `popcount(n)`, `digits(n)` | Size measures of an integer. |
| `mod(a, n)` | The non-negative residue in `[0, n)`. JavaScript's `%` operator truncates toward zero and can return a negative value. |
| `abs(a)` | The absolute value of a `BigInt`. |
| `gcd(a, b)`, `lcm(a, b)`, `egcd(a, b)` | Greatest common divisor, least common multiple, and the extended form `{ g, x, y }` with `a·x + b·y = g`. |
| `modInv(a, n)` | The inverse of `a` modulo `n`, or `null` when `gcd(a, n) ≠ 1`. |
| `modPow(b, x, n)` | Left-to-right binary exponentiation; returns `0n` when `n = 1`. |
| `i2osp(x, len)`, `os2ip(bytes)` | Integer-to-octet-string conversions as defined in RFC 8017, §4. |
| `randomBytes`, `randomBits`, `randomBelow`, `randomBetween` | Uniform random values drawn from `crypto.getRandomValues`; `randomBelow` uses rejection sampling and therefore has no modulo bias. |
| `ratio(num, den)`, `ratioText(num, den, places)` | An exact reduced fraction, and its decimal expansion rounded half away from zero, computed without floating point. |
| `shorten(n)` | The display rule for long numbers, for example `3231700607…9596230656 (617 digits)`, which is 2²⁰⁴⁸. |

### 5.2 `RBL.primes`

| Member | Description |
|---|---|
| `SMALL_PRIMES` | The 303 primes below 2000. |
| `DET_BASES`, `PSI13` | The 13 prime bases 2 through 41, and ψ₁₃ = 3,317,044,064,679,887,385,961,981. |
| `trialDivision(n)` | Returns `'prime'`, `'composite'` or `'unknown'`; it decides every n below 2000². |
| `smallFactor(n)` | The smallest prime factor below 2000, or `null`. |
| `strongProbablePrime(n, a)` | A single strong-pseudoprime (Miller–Rabin) round with base `a`. |
| `isPrime(n, opts)` | Returns `{ prime, proven, method, rounds }`. Below ψ₁₃ the 13 fixed bases give a proven result; at or above ψ₁₃, 40 rounds with rejection-sampled bases give a probable result. |
| `generateKeySync(nlen, e, mode, opts)` | Generates a key pair; returns `{ ok, p, q, stats }`. |
| `generateKeySteps(nlen, e, mode, opts)` | The same computation as a generator that yields progress, so the interface can run it in 50 ms slices or inside a Worker. `opts.signal` cancels it. |

### 5.3 `RBL.machine`

| Function | Description |
|---|---|
| `run(M, e)` | The complete trace of the block machine for `1 < e < M`. Each step records `W, H, q, r, Aold, Bold, A, B, s, t`, the coefficient matrix `R` and the product matrix `P`; the result also gives `K`, `g`, `d` and the hypothetical step `next`. |
| `checkInvariants(M, e, result)` | Verifies invariants I1–I5 at every step and I6, the bound and `e·d ≡ 1 (mod M)` once at the end. |
| `stepCount(M, e)` | The number of steps K, computed in exact `Number` arithmetic when M < 2⁵³ and in `BigInt` otherwise. |
| `distribution(M, opts)` | An exhaustive census over every coprime e with 1 < e < M, for M ≤ 10⁸. It returns `n`, `sum`, `min`, `max`, `odd`, `hist`, the exact mean `meanExact = { num, den }` and its rounded text `meanText`. |
| `distributionSteps(M)` | The generator form of `distribution`. |
| `atlas(P, mode, opts)` | An exhaustive census over every key with primes p < q < P (P ≤ 300) and every coprime e. It returns `runs`, `hist`, `maxB`, `maxM`, the exact fraction `maxBoverM` and `maxBoverMText`. |

### 5.4 `RBL.rsa`

| Function | Description |
|---|---|
| `deriveKey(p, q, e, mode)` | Validates the inputs in the order of the plan's Section 5.4: integers of at least 2, both prime, distinct, M ≥ 3, 1 < e < M, and gcd(e, M) = 1. The first failure is reported with the error codes `not-integer`, `too-small`, `not-prime`, `same-prime`, `no-usable-e`, `e-range` and `e-not-coprime`, together with a suggested correction such as the nearest primes or the nearest coprime exponent. On success it returns the full key: N, φ, λ, M, d (taken from the block machine and asserted equal to e⁻¹ mod M), dP, dQ, qInv, sizes, flags and the fixed-point count. Inputs may be `BigInt`, safe-integer `Number` values or decimal strings; the mode defaults to `'phi'`. |
| `wrapMessage(m, N)` | Reduces m modulo N and adds an explanatory note when wrapping occurs. |
| `encrypt(m, key)`, `decrypt(c, key)` | mᵉ mod N and cᵈ mod N. |
| `crt(c, key)` | Decryption in Garner's form, returning dP, dQ, qInv, m₁, m₂, h and m. The value h is always a non-negative residue. |
| `powSteps(b, x, n)` | The rows of left-to-right square-and-multiply, with exact counts of bitLength(x) − 1 squarings and popcount(x) − 1 multiplications. |
| `lapCount(m, e, N)` | The exact number of full laps ⌊mᵉ / N⌋ when mᵉ has at most 2,000 digits. Beyond that, the digit count is bracketed by exact fixed-point bounds; the case m = 10ʲ is exact, with e·j + 1 digits. |
| `fixedPointCount(e, p, q)` | (1 + gcd(e − 1, p − 1))·(1 + gcd(e − 1, q − 1)). |
| `nearestCoprime(e, M)` | The exponent nearest to e that is coprime to M and lies in (1, M), or `null`. |

The flags are `ownExponentLambda` (e² ≡ 1 mod λ, meaning that e serves as its own decryption exponent modulo λ), `closePrimes` (|p − q| ≤ 2^(b−100), evaluated only when b > 100, where b is the larger prime's bit length) and `eIsThree`.

### 5.5 `RBL.sha256`

| Function | Description |
|---|---|
| `sha256(bytes)` | The 32-octet SHA-256 digest of a `Uint8Array`, as defined in FIPS 180-4. It is synchronous and therefore does not depend on `crypto.subtle`. |
| `utf8(str)`, `hex(bytes)` | Conversion helpers: the UTF-8 octets of a string, and the lowercase hexadecimal text of an octet array. |

### 5.6 `RBL.oaep`

| Function | Description |
|---|---|
| `HLEN` | The SHA-256 output length, hLen = 32 octets. |
| `lHash()` | SHA-256 of the empty label L, returned as a fresh copy on each call. |
| `mgf1(seed, len)` | The mask generation function MGF1 with SHA-256 (RFC 8017, Appendix B.2.1). |
| `encode(M, k, opts)`, `decode(EM, k)` | EME-OAEP encoding and decoding (§7.1.1 step 2 and §7.1.2 step 3). Decoding performs the same work whichever check fails. |
| `encrypt(M, key)` | RSAES-OAEP-ENCRYPT (§7.1.1). It rejects a message with mLen > k − 2hLen − 2 = k − 66 as `message too long` (step 1b), and otherwise returns the ciphertext as exactly k octets, together with a full trace for teaching. The separate error `k too small` for k < 66 is an addition of this application for teaching: the RFC has no such encryption step, because for k < 66 the bound k − 66 is negative and every message already fails step 1b. |
| `decrypt(C, key)` | RSAES-OAEP-DECRYPT (§7.1.2). It rejects a ciphertext whose length is not k octets (step 1b), k < 2hLen + 2 = 66 (step 1c), and a ciphertext representative c ≥ N (step 2b, through RSADP §5.1.2 step 1), all before any decoding. Every failure is reported as the single generic error `decryption error`; the field `detail` exists only for the teaching view. |

### 5.7 `RBL.text`

| Function | Description |
|---|---|
| `alphabetFor(N)` | Printable ASCII (space = 0 through `~` = 94) when N ≥ 95; A–Z with space (space = 0, A = 1 through Z = 26) when 27 ≤ N < 95; `null` otherwise. |
| `perChar(str, key)` | Encrypts each character independently, reporting dropped characters, repeated characters and fixed points. |
| `toBlocks(str, k)`, `fromBlocks(blocks)` | UTF-8 encoding in blocks of k − 1 octets. Each block records its length, so leading zero octets survive the round trip. |
| `toyPad(m, K, N)`, `toyUnpad(x, K)` | Illustrative randomised padding x = m + K·r with 0 ≤ r < R = ⌊N / K⌋. The randomness is reported exactly as R together with the whole-bit bounds ⌊log₂ R⌋ and ⌈log₂ R⌉. |

### 5.8 `RBL.quiz`

| Function | Description |
|---|---|
| `prng(seed)` | The mulberry32 generator. It is used only to generate questions, never for keys. |
| `newSeed()` | A 32-bit seed drawn from the secure random source. |
| `TYPES` | The question types Q1–Q9. |
| `generate(type, difficulty, seed)` | A question, its exact answer and a worked solution; the result is deterministic for a given seed. |
| `check(question, input)` | Grades a response and returns the expected answer. |

The test `tests/readme-api.test.js` fails if the names in the first column of any table in this section differ from the module's actual exports.

---

## 6. Mathematical foundations

### 6.1 Key model

For distinct primes p and q:

```text
N = p·q,   φ = (p − 1)(q − 1),   g = gcd(p − 1, q − 1),   λ = φ / g,   M ∈ {φ, λ}
d = e⁻¹ mod M,   dP = d mod (p − 1),   dQ = d mod (q − 1),   qInv = q⁻¹ mod p
```

Because φ and λ have the same prime divisors, gcd(e, φ) = 1 if and only if gcd(e, λ) = 1. The choice of mode therefore affects only the range condition 1 < e < M.

### 6.2 The block machine

The machine begins with a W × H = M × e board and the counters (A₀, B₀) = (0, 1). At each step k it removes q_k = ⌊W / H⌋ squares, leaving a sliver of width r_k = W − q_k·H; the sliver is then rotated to form the next board, H × r_k. The machine stops when r_k = 0, at which point H = gcd(M, e). The counters and the signed coefficients evolve as follows:

```text
A_k = B_{k−1}          B_k = A_{k−1} + q_k·B_{k−1}
s_k = s_{k−2} − q_k·s_{k−1}        t_k = t_{k−2} − q_k·t_{k−1}
with (s₋₁, s₀) = (1, 0) and (t₋₁, t₀) = (0, 1)
```

### 6.3 Invariants

| | Statement | Justification |
|---|---|---|
| I1 | r_k = s_k·M + t_k·e | The coefficients satisfy the same linear recurrence as the remainders. |
| I2 | \|t_k\| = B_k | Proved jointly with I3 by induction. Because t_{k−2} and t_{k−1} have opposite signs, \|t_k\| = \|t_{k−2}\| + q_k·\|t_{k−1}\|, which is exactly the recurrence for B. |
| I3 | sign(t_k) = (−1)^k | Proved jointly with I2: t₁ = −q₁ < 0, and each later step preserves alternation. |
| I4 | s_{k−1}·t_k − s_k·t_{k−1} = (−1)^k | R_k = S_k·R_{k−1}, where det S_k = −1 and R₀ = I. |
| I5 | (B_k, A_k)ᵀ = P_k·(1, 0)ᵀ with det P_k = (−1)^k | P_k = Q_k ⋯ Q₁, where Q_i = [[q_i, 1], [1, 0]] and det Q_i = −1. |
| I6 | A hypothetical step K + 1 gives \|t_{K+1}\| = M and B_{K+1} = M | From r_{K+1} = 0 it follows that t_{K+1}·e = −s_{K+1}·M. I4 makes s_{K+1} and t_{K+1} coprime, and because gcd(e, M) = 1, t_{K+1} = ±M. |

**Private exponent.** When the machine halts with r_K = 1, row K reads 1 = s_K·M + t_K·e. Hence d = t_K mod M, which equals B_K when K is even and M − B_K when K is odd.

**Bound.** B_K ≤ (M − 1) / 2, so d always lies in [1, M − 1]. By I6 and the counter recurrence, M = |t_{K−1}| + q_{K+1}·B_K. Here q_{K+1} = r_{K−1} ≥ 2, because the remainders strictly decrease to r_K = 1, and |t_{K−1}| ≥ 1. Therefore M ≥ 1 + 2·B_K.

All six invariants and the bound hold without exception across the exhaustive census in Section 8.3.

### 6.4 Primality testing

Trial division by the 303 primes below 2000 decides every n < 2000² directly. Above that limit:

- **n < ψ₁₃ = 3,317,044,064,679,887,385,961,981.** Strong tests to the 13 bases 2 through 41 give a proven answer (Sorenson and Webster, 2015, arXiv:1509.00864, Theorem 1.1). Twelve bases do not suffice: ψ₁₂ = 318,665,857,834,031,151,167,461 = 399,165,290,221 × 798,330,580,441 passes every base from 2 to 37 and fails only at base 41.
- **n ≥ ψ₁₃.** Forty rounds are run with bases drawn uniformly from [2, n − 2] by rejection sampling, following FIPS 186-5, Appendix B.3.1, steps 4.1–4.2. By the Monier–Rabin theorem, an odd composite n > 9 passes all forty rounds with probability at most 4⁻⁴⁰ = 2⁻⁸⁰.

### 6.5 Key generation

Key generation follows FIPS 186-5, Appendix A.1.3, and applies the criteria of A.1.1, items 2(b) through 2(d):

- Each prime has b = nlen / 2 bits, with the top two bits and the least significant bit set. This guarantees that N has exactly nlen bits and that p ≥ 1.5·2^(b−1) > √2·2^(b−1).
- The public exponent is odd and at least 3, and gcd(e, p − 1) = gcd(e, q − 1) = 1.
- Candidates are redrawn at most 5·nlen times for p and 10·nlen times for q.
- The primes satisfy q ≠ p and, when b > 100, |p − q| > 2^(b−100).
- The public exponent must satisfy e < M in the active mode. In λ mode at small sizes this condition can fail: with e = 65537 it fails for 39 of 7,750 prime pairs at 24 bits, 25 of 25,651 at 26 bits, 5 of 92,665 at 28 bits and 0 of 309,291 at 30 bits. (The pairs are all p < q of b-bit primes with the top two bits set and gcd(65537, p − 1) = 1; reproduced by `node tests/oracles/provenance.js`.) When it fails, q is redrawn.

Keys shorter than 2048 bits, and exponents below 2¹⁶, do not conform to FIPS 186-5. The application offers them for teaching and labels them accordingly.

### 6.6 Decryption by the Chinese Remainder Theorem (Garner's form)

```text
m₁ = c^dP mod p,   m₂ = c^dQ mod q,   h = qInv·(m₁ − m₂) mod p,   m = m₂ + h·q
```

The quantity m₁ − m₂ may be negative, so h must be computed as a non-negative residue (`bigmath.mod`). Using JavaScript's `%` directly gives an incorrect m in 1,138,675 of 2,430,562 cases, whereas the non-negative residue gives none. The case set is every ordered pair of distinct primes p, q ≤ 31, every e with 3 ≤ e < φ and gcd(e, φ) = 1, and every message 0 ≤ m < N. It is reproduced by `node tests/oracles/provenance.js`.

### 6.7 RSAES-OAEP with SHA-256

With hLen = 32 and an empty label, RFC 8017 imposes two distinct length conditions.

| Operation | RFC 8017 step | Condition rejected | Error |
|---|---|---|---|
| Encryption | §7.1.1, step 1b | mLen > k − 2hLen − 2, that is, mLen > k − 66 | `message too long` |
| Decryption | §7.1.2, step 1c | k < 2hLen + 2, that is, k < 66 | `decryption error` |

Decryption also rejects a ciphertext that is not k octets long (§7.1.2, step 1b) and a ciphertext representative c ≥ n (§7.1.2, step 2b). At k = 66 (N of 521 to 528 bits), only the empty message can be encrypted; a message of at least one octet requires k ≥ 67, that is, N ≥ 529 bits.

```text
DB = lHash ‖ PS ‖ 0x01 ‖ M        (k − 33 octets)
maskedDB   = DB ⊕ MGF1(seed, k − 33)
maskedSeed = seed ⊕ MGF1(maskedDB, 32)
EM = 0x00 ‖ maskedSeed ‖ maskedDB
```

---

## 7. Exact-arithmetic policy

Every quantity that the application displays as a result is exact.

| Quantity | Representation |
|---|---|
| Integers of any size | `BigInt` |
| Step counts below 2⁵³ | `Number`, which is exact here because every intermediate value is bounded by M |
| Mean step count | A reduced fraction (`meanExact`) together with correctly rounded text (`meanText`) |
| Maximum ratio B / M | A reduced fraction (`maxBoverM`) together with correctly rounded text |
| Entropy of toy padding | The exact count R and the integer bounds ⌊log₂ R⌋ ≤ log₂ R ≤ ⌈log₂ R⌉ |
| Number of digits in mᵉ | Computed exactly when mᵉ has at most 2,000 digits; otherwise bracketed by BigInt fixed-point bounds, which is exact whenever both bounds agree |
| Timings | Measured with `performance.now()` and reported with their sample size n |

Floating-point arithmetic appears only where a result is not displayed: in loop bounds, in the quiz generator's internal random draws, and, from milestone M2 onward, in pixel coordinates.

---

## 8. Verification

### 8.1 Unit suites

Each suite takes its expected values from an independent source (a sieve, the oracles in `tests/oracles/`, or Node's `crypto` module) and never from the code under test. The times below are wall-clock times for each file run alone (`node --test tests\<file>`) on 2026-11-30 in the development environment.

| Suite | Scope | Principal checks | Result |
|---|---|---|---|
| T1 | `bigmath` | `modPow` checked exhaustively for b, x < 64 and n < 256; the `egcd` identity for 10⁵ random pairs of up to 4096 bits; `modInv` for every a < n ≤ 300; I2OSP/OS2IP for every length from 0 to 600 octets; 10⁶ draws from `randomBelow`; exact `ratioText` checked against long division | 9 of 9 pass (46.4 s) |
| T2 | `primes` | Agreement with a sieve for every n < 10⁶; the strong test called directly on Carmichael numbers and on strong pseudoprimes to base 2; rejection of ψ₅, ψ₇ and the true ψ₁₂; ψ₁₃ rejected through the random-base path; Mersenne primes 2¹²⁷ − 1 and 2⁵²¹ − 1; generated keys checked against every rule in Section 6.5 | 13 of 13 pass (3.3 s) |
| T3 | `machine` | Every key with primes p < q < 100 in both modes (156,219 keys in φ mode and 54,119 in λ mode): I1–I6, the bound and e·d ≡ 1 (mod M); histograms and maxima equal to the oracle; exhaustive distributions for M = 40, 8448 and 10⁶ | 11 of 11 pass (2.5 s) |
| T4 | `rsa` parity | The 156,219 lines `p,q,e,d,c,m`, produced by `deriveKey`, `encrypt` and `decrypt`, reproduce the version 2 digest exactly; the Python reference is also run and compared when available | 4 of 4 pass (1.7 s) |
| T5 | `rsa` | Every key with N ≤ 300 in both modes round-trips for every message, directly and by CRT; the fixed-point formula is checked against direct counts for all 141,086 (key, e) pairs with N < 2000; square-and-multiply is checked exhaustively for b, x < 64 and n < 256; lap counts, including the m = 10ʲ case; the warning flags over all 210,338 keys with p < q < 100; every validation error of Appendix C | 12 of 12 pass (11.9 s) |
| T6 | `sha256` | Four standard vectors and 5,000 random inputs, compared with Node `crypto` | 4 of 4 pass (0.2 s) |
| T7 | `oaep` | Every message length from 0 to k − 66 at 1024, 2048 and 4096 bits, interoperating in both directions with Node `privateDecrypt` and `publicEncrypt`; single-octet tampering, c + N and wrong-length inputs all rejected | 15 of 15 pass (20.6 s) |
| T8 | `text` | Alphabet thresholds; round trips; UTF-8 including four-octet sequences; leading zero octets; 1,000 toy-padding draws per key | 8 of 8 pass (0.1 s) |
| T9 | `quiz` | 10,000 questions per type checked against the brute-force oracle; seed replay | 20 of 20 pass (8.8 s) |

### 8.2 Parity with version 2

`tests/oracles/v2_digest.py` imports the unmodified version 2 simulator (SHA-256 `8348f614…27dc`) and emits one line per pair (key, e) with primes p < q < 100, 1 < e < φ and gcd(e, φ) = 1. The Node oracle produces the same text independently. Both print 156,219 lines with the digest `e19032147a95c757aea59d6b1b2482c8567f8b6066b0f2e57b2861012e99a71f`. Suite T4 confirms that the version 3 core reproduces this digest exactly.

### 8.3 Exhaustive census

| Census | Size | Outcome |
|---|---|---|
| All keys with primes p < q < 100, φ mode | 156,219 keys; 966,377 machine steps | No invariant failures; maximum B/M = 4223/8448 |
| All keys with primes p < q < 100, λ mode | 54,119 keys; 293,549 machine steps | No invariant failures; maximum B/M = 1967/3936 |
| Every coprime e for M = 99,380,952 | 29,807,999 values | Exact mean 14.9865 |
| Atlas for p < q < 300 | 10,407,066 runs (φ) and 3,618,908 runs (λ), 14,025,974 in total | Counts agree with the plan |

Every figure in this table is recomputed from the version 3 core by `node tests/oracles/provenance.js`, which also recomputes the figures in Sections 6.5 and 6.6 and exits with an error if any of them differs from this README. Its run on 2026-11-30 reproduced all 19 figures in 10 s.

---

## 9. Measured performance

The timings below were produced by `node tests/oracles/bench.js` on 2026-11-30 in the development environment (Node 22.23.5, Linux, four virtual CPUs). The script uses the version 3 core. Timings vary with the machine and its load, so a re-run reproduces the procedure rather than the exact figures. The application itself re-measures on the user's device, and milestone M6 records the results for the target personal computer and telephone.

| Operation | Result |
|---|---|
| Key pair, N = 2048 bits (`primes.generateKeySync`) | Median 253 ms (range 200–382 ms, n = 6) |
| Key pair, N = 4096 bits | Median 2,116 ms (range 1,352–2,385 ms, n = 3) |
| Decryption, 2048 bits, direct cᵈ mod N (`rsa.decrypt`) | Median 9.52 ms (range 9.25–10.0 ms, n = 20) |
| Decryption, 2048 bits, CRT (`rsa.crt`) | Median 2.85 ms (range 2.78–3.14 ms, n = 20); ratio of medians 3.34 |
| Block machine with full trace, 2048-bit φ, random e (`machine.run`) | Median 1.79 ms (range 0.70–3.66 ms, n = 20) for a median of 1,181 steps |
| Every coprime e for M = 99,380,952 (`machine.distribution`) | 7.4 s (n = 1) |
| Atlas for p < q < 300, φ mode (`machine.atlas`) | 1.53 s (n = 1) |

An earlier set of figures, measured on 2026-11-29 with standalone scripts that are not part of this repository, has been withdrawn, because those figures could not be reproduced from the repository.

---

## 10. Security model and limitations

### 10.1 Scope

The application processes no real secrets. It makes no network requests, collects no analytics, and stores only preferences, quiz progress and completed lessons in `localStorage`. Primes, private exponents, messages and padding seeds remain in memory for the session alone. `BigInt` arithmetic is not constant-time, and the application is therefore unsuitable for protecting real data.

### 10.2 Coding rules

The core contains no `eval`, no `new Function`, no `document.write`, no `Math.random`, and no `fetch` or `XMLHttpRequest`. Every completed module has been scanned for these constructs. From milestone M2 onward, the assignment of `innerHTML` is confined to a single escaping helper.

### 10.3 Integrity of the installed application

The service worker compares the SHA-256 digest of every file with its build manifest before caching it. This check detects a corrupt or partial installation. It does not prevent tampering by a server that later occupies the same origin, because the manifest is delivered from that origin. The About panel therefore recomputes the digests of the cached files and compares them with the `SHA256SUMS` file verified at delivery.

---

## 11. Delivery to a Windows workstation

Delivery to the target workstation is performed by the local assistant (Izzguol) in four stages. Each stage begins with a dry run and proceeds only on the owner's typed approval. The complete procedure appears in `docs/handoff-rsa-block-lab-v3.md`.

| Stage | Action | Proceeds on | Reversal |
|---|---|---|---|
| A. Verify | Compare the SHA-256 digest of the archive and of every file with `SHA256SUMS`; run read-only environment checks (Node 18 or later, Python, browser path, MIME type for `sw.js`). | Review of the report | None required |
| B. Copy | Extract into the vault and commit only the named paths with `git commit -- <paths>`. | "commit" | `git revert` |
| C. Check | Run `node --test`, the Python self-test, the parity digests and a headless DOM check. | "run" | None required (only a temporary profile is written) |
| D. Install (optional) | The owner runs `py -m http.server 8765 --bind 127.0.0.1` in their own window, installs the application from Edge, and stops the server with Ctrl+C. | "install" | Uninstall at `edge://apps` |

---

## 12. Design record

### 12.1 Decisions (answered 2026-11-29)

| No. | Decision | Resolution |
|---|---|---|
| 1 | Application name | RSA Block Lab |
| 2 | Telephone access | Private claude.ai link; a public offline host may be considered separately later |
| 3 | Installation on the personal computer | Approved, through a local server run by the owner |
| 4 | Scope | All planned feature groups, delivered with the mathematical core first |
| 5 | Ceiling for exhaustive computation | M ≤ 10⁸ for the per-M distribution; p < q < 300 for the atlas |
| 6 | Meaning of "full 3D" | Genuine three-dimensional boxes, an orthographic camera with orbit, rendered as SVG without a WebGL library |

### 12.2 Peer review

Four independent reviewers examined the plan before implementation began: mathematics and proofs (R1), cryptographic standards and security (R2), feasibility and architecture (R3), and traceability and delivery (R4). After duplicates were merged, the review produced 54 distinct findings: 1 Blocker, 19 Major, 28 Minor and 6 Nit. Each Blocker and Major finding was reproduced independently before it was accepted. All findings are resolved except R2-11, a Nit, which remains open because the NIST example page cannot be reached from the development environment.

The Blocker concerned the constant used for deterministic primality testing. The value originally cited as ψ₁₂ is in fact ψ₁₃, and the true ψ₁₂ is a composite number that passes all twelve bases from 2 to 37. As planned, the twelve-base test would have reported that composite as proven prime. The corrected design uses thirteen bases.

---

## 13. Items not yet verified

- Behaviour in Microsoft Edge on Windows. The Content Security Policy, Worker and storage behaviour have been verified in Chromium 158 only.
- The MIME type that Python's `http.server` assigns to `.js` files on the target workstation. On Windows this comes from the registry, and a service-worker script served as `text/plain` would be refused.
- Frame rate on a telephone, the first-load time, and all timings on the target hardware.
- Behaviour on iOS.
- Which of the four SHA-256 test vectors appear in NIST's official example set (finding R2-11).

---

## 14. Licence

No licence has been chosen. All rights are reserved by the repository owner.
