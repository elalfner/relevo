---
status: accepted
---

# `init` finishes on its own

After one yes, `init` creates the files, commits only the paths it created and pushes them to the default branch, applies the branch rules, runs `doctor`, fixes what it knows how to fix once and stops. A second run is not needed. The person is told every default and every write before the yes.

The second run existed because the branch rules need the workflows on the default branch first. A person who is only starting cannot judge the questions the old flow asked, so the quick setup takes defaults and lists them afterwards in the "Assumed values" block.

## Considered Options

- **A "ready" step in the same conversation.** Rejected: it keeps a second step the person must remember.
- **A pull request with the new files.** Rejected: the rules would still wait for a merge.
- **A separate `init --finish`.** Rejected: it is the second run under another name.
- **Trimming the single flow for good.** Rejected: runners, linked repositories and the Antigravity agent could then only be set by editing `relevo.yml`; `--full` keeps them.

## Consequences

- `init` pushes to the default branch only when the person has the permission and the branch accepts it; otherwise it takes the manual path and says what to do.
- The commit holds only the paths `init` created, never `git add -A`.
- `init` never changes a secret, a repository variable or an administrator setting that the summary did not name.
