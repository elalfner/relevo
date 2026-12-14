# Tasks

## 1. Inputs of a build

- [x] 1.1 In `scripts/lib/lens-eval.mjs`, resolve the `security` and `code` sections of a stack with `stack-profile.mjs --lens`, give each lens its own and the single agent both, named, and drop "There is no stack profile section" from the note; verify with tests of what each of the six reviewers receives
- [x] 1.2 Compose the complete note before the runner, carry it in the call and use it in the estimate; verify with a test that a saved call is reused when nothing changed and runs again when the note, a section or the rules differ
- [x] 1.3 In `scripts/eval-lenses.mjs`, stop with the message when a profile does not resolve, before the confirmation and any call; verify with a test that gives an unknown stack and sees that the runner was never called

## 2. Category priority and one model

- [x] 2.1 Add the priority rule to `SINGLE_PREAMBLE`; verify with a test that the preamble holds it and names no seeded case
- [x] 2.2 Add `--single-model` to `parseArgs`, the estimate, the run, the report and the printed estimate line; verify with tests of one model, both models, a bad value and the option without `--single-agent`

## 3. The two cases

- [x] 3.1 Add `tests/fixtures/lens-defects/code/flutter/future-created-in-build` (bad, good, `case.json`); verify that it loads, that the variants differ only by the fix and that the good one meets the blocking rules `interface-rules.mjs` prints for it
- [x] 3.2 Add `tests/fixtures/lens-defects/code/vue/listener-not-removed` the same way; verify the same
- [x] 3.3 Update the counts of `tests/eval-lenses.test.mjs` for 17 cases; verify that `node scripts/eval-lenses.mjs --single-agent --single-model sonnet --dry-run --out <new folder>` covers 17 cases, spends nothing and names `sonnet` only

## 4. Documentation

- [x] 4.1 Update `docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` (sections, priority rule, `--single-model`, the two cases, the run of 2026-12-13 without sections, saved calls); verify with `tests/readme-sync.test.mjs`
- [x] 4.2 Add the entry under Unreleased in `CHANGELOG.md`; verify that it cites #283

## 5. Integration

- [x] 5.1 Run `npm test` and `openspec validate lens-eval-profile-sections --strict`; both pass
