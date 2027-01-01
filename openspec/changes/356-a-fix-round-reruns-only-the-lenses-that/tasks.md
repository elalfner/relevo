# Tasks

## 1. The scripts decide the lenses of a round

- [x] 1.1 `qa-aggregate.mjs` prints `blocked` and gives a held lens the status `KEPT`; verify with tests in `tests/qa-aggregate.test.mjs` (one lens blocked, several, hard rule, rejection with no finding, advisory `bugs` not listed, a pass lists none, a held lens cannot block and needs no report)
- [x] 1.2 `lens-plan.mjs --rerun` holds the lenses that did not block and always keeps `spec`; a held lens is not listed as `SKIPPED` and is in no batch; verify with tests in `tests/lens-plan.test.mjs` (skipped stays skipped, `interface` and `bugs`, empty or unknown name exits 2)

## 2. The procedure of QA

- [x] 2.1 Change `skills/go/references/qa-run.md`: the first round runs all, a retry plans with `--rerun` from `blocked` of the last round that ran lenses (also across a red gate), and the final pass with its budget check, receipt check, no developer attempt, the failure path "QA rejected after the retries" (class `qa-fixable-after-retries`), and the approved commit recorded only after it; verify with a test that reads the text for each rule
- [x] 2.2 Update what else states the old rule (`skills/go/SKILL.md`, `skills/fix/SKILL.md`, `skills/review/SKILL.md` where they say it) and keep the Antigravity rendering working; verify that `npm test` passes, including `tests/adapter-antigravity.test.mjs`
