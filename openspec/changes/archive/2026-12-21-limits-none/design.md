# Design

## Context

See proposal.md - Why. Today the turn and cost limits are numbers in four places: the runner flags (`scripts/lib/run-flags.mjs`, and `claude_args` of `templates/workflows/relevo-go.yml`, which hard-codes `100` and `5`), the budget guard of the subagents (`scripts/lib/run-budget.mjs`, which already skips a limit that is not a positive number), the Antigravity run guard (`scripts/lib/agent-guard.mjs`), and the resume gate (`scripts/lib/resume-gate.mjs`, `scripts/resume-progress.mjs`, which expect numbers). `config.mjs` types the two settings as `int` and `number`. `plan.mjs` already puts `run_max_turns` and `run_max_cost` in the decision of a run.

## Goals / Non-Goals

**Goals:** `none` turns off the turn and cost limits in every place that enforces them (C1, C2, C3), the cloud workflow reads the limits from `relevo.yml` (D6), init and doctor handle the choice (D8, D9, D4), documentation follows (C4).

**Non-Goals:** `none` in the minutes or token limits (D5, D7), new defaults (D3), making a resume cheaper.

## Decisions

- **One representation, `null` after validation (D1, D2)**: a new field type `limit-or-none` in `config.mjs` accepts a positive number or the word `none` (case-sensitive, trimmed) and the loaded config holds `null` for `none`. `run_max_turns` keeps its default 100 when absent or empty; `run_max_cost` stays required with `claude`, and `none` satisfies it. `0`, negatives and other words fail naming the setting; `none` in `run_max_minutes` / `run_max_tokens` keeps failing with their own type. Everything downstream already treats a non-finite number as "not checked" (`run-budget.mjs`, `run-usage.mjs`), so `null` flows through; the places that assume numbers are fixed explicitly below.
- **Flags (C1)**: `runFlags` omits `--max-turns` / `--max-budget-usd` when the value is `null`.
- **Workflow (D6)**: the go-plan `--github-output` step also writes `max_turns` and `max_cost` (empty for `none`), `decide` exposes them as outputs, and `claude_args` is built from them: `${{ needs.decide.outputs.max_turns && format('--max-turns {0}', ...) }}` so an empty value adds nothing. The hand-written `100` / `5` and the "keep the numbers in line" comment go; the template version is bumped so `doctor` and `init` report the older workflow as different. A workflow installed earlier keeps its numbers until init updates it (edge case of the issue). The test that compared the numbers of the template and the function now compares only the tool lists and checks that the template has no literal number.
- **Budget guard (C2)**: `run-budget.mjs` reads `none` from `--max-turns none` and from the config as "no turns limit"; `go` passes the decision's `run_max_turns` value, and SKILL.md of `go` says to pass `none` when the decision has `null`. The minutes check is unchanged.
- **Antigravity guard (C2, D7)**: `scripts/agent-guard.mjs` takes `turns: null` from config; `lower('max-turns', null)` already means a flag can only lower, so a flag still works and `null` with no flag never stops on steps; the tokens limit is untouched.
- **Resume gate (C3)**: the recorded limits (`stalled-marker`) store `none` as `null`/`none`; `stallBlock` treats a recorded numeric limit that is now `none` as raised, and `resume-progress.mjs` accepts `none` in the "every limit is a number" check. `messages.mjs` and `next-step.mjs` list only the limits that are numbers when asking to raise one, and never print `none` as a quantity (the time limit is always a number).
- **Init (D8, D9, D10)**: `init.mjs` and `init-local.mjs` take an `answers.limits` of `with` or `without`; `without` writes `none` in both keys (cost only with `claude`; with Antigravity only, only the turns). The suggestion comes from the credential mode that init already deduces (subscription → without; API key, none or unknown such as `--local` → with, A2). When `relevo.yml` exists the limits are never touched. `skills/init/SKILL.md` words the single question and its explanation.
- **Doctor (D4)**: `doctor.mjs` adds a warning in the execution checks when `limits.run_max_cost` is `none` and the credential mode is `api_key`; no warning for a subscription.

## Risks / Trade-offs

- A project with `none` and an API key has no ceiling on spending → accepted on purpose (D4), with the doctor warning and the init suggestion by credential.
- Older workflows keep numbers and ignore `none` until updated → init updates them and doctor already reports an outdated workflow; documented in the edge cases.
- The Antigravity guard counts steps, not turns: `none` removes that count only; tokens remain the spending limit (D7).
