# M1 API contract: RSA Block Lab core

This contract is binding for every M1 helper. The spec it implements is the plan doc "RSA Block Lab v3 Plan" (Math core 5.1–5.10, Lessons and quiz, Testing T1–T9, Appendix A and C). Where this file and the plan disagree, the plan wins; report the disagreement and do not guess.

## Rules for every core file

- Classic script, no ES modules. Use the same IIFE pattern as `js/core/bigmath.js`: attach to `root.RBL.<name>`, and set `module.exports = api` when `module` exists.
- Read dependencies at call time through `root.RBL.<dep>`, never at load time. `tests/load.js` loads the files in this order: bigmath, sha256, primes, machine, rsa, oaep, text, quiz.
- All integers are BigInt. `Number` is allowed only for loop counters, bit and byte lengths, digit counts, and the exhaustive-distribution fast path (M < 2⁵³).
- No `Math.random`, `eval`, `new Function`, `fetch`, `XMLHttpRequest`, `document` or `window` in core files. Randomness comes from `RBL.bigmath.randomBytes`, `randomBits`, `randomBelow` and `randomBetween`; the quiz PRNG is the one exception.
- Errors that the UI shows are returned as data: `{ ok: false, errors: [{ field, code, message, fix }] }`. Messages follow Appendix C. Throw only on programmer errors, such as wrong argument types.
- Tests use `node:test` and `node:assert/strict`, live in `tests/tN-<name>.test.js`, and load the core with `const RBL = require('./load')`. `node --test` with no argument must find them. A suite must finish in 60 s or less in the cloud session.

## bigmath (done; see `js/core/bigmath.js`)

`parseUInt`, `bitLength`, `byteLength`, `popcount`, `digits`, `mod` (non-negative residue), `abs`, `gcd`, `lcm`, `egcd` → `{g, x, y}`, `modInv` (→ null when no inverse), `modPow`, `i2osp`, `os2ip`, `randomBytes`, `randomBits`, `randomBelow`, `randomBetween`, `shorten`.

## sha256 (helper H5): `js/core/sha256.js`

- `sha256(bytes: Uint8Array) → Uint8Array(32)`, synchronous, FIPS 180-4.
- `utf8(str) → Uint8Array` (TextEncoder) and `hex(bytes) → string` (lowercase).

## primes (helper H2): `js/core/primes.js`

- `SMALL_PRIMES`: Number[], the 303 primes below 2000.
- `DET_BASES = [2n,3n,5n,7n,11n,13n,17n,19n,23n,29n,31n,37n,41n]` and `PSI13 = 3317044064679887385961981n`.
- `trialDivision(n) → 'prime' | 'composite' | 'unknown'`. Decides every n < 2000², and reports n itself as prime when n is one of the small primes.
- `strongProbablePrime(n, a) → boolean`: one strong test, odd n ≥ 5, 2 ≤ a ≤ n − 2.
- `isPrime(n, opts?) → { prime, proven, method: 'trial' | 'deterministic' | 'probabilistic', rounds }`. Below PSI13 it uses the 13 fixed bases and returns proven = true. At or above PSI13 it uses 40 bases drawn by rejection sampling from [2, n − 2] and returns proven = false. `opts.rounds` defaults to 40.
- `generateKeySync(nlen, e, mode, opts?) → { ok: true, p, q, stats: { candidates, trialRejects, mrRounds, ms } } | { ok: false, errors }`. Rules from 5.3:
  - nlen is even, 16 ≤ nlen ≤ 4096; e is odd and ≥ 3.
  - Each prime has b = nlen/2 bits with the top two bits and bit 0 set, and gcd(e, prime − 1) = 1.
  - Redraw caps: 5·nlen for p, 10·nlen for q. q ≠ p. |p − q| > 2^(b−100) when b > 100.
  - e < M for the active mode ('phi' | 'lambda'); otherwise q is redrawn, and that counts toward q's cap.
  - `opts.onProgress(stats)` is optional.
- `generateKeySteps(nlen, e, mode)`: a generator that yields progress and finally returns the same result as `generateKeySync`. The UI drives it in 50 ms chunks, or a blob Worker drives it.

## machine (helper H3): `js/core/machine.js`

- `run(M, e) → { steps, K, g, d, next }`, for any 1 < e < M.
  - Each step: `{ k, W, H, q, r, Aold, Bold, A, B, s, t, R: [[s_{k-1}, t_{k-1}], [s_k, t_k]], P: 2×2 product of Q_k…Q_1 }`, all BigInt.
  - `g` = gcd. `d = null` unless g = 1; then d = B_K for even K and M − B_K for odd K.
  - `next = { q, t, B }`: the would-be step K+1, used for I6 (|t| = M and B = M when g = 1).
- `checkInvariants(M, e, result) → { ok, failures: [{ k, invariant, detail }] }`. I1–I5 at every step; I6 and the bound B_K ≤ (M−1)/2 once at the end; also e·d ≡ 1 (mod M).
- `stepCount(M, e) → Number` (fast Number path when M < 2⁵³, BigInt otherwise).
- `distribution(M, opts?) → { n, sum, mean, min, max, odd, hist }`. Exhaustive over every coprime e with 1 < e < M. Valid only when M ≤ 10⁸; for larger M return `{ ok: false, code: 'over-ceiling' }`. `opts.onProgress` and `opts.signal` are optional.
- `distributionSteps(M)`: generator version for chunking.
- `atlas(P, mode, opts?)`: exhaustive over every key with primes p < q < P (P ≤ 300) and every coprime e. Returns `{ runs, hist, maxBoverM }`.

