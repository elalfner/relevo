# Design

## Context

Update mode (`skills/issue/references/update.md`) edits the body only. The tracker (`scripts/tracker.mjs`) has `issue-edit-body`, which goes through `scripts/lib/tracker/edit-body.mjs`: it applies `can-edit-issue` and the single withdrawal of `ready`, then calls the backend (`github.mjs`, `files.mjs`). The files backend rewrites the file with the title it had; `gh-web.mjs` `issue edit` already accepts `--title`. Branch and change names come from the number and the title (`scripts/lib/branch.mjs`); `resume-lookup.mjs` `branchOf` finds a remote branch by number. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- One approval and one tracker call change title and text, with at most one withdrawal of `ready`.
- The rules (state, branch, check) are enforced by scripts, not only by the skill text.

**Non-Goals:**
- Milestone, assignee, renaming branches or spec folders.

## Decisions

- **A new tracker verb `issueEdit` and command `issue-edit <n> [--title t] [--body-file f] [--withdraw-approval]`.** `edit-body.mjs` becomes the shared `editIssue` taking optional `title` and `body`; `issue-edit-body` stays and calls it with the body only, so existing callers and tests are unchanged. Alternative: a separate `issue-edit-title` command. Rejected: two calls would withdraw `ready` twice or leave title and text out of step if the second fails.
- **Backends.** GitHub: one `gh issue edit` with `--title` and/or `--body-file`. Files: rewrite the file with the new title and/or body. Unchanged values are not written (same title → no change, as for the body).
- **Branch rule lives in the tracker command.** Before changing a title, `editIssue` asks a `hasBranch(n)` function: local `git branch --list feature/<n>-*` plus the remote (`git ls-remote --heads origin feature/<n>-*`, in a web session the REST matching-refs of `branchOf`). If it says yes or throws, the title is not changed, the text still is, and the message says why. Alternative: leave it to the skill. Rejected: C1 and the branch rule must hold even if the skill forgets.
- **Check.** The title is checked with `check-issue.mjs --title "<new title>"` (already limits 72 characters, emoji, credential) on the new body, so update.md step 5 uses the new title instead of the current one; `editIssue` does not repeat it.
- **Proposal of a title.** The skill, not a script, decides whether the new text no longer matches the title (the person's meaning, as for similar issues); it shows "current title → new title" in step 6.

## Risks / Trade-offs

- [A branch exists but the lookup fails] → the title is kept and the answer says why; the text still updates.
- [Title changes while the issue is `ready` in the cloud] → the existing `issues: edited` withdrawal (#305) already treats a title edit as an edit; the tracker withdraws first.
- [Title changed after approval by another route] → covered by the re-read of labels in step 7.
