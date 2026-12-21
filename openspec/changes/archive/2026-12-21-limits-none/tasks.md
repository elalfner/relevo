# Tasks

## 1. Configuration

- [x] 1.1 In `scripts/lib/config.mjs`, accept the word `none` in `limits.run_max_turns` and `limits.run_max_cost` (loaded as `null`), keep 100 for an empty or absent turn limit, keep the cost limit required with `claude`, refuse `0`, other words and `none` in `run_max_minutes` / `run_max_tokens`, naming the setting; verify with config tests for each edge case of the issue

## 2. Run flags and the workflow

- [x] 2.1 In `scripts/lib/run-flags.mjs`, leave out `--max-turns` / `--max-budget-usd` when the limit is `none`; verify with a test of each combination and the local build
- [x] 2.2 In `scripts/go-plan.mjs` and `templates/workflows/relevo-go.yml`, write the turn and cost limits of the decision as outputs of `decide` and build `claude_args` from them and removing the hand-written numbers and the comment about them (the version stamp of the template is set at release); verify with a workflow test that the template has no literal limit and the arguments follow `relevo.yml`, and update the test that compared the numbers
- [x] 2.3 In `scripts/lib/plan.mjs` and `scripts/lib/plan-files.mjs`, carry `none` in the decision of a run; verify with a plan test

## 3. Guards

- [x] 3.1 In `scripts/lib/run-budget.mjs`, `scripts/run-budget.mjs`, `scripts/lib/run-usage.mjs` and `skills/go/SKILL.md`, treat `none` in the turns as no turn check while the time check still stops; verify with a budget test with more than 100 subagent turns
- [x] 3.2 In `scripts/agent-guard.mjs`, `scripts/lib/agent-guard.mjs` and `templates/agents/antigravity-step.yml`, do not stop for steps when the turns are `none`, keeping `run_max_tokens`; verify with guard tests for both limits
- [x] 3.3 In `scripts/lib/resume-gate.mjs`, `scripts/resume-progress.mjs`, `scripts/lib/messages.mjs` and `scripts/lib/next-step.mjs`, let a recorded limit changed to `none` allow the resume and show no number or request to raise it for a limit that is `none`; verify with resume and message tests, including the run stopped by time with both limits off

## 4. Init and doctor

- [x] 4.1 In `scripts/lib/init.mjs`, `scripts/lib/init-local.mjs` and `skills/init/SKILL.md`, ask one question (with limits or without limit), explain what stops a run without limit, suggest by credential (unknown → with limits), write `none` for "without limit" and leave an existing `relevo.yml` alone; verify with init tests for each scenario and edge case, including that the file validates
- [x] 4.2 In `scripts/lib/doctor.mjs`, warn when `limits.run_max_cost` is `none` and the cloud builds with an API key; verify with doctor tests for API key, subscription and no credential

## 5. Documentation

- [x] 5.1 Update `templates/relevo.yml` and the pages that say every unattended run has a cost or turn limit (`docs/configuration`, `execution`, `security`, `commands`, `guide` and any other found with `grep -rn "cost limit\|turn limit\|run_max_" docs`), English and Spanish, and add an entry to `CHANGELOG.md`; verify with `grep` that no page claims a limit without mentioning `none`

## 6. Integration

- [x] 6.1 Run the project's test suite and `openspec validate limits-none --strict`; verify both pass
