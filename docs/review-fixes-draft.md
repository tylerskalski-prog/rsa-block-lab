# Review fixes: replacement text (all applied)

Status: APPLIED, 2026-11-29. Every fix below is now in the plan doc "RSA Block Lab v3 Plan", and gate M0 is closed.
Totals: 54 distinct findings (1 Blocker, 19 Major, 28 Minor, 6 Nit). All are Fixed except R2-11 (Nit, still Open): the NIST examples page is not reachable from the cloud session.
Fix helpers F1–F3 applied the R1, R2 and R3 fixes in their own sections; they are summarised at the end of this file.
This file keeps the R4 and R2 text as it was drafted, as the record.

## R4 fixes

### R4-02: new acceptance row (Testing → Acceptance criteria)
| AC19 | F26 Live lab, decision 5 | Atlas p < q < 300 returns 10,407,066 runs and per-M exhaustive M = 99,380,952 returns 29,807,999 values; both report progress at least every 250 ms, show n and elapsed time, and Cancel stops within 250 ms; counts equal the oracle (`tests/oracles/run-all.js`) |

### R4-03: new suite row (Testing → Unit suites) and AC updates
| T11c scene counts | Scene matches the ledger | For every step of every key with p < q < 100 (both modes): square tiles drawn = q when q ≤ 12, else 3 tiles + a deck labelled q − 3; sliver width = r; Slot A tower = A cubes; Slot B tower = old A grey + q × old B green; the gold d block appears only on step K. Expected values come from `tests/oracles/brute.js` |
- AC05 pass condition, append: "; T11c passes".
- AC17 pass condition, prepend: "T11 and T11c pass;".

### R4-05 / R4-06 / R4-07 / R4-15: Delivery → Stages
- Stage A, append: "`node --version` must report 18 or newer. `py -c \"import mimetypes; print(mimetypes.guess_type('sw.js'))\"` must print a JavaScript type; otherwise stop and report."
- Stage C: replace `node --test tests\` with "`node --test` (no argument; it finds `tests\*.test.js`. Passing the folder name fails on Node 22)".
- Stage D, replace the action text with: "Dry run prints the exact command. After \"install\", **you** run it in your own PowerShell window: `py -m http.server 8765 --bind 127.0.0.1 --directory C:\Users\Owner\izzguol\collections\projects\rsa-block-lab`. Open `http://127.0.0.1:8765` in Edge → ⋯ → Apps → Install, close the app once, then press Ctrl+C. Izzguol re-hashes the folder before and after and reports any change."
- Architecture → Build outputs, zip row: "Zip root = the contents of `dist/local/` (so `index.html` is at the root), plus `python/`, `tests/` and `README.md` beside it. `SHA256SUMS` lists root-relative paths. The service-worker precache excludes `tests/` and `python/`."

### R4-09: section references
Replace "(5.1)" with "(Math core, 5.1)", "in 7" with "in Lessons and quiz", and "section 13" with "Risks, open items and decisions".

### R4-10: AC10, append
"; tapping a shortened number shows the full digit string; the Install button appears only when `beforeinstallprompt` fires (present on localhost, absent on `file:///`)".

### R4-11: T3, append
"Warning flags: over all keys p < q < 100 the e² ≡ 1 (mod λ) flag fires exactly where a brute check says so; a constructed pair with |p − q| below the bound triggers the close-prime warning; e = 3 without padding shows its warning."

### R4-12: T5, append
"Square-and-multiply rows end at `modPow(b, x, n)` for every b, x < 64, n < 256; the shown multiplication count = (bitLength(x) − 1) + (popcount(x) − 1); the lap count = ⌊mᵉ / N⌋ exactly whenever mᵉ has at most 15 digits."

### R4-13: T4 pass condition, replace
"`tests/oracles/v2_digest.py` imports the unchanged v2 file and writes one line `p,q,e,d,c,m` per (key, e) with primes p < q < 100, 1 < e < φ, gcd(e, φ) = 1 and m = 2 mod N, sorted by p, q, e (156,219 lines). The Node suite writes the same lines from the v3 core; the two SHA-256 digests must match."

### R4-14: phone check and smoke strings
- AC18, replace "The phone check passes" with: "On the phone, signed in to the private link: preset 3 then Last » shows d = φ − B = 40 − 17 = 23; m = 200 shows the wrap note → 35; the theme switch works; the 3D scene orbits; a quiz score survives a reload".
- M6 deliverables, append: "the DOM smoke strings for Stage C (each must appear only in the rendered DOM, never in the source)".

