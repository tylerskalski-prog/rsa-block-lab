# Session handoff: start here

Read this first in a new session. It replaces the long history of the previous one.

## State (30 November 2026)

| Item | State |
|---|---|
| M0 plan | Gate passed. PR #1 (`review-closeout`) open, not merged. |
| M1 math core | Gate passed: 97/97 tests, v2 parity digest `e1903214…a71f`, provenance 19/19. PR #2 (`m1-core`) open, not merged. |
| M2 onward | Branch `m2-app`. Shell built and verified (`index.html`, `css/app.css`, `js/app.js`, `js/ui/dom.js`, `js/ui/store.js`). Partly written and **unverified**: `view-keys`, `view-crypto`, `view-text`, `lessons`, `presets`, `worker`, `svg`, `sw.js`, manifest, icons, `tools/build.js`, `tests/t10…`, `tests/ui/ui-check.js`. **Missing:** `js/ui/scene3d.js`, `view-machine.js`, `view-learn.js`, `view-quiz.js`. |
| Docs | `README.md`; `docs/RSA-Block-Lab-Technical-Specification.docx` v1.2; `docs/m1-api.md`, `docs/ui-api.md` (binding contracts with file ownership). The full plan is the Claude Docs doc "RSA Block Lab v3 Plan". |

## Next steps

1. U1 (Opus): build the 3D renderer and Machine view (`svg.js`, `scene3d.js`, `view-machine.js`, `tests/t11-scene3d.test.js`) per `docs/ui-api.md` and the plan's 3D section. Use the corrected camera from README/plan, the overlap-only draw order, and test T11 + T11c.
2. U4 (Sonnet): `view-learn.js` (with the Live lab) and `view-quiz.js`.
3. Finish and verify U2, U3 and U5's files, then run `node tests/ui/ui-check.js` and `node --test`.
4. Run at most two helpers at a time. Use Sonnet for the main session.

## Standing rules (owner's preferences)

- Plain-language progress lines ("doing X, in order to Y"); formal, college-level prose in documents.
- Exact math only: no floats in displayed results, no estimates; every number reproducible by a command.
- Commit with `Co-Authored-By` and `Claude-Session` lines; never force-push; push after every commit (a stop hook enforces this).
- Ask the owner only for decisions that are theirs to make.
