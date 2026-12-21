## Context

`runClock` (`scripts/lib/time-limit.mjs`) already computes `soft` (minutes limit) and `hard` (hard stop, capped by the job deadline) in epoch ms from the progress folder. `budgetStatus` already calls it, but only exposes `hard_stop_passed`. `go` runs `run-budget.mjs check` before each agent launch (step 3 and in `qa-run.md` before each retry). `agents/dev.md` speaks of the limit only as a refusal at the hard stop.

## Goals / Non-Goals

**Goals:**
- Give `dev` the two UTC times at every launch within `go`, on Claude Code and Antigravity, from one source: the same `runClock` the guard enforces.
- Tell `dev` that a cut is safe, to use its time, and to judge only the full test run.

**Non-Goals:**
- Changing the hook, `run_max_minutes`, QA lenses, orchestrator, `/relevo:fix`, `/relevo:review`, or the evaluation of the single agent.

## Decisions

- **Source of the times: `check` output.** `budgetStatus` adds `soft_limit_at` and `hard_stop_at` (ISO 8601 UTC, `…Z`), taken from `runClock`, and `null` when the clock is null (including `known: false`). The orchestrator already runs `check`, so it needs no new command and reads exactly what the guard enforces (resumed run, earlier job deadline included). Discarded: computing the times in the skill text (would drift from the guard) and injecting from the hook (D20).
- **Where the orchestrator uses them.** In `SKILL.md`, "The budget of the run" says `check` prints both times and that the launches of `relevo:dev` in step 4 (build, replica), the integrate launch and the fix launches of `qa-run.md` run `check` right before and pass both times word for word when they are not `null`; otherwise nothing. The same text renders for Antigravity, so no adapter change is expected; the render tests confirm it.
- **Prompt, not a file.** The times travel in the launch prompt as one line, e.g. `Time limit of this run (UTC): minutes limit <soft_limit_at>, hard stop <hard_stop_at>.`.
- **`dev.md` wording** (D21, D27): a cut loses no work; use the time you have and do not wrap up early; read the time with `date`; the clock only decides whether the full `test` run (compare with the seconds in the receipt, if there is one) can end before the hard stop; if not, do not start it and say so in the report. The existing refusal paragraph stays. No fixed margin.
- **Docs** (D26): one paragraph in "When a run stops at a limit or is cut" of both `docs/execution.md` and `docs/execution.es.md`.

## Risks / Trade-offs

- A visible limit that is too tight can make the agent stop early (builds take 23 to 31.5 minutes of development against a 50-minute limit, #221). The wording in `dev.md` says to use the time, and the checkpoint makes a cut cheap. The limit stays at 50 (D24).
- A model that ignores the times loses nothing: the hook still enforces the hard stop.
