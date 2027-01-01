# Proposal

## Why

A Pipeline build launches the developer once per section of `tasks.md`, and every launch is a cold launch that reads the change, the rules and the code again. The groups exist so that a cut does not lose the whole build. A Pipeline build should use fewer launches, and a build that is cut should be resumable with at most about five minutes of work lost, unless a push failed.

## What Changes

- One launch of the developer builds the next groups in order while their pending tasks add up to 8 or fewer; a group of more than 8 is a launch of its own.
- A hook of the plugin runs a script after each tool call of the developer: it commits and pushes a checkpoint when a section is finished, and when 5 minutes passed with changes that no commit holds.
- A refused path is told to the developer; a possible credential is not.
- Replicated builds and Antigravity keep today's groups and get no checkpoint in the middle of a launch.

## Capabilities

### Modified Capabilities
- `go`: how tasks are launched and when work in progress is saved.

## Impact

`scripts/lib/task-groups.mjs`, `scripts/task-groups.mjs`, a new hook script and its library, `hooks/hooks.json`, `scripts/lib/run-budget.mjs`, `skills/go/SKILL.md`, `skills/go/references/qa-run.md`, `agents/dev.md`, `docs/execution.md` and `.es.md`, `GLOSSARY.md`.
