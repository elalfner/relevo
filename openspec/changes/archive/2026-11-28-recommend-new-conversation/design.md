# Design

## Context

`scripts/lib/next-step.mjs` is the one table of next steps. It feeds both the posted messages and, through `scripts/next-step.mjs`, the final reports of `go`, `review`, `fix`, `ship` and `init`. `think`, `issue`, `status` and `doctor` word their next step themselves. `go-local.mjs` runs `claude -p "/relevo:go <n>"` with no `--decision`, so the skill alone cannot tell that process from a person's session.

## Goals / Non-Goals

**Goals:** say the cost where a person decides what to run next, with the same words everywhere, and never in a posted message.

**Non-Goals:** removing a review step or lowering a model; changing where `go` builds; measuring or clearing the context; the starting context of the agents (#228).

## Decisions

- **The sentence and the warning come from the next-step script, not from the skills.** `next-step.mjs --conversation` adds the sentence after the lines it prints, `--note` prints it alone (for the skills that word their own step) and `--build-warning --issue <n>` prints the warning of `go`. Alternative: write the text in each skill; discarded because nine copies in two languages drift.
- **`nextStep().line` does not change.** The sentence is added by the command line only, so `render-message.mjs` and the workflows cannot post it (D8).
- **Which steps get it is a rule over the table:** the owner is not `nobody` or `approver`, and the line names a `/relevo:` command (in `command` or in the hint). The step after `init` gets it. With two lines (`needs-reviewer`) it is printed once.
- **Unattended runs are marked by the environment.** `go-local.mjs` sets `RELEVO_UNATTENDED=1` in the process it starts (Claude Code and Antigravity); `GITHUB_ACTIONS=true` covers the cloud. With either, the three outputs are empty. Alternative: let the model decide; discarded because it cannot tell reliably.
- **The warning goes in "Where it runs"** of the `go` skill, before the worktree is made.
- **The agreement file** is proposed outside the repository as `~/relevo-agreements/<repository>-<short-title>.md`; a path the person names instead is used, as today. It holds the whole list with its ids and "To document".

## Risks / Trade-offs

- A reserved interview may end without `think` regaining control, so the offer is not made → the message before the interview says it will be offered, and the instruction stays in the conversation. Checked by hand.
- `ship` stopped on an approved pull request has the step of `pr-open` (owner `approver`) and gets no sentence → accepted: a missing sentence is cheaper than one that tells a person to run what they cannot yet run.
- A person's own CI that runs Relevo commands outside GitHub Actions and `go-local` would see the sentence → harmless.
- A skill may forget the flag → a test checks each skill file.

## Assumptions

- `status` and `doctor` count as commands with a next step: `status` when it lists a command for the person, `doctor` when it names a Relevo command as the fix.
- When the owner of the step is a role the person may or may not have (spec writer, assignee), the sentence is shown.
- In `issue`, answering nothing or `ready` leaves a command for the person; `ready` and `go` does not.

## From the issue: Verification

- D6: (Q7) two weeks after the release, the maintainer repeats by hand the measurement of local usage and compares the share of the main conversation spent in turns with more than 200k of context. Below 50% would be a good result; the mix of work of those weeks can move it. It does not block the merge.
- Run `think`, `issue` from the saved file in a new conversation, and an interactive `go`, and read what each says.
