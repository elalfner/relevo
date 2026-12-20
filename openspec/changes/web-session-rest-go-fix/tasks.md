## 1. Prove the assumptions

- [ ] 1.1 In a real web session, create a worktree and enter it, and push a new branch; write the result on issue #292 (A1, A2). If one is false, stop and reconsider the issue. (Partly tried: worktree created and entered, push only with `--dry-run`; the real push and the note on the issue are pending.)

## 2. Preflight and client

- [x] 2.1 `scripts/lib/preflight.mjs`: in a remote session the `gh` check reads the repository over REST; keep `gh auth status` elsewhere.
- [x] 2.2 `scripts/go-plan.mjs`: every request of the planner is already `gh api` (REST) except the read of the last edit (task 3.1); no change to the client was needed.

## 3. Approval, resume and retry

- [x] 3.1 `scripts/lib/github.mjs` and `scripts/lib/plan.mjs`: in a remote session read `updated_at` and the `ready` event; withdraw the approval when anything changed after it, with the message to remove and reapply `ready`.
- [x] 3.2 `scripts/go-plan.mjs`: refuse `--retry` in a remote session with the new message; keep `--resume` on the hash comparison.

## 4. Branch deletion and cleanup

- [x] 4.1 `scripts/lib/retry-refusal.mjs` and `scripts/lib/next-step.mjs`: in a remote session give the branches page of the repository instead of `git push --delete`.
- [x] 4.2 `scripts/lib/worktree-removal-deps.mjs`: read merged pull requests over REST in a remote session.

## 5. Fix and skills

- [x] 5.1 `skills/go/SKILL.md` and `skills/fix/SKILL.md`: replace any `gh pr`, `gh issue` or `gh auth status` with the REST-aware calls; `fix` needs no option.

- [x] 5.2 `scripts/lib/gh-web.mjs`: the tracker verbs that `go` and `fix` use and that the REST client did not cover: `gh issue comment` (`comment-add`) and `gh pr view --json` (`delivery-get`, with `reviews`, `isDraft`, `mergeable`). Found while implementing 5.1; it is what the delta spec "every GitHub step works without GraphQL" requires.

## 6. Tests and docs

- [x] 6.1 Tests for each scenario of the delta specs, in a remote session and outside it.
- [x] 6.2 `docs/install.md`, `docs/commands.md` and the Spanish versions: say what works on the web; add an entry to `CHANGELOG.md`.
- [ ] 6.3 After the build: run `/relevo:fix` on a built issue of a sandbox repository in a real web session.
