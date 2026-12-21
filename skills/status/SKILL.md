---
name: status
description: Shows who is waiting on what in this repository. For the person asking, it lists the issues waiting on them with the command to run, the pull requests they must review and the ones approved for them to ship; for the spec writer it puts returned and blocked specs first. It also summarises the milestone, warns when the queued work exceeds what the team can review before the due date, and alerts on overdue reviews and stale branches. Read-only for issues, labels and branches; it only removes, on this machine, the worktrees that Relevo made for closed issues when nothing in them would be lost.
argument-hint: ""
---

# Relevo status

Show the state of the work. This command reads; it never changes an issue, a label or a branch. The one thing it does is the cleanup of step 1b: it removes the worktrees that Relevo made on this machine for closed issues when nothing in them would be lost.

Scripts live in `${CLAUDE_PLUGIN_ROOT}/scripts/`. Run them with `node`. They hold the rules (what counts as waiting, the capacity arithmetic, the alert thresholds); use them instead of working those out yourself.

## What you must never do

- Never run `gh issue edit`, `gh issue comment`, `gh pr edit`, `gh label` or anything else that writes. Only the scripts below run: `status.mjs` only reads, and `worktree-cleanup.mjs` only removes worktrees of Relevo for closed issues, without `--force`.
- Never invent a due date, a capacity or an age. Show what the script prints.

## Files project

When `tracker` in `relevo.yml` is `files`, there is one person, no GitHub and no remote. Run the preflight of step 1 without its GitHub check, skip step 2, and run `node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs` with no `--repo`. It lists the open issues from `.relevo/issues/` by state with the command that moves each one, and the local branches waiting to be shipped. It reports no reviewers, review deadlines, milestones or capacity, because none exist: do not add them. Show the output as it is.

## Steps

1. Preflight: `node ${CLAUDE_PLUGIN_ROOT}/scripts/validate-config.mjs relevo.yml` must exit 0. If not, show its output and stop. `node ${CLAUDE_PLUGIN_ROOT}/scripts/gh-web.mjs --access` must succeed (on a terminal it is `gh auth status`; in a session on the web, where GraphQL is blocked, it reads the repository over the REST API); if not, show its message, which names the cause.
1b. Cleanup: `node ${CLAUDE_PLUGIN_ROOT}/scripts/worktree-cleanup.mjs`. Print what it says as it is: one line with the space freed, and why a worktree of a closed issue stays. It never stops the command; without network it keeps every worktree and prints nothing. In a files project it runs the same way.
2. Find the repository (`$GITHUB_REPOSITORY`, or `node ${CLAUDE_PLUGIN_ROOT}/scripts/gh-web.mjs repo view --json nameWithOwner -q .nameWithOwner`).
3. Run `node ${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs --repo <owner/name>`. It identifies the person from their GitHub login.
4. Show the output as it is. If the person asks for more detail, run it again with `--json` and answer from that.

For a `build-failed` issue the report already shows the command or the line of its recovery. When the person asks how one continues, run `node ${CLAUDE_PLUGIN_ROOT}/scripts/recovery.mjs --issue <issue> --repo <owner/name>` (`--language <language of relevo.yml>`; no `--repo` in a files project) and show its `line`: never word a recovery of your own.

## Report

The output has, in this order: what the spec writer must act on (only for the spec writer), what is waiting on the person (with the command), pull requests to review, approved pull requests to ship, the `ready` issues assigned to the person that carry no `go` label, with `/relevo:go <n>` and, where the cloud builds, the `go` label (approved issues wait for someone to decide how to build them), a note said once when the cloud cannot build (the `go` workflow is not installed, no model credential exists, or the repository variable `RELEVO_CLOUD_GO` is `off`) with the `ready` issues that carry a `go` label nothing answers (or that wait for the cloud to resume), the builds running on this machine (the issue, its phase, the group, the tasks done, the minutes and when its progress last changed; read from the state beside the worktrees, only for this machine, and a section that is left out when none runs here), and the local builds (`building` with `local`) that have no state here, which run on another machine, listed without progress, what waits on others (a blocked issue also shows what it waits for, including issues of other repositories), a milestone summary with a capacity warning when the work exceeds what can be reviewed before the due date (or a note that the milestone has no due date), and alerts for reviews past `limits.review_sla_hours`, branches far behind the base branch, and a build that has been `building` with no activity for `limits.building_alert_hours` (with how to restart it: return the issue to `ready`, which starts nothing, then apply the `go` label or run `/relevo:go <n>`; a build with the `local` label is a local build, and the alert says who started it). When that build never started because its job waits for a runner (its progress comment still says so), the alert is different: it says that the issue has waited for a runner for those hours and gives the two ways forward, look at the runners that carry the labels of the build job (`runner.build_labels`) or build the issue on a machine with `/relevo:go <n>`; it never tells the person to restart the build.

When the output lists a command that is waiting on the person who asked, add after the output, once, the line that `node ${CLAUDE_PLUGIN_ROOT}/scripts/next-step.mjs --note` prints, as it is. When nothing waits on them, add nothing.
