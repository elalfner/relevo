# Proposal

## Why

In a Claude Code web session GitHub's GraphQL API is blocked, and `gh pr`, `gh issue` and `gh auth status` fail with it. `/relevo:go` and `/relevo:fix` still use them from the preflight to the hand-off, so a person who works only on the web cannot correct a build, and the next issue (`go --here`) would fail at its first step. Issue #292 is the first of three: this one, then building in the session, then `review` and `ship`.

## What Changes

- The preflight judges GitHub access in a web session by reading the repository over REST, not by `gh auth status`.
- The planner reads the last edit of an issue with the REST-aware client. In a web session the approval is valid only when nothing in the issue changed after `ready` was applied; any change (text, comment, label, assignee) withdraws it, and the message says to remove `ready` and apply it again.
- In a web session `--resume` compares the text of the issue with the hash on the branch; `--retry` is refused and asks for a new `ready`.
- The messages that tell the person to delete a branch give the branches page of the repository on GitHub in a web session, instead of `git push --delete`.
- Claim, comments, state changes and worktree cleanup (`gh pr list`) work without GraphQL in a web session.
- `/relevo:fix` works in a web session with no extra option.
- Outside a web session nothing changes. `/relevo:go` in a web session still builds nothing.
- Documentation (`docs/install.md`, `docs/commands.md` and the Spanish versions) says what works on the web.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-sessions`: the preflight, claim, cleanup and branch-deletion messages work over REST; the retry and resume rules of the web.
- `go`: how the approval after `ready` is checked in a web session.
- `fix`: `fix` runs from start to end in a web session with no option.

## Impact

- `scripts/go-plan.mjs`, `scripts/lib/github.mjs` (`readLastEdited`), `scripts/lib/plan.mjs`, `scripts/lib/preflight.mjs`, `scripts/lib/gh-client.mjs`, `scripts/lib/gh-web.mjs`, `scripts/resume-check.mjs`, `scripts/lib/retry-refusal.mjs`, `scripts/lib/next-step.mjs`, `scripts/lib/worktree-removal-deps.mjs`, with their tests.
- `skills/go/SKILL.md`, `skills/fix/SKILL.md` and the docs.
- Verification needs a real web session (assumptions A1 and A2 of the issue) before any code.
