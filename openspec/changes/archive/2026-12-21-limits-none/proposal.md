# Proposal

## Why

A build is often stopped by its turn limit or its cost limit while it is going well. It ends on `build-failed`, and resuming it spends more usage because everything is read again. A team must be able to turn both limits off for its project, on purpose, while the defaults stay as they are (issue #285).

## What Changes

- `limits.run_max_turns` and `limits.run_max_cost` accept the word `none`, which means no limit. Empty or absent keeps today's behaviour (turns 100; cost required with `claude`). `0` and any other word are refused, and `none` stays refused in `limits.run_max_minutes` and `limits.run_max_tokens`.
- With `none`, a cloud or local run is started without `--max-turns` / `--max-budget-usd`.
- With `none` in the turns, the budget guard of the subagents and the Antigravity run guard do not stop on turns; the time limit and `limits.run_max_tokens` still do.
- The go workflow reads the turn and cost limits from `relevo.yml` (through the decision of the `decide` job) instead of carrying `100` and `5` by hand; a workflow installed by an earlier version keeps its numbers until `/relevo:init` updates it.
- The resume gate treats a limit changed to `none` as raised, and comments and next steps show no number for a limit that is `none`.
- `/relevo:init` asks one question, with limits or without limit, suggests "without limit" for a subscription token and "with limits" for an API key (or when the credential is unknown, as with `--local`), and leaves the limits of an existing `relevo.yml` alone.
- `/relevo:doctor` warns when `limits.run_max_cost: none` and the cloud builds with an API key.
- The documentation (English and Spanish) that says every unattended run has a cost or turn limit is updated.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `configuration`: `none` in the two limits, the validation edge cases, and the mandatory cost limit accepting `none`.
- `go`: flags of a run, the budget guard of subagents, the workflow reading the limits from `relevo.yml`, the single source of the limits, and the resume gate with `none`.
- `agent-adapters`: the Antigravity run guard with `none` in the turns.
- `init-doctor`: the init question about limits, its suggestion by credential, the existing file left alone, and the doctor warning.
- `documentation`: the pages that state that every run has a cost or turn limit.

## Impact

- `scripts/lib/config.mjs`, `run-flags.mjs`, `plan.mjs`, `plan-files.mjs`, `run-budget.mjs`, `run-usage.mjs`, `resume-gate.mjs`, `resume-progress.mjs`, `agent-guard.mjs` (+ `scripts/agent-guard.mjs`), `init.mjs`, `init-local.mjs`, `doctor.mjs`, `messages.mjs`, `next-step.mjs`; `templates/workflows/relevo-go.yml`, `templates/relevo.yml`, `templates/agents/antigravity-step.yml`; `skills/init/SKILL.md`, `skills/go/SKILL.md`; their tests; `docs/` pages in English and Spanish; `CHANGELOG.md`.
- Out of scope: turning off `limits.run_max_minutes` or `limits.run_max_tokens`, changing the defaults, making a resume cheaper.
