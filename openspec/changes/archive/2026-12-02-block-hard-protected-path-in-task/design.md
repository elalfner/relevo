# Design

## Context

`checkSpecStage` calls `changedPaths(task)`, which returns the path-like tokens after the first verb of `VERBS` and before a `REFERENCE_PHRASE`. A line with no listed verb yields no path, so the verb list always misses some verb. `checkProtected` already refuses every hard-tier path whatever `Allow-paths:` says, and the commit guard applies the same rules again (C6).

## Goals / Non-Goals

**Goals:**
- A task line naming a hard-protected path ends in `needs-spec` / `policy` whatever its verb (D5).

**Non-Goals:**
- Changing the verb list, the soft tier, dependency detection, the hard list, or what happens to work whose checkpoint is refused.

## Decisions

- **New helper `hardNamedPaths(line, opts)`** next to `changedPaths`: cut the line at the first `REFERENCE_PHRASE`, take every path-like token before the cut (`TOKEN`, `cleanToken`, `looksLikePath`, so code spans and plain text both count), and keep only those for which `hardRule(path, { rulesFile, platformPaths })` is not null. The cut means "según .relevo/..." and "as in .relevo/..." name a source and do not count. Alternative: count every token after a reference phrase too (rejected: the issue wants source phrases to pass).
- **`checkSpecStage` unions the two sets for the protected check only**: `paths = unique([...changedPaths(task), ...hardNamedPaths(task)])` feeds `checkProtected`; the restricted check and the `namesManifest` / `DEPENDENCY` logic keep using `changedPaths(task)`, so other tiers behave as today. Only the task lines are read, so the design never blocks.
- **Several paths, one hard**: only hard tokens are added, and `checkProtected` yields one finding per violating path, so the finding names that path only.
- **No `Allow-paths:` exception** (C5): `checkProtected` already ignores `allow` for the hard tier. Each hard finding gets `allowed: true` when `hardPathsInAllow(allow, ...)` covers the path, and `missingText` then adds that a person makes that edit and the task leaves it out.
- **Still an optimisation** (C6): no guard is removed or loosened; a miss costs a late rejection by the guards of the commit.

## Risks / Trade-offs

- [A task line that only reads a hard path, with no source phrase, blocks] -> accepted false positive from the issue; the message names the path and the fix.
- [A source phrase earlier in the line hides a later hard path: "según X, declarar Y en .relevo/z.md"] -> the guards of the commit still refuse it; an optimisation miss only.
