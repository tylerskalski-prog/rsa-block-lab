# Test oracles

These are independent brute-force checks for RSA Block Lab. They are verification tools, not app code. They are written deliberately differently from the planned core (`js/core/*`), so a bug there cannot hide behind the same bug here:

- gcd uses Stein's binary method, not Euclid's remainders.
- Quotient and remainder use repeated subtraction.
- d comes from Euler's theorem (`e^(phi(M)-1) mod M`, totient by trial division) and from direct search.
- lcm comes from searching multiples; CRT from scanning every m; fixed points from direct count.
- Modular powers run right to left.

No dependencies. Node 18+ and Python 3.8+. No `Math.random`; the sampled section uses a seeded mulberry32.

## Files

| File | What it checks |
|---|---|
| `../../python/rsa_block_simulator.py` | Byte-exact copy of v2 (SHA-256 `8348f614cb7c093b701fc09d6df78571d91ffecb2a9df37d79a610d70f8427dc`). Not edited |
| `v2_digest.py` | Imports v2 unchanged and prints the T4 parity digest: one line `p,q,e,d,c,m` per (p, q, e) with primes p < q < 100, 1 < e < phi, gcd(e, phi) = 1, m = 2 mod N, c = m^e mod N, sorted by p, q, e. SHA-256 of the lines, each ending in `\n`. `--out FILE` also writes the lines |
| `parity_digest.js` | The same digest built from the brute-force oracles. Must print exactly what `v2_digest.py` prints |
| `brute.js` | The oracle functions (exported): `dEuler`, `dSearch`, `gcdBinary`, `gcdByTrial`, `lcmBySearch`, `machineTrace`, `checkInvariants` (I1–I6, the bound B_K <= (M-1)/2, the d rule), `sceneExpect` / `checkScene` (per-step squares, sliver, towers A and B, grey = old A, green = q x old B, gold block only on the last step), `fixedPointsCount`, `fixedPointsFormula`, `crtScan`, `strongProbablePrime`, `quiz.Q1`…`quiz.Q9`, `v3_digest(dcm)`, `bruteDcm` |
| `run-all.js` | Runs every check below and exits 1 on any failure |

## Run

```
python -I tests/oracles/v2_digest.py      (Windows: py -I tests\oracles\v2_digest.py)
node tests/oracles/parity_digest.js
node tests/oracles/run-all.js
```

## Results (cloud session, 2026-11-29, Node v22.23.5, Python 3.13.18)

**Parity digest:** both scripts print the same digest.

```
lines 156219
sha256 e19032147a95c757aea59d6b1b2482c8567f8b6066b0f2e57b2861012e99a71f
```

**`run-all.js`:** `ALL ORACLE CHECKS PASSED`, exit 0, about 3 s in total.

| Section | Result |
|---|---|
| A. Exhaustive machine check, phi mode | 156,219 keys, 966,377 scene steps, 0 failures of I1–I6, bound, d rule or scene counts; max B/M 0.49988; d also matched direct search on 8,143 keys with M <= 600; 268 ms |
| A. Step histogram, phi | {1: 945, 2: 3810, 3: 10193, 4: 18010, 5: 25559, 6: 29845, 7: 27239, 8: 20088, 9: 12130, 10: 5577, 11: 2047, 12: 612, 13: 146, 14: 18} |
| A. Exhaustive machine check, lambda mode | 54,119 keys, 293,549 scene steps, 0 failures; max B/M 0.49975; d matched search on 11,537 keys; 81 ms |
| A. Step histogram, lambda | {1: 658, 2: 2690, 3: 5895, 4: 8691, 5: 10684, 6: 10021, 7: 7408, 8: 4610, 9: 2279, 10: 838, 11: 268, 12: 60, 13: 17} |
| B. Parity digest (T4) | Node brute and Python v2 both give 156,219 lines and the digest above |
| C. Fixed points, every key with N < 2000 and every coprime e | 37,471 (key, e) pairs; the formula equals the direct count for all; 2,008 ms |
| D. Round trip and CRT by scanning, every key with N <= 300, every coprime e, every m | 498,337 round trips, all exact; 181 ms. dP = d mod (p-1), replaced by p-1 when 0 (only p = 2), as v2 and the plan do. Without that rule, every p = 2 key fails |
| E. Strong-probable-prime test, prime bases 2–41 | See below |
| F. Quiz Q1–Q9 brute answers vs closed forms | 16,812 comparisons over 1,868 seeded samples (p = q draws skipped), 0 mismatches |

**Section E: prime bases each number passes**

| Number | Passes bases | Note |
|---|---|---|
| Carmichael 561, 1105, 1729, 2465, 6601, 41041, 825265 | none | Fail base 2 |
| Carmichael 2821 | 17 | Fails base 2 |
| Carmichael 8911 | 3, 13, 23, 31, 41 | Fails base 2 |
| spsp(2) 2047 | 2, 11 | |
| spsp(2) 3277 | 2 | |
| spsp(2) 4033 | 2, 17, 19, 23 | |
| spsp(2) 4681 | 2, 19, 23 | |
| spsp(2) 8321 | 2, 23, 41 | |
| psi5 = 2152302898747 = 6763 x 10627 x 29947 | 2, 3, 5, 7, 11, 23, 31, 37 | Passes 2–11, fails 13 |
| psi7 = 341550071728321 = 10670053 x 32010157 | 2, 3, 5, 7, 11, 13, 17, 19 | Passes 2–19, fails 23 |
| psi13 = 3317044064679887385961981 = 1287836182261 x 2575672364521 | all 13 (2–41) | Composite: the factors multiply back. Earlier versions mislabelled this as psi12 (Sorenson & Webster 2015, Thm 1.1) |
| psi12 = 318665857834031151167461 = 399165290221 x 798330580441 | 2–37, fails 41 | Composite: the factors multiply back |
| 2^127 - 1, 2^521 - 1 | all 13 | Prime |
| 2^128 + 1 | not all | Composite |

These numbers matter for T2 (reviewer finding R2-01). The Carmichael and spsp(2) numbers are below 2000², and each has a factor below 2000, so the app's trial division rejects them before Miller–Rabin runs. T2 must therefore call the strong test directly with these numbers, and run the full primality path on psi5, psi7, psi12 and psi13, whose factors are all above 2000.