## rsa (helper H4): `js/core/rsa.js`

- `deriveKey(p, q, e, mode) → { ok: true, key } | { ok: false, errors }`.
  - Validation follows the 5.4 order and the Appendix C messages: integers ≥ 2 → both prime (via `RBL.primes.isPrime`) → p ≠ q → M ≥ 3 → 1 < e < M → gcd(e, M) = 1, with the nearest coprime e offered as the fix.
  - `key = { p, q, e, N, phi, lambda, g, mode, M, d, dPhi, dLambda, dP, dQ, qInv, bitsN, digitsN, flags: { ownExponentLambda, closePrimes, eIsThree }, fixedPoints, machine }`.
  - `machine` is `RBL.machine.run(M, e)`, and d must come from it; assert that it equals `modInv(e, M)`.
  - `closePrimes` only when b > 100. `dP`/`dQ`: a zero becomes p − 1 or q − 1 (only when p = 2 or q = 2).
- `wrapMessage(m, N) → { m, wrapped }`; `encrypt(m, key) → c`; `decrypt(c, key) → m`.
- `crt(c, key) → { dP, dQ, qInv, m1, m2, h, m }`, with h computed through `RBL.bigmath.mod`, so it is never negative.
- `powSteps(b, x, n) → { bits, rows: [{ i, bit, sq, after }], squarings, multiplies, result }`. squarings = bitLength(x) − 1; multiplies = popcount(x) − 1.
- `lapCount(m, e, N)`. If mᵉ has at most 2,000 digits: `{ exact: true, power, laps: power / N, landing }`. Otherwise `{ exact: true | false, digits | digitsLo, digitsHi }`, using the interval method in 5.6; the m = 10^j case is exact.
- `fixedPointCount(e, p, q) → BigInt`.
- `nearestCoprime(e, M) → BigInt | null`.

## oaep (helper H5): `js/core/oaep.js`

- `HLEN = 32`, `lHash()` = SHA-256 of the empty string.
- `mgf1(seed, len) → Uint8Array`.
- `encode(M: Uint8Array, k, opts?) → { ok, EM, trace: { lHash, PS, DB, seed, dbMask, maskedDB, seedMask, maskedSeed } }`. Errors: `message too long` when mLen > k − 66; `k too small` when k < 66. `opts.seed` is for tests only.
- `decode(EM, k) → { ok, M, error: 'decryption error', detail: 'Y' | 'lHash' | 'separator' }`. `detail` exists for teaching; the real path reports only `error`.
- `encrypt(M, key) → { ok, C: Uint8Array(k), c, trace }`.
- `decrypt(C, key) → { ok, M, error, detail }`. Checks first: k ≥ 66, C.length = k, c < N (RFC 8017 §7.1.2 steps 1b, 1c, 2b). The work done must not depend on which check failed after the RSA step.

## text (helper H6): `js/core/text.js`

- `alphabetFor(N) → { name: 'ascii95' | 'az27', K, encode(ch) → Number | null, decode(v) → string } | null`.
- `perChar(str, key) → { alphabet, rows: [{ ch, m, c, back, fixed }], dropped, repeats: [{ ch, count }] }`.
- `toBlocks(str, k) → [{ len, x }]` (UTF-8, blocks of k − 1 bytes) and `fromBlocks(blocks) → string`. Leading 0x00 bytes must survive.
- `toyPad(m, K, N) → { x, r, R, bits }`, needing R = ⌊N/K⌋ ≥ 2; `toyUnpad(x, K) → m`.

## quiz (helper H6): `js/core/quiz.js`

- `prng(seed: Number) → { next() → uint32, int(lo, hi) → Number }` (mulberry32).
- `newSeed()`: 32 bits from `RBL.bigmath.randomBytes`.
- `TYPES = ['Q1', …, 'Q9']` (the plan's quiz table).
- `generate(type, difficulty: 'easy' | 'medium' | 'hard', seed) → { type, difficulty, seed, given, answer, solution: [string] }`. `answer` is a BigInt, or a boolean for Q5. The same seed must give the same question.
- `check(question, input) → { correct, expected }`. `input` is a string parsed with `parseUInt`, or a boolean for Q5.

## Test suites (owner → file)

| Suite | Owner | File |
|---|---|---|
| T1 bigmath | done | `tests/t1-bigmath.test.js` |
| T2 primes | H2 | `tests/t2-primes.test.js` |
| T3 machine | H3 | `tests/t3-machine.test.js` |
| T4 parity | H4 | `tests/t4-parity.test.js`. Builds the 156,219 `p,q,e,d,c,m` lines from the v3 core and asserts SHA-256 = `e19032147a95c757aea59d6b1b2482c8567f8b6066b0f2e57b2861012e99a71f`; also runs `tests/oracles/v2_digest.py` when Python is available, skipped otherwise |
| T5 rsa | H4 | `tests/t5-rsa.test.js` |
| T6 sha256 | H5 | `tests/t6-sha256.test.js` |
| T7 oaep | H5 | `tests/t7-oaep.test.js` |
| T8 text | H6 | `tests/t8-text.test.js` |
| T9 quiz | H6 | `tests/t9-quiz.test.js` |

The pass conditions are in the plan's unit-suite table. Expected values come from `tests/oracles/brute.js` wherever possible, never from the code under test.