### R4-16 (new): theme contrast (UI → Theme tokens)
- `--accent` light #2F6FE0 → #2D69D5 (4.53:1 on bg, 5.13:1 on surface, white text on it 5.13:1)
- `--cut` light #D8402F → #C73B2B (4.53:1 / 5.14:1)
- New token `--border-ui`: light #868B8F (3.44:1 on surface), dark #62686F (3.05:1 on surface) for input and control borders. `--line` stays for decorative rules only.

## R2 fixes (pending R2's source re-check)

- R2-01, T2: replace (b) and (c) with "(b) the strong-probable-prime routine called directly with base 2: Carmichaels 561 … 825265 fail, spsp(2) 2047 … 8321 pass. (c) The full `isPrime` path rejects ψ₅ = 2,152,302,898,747 and ψ₇ = 341,550,071,728,321 (all prime factors above 2000), with the exact passing bases from the oracle run."
- R2-02, 5.9 decode, step 0 (new): "Reject unless len(C) = k and 0 ≤ c < N." Appendix C: two new rows ("ciphertext length ≠ k", "ciphertext ≥ N"). T7, append: "c + N and a (k+1)-byte input both fail."
- R2-03, Security: intro "verifies every file's SHA-256 before caching it" → "checks every file's SHA-256 before caching it, which detects a corrupt or partial install (not tampering by a server on the same origin)". Service worker step 1, append "Fetch with `{cache: 'reload'}`." About panel (F34): "hashes the cached bytes live and compares them with the Stage A `SHA256SUMS`". Threat table: new row "Another program serves 127.0.0.1:8765 later | It could replace sw.js and storage; serve only during install, stop at once, uninstall to reset".
- R2-04, 5.10: "(which may be missing on `file:///`)" → "(which is missing in non-secure contexts; Chromium treats `file:///` as secure; Edge is checked at M5)".
- R2-05, Risks: record "`blob:` Worker (code shipped as a string in a classic script)" as the first fallback, then 50 ms chunks.
- R2-06, Storage: add "On `file:///` every local page shares one storage origin; nothing secret is stored there."
- R2-07, 5.2: "40 random bases in [2, n − 2], drawn by rejection sampling from `crypto.getRandomValues`. A composite passes all 40 with probability at most 4⁻⁴⁰ = 2⁻⁸⁰."
- R2-09, Threat table: new row "While the local server runs it lists the served folder to any local page | Serve only the app folder; stop right after install".
- R2-10, 5.3: "Key generation requires an odd e ≥ 3."
- R2-11, T6: cite a source per vector.

## Applied by fix helpers F1–F3 (summary)

- **Blocker R1-01 / R2-12:** 13 bases (2–41) below ψ₁₃ = 3,317,044,064,679,887,385,961,981. The real ψ₁₂ = 318,665,857,834,031,151,167,461 is a must-reject test case.
- **Math core:**
  - Miller–Rabin bases by rejection sampling; the bound is worded as "a composite passes with probability ≤ 2⁻⁸⁰".
  - FIPS 186-5 A.1.1 / A.1.3 cited; odd e ≥ 3; redraw caps of 5·nlen and 10·nlen; e < M in the active mode.
  - Non-negative residue in CRT.
  - OAEP decode checks len(C) = k and c < N, returns one generic error, and has no timing difference.
- **3D:**
  - Camera corrected: right-handed orthonormal basis, face shown iff n·w > 0.
  - Draw order only over pairs whose screen outlines overlap, then a topological sort.
  - Per-scene budget of 63 boxes.
- **Platform:**
  - `blob:` Worker with a 50 ms chunk fallback.
  - `./` precached; install fetches with `{cache:'reload'}`; the hash check is described as detecting corruption, not tampering.
  - 127.0.0.1:8765 used everywhere.
- **Delivery:**
  - You run the Stage D server yourself.
  - `node --test` with no argument.
  - The zip root holds `index.html`; Stage A has the MIME and Node ≥ 18 checks.
- **Tests:**
  - T2 calls the strong-probable-prime routine directly and must reject ψ₅, ψ₇ and the real ψ₁₂.
  - T7 rejects c + N and a (k+1)-byte input.
  - T11 tests full scenes against a z-buffer; new T11c checks the scene against the ledger.
  - New AC19 covers the Live lab.
- **Tokens:** `--accent` #2D69D5, `--cut` #C73B2B, and a new `--border-ui`. All 20 checked pairs pass WCAG AA.
