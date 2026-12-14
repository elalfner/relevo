# Proposal

## Why

A review of a backend with its own local instance can run the tests against a database that lacks the migrations of the checkout under review. The gate goes red, looks like a code defect, and a developer attempt is spent on it (issue #284).

## What Changes

- A stack profile can declare `review.prepare`: a project command that brings the local instance up to date with the checkout. It is valid for every stack, refused when it names a remote target (the rules of `review.test`), and no stack of Relevo ships it.
- `/relevo:review` and `/relevo:fix` offer to run it (`review` before its gate, `fix` before the developer agent), after one question that shows the whole command, warns that it can change or delete local data and asks to confirm the data is not production. One yes covers the run; the command runs again before a later gate when the diff changed.
- Both check the reservation of the local instance before preparing, `fix` included.
- When the `test` check of the gate fails in a project with a local instance, Relevo says the instance may be outdated. `review` asks before spending the first developer attempt; `review` and `fix` offer to prepare or update and repeat the gate; `go` and `check` only say it.
- The documentation of the stack profile describes `review.prepare` (English and Spanish), and `GLOSSARY.md` defines **Local instance**.

Out of scope: running the command in `go` or `check`, a read-only check for pending migrations, a default value in any stack, and changes to the retries or to the Compose-folder confirmation.

## Capabilities

### New Capabilities

- `local-instance`: preparing the local instance of a project before the gate, and saying that it may be outdated when the tests fail.

### Modified Capabilities

- `platforms`: the `review` block of a profile accepts `prepare`, with the refusal of remote targets.

## Impact

- `scripts/lib/stack-profile.mjs` (the `review` keys), a new `scripts/local-instance.mjs` with its library, `scripts/lib/messages.mjs` (the `build_failed` comment).
- `skills/review/SKILL.md`, `skills/fix/SKILL.md`, `skills/go/SKILL.md`, `skills/go/references/qa-run.md`, `skills/check/SKILL.md`.
- `docs/stacks*.md`, `docs/commands*.md`, `docs/security*.md`, `GLOSSARY.md`, `CHANGELOG.md`, tests.
- A project that declares nothing sees one difference: the notice on a red `test`, when it has a local instance.
