## 1. Prove the assumptions

- [ ] 1.1 In a real web session, create a worktree and enter it, and push a new branch; write the result on issue #292 (A1, A2). If one is false, stop and reconsider the issue.

## 2. Preflight and client

- [ ] 2.1 `scripts/lib/preflight.mjs`: in a remote session the `gh` check reads the repository over REST; keep `gh auth status` elsewhere.
- [ ] 2.2 `scripts/go-plan.mjs`: use `ghClient()` instead of `realGh` for every request.

## 3. Approval, resume and retry

- [ ] 3.1 `scripts/lib/github.mjs` and `scripts/lib/plan.mjs`: in a remote session read `updated_at` and the `ready` event; withdraw the approval when anything changed after it, with the message to remove and reapply `ready`.
- [ ] 3.2 `scripts/go-plan.mjs`: refuse `--retry` in a remote session with the new message; keep `--resume` on the hash comparison.

## 4. Branch deletion and cleanup

- [ ] 4.1 `scripts/lib/retry-refusal.mjs` and `scripts/lib/next-step.mjs`: in a remote session give the branches page of the repository instead of `git push --delete`.
- [ ] 4.2 `scripts/lib/worktree-removal-deps.mjs`: read merged pull requests over REST in a remote session.

## 5. Fix and skills

- [ ] 5.1 `skills/go/SKILL.md` and `skills/fix/SKILL.md`: replace any `gh pr`, `gh issue` or `gh auth status` with the REST-aware calls; `fix` needs no option.

## 6. Tests and docs

- [ ] 6.1 Tests for each scenario of the delta specs, in a remote session and outside it.
- [ ] 6.2 `docs/install.md`, `docs/commands.md` and the Spanish versions: say what works on the web; add an entry to `CHANGELOG.md`.
- [ ] 6.3 After the build: run `/relevo:fix` on a built issue of a sandbox repository in a real web session.
