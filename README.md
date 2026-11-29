# RSA Block Lab

An offline RSA teaching app (v3, in planning). It shows the RSA private exponent being built by the extended Euclidean algorithm, drawn as boards and counter towers in a 3D scene. It also covers encryption and decryption, CRT, OAEP padding, lessons and a quiz. Teaching tool only: not for real data.

## Status

- **M0 (plan):** under peer review. The plan is a Claude Docs document, "RSA Block Lab v3 Plan".
- **M1 (math core):** not started; it waits on the M0 gate.

## Contents

| Path | What |
|---|---|
| `python/rsa_block_simulator.py` | The v2 CLI, byte-for-byte unchanged (SHA-256 `8348f614…27dc`). It is the reference the parity test compares against. |
| `tests/oracles/` | Independent brute-force checks and the v2 parity digest. See `tests/oracles/README.md`. |
| `docs/handoff-rsa-block-lab-v3.md` | DRAFT Izzguol handoff; hashes and smoke strings are filled in at M7. |
| `docs/review-fixes-draft.md` | The text of the peer-review fixes. |

## Run the oracles

```powershell
py -I tests\oracles\v2_digest.py
node tests\oracles\parity_digest.js
node tests\oracles\run-all.js
```

The two digests must match. On 2026-11-29 both printed 156219 lines and the SHA-256 `e19032147a95c757aea59d6b1b2482c8567f8b6066b0f2e57b2861012e99a71f`.

No licence has been chosen yet, so all rights are reserved.
