## 1. Behaviour

- [x] 1.1 Add `heldRuns` to `ship-github.mjs` and let `baselineChecks`/`shipDecision` report the checks baseline; verify with tests in `tests/ship-github.test.mjs` and `tests/ship.test.mjs`
- [x] 1.2 Add the `ship_held` and `ship_no_head_ci` messages in English and Spanish; verify with the messages tests
- [x] 1.3 In `ship-unattended.mjs`, separate the checks baseline from the approval baseline, add the verdict over `labelRules` with the held-run wait, keeping App behaviour; verify with one test per scenario of the delta and per edge case of the issue in `tests/ship-unattended.test.mjs`

## 2. Texts and documentation

- [ ] 2.1 Correct the texts of C4 (workflow template header, `ship_needs_app`, doctor `ship.app`, `ship.mjs` comment, `docs/execution.md` and `docs/execution.es.md`); verify with `npm test`
- [ ] 2.2 Add the "Workflow approval" entry to `GLOSSARY.md` exactly as written in design.md "Documentation from the issue"; verify by reading it
