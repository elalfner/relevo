# Proposal

## Why

In a session on the web `go` can only date the last change of the whole issue, so a milestone or an assignee set after `ready` withdraws an approval whose text nobody touched. An issue with no assignee also loses `ready`, which ends in a second approval.

## What Changes

- Applying `ready` records a fingerprint of the title and the body, written by the queue workflow.
- On the web `go` compares the current text with that record, and asks only when it cannot know that the text is the approved one.
- An issue with no assignee is assigned to whoever asks for the build, and `ready` stays.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `go`: the check of the approval in a remote session, the record written at approval, and the gate of an issue with no assignee.

## Impact

Planner, GitHub client, queue workflow template and a script it runs, messages, the `go` skill, documentation.
