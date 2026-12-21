# Proposal

## Why

In a Claude Code web session `/relevo:go <n>` builds nothing, not even with `--local`: it only offers the `go` label. A person who works only on the web, and who cannot or does not want to use the cloud, has no way to build. Issue #292 made the planner, the claim and the preflight work over REST in a web session; this change, the second of three, adds an explicit option to build in the container of that session. The third is `review` and `ship` (a separate issue).

## What Changes

- `/relevo:go <n> --here` in a web session builds a `ready` issue in the session (plan, claim, worktree, build, hand-off) and leaves it in `built`. The issue is claimed with `building` and `local`, so the cloud leaves it alone.
- When a `--here` build starts, one notice is printed with no question and no wait: no turn or cost limit for the main agent, no closed tool lists, the model and context of the conversation, the guard of the subagents still applies, and the build depends on the session staying alive.
- `/relevo:go <n>` in a web session without `--here` still builds nothing and still offers the `go` label; the message now names `--here`, the `go` label and a session on the person's own machine, and no longer says that the container has no toolchain.
- `--local` in a web session, with or without `--here`, builds nothing and says that `--local` does not work on the web, naming the same ways out.
- Outside a web session `--here` is accepted and ignored, with one line saying that it was not needed.
- `--here` can be combined with `--resume` and `--retry`, which behave as #292 defined for a web session (`--retry` is refused there, `--resume` compares the hash on the branch).
- When the tools of the project are missing or its dependencies cannot be installed, `go-worktree.mjs create` already stops (exit 5) before anything is claimed; in a web session its message names the `go` label and the person's own machine.
- `go-where.mjs` takes `--here` and `--local` and decides the mode, so the skill does not decide it by itself. It does not look for the tools of the project.
- Documentation (`docs/execution.md`, `docs/commands.md`, `docs/install.md` and the Spanish versions) describes the option and how to recover an issue left in `building` when the container is lost; `GLOSSARY.md` gets the entry **Session build**; the CHANGELOG records it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-sessions`: "Go does not build in a remote session" becomes "Go builds in a remote session only with `--here`", with the notice, the refusals and the outside-the-web note; the recovery of an issue left in `building`.

## Impact

- `scripts/go-where.mjs`, `scripts/lib/go-where.mjs`, `scripts/next-step.mjs`, `scripts/lib/next-step.mjs`, `scripts/lib/install-deps.mjs`, with their tests (`tests/go-where.test.mjs`, `tests/skill-go.test.mjs`, `tests/new-conversation.test.mjs`).
- `skills/go/SKILL.md` (sections "A session on the web" and "Where it runs"), its argument hint, the `/relevo:go` command docs and the adapters that mirror the skill, if they quote it.
- `docs/execution.md`, `docs/commands.md`, `docs/install.md` and their `.es.md` versions, `GLOSSARY.md`, `CHANGELOG.md`.
- A complete build in a real web session cannot be verified from the tests alone; see the design.
