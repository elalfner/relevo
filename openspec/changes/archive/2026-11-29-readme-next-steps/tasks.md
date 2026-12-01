# Tasks

## 1. The block on the cover

- [x] 1.1 Add to `tests/docs-claims.test.mjs` the check described in design.md (place, closed `<details>`, one line per hand-off state, command and role equal to `nextStep()`, no line for the other states, every state classified, link to the guide of the language) and verify it fails on the current covers
- [x] 1.2 Add the collapsed section "What comes next at each step" below the hand-off cards of `README.md`, with the nine lines, the sentence about the waits and the link to `docs/guide.md#the-life-of-an-issue`; verify the English part of the new test passes
- [x] 1.3 Add the same section "Qué sigue en cada paso" to `README.es.md`, in the same place, with the link to `docs/guide.es.md#la-vida-de-un-issue`; verify the new test and `tests/readme-sync.test.mjs` pass
- [x] 1.4 Record the change under `[Unreleased]` > `Added` in `CHANGELOG.md` and verify the entry is there

## 2. Integration

- [x] 2.1 Run `npm test` and verify it passes, including `tests/cover.test.mjs` (the section about the logo is still the last `<details>`)
- [x] 2.2 Verify that changing a command in a line of either cover makes the new test fail naming the file and the state, then revert it
