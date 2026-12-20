# Design

## Context

Today the approval is checked only when `go` plans a build: `plan.mjs` compares the last edit of the body (`readLastEdited`, GraphQL `lastEditedAt`) and the title (`renamed` events) with the time `ready` was applied, and withdraws the approval with the `approval_withdrawn` comment. Nothing runs when the edit happens. The tracker's `issue-edit-body` writes without looking at labels (the skill `issue` asks `can-edit-issue` first), and `status` lists every `ready` issue as approved. In a Claude Code web session GraphQL is blocked (#292): only `gh api` works, and `readLastEdited` answers with `updated_at` (`any_change`). See `proposal.md` for the motivation.

## Goals / Non-Goals

**Goals:**
- Withdraw the approval when the edit happens, for every issue that is approved and not claimed.
- Make every path that edits the text (workflow, tracker, `go`, `status`) agree on one rule, with no GraphQL call in anything that runs on the web.

**Non-Goals:**
- The planner rule of the web (`updated_at` later than `ready`) is not changed.
- Reading the last edit of the body on the web, listing withdrawn drafts, showing a diff of the text.

## Decisions

1. **A job of its own in `relevo-queue.yml`, on `issues: edited`.** A new job `withdraw` runs `scripts/withdraw-on-edit.mjs`; the `requeue` job gets `if: github.event.action != 'edited'` next to its `RELEVO_CLOUD_GO` condition so an edit does not re-evaluate the queue. The decision is a pure function in `scripts/lib/edit-withdrawal.mjs`: it reads the payload (`changes.title.from`, `changes.body.from`, `issue.title`, `issue.body`, `sender.login`) and the labels, and answers `none` or `withdraw` with the labels to remove and what was edited. A value in `changes` equal to the current text is not an edit. The labels come from a live read of the issue over REST, not from the payload, so two runs for the same issue do not post twice and a label removed by someone in between is respected. The approver comes from the `labeled` event of `ready` in the timeline (REST); when it cannot be read the comment omits that line. Alternatives: running the planner on every edit (rejected: it needs GraphQL and a model-free job should not clone the planner's gates).
2. **Concurrency.** The workflow-level `concurrency` group of `relevo-queue` is moved to the `requeue` job, and `withdraw` gets one group per issue (`relevo-withdraw-<n>`, no cancelling). A shared group would let a pending queue run replace a pending withdrawal. Limitation: GitHub keeps one pending run per group, so a no-op save pending behind a real edit of the same issue can replace it; `go` still withdraws at build time.
3. **Labels removed.** The same set `plan.mjs` removes for an unapproved issue (the exclusive lifecycle labels, `go` and `local`); overlays such as `urgent` stay. This list moves to one exported function used by both.
4. **A comment of its own, `approval_withdrawn_on_edit`**, English and Spanish, with `editor`, `approver`, `edited` (`title`, `body`, `title and body`) and `issue`. It states that the issue was edited after approval and is a draft again, with the same next step as `approval_withdrawn`, which starts with "was not built" and stays for the build-time withdrawal.
5. **The tracker guard.** A pure function `guardedEdit` in `scripts/lib/tracker/edit-body.mjs` reads the issue (state, labels, body), returns `noop` when the body is equal (line endings and trailing blanks normalised), applies `canEditIssue` (label overrides from relevo.yml), and, with `--withdraw-approval` on a `withdrawable` result, calls `stateSet` to remove `ready` before `issueEditBody`. `tracker.mjs issue-edit-body` calls it for both backends; the refusals exit 1 with the messages of the spec. The files backend's `stateSet` already clears the stored hash when `ready` leaves. `update.md` steps 2 and 7 keep working: the person's yes removes `ready` first, so the edit finds an editable issue and the workflow finds no approval.
6. **`go` asks only where the edit time is exact.** The planner gets `--can-ask` (set by the interactive `go` skill; not by `go-local.mjs`, the cloud workflow or a web session). When the body or title edit is detected by the exact rule and the person may approve (the same permission check as `ready_denied`), the decision is a new `approve_edited` report that applies nothing and carries who approved and when, what was edited and when. The skill asks one question; on approve it removes and applies `ready` again with `tracker.mjs state-set` (so the label event has the time of now) and runs the planner again; on stop it runs the planner again without `--can-ask`, which withdraws as today. In the `any_change` path of the web nothing is asked.
7. **Status.** `gatherStatus` reads, for the approved issues assigned to the person, the time `ready` was applied (timeline, REST) and the last edit of the body with `readLastEdited` plus `title_edited_at`; the pure `buildStatus` moves an issue whose edit is later than `ready` from `readyForMe` to `onMe` with the note "approve it again with ready", and treats a read that fails as `unread`, never approved. In a web session `readLastEdited` can only answer `any_change`, so `status` there lists these issues under what could not be read instead of using that answer: a comment of Relevo would otherwise send every approved issue back to the person. The files `status` takes `approvalCheck` per issue.
8. **Compatibility.** A repository whose workflows predate the change keeps working: the new job exists only in the updated template, `/relevo:init` and `doctor` already report a workflow older than the plugin as different, and the script check in the install step names `scripts/withdraw-on-edit.mjs` so a package without it stops the run before anything changes.

## Risks / Trade-offs

- A no-op save pending behind a real edit of the same issue can replace its run → the build-time withdrawal in `go` stays as the backstop.
- Status on the web lists approved issues as unread → the sentence says why, and it is a trade the issue accepts (reading the edit on the web is out of scope).
- The workflow runs on every edit of every issue → it exits before any write unless the issue is approved and the text changed; it checks out the repository only to read `relevo.yml` (label names and language) and takes the scripts from the published package; without a `relevo.yml` it uses the defaults.
- **Consequence for #292.** The web planner rule (any change after `ready` withdraws the approval) still trips on comments Relevo posts, and nothing here makes it worse: the new comment is posted after the labels are removed, so an issue with the comment has no `ready` left to withdraw, and `go` asks nothing on the web. Once repositories run workflows that include this withdrawal, `ready` still on the issue means the text was not edited, and a later step can drop the `updated_at` comparison on the web. That step is a separate issue and depends on this one.

## Migration Plan

Merging the change ships the template and the scripts. A repository gets the withdrawal when `/relevo:init` updates its `relevo-queue.yml` to a version that pins a package containing `withdraw-on-edit.mjs` (published at the next release). No rollback is needed: removing the job returns to the behaviour of today.
