## Context

`agents/dev.md` lists today only analysis, tests and format as checks, and ends with a fixed report block. The QA lenses reject what the developer already has rules for (`tests/agents.test.mjs` reads `agents/dev.md` as text to guard its sections). See proposal.md - Why.

## Goals / Non-Goals

**Goals:** one short self-check section in `agents/dev.md` and one report line.

**Non-Goals:** a new agent or launch, any change to the lenses, reserving budget for a retry (D10), integration of the base branch (D11).

## Decisions

- **A section, not a script.** A new section `## Check your own work once` in `agents/dev.md`, after `## Verify as you go`, holds the list and the edge cases (modes, time limit, project rules win, template problems). The files to reread are those of its own report (`Files created` and `Files modified`), so it stays cheap (D4).
- **Report line.** The report block gets `Self-check: <what was checked> -> <what was corrected, or "nothing to correct">`. In integrate mode and after the time limit the line is `skipped`, with the reason.
- **Time limit section** says that a cut run also skips the self-check.
- **Guard in tests.** `tests/agents.test.mjs` asserts the section, its five checks, the modes it excludes and the report line.

## Risks / Trade-offs

- The self-check costs about 0.10 to 0.30 USD per build and may not cut retries → D5 and D12 set the measurement after about 20 builds; it is removed if it does not help.

## Assumptions

- A8: the cost figures are estimates from few runs.

## Documentation from the issue

**First-pass build**:
An issue that reaches `ship` after one build, with no QA retry, no failed build and no fix. A fix for a change the person decided on seeing the result, or for integrating the base branch, does not count against it.
_Avoid_: clean build, green build

## From the issue: Decisions

### D2. What counts as passing the first time
Decided: an issue that reaches `ship` after one build with no QA retry, no failed build and no `fix`; a `fix` for a change decided on seeing the result, or for integrating the base branch, does not count against it.
Why: those two are not mistakes of the agent.

### D4. One short self-check per launch
Decided: a short list taken from real rejections, once at the end of each launch, with no new agent.
Why: it can reread only what it just wrote, so it stays cheap.
Discarded: giving the developer every criterion of the lenses (a longer and more expensive pass).

### D5. It is an experiment
Decided: if retries do not drop after about 20 builds, the self-check is removed.
Why: by estimate, it costs about as many tokens as the retries it may avoid.

### D12. Target
Decided: over the next 20 builds, 85 % pass QA on the first attempt (68 % today, 17 of 25), and fewer than 1 in 10 stop because of a limit, the environment or a file outside the platform.
Why: without a figure the experiment of D5 cannot be judged.

## From the issue: Constraints

- C1: no safety guard (protected paths, credential scan, restricted files) is weakened to save time or tokens.

## From the issue: Code pointers

- `agents/dev.md`: the instructions and the report of the developer agent; today its only checks are analysis, tests and format.
