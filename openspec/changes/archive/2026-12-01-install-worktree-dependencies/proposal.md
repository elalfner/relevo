# Proposal

## Why

A build on a person's machine runs in a new worktree with no installed dependencies, so analysis and tests cannot run and the build stops after the developer already spent tokens (#247). Nothing installs them: only the cloud workflow checks the `installed` paths of the profile, and only the browser review offers an install.

## What Changes

- When Relevo creates the worktree of a local build (interactive `go`, or `go --local`) and an `installed` path of the stack of the issue's platform is missing, Relevo says so and installs from the lock file, with the frozen install command of the tool and its install scripts disabled, before the developer runs.
- With every `installed` path there, or a stack that lists none, nothing is installed.
- When the installation cannot start or fails, the build stops before any developer launch and shows the error of the tool. It stops too when the folder of the platform has no lock file: nothing is installed without pinned versions.
- A `node_modules` that is a link to the main checkout is replaced by an installation of its own; the main checkout is not changed.
- Only the platform of the issue is installed when the repository has several.

Out of scope: cloud builds, `fix` and `review` (they create no worktree of their own), installing a missing tool or SDK, and changing the install command that the browser review offers.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `execution-modes`: a worktree made for a local build gets the dependencies of its platform before the developer runs.

## Impact

`scripts/lib/go-worktree.mjs`, `scripts/go-worktree.mjs`, `scripts/lib/go-local.mjs` and `scripts/go-local.mjs`, a new module for the installation, `skills/go/SKILL.md`, their tests, `docs/execution.md` and `docs/execution.es.md`, `CHANGELOG.md`. A local build now runs the package manager of the project, with its scripts disabled, outside the closed tool lists of the agent; and it needs network access at that moment.
