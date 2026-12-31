## 1. Behaviour

- [x] 1.1 Add `heldRuns` to `ship-github.mjs` and let `baselineChecks`/`shipDecision` report the checks baseline; verify with tests in `tests/ship-github.test.mjs` and `tests/ship.test.mjs`
- [x] 1.2 Add the `ship_held` and `ship_no_head_ci` messages in English and Spanish; verify with the messages tests
- [x] 1.3 In `ship-unattended.mjs`, separate the checks baseline from the approval baseline, add the verdict over `labelRules` with the held-run wait, keeping App behaviour; verify with one test per scenario of the delta and per edge case of the issue in `tests/ship-unattended.test.mjs`

## 2. Texts and documentation

- [x] 2.1 Correct the texts of C4 (workflow template header, `ship_needs_app`, doctor `ship.app`, `ship.mjs` comment, `docs/execution.md` and `docs/execution.es.md`); verify with `npm test`
- [x] 2.2 Add the "Workflow approval" entry to `GLOSSARY.md` exactly as written in design.md "Documentation from the issue"; verify by reading it

## 3. Review corrections [Iteration 1]

- [x] 3.1 Fix: in verdict, after re-reading the pull request, return the label rules when the decision has no summary (closed or merged during the held-run wait)
- [x] 3.2 Test: the pull request is closed, and merged, during the held-run wait; the comment gives that reason and nothing is merged
- [x] 3.3 Test: ship_without_ci true with a merged head without checks and passing approved checks merges; with an approved head without checks and held runs on the merged head stops with ship_held; verify each fails when its condition is removed
