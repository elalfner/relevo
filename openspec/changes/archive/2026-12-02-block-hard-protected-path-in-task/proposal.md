# Proposal

## Why

The spec preflight (`build-preflight.mjs --stage spec`) counts a path as changed only when it follows a verb of a fixed list. In a real build, task 1.3 said "Declarar archivo_invalido en review.expected_errors de .relevo/stacks/nhost.md"; "Declarar" is not in the list, so the check answered `ok`, the developer built the whole first group, and the checkpoint was then refused because `.relevo/` is hard-protected. A group of work was spent for nothing (issue #256).

## What Changes

- In `checkSpecStage`, for the hard tier only, a task line that names a hard-protected path counts as changing it whatever its verb, unless the path sits inside a phrase that only points to a source (`as`, `per`, `según`, `como`, ...).
- The result is `needs-spec` with the reason `policy` before the developer agent runs; the comment quotes the task and names the path.
- A hard-protected path listed in `Allow-paths:` still blocks, and the comment says that a person makes that edit and the task leaves it out.
- A hard-protected path in the design but in no task line does not block. Paths of other tiers keep the verb list. The soft tier is unchanged.
- The scenario "A path only mentioned" is narrowed: it holds for the design and for a path inside a source phrase, no longer for a task line that names the path.
- Not breaking. Accepted false positive: a task line that only reads a hard path with no source phrase blocks; the writer adds the phrase or moves the reading to the design.

## Capabilities

### New Capabilities

### Modified Capabilities
- `go`: the requirement "The specification is checked before the developer agent runs" gains the verb-independent rule for hard-protected paths and narrows "A path only mentioned".

## Impact

- `scripts/lib/build-preflight.mjs` (`checkSpecStage`, a new helper beside `changedPaths`, `missingText`), reusing `hardRule` / `hardPathsInAllow` from `scripts/lib/protected-paths.mjs`.
- Tests: `tests/build-preflight.test.mjs`.
- `CHANGELOG.md` and the version as `RELEASING.md` says.
- Out of scope: what happens to the work of a build whose checkpoint is refused; the soft tier and dependency detection; adding or removing paths of the hard list.
