## Context

`go-plan.mjs` uses the plain `realGh`, which calls `gh` directly. `gh-client.mjs` already gives a client that answers over REST in a remote session (`CLAUDE_CODE_REMOTE=true`) and calls `gh` elsewhere. `readLastEdited` asks GraphQL for `lastEditedAt`, which a web session blocks. `preflight.mjs` checks `gh auth status`. The delete-branch messages hardcode `git push origin --delete`.

## Goals / Non-Goals

**Goals:** the whole path of `go` (up to the claim) and `fix` works over REST in a web session; nothing changes elsewhere.
**Non-Goals:** building in a web session (`--here`), and `review` and `ship` on the web.

## Decisions

- **D1. One client.** `go-plan.mjs` and the scripts it calls take their `gh` from `ghClient()`, so outside a web session the calls are identical.
- **D2. Approval on the web.** REST does not date text edits. In a web session `readLastEdited` is replaced by the `updated_at` of the issue: the approval is valid only if `updated_at` is not later than the `labeled` event of `ready`. It may refuse too much but never accepts an edited text. A person is asked to remove and reapply `ready`.
- **D3. Preflight.** In a web session the `gh` check reads `repos/{repo}` through `githubAccess` of `gh-web.mjs`; elsewhere `gh auth status`.
- **D4. Resume and retry.** `--resume` already compares the hash on the branch, so it needs only the REST client and ignores the `updated_at` rule (Relevo comments on the issue when a build fails, which would always refuse). `--retry` is refused in `go-plan.mjs` with a new message.
- **D5. Deleting a branch.** `retry-refusal.mjs` and `next-step.mjs` take a `remote` flag and give `https://github.com/<repo>/branches` instead of the command.
- **D6. Worktree cleanup.** `mergedHeads` reads `repos/{repo}/pulls?head=owner:branch&state=closed` and keeps those with `merged_at`.

## Risks / Trade-offs

- Refusing an approval after a harmless comment on the web is accepted for safety (D2).
- The assumptions (a web session can create and enter a worktree, and can push a new branch but not delete one) are unproven: they are tried in a real web session before any code (task 1).
