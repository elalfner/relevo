# Design

## Context

`go-local.mjs` (around line 287) keeps `{turns, cost, tokens}` of `answer.usage` in `totals.json` via `state.totals`, dropping `cached`, `agents`, `models`, `replicas` and `quota` that `readUsage` already computes. `local-status.mjs` rebuilds the usage line from only three fields. `build.json` holds `{issue, changeId, startedAt}` and nothing about who runs the build. `gh` is already called by `go-local.mjs` (`gh auth status`, `gh issue view`).

## Goals / Non-Goals

**Goals:**
- Keep the full usage and the login in the local state (D1, D2, D4, D10); print them in `status`; never fail a build for them (C2).

**Non-Goals:**
- Publishing to the issue, `/relevo:status`, the digest; a new format (D1).

## Decisions

- **`totals.json` holds the usage as `readUsage` returns it** (cost and turns as today, plus `cached`, `subagentTurns`, `agents`, `models`, `replicas`, `quota`). Existing readers read `turns`, `cost` and `tokens` and ignore the rest, so the file stays compatible. Alternative: a second file for the detail (rejected: two files to keep in step, D1).
- **The login goes in `build.json`**, written at the start with `writeBuildStart` (new optional `login`), read with `gh api user --jq .login` through the same `runner.capture` the build already uses. Any failure leaves `login` out. The snapshot exposes it next to `totals`.
- **`status` reuses `usageLine`** with the full `snapshot.totals`, which already renders agents, models, replicas and quota in the language of the project (D1). Only the `local_status` line `{{usage_line}}` is fed more. The login is added as one extra line from a new usage phrase (`run_by`, English and Spanish) only when present.
- **Failures never fail the build (C2)**: reading the login and writing the usage stay in the same guarded paths as the existing state writes; a failure is said once.

## Risks / Trade-offs

- [`totals.json` grows] -> it is a small JSON; replicas and agents are bounded by the run.
- [A reader assumes only three fields] -> additive fields only; tests read the old shape.
- [A quota window of the runner has an unexpected shape] -> `quotaOf` already filters it; `usageLine` skips what is missing.
