# Proposal

## Why

A local build of a Flutter issue stops at the `clean-tree` preflight before it builds anything: the worktree installs its dependencies with `flutter pub get`, and the preflight the agent runs then finds `pubspec.lock` and `analysis_options.yaml` changed and takes them for uncommitted work. The issue stays `build-failed` (issue #265, seen with `go-local.mjs 184 --retry`).

The cause is not Flutter: the cloud workflow already records, after its install step, a fingerprint of every file that differs from the commit (`tree-baseline.mjs record`), and the preflight leaves those files out. The local build (`go-local` and the interactive `go` worktree) installs the dependencies since #247 but never records that baseline, so the preflight, the rescue and the checkpoints see the install as the agent's work. It affects any stack whose install rewrites a tracked file (`flutter pub get`, `npm ci`, `composer install`).

## What Changes

- A local build that installed the dependencies of its worktree records, once the state folder of the build exists and before the agent starts, the state of the working tree: the same baseline the cloud records.
- The preflight, the rescue and the checkpoints of that build then leave out a file that is still as the install left it; a file the agent changes afterwards is still judged like any change.
- Recording never stops a build: when it cannot be made, the build goes on with an empty baseline (every change counts, as today).
- Nothing changes for a worktree that installed nothing, for a resumed build (its state folder, with its baseline, is kept) or for the cloud.
- Not breaking.

## Capabilities

### New Capabilities

### Modified Capabilities
- `execution-modes`: a local build whose install changed tracked files records them, so the clean-tree preflight does not stop it.

## Impact

- `scripts/lib/tree-baseline.mjs` (a function that records the baseline of a folder), `scripts/lib/go-local.mjs` and `scripts/lib/go-worktree.mjs` (call it after the install and the state folder), `scripts/go-local.mjs` and `scripts/go-worktree.mjs` (wire it).
- Tests: `tests/tree-baseline.test.mjs`, `tests/go-local.test.mjs`, `tests/go-worktree.test.mjs` (and `tests/preflight.test.mjs` if the case is not covered); `docs/execution.md` and `docs/execution.es.md`; `CHANGELOG.md` and the version as `RELEASING.md` says.
- Out of scope: the install commands, the cloud workflow, what `flutter pub get` changes in the lock, and the safe commit of a dependency file.
