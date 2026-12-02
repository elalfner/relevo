# Design

## Context

A local build has two entry points that both make a worktree: `createWorktree` in `scripts/lib/go-worktree.mjs` (interactive `go`, run by the skill before it enters the worktree) and `runLocal` in `scripts/lib/go-local.mjs` (`go --local`, which runs `git worktree add` and then starts the agent). Neither installs anything. The profile already lists `installed` paths (`node_modules`, `vendor`, `.dart_tool/package_config.json`) and `toolchain-check.mjs` checks them, but only the cloud workflow runs it. `lockOf` in `web-preflight.mjs` maps a lock file to a frozen install command for the browser review; its yarn command does not disable scripts and it knows neither Composer nor Flutter. See proposal.md for the motivation.

## Goals / Non-Goals

**Goals:** one installation step shared by both entry points; it runs before the first developer launch and spends no model; it never installs without a lock file.

**Non-Goals:** the cloud, `fix`, `review`; installing a missing tool; changing the command that the browser review offers; checking that the installed versions match the lock file (that stays with the review).

## Decisions

- **A new module `scripts/lib/install-deps.mjs`.** A pure planner decides `none`, `install` or `stop` from the resolved profile, the folder of the platform, and injected `exists`, `isLink` and `readFile`; a second function runs the plan through the injected runner. Both entry points call it, so the rule is tested once. Alternative: extend `web-preflight.mjs`; rejected because it would change what the review offers and its tests.
- **The command comes from the lock file, not from the stack.** In order: `package-lock.json` → `npm ci --ignore-scripts`; `pnpm-lock.yaml` → `pnpm install --frozen-lockfile --ignore-scripts`; `yarn.lock` → `yarn install --immutable --mode=skip-build` (Berry, recognised by `__metadata:` in the lock) or `yarn install --frozen-lockfile --ignore-scripts` (classic); `composer.lock` → `composer install --no-scripts --no-interaction`; `pubspec.lock` → `flutter pub get`. Flutter is the exception to "frozen": `--enforce-lockfile` refused the committed lock of four of six real projects, made with another SDK than the one of the machine, because the packages that the SDK pins (`meta`, `matcher`, `characters`) change with it. A plain `pub get` keeps every version of the lock that the SDK allows and moves only the rest, and `pub get` has no scripts to disable, so its message does not claim it. A custom profile with an installed path and no known lock file stops with the missing lock file.
- **Missing means missing or a link.** A listed path counts as missing when it does not exist or is a symbolic link (`lstat`). A link is removed (only the link, never its target) before the install, so the main checkout is untouched.
- **The platform comes from the issue.** `go-worktree.mjs create <issue>` and `go-local.mjs` read the body of the issue with the same resolution as `platform-of.mjs` and resolve its profile. An issue whose platform cannot be resolved installs nothing: the planner of `go` already refuses it later, with its own message.
- **The install runs in Relevo's own process, before the agent**, so it is outside the closed tool lists, which it needs no change to. Safety: it runs only from a lock file, with scripts disabled where the tool allows it, and no guard of the build (protected paths, credential scan, restricted files) is touched (C1).
- **On a failure the worktree is removed.** Nothing was built, so nothing is lost, and the next run does not meet "already exists". `go-worktree.mjs create` reports it with a new exit code, `5`, that the skill reads as "show the message and stop". `go-local.mjs` returns its usual non-zero status. No label or comment changes, because the stop comes before any claim.
- **The retry hint.** The message names `/relevo:go <issue>`, and adds `--retry` when the issue is `build-failed`; this assumes the issue is not claimed at this point, which holds because the claim is made by the inner `go`.

## Risks / Trade-offs

- [Disabled scripts may break a project that needs them, assumption A10] → the failure shows the error of the tool and the person can install by hand; the first real use confirms or discards the assumption.
- [`yarn --mode=skip-build` needs Yarn Berry 3 or newer] → the Berry/classic split reads the lock file; a failure is shown as any other.
- [A full install adds minutes to every new worktree] → it runs only when a listed path is missing.
- [Network at install time] → a failure stops the build before the model, which is the point.

## Open Questions

- Whether the install should also run in a worktree reused after `--resume`; the first version installs only in a worktree it creates.
