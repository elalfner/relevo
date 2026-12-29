# Design

## Context

`scripts/lib/run-budget.mjs` keeps `budget.jsonl` in the progress folder (`progressDir()`, which also resolves the local state of a build). The state labels of an issue keep their dates in the GitHub timeline (`repos/{repo}/issues/{n}/timeline`).

## Decisions

- **Ledger.** A phase that is not an agent is a line `{ "phase": "preflight"|"gate"|"ci", "duration_ms", "at" }` in `budget.jsonl`. `readLedger` (turns, limits) must keep ignoring those lines; `readPhaseDurations` reads them. `record` gets `--label <text>` for the developer group (`group 2`) and `record --phase <name> --duration-ms <n>` for a phase.
- `preflight.mjs` and `validation-gate.mjs` record their own duration when there is a progress folder, inside try/catch: they never change their exit code or output for it.
- No step of a build runs CI today, so a build has no CI line; `record --phase ci` accepts it for when one does.
- **Summary.** A pure function sums the lines by phase in the order preflight, developer groups, fix, gate, lenses (spec, security, code, interface, bugs), CI. Repeated attempts of one phase are summed. `render-message.mjs built` reads the ledger itself; nothing the caller passes stands for it (as `qa_record`).
- **Hand-off.** `scripts/lib/hand-off.mjs` is pure: from the label events (configured label names) and the comments it returns the runs and the waits. A run of work goes from `building` labeled to the next `built`, `build-failed` or `needs-spec` labeled. A hand-off goes from `built`, `build-failed`, `needs-spec` or `changes-requested` labeled to the next action: `building` labeled, `in-review` labeled, or the start of a fix run. A fix run is known by the hidden marker `<!-- relevo:fix-run {"started_at":<epoch ms>} -->` of its `fix_done` comment, or of the `build_failed` comment a fix posts; its end is the date of that comment. A label change with no recorded start (a fix before this change) gives "not recorded".
- A local build that died is moved to `build-failed` by the next command, so that label does not date its end. `go-local` posts a comment with `<!-- relevo:run-abandoned -->`, and the reader records neither that run nor the hand-off after it. A `fix` posts `fix_stopped` on every stop between its iteration number and its commit.
- `scripts/hand-off.mjs --issue n --repo owner/name` prints the runs and waits; `render-message.mjs built` adds one line with the total wait before this build, left out when there was none or it cannot be read. A marker is read only from a comment of the login that `gh` posts as or of a bot, so a stranger cannot write figures.
- **Fail open.** Any error in reading figures leaves the lines out.

## Assumptions

- The review hand-off comes after the `built` comment, so it is read with `hand-off.mjs`, not in that comment.
- A files project has no timeline: it shows the phase lines and no hand-off line.
- For #300 and #311, builds and reviews can be split from the labels; their `fix` runs have no recorded start and read as not recorded.
## From the issue: Decisions

### D1. Measure before optimising
Decided: the per-phase figures exist first, and every later change to the speed or the cost of a run is judged against them. #221 is extended with the figures of #300 and #311.
Why: the time of #300 and #311 (about 6 to 7 hours each, with no pull request) was read from comments and could not be split by phase.
Discarded: optimising first from the structure of the plugin (it could improve what does not weigh).

### D7. The record covers the phases that are not agents
Decided: the budget record that already keeps the turns, duration and tokens of each agent also keeps the duration of the phases that are not agents, and one summary line per phase goes in the `built` comment.
Why: preflight, the gate and CI are part of the time of a run and no agent reports them.
Discarded: a separate record for those phases (two places to read for one run).

### D11. Hand-off time apart from work time
Decided: the time between a hand-off and the action of the person it names is recorded apart from the time a run works.
Why: the hours between a failed QA and the next fix of #300 and #311 include the nights, and the plugin cannot tell if it is slow or it is waiting.
Discarded: one elapsed time per issue (it hides which of the two it is).

## From the issue: Constraints

- C1: the comment carries figures only: no code, no findings and no personal data.
- C2: recording or reading the figures never fails a build (the budget guard fails open).
- C3: the comment is written in the language the project configured for its messages.

## From the issue: Code pointers

- `scripts/run-budget.mjs`: records turns, duration and tokens by agent and checks the limits; this is where the phases that are not agents are added.
- `scripts/lib/run-budget.mjs`: the record and the status it computes.
- `scripts/go-local.mjs`: keeps and prints the consumption of a local build.
- `scripts/lib/messages.mjs`: the text of the hand-off comments, where the summary line belongs.

## From the issue: Assumptions

- A3: the comparison in #221 was measured on version 0.16.0, so its figures are a reference and not a current baseline.
- A1: the figures of turns per group of #311 (about 37, 29, 21 and 2, and about 22 for the fix) come from part of the log of that run and are inferred; this issue exists to confirm them.

## Documentation from the issue


- Add these entries to `GLOSSARY.md`, under its existing heading, after the existing ones, exactly as written. They are vocabulary only; nothing else in that file changes.

**Hand-off time**:
The time between a hand-off and the action of the person it names. It is counted apart from the time a run works.
_Avoid_: waiting time, dead time, latency

