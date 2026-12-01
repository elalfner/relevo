# Proposal

## Why

Running several commands in one long conversation costs more tokens, because every turn sends again everything said before it, and nothing in Relevo says so (issue #227). The people who pay that cost do not know about it.

## What Changes

- A command a person ran, whose next step is a command that the same person can run, adds one short sentence next to it: run it in a new conversation. It is only in the conversation, never in a comment of the issue.
- `think` always offers to save the agreement (not only in long sessions), asks a direct yes/no question that names a file outside the repository, and says so already in the message that asks for `/grill-with-docs`.
- An interactive `go` without `--local` warns once, before it builds, that a conversation with history spends more, and goes on.
- A build with nobody watching prints neither the sentence nor the warning.
- The guide and the commands page, in English and Spanish, get one paragraph, "One conversation per command".

No review step, lens, retry, model or default of where `go` builds changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `issue-lifecycle`: the reports in the conversation recommend a new conversation next to the next step.
- `think`: the hand-off offers to save the agreement in every case, replacing the offer for long sessions only.
- `go`: the warning of an interactive build.
- `documentation`: the paragraph about one conversation per command.

## Impact

- `scripts/next-step.mjs`, `scripts/lib/next-step.mjs` (new output, posted messages unchanged), `scripts/lib/go-local.mjs`.
- `skills/{think,issue,go,review,fix,ship,init,status,doctor}/SKILL.md`.
- `docs/guide.md`, `docs/guide.es.md`, `docs/commands.md`, `docs/commands.es.md`, `CHANGELOG.md`.
- Tests of the scripts, the skills and the documentation. No new dependency.
