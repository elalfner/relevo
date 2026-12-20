# Proposal

## Why

An edit of the title or body after `ready` withdraws the approval, but today the person learns it only when `go` refuses to build: an edit on the GitHub page, through the API or by Claude in a conversation leaves `ready` on and says nothing. A `queued` or `blocked` issue can wait days and fail only when it starts. See issue #305.

## What Changes

- The queue workflow gets a job of its own that listens to `issues: edited`. When the title or body of an issue that is `ready` (with or without `go`), `queued` or `blocked` really changed, it removes the lifecycle label and `go`, and comments who edited, who approved and the next step. It needs no model credential and is not paused by `RELEVO_CLOUD_GO`.
- `tracker.mjs issue-edit-body` applies the rules of `can-edit-issue`: an editable issue is edited; a `ready` issue with no `go` is refused unless `--withdraw-approval` is given, which removes `ready` before writing; any other refusal changes nothing. A body equal to the current one changes nothing.
- `/relevo:go <n>` in an interactive session, on an issue edited after `ready`, asks one question (approve the current text and build, or stop) when the person may approve issues. A stop, a run where nobody can answer, or a person who may not approve withdraws the approval as today.
- `/relevo:status` lists an approved issue whose text changed under "Waiting on you" with "approve it again with ready", never as approved; when it cannot read the last edit it lists the issue under what it could not read.
- A files project compares the stored hash of the approved text in the tracker, `go` and `status`.
- A new comment, in English and Spanish, for the withdrawal at edit time.
- Documentation (English and Spanish) and the CHANGELOG.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `issue`: `issue-edit-body` refuses to edit an approved issue unless told to withdraw the approval.
- `go`: the queue workflow withdraws the approval when the text is edited; an interactive `go` offers to approve the edited text.
- `status`: approved issues whose text changed are waiting on the person, not approved.
- `local-tracker`: the files tracker, `go` and `status` compare the hash of the approved text.

## Impact

- `templates/workflows/relevo-queue.yml`, new `scripts/withdraw-on-edit.mjs` and its lib, `scripts/lib/messages.mjs`, `scripts/tracker.mjs` and a new edit guard in `scripts/lib/tracker/`, `scripts/lib/plan.mjs`, `scripts/go-plan.mjs`, `scripts/lib/github.mjs`, `scripts/lib/status.mjs`, `scripts/lib/status-data.mjs`, `scripts/lib/status-files.mjs`, with their tests.
- `skills/go/SKILL.md`, `skills/issue/SKILL.md` and `references/update.md`, `skills/status/SKILL.md` if it lists the sections.
- `docs/` (English and Spanish), `CHANGELOG.md`.
- Repositories with older workflows get the withdrawal only after `/relevo:init` updates them; everything else works without it.
- The planner rule of the web (#292) is not changed; see the design.
