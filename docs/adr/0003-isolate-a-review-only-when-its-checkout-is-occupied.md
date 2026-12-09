---
status: accepted
---

# Isolate a review only when its checkout is occupied

`review`, `fix` and `ship` work in the folder where the issue already is, then in the current checkout when it is not occupied, and only otherwise in a worktree that Relevo makes, without asking. Relevo removes the worktrees it made when nothing in them would be lost.

A worktree for every issue was rejected: it makes a person who works on one issue at a time reinstall dependencies and look for their code elsewhere. The cost is that Relevo must decide whether a checkout is occupied, which it does with one script that reads git and the state of the reviews and changes nothing.

## Considered Options

- **A worktree for every issue.** Rejected: more disk and a reinstall for the person who never works on two issues at once.
- **Stopping and asking.** Rejected: the person should not have to remember where each issue is, and a question that always has the same answer is a stop.
- **Keeping the build worktree of `go` for the review.** Rejected: more disk with no need; `go` keeps its own worktree and removes it when the build ends well.
- **Relevo copying environment files into the new worktree.** Rejected: Relevo never reads them. An optional `worktree.setup` command of the project covers them, read from the base branch because it runs code on the person's machine and a branch or a pull request of someone else must not be able to change it.
- **Switching the branch of an occupied checkout in Antigravity.** Rejected: it was not verified that an interactive session can change folders on its own, so `review` and `fix` make the worktree and stop with its path.
- **Relying on `ship` alone to remove worktrees.** Rejected: a merge made by the `ship` label runs on a runner and cannot reach the machines of the people who built and reviewed, so `status`, `go` and `review` remove the worktrees of closed issues.

## Consequences

- Only a worktree with a marker written by Relevo is ever removed, and only when nothing in it would be lost: no uncommitted change, every commit on the remote or in a merged pull request, no evidence waiting, and no restricted file that the main checkout lacks (compared by name, never opened).
- Without network the state of an issue cannot be read, so its worktree is kept.
- A session already inside another worktree cannot enter the folder of the issue: the command stops with the path and changes nothing.
