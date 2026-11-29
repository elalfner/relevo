# Proposal

## Why

The cover shows three hand-off cards and, collapsed near the end, a table of the commands, but not which command follows each state of an issue or who runs it. A person who arrives at the README does not see the whole flow (issue #225).

## What Changes

- `README.md` and `README.es.md` get a collapsed section right below the three hand-off cards, titled as what comes next at each step.
- The section has one line per hand-off, with the state, the command that follows and who runs it: `draft`, `ready`, `built`, `in-review`, `pr-open`, `needs-spec`, `build-failed`, `changes-requested` and `needs-reviewer` (which has no command).
- One sentence says that the other states are waits, and the section links to "The life of an issue" of the guide in the same language. It copies no table of the guide.
- A test compares every line with the table in `scripts/lib/next-step.mjs`, in both languages.
- `CHANGELOG.md` records the change under `[Unreleased]`.

Out of scope: the table of next steps, the endings of the skills, the descriptions of the labels, and any other page of the documentation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `documentation`: the cover also says what follows each hand-off (a new requirement next to the ones about the cover).

## Impact

- `README.md`, `README.es.md`, `CHANGELOG.md`.
- `tests/docs-claims.test.mjs`.
- No change to scripts, skills, workflows or dependencies. Depends on #223 (closed): the table already has the `draft` entry and the guide its row.
