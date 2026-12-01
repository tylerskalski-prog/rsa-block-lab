# Session handoff: start here

Read this first in a new session. It replaces the long history of the previous one.

## State (1 December 2026)

| Item | State |
|---|---|
| M0, M1 | Gates passed. PR #1 (`review-closeout`) and PR #2 (`m1-core`) open, not merged. |
| M2–M5 | Complete on branch `m2-app` and checked in the cloud: `node --test` 113/113; `node tests/ui/ui-check.js` 50/50 (6 routes × 4 widths × light/dark, plus service-worker install and offline reload); `node tools/build.js` produces `dist/` (351 KB, under the 400 KB budget). |
| Docs | `README.md`; `docs/RSA-Block-Lab-Technical-Specification.docx` v1.2 (status sections predate M2–M5 completion); `docs/m1-api.md`, `docs/ui-api.md`. |

## Next steps

1. Owner reviews and merges PRs #1 and #2, then a PR for `m2-app`.
2. M6: performance and checks on the owner's own PC (Edge) and telephone; update the Word document's status sections.
3. M7: publish the private claude.ai link; finish `docs/handoff-rsa-block-lab-v3.md` with the zip and file hashes; Izzguol Stages A–D.

## Standing rules (owner's preferences)

- Plain-language progress lines ("doing X, in order to Y"); formal, college-level prose in documents.
- Exact math only: no floats in displayed results, no estimates; every number reproducible by a command.
- Commit with `Co-Authored-By` and `Claude-Session` lines; never force-push; push after every commit (a stop hook enforces this).
- Ask the owner only for decisions that are theirs to make.
