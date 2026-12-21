## 1. Prove the assumptions

- [x] 1.1 In a real web session, create a worktree and enter it, and push a new branch (A1, A2). Tried on the sandbox repository on 2026-12-20: the worktree was created and entered, the new branch was pushed, and deleting it was refused both with `git push --delete` (the connection hangs up) and with the REST API (`HTTP 403`, write access not permitted through the proxy). Both assumptions hold.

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
- [x] 6.3 `/relevo:fix` on a built issue of the sandbox repository, in a real web session: issue #227 was built by the cloud (`relevo:built`) and corrected with the code of this branch from a web session, with no extra option and no GraphQL request. See the trial below.

## Checked on the sandbox repository (web session, 2026-12-20)

- The preflight `gh` check passes while reading the repository over REST.
- `pr view` and the merged pull requests of a branch are read over REST, and a branch with no pull request is reported as such.
- Approval: with `relevo:ready` and nothing after it the planner goes on to the next gate; after a comment it answers `unapproved` ("the issue changed after ready was applied"). `updated_at` equals the time of the label event, so no tolerance is needed.
- `--retry` is refused with the message to apply `ready` again.
- The GitHub steps of `fix`, through the tracker, on a throwaway issue and draft pull request: `issue-get`, `comment-add`, `state-set` (`build-failed` to `built`), and `delivery-get` with and without a pull request, all with no GraphQL request. Not tried: the whole `/relevo:fix` (the sandbox has no built issue, and `go` does not build on the web yet) and the re-request of a reviewer to success (the sandbox has one person). The call itself reaches GitHub through the proxy: it answered `422 Review cannot be requested from pull request author`, a rule of GitHub and not a block of the session.
- The whole `fix` on a built issue (sandbox issue #227): preflight, specification first (`fix-guard` and `fix-tasks` green), the developer agent, the gate (`green`), the five lenses (`QA PASSED`, no findings), the safe commit, a normal push to the branch of the issue, the comment on the issue, and the next step (`/relevo:review 227`). No extra option and no GraphQL request. The build of #227 needed the cloud, whose first run stopped at the usage limit of the model account and ran after the token was changed; it was relaunched by taking the issue out of the queue and applying `ready` and `go` again.
- Still not tried: the re-request of a reviewer to success (the sandbox has one person), because it needs a pull request with a reviewer who is not its author.

## Review of the pull request (fixed)

- `go-plan --claim` and `--apply` ran `gh issue edit` and `gh issue comment` through the plain client, which asks GraphQL on the web. They now use the REST-aware client, and `gh-web.mjs` covers `--add-assignee`. Checked on the sandbox: a claim moved an approved issue to `building`, and a withdrawn approval removed its labels and posted its comment.
- The web messages that deleted a branch no longer send the person to `--retry`, which is refused there: they say to apply `ready` again and run `go` without it.
- The merged pull requests of a branch are read with the branch encoded and every page.
- `docs/commands.md` and `docs/commands.es.md` say what `go` and `fix` do on the web.

## Known limit

- In a web session the approval is withdrawn by any change after `ready`, and a comment that Relevo itself posts (for example that the issue is queued) also moves `updated_at`. REST does not date an edit of the text, so telling Relevo's comments apart from an edit before them would let an edited text through. It follows decision D3: it may refuse too much, never too little.
