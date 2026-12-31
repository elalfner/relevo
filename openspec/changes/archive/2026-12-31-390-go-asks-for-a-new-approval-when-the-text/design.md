# Design

## Context

`readLastChange` (`scripts/lib/github.mjs`) answers `any_change` on the web, and `planGo` (`scripts/lib/plan.mjs`) withdraws the approval on it before the `approve_edited` branch. The queue workflow already has an `edited` job (`withdraw`) that shows the shape of a job that only labels and comments.

## Decisions

- The fingerprint is `issueHash({ title, body })` (`scripts/lib/issue-hash.mjs`), computed from the event payload of `labeled` (never from a fresh read, so a later edit cannot be recorded as approved).
- The record is a comment with a visible line (en and es, in `scripts/lib/messages.mjs`) and a hidden marker holding the hash and the payload's `issue.updated_at` (the moment of the approval). A new job in `templates/workflows/relevo-queue.yml`, running a new script (thin, logic in `scripts/lib/`), writes it. The script must be part of the published package (`files` of `package.json`) and the template test must cover the job. The requeue job keeps its conditions.
- Trust: the comment's author is `github-actions[bot]` of type Bot and `created_at` equals `updated_at`. The record counts only when its approval moment is not before the latest `ready` in the timeline.
- The planner gets, next to `any_change`, whether the record matches (`match`, `mismatch`, none). `match` holds even if a title rename is listed. `mismatch` is a known edit of "title or body". Comments are read only in a remote session.
- With no record and a body change only known from `updated_at`: `approve_edited` with `approval.edited` set to `unknown` when the person can be asked, else a `report` that changes nothing. Whether the message may name `go` comes from the same facts `go-where.mjs` uses for `cloud.builds`.
- The skill: for `unknown`, ask with the edit history URL; on stop or no answer run nothing more (never the run without `--can-ask`). For the other values nothing changes. After approve, the two label commands as today.
- Assignee: the planner assigns `person` (local) or `go_by` (cloud) instead of the `no-assignee` decision when GitHub says the login can be assigned (`GET /repos/{repo}/assignees/{login}`, read in `gather`). The decision carries `assign`, and the run says it (a line in the output and, in the cloud, a short comment). An issue sent to `needs-spec` still goes to the spec writer. When it cannot be assigned: only `go` leaves, and `no_assignee` (en, es) no longer asks for a new approval. A files project (`plan-files.mjs`) is unchanged.
- A resume on the web keeps comparing with the hash on the branch: it is already an exact check.

## Assumptions

- The payload's `issue.updated_at` of a `labeled` event is the moment of the label (observed on issues of this repository).
- The workflows of this repository (`.github/workflows/`) are updated by a person, so here the record appears only after that.
## From the issue: Decisions

### D1. One issue for both
Decided: the web approval and the issue with no assignee are fixed here.
Why: they chain into the same repeated approval.

### D10. A fingerprint recorded at approval
Decided: applying `ready` records a fingerprint of title and body, and `go` on the web compares it.
Why: without it almost any activity, assigning included, would lead to a question.
Discarded: only asking (too much friction); trusting that the workflow that withdraws on edit ran (it can fail or be missing).

### D2. Ask when it cannot be known
Decided: with no fingerprint and a change after `ready`, a person who may approve and can answer is asked.
Why: the planner cannot tell a milestone from a rewritten body, so the person checks the edit history.
Discarded: withdrawing the approval (it changes the issue on a fact the planner does not know).

### D3. Stop changes nothing
Decided: on stop or no answer to D2, `ready` stays and nothing is posted.
Why: the text is not known to have been edited.

### D4. A rename is a known edit
Decided: a title renamed after `ready` keeps the strict rule.
Why: it is a fact, not a guess.

### D5. Nobody to ask
Decided: with no fingerprint and nobody to ask, the labels stay and the message names both ways out.
Why: the cloud reads the real last edit, so `go` there needs no new approval if the text was not edited.

### D6. Failed builds too
Decided: D2 to D5 and D10 also apply when a failed build is resumed.

### D7. Assign instead of dropping the approval
Decided: `go` assigns an issue with no assignee without asking, says so and goes on.
Why: assigning does not change the text.
Discarded: offering first (one more question); removing `ready` (today's behaviour).

### D8. Who is assigned
Decided: the person who asks for the build, on a machine, on the web and in the cloud.
Why: whoever asks for it is normally who reviews it.

### D9. When it cannot be assigned
Decided: only `go` is removed and `ready` stays.
Why: nothing about the text changed.

## From the issue: Constraints

- C1: a text with no valid approval is never built.
- C2: a `files` project behaves as before for assignees.

## From the issue: Code pointers

- `scripts/lib/plan.mjs`: `planGo` holds the approval check (the `any_change` branch returns before `approve_edited`) and the `no-assignee` gate.
- `scripts/lib/github.mjs`: `readLastChange` dates the last change from `updated_at` on the web.
- `templates/workflows/relevo-queue.yml`: its jobs run on `labeled` and `edited`.
- `skills/go/SKILL.md`: what `go` does on `approve_edited`, today withdrawing on stop.
- `openspec/specs/go/spec.md`: "Scenario: Something changed" contradicts its requirement, and "Scenario: No assignee" and the `no_assignee` message change.

## From the issue: Assumptions

- A1: on #368 it was the milestone that moved `updated_at`; a cross-reference does not move it (seen on #370).
- A2: `go` trusts only a fingerprint that the workflow wrote and nobody edited.

Platform: relevo


---
_Generated by [Claude Code](https://claude.ai/code)_
