# Tasks

## 1. Record the phases

- [x] 1.1 `lib/run-budget.mjs` and `run-budget.mjs`: phase lines, `--label`, `--phase`; limits and turns unchanged. Tests.
- [x] 1.2 `preflight.mjs` and `validation-gate.mjs` record their duration, failing open. Tests.
- [x] 1.3 A pure summary of the ledger by phase, with and without tokens, no line for a phase that did not run. Tests.

## 2. Hand-off time

- [x] 2.1 `lib/hand-off.mjs`: runs and waits from label events and fix-run markers, "not recorded" when unknown. Tests with the label history of a failed build, a resume, a fix and a review.
- [x] 2.2 `scripts/hand-off.mjs`: reads timeline and comments with `gh api`, prints work time apart from hand-off time in the configured language, fails open. Tests.

## 3. Messages and skills

- [x] 3.1 `messages.mjs` and `render-message.mjs`: phase lines and the wait line in `built` (en, es), read by the script; fix-run marker in `fix_done` and `build_failed` from `run_started_at`. Tests.
- [x] 3.2 `skills/go` (and `references/qa-run.md`) pass `--label "group <k>"` for developer launches; `skills/fix` notes its start time and passes `run_started_at`.
- [x] 3.3 Add the glossary entry to `GLOSSARY.md` exactly as in "Documentation from the issue".

## 4. Review corrections

- [x] 4.1 Test: an abandoned local build records neither its work nor the hand-off after it (`go-local.mjs`, `messages.mjs`, `hand-off.mjs`).
- [x] 4.2 `skills/fix` posts `fix_stopped` on every stop before the commit. Test.
