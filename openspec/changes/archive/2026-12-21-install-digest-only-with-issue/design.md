# Design

## Context

See proposal.md - Why. `init` renders every file of `WORKFLOW_FILES` in a loop (`scripts/lib/init.mjs`) and `doctor` groups the workflow states, reporting `missing` for any file not present (`scripts/lib/doctor.mjs`). The manual label task (`labels.former`) already models a task that reports and deletes nothing.

## Goals / Non-Goals

**Goals:** the digest workflow depends on `digest.issue`, in `init` and `doctor`, for new and existing repositories.

**Non-Goals:** changing `scripts/digest.mjs`, the queue workflow or the schedule.

## Decisions

- **Templates, not projects (D1)**: the change is in `init` and `doctor`, so every project gets it on update.
- **Condition is `digest.issue` in the repository's `relevo.yml` (D3)**: read from `facts.config.digest.issue`; a freshly written `relevo.yml` has none, so a new setup does not add the digest. Later setting it makes the next `init` list the add task. Independent of where builds run (`runs: local` still gets the digest rule).
- **Existing file without the key (D12)**: a `manual` item `workflow.relevo-digest.yml` (never `todo`, no content), the way `labels.former` is. Alternative discarded: a delete task (new kind of task).
- **Doctor**: skip the digest file in the missing check when `digest.issue` is unset; if it is present, it is judged like any other workflow.
- **Constraint C4**: with the key set, the existing update/merge path is untouched.

## Risks / Trade-offs

- A person who installs the file by hand without the key still gets the error (A3) → accepted; `init` tells them in the manual task.
