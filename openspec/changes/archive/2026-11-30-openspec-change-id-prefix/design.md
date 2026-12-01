# Design

## Context

`changeId` in `scripts/lib/branch.mjs` returns `<n>-<slug>` and `branchName` is derived from it. The planners (`plan.mjs`, `plan-files.mjs`) and `go-local.mjs` all call `changeId`.

Checked against the published packages of `@fission-ai/openspec`: 1.0.0, 1.3.0, 1.5.0 and 1.6.0 hold the message `Change name must start with a letter`; 1.7.0, 1.8.0, 1.14.3 and 2.2.0 do not. With 2.2.0, `new change 252-zonas` succeeds, and `validate`, `instructions apply` and `archive` work on it. So the statement of the issue (a rule of 2.2.0, A1: introduced after 1.14) does not hold: the failing run most likely used an OpenSpec of 1.6.0 or older. A letter prefix is valid in all of these versions, so the change still fixes the failure.

## Goals / Non-Goals

**Goals:** new ids that every OpenSpec version accepts; no existing branch or folder stops being found.

**Non-Goals:** renaming existing folders; the rest of the OpenSpec 2.x audit; the workflow pin.

## Decisions

The decisions of the issue hold: `i<n>-<slug>` (D2), the branch keeps its name (D3, D4), lookups accept both forms (D5, D6), a test guards the naming rule (D9). Added by reading the code:

- **`fix` and the unattended ship get the same lookup.** The issue names `ship` and `review`; `skills/fix/SKILL.md` and `findChange` in `ship-unattended.mjs` also search `<n>-*` and would stop finding new changes.
- **One helper for the two forms**, in `branch.mjs`. `classifyBranchChanges` accepts both whatever form it is given, so its callers (which pass either the change id or the branch without `feature/`) need no edit.
- **Resume of an old branch.** The decision carries the new id while the folder has the old name. `progress.mjs`, `checkpoint.mjs` and `rescue-work.mjs` read the decision, so they resolve the folder that exists; `go` takes that name as `<change_id>` for the rest of a resumed run. Alternative discarded: having the planner read the folder from the branch, which the `decide` job would need extra API calls for.
- **No version bump here (C3).** The entry goes under `[Unreleased]`; the version moves in all its places at release time, as `RELEASING.md` says.

## Risks / Trade-offs

- [The skills are instructions, not code] → tests assert that their text names both forms.
- [A project runs an older cloud package until `/relevo:init` updates its workflows] → nothing to do here; it arrives with the release.
