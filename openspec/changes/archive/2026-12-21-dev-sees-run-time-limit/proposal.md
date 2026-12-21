## Why

In `go`, the developer agent learns about the time limit of the run only when a tool call is refused at the hard stop (#281). The article "Unhobbling agent harnesses" recommends showing an agent the real limits it should plan around and saying whether to use the resources it has. The developer should know the clock, use the time it has, and use the clock only to avoid starting a full test run that cannot end in time.

## What Changes

- `scripts/run-budget.mjs check` (through `budgetStatus`) also prints the UTC time of the minutes limit and of the hard stop, the same ones the time guard enforces (`runClock`); `null` when the limits cannot be read (`known: false`).
- `skills/go/SKILL.md` and `skills/go/references/qa-run.md`: every launch of `relevo:dev` in build, fix, replica and integrate mode inside `go` gets those two times in its prompt when `check` knows them, on Claude Code and on Antigravity. No other agent gets them.
- `agents/dev.md`: "The time limit of the run" says that a cut loses no work (checkpoint and resume), to use the time it has instead of wrapping up early, to read the current time with `date`, and not to start the full test run when it judges it cannot end before the hard stop, saying so in its report.
- `docs/execution.md` and `docs/execution.es.md`: the section on limits says the developer receives both times and that a cut loses no work.
- Not changed: `limits.run_max_minutes` (default 50), the time guard hook, `/relevo:fix` and `/relevo:review` (no times), QA lenses and orchestrator (no times), the single-agent evaluation (no dependency).

## Capabilities

### New Capabilities

### Modified Capabilities
- `go`: the developer launched by `go` receives the time of the minutes limit and of the hard stop, and its instructions tell it how to use them.

## Impact

- `scripts/lib/run-budget.mjs`, `scripts/run-budget.mjs` and `tests/run-budget.test.mjs`.
- `agents/dev.md`, `skills/go/SKILL.md`, `skills/go/references/qa-run.md`, and the rendered Antigravity copies (checked by the existing render tests).
- `docs/execution.md`, `docs/execution.es.md`.
- Constraint C1: protected paths, credential scan, restricted files, closed tool lists, untrusted content rule, labels, hard stop and cost and turn limits do not change.
- Related: #221.
