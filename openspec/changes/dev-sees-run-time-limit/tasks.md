## 1. The guard prints the times

- [x] 1.1 In `scripts/lib/run-budget.mjs`, add `soft_limit_at` and `hard_stop_at` (UTC ISO strings, `null` when `runClock` is null or `known` is false) to `budgetStatus`; update the header comment of `scripts/run-budget.mjs`.
- [x] 1.2 In `tests/run-budget.test.mjs`, test: both times equal the ones `runClock` gives; the earlier job deadline wins; `known: false` gives `null`; a resumed folder keeps its first phase as the start.

## 2. The developer and the launches

- [x] 2.1 In `agents/dev.md`, extend "The time limit of the run": a cut loses no work, use the time you have, read the time with `date`, and do not start the full test run when it cannot end before the hard stop (say so in the report). Keep the refusal paragraph.
- [x] 2.2 In `skills/go/SKILL.md`, in "The budget of the run" and the launches of `relevo:dev` in step 4 (build, replica, integrate), run `check` before each launch and give the two times from its output in the prompt when they are not `null`; give them to no other agent.
- [x] 2.3 In `skills/go/references/qa-run.md`, do the same for the launches of `relevo:dev` in fix mode; confirm `fix` and `review` skills give no times.
- [x] 2.4 Render the Antigravity plugin and run its render tests; check the two times appear in the rendered launches and no Claude-only token was added.

## 3. Documentation

- [x] 3.1 In `docs/execution.md`, section "When a run stops at a limit or is cut", say the developer receives the time of the minutes limit and of the hard stop and that a cut loses no work.
- [x] 3.2 Same paragraph in Spanish in `docs/execution.es.md`.

## 4. Verification

- [x] 4.1 Run the full test suite and `openspec validate dev-sees-run-time-limit`.
- [x] 4.2 Note in the pull request that the verification in one real cloud build (the transcript of a `dev` launch shows both UTC times, equal to the hard stop the guard applies) is pending after merge.
