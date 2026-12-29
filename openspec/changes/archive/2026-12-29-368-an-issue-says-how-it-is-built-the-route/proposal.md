# Proposal

## Why

Every issue is built the same way: an agent per group of tasks, the gate, the five lenses and the retries. That is too much for a small change. An issue should say how it is built.

## Outcome

An issue with `Route: direct` is built in one developer launch, with the gate and each active lens run once, and an issue without the line is built exactly as before.

## What Changes

- An optional line `Route: direct|pipeline` in the text of an issue; the check of the issue rejects another value and two lines.
- `go` runs a Direct build for `Route: direct`, in the cloud and on a machine, and says so before it starts.
- `/relevo:go <n> --route pipeline|direct` overrides the route for one run on a machine; the issue does not change.
- Glossary entries and a decision record.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `go`: the route of a build and the Direct build.
- `issue`: the `Route:` line and its check.

## Out of scope

- The command `apply` and the review of its result.
- Recommending a route to the person writing the issue.
- Making `check` run the specification lens.
- Changing the workflow files of the repository.

## Impact

`scripts/lib` (a new route reader, the issue check, the planners, the local runner), `scripts/go-plan.mjs`, `scripts/go-where.mjs`, `scripts/go-local.mjs`, `skills/go`, `templates/issue.md`, `GLOSSARY.md`, `docs/adr/`. No dependency changes.
