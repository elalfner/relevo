# Proposal

## Why

`/relevo:think` explores an idea and then stops to ask the person to type `/grill-with-docs`, because that third-party skill sets `disable-model-invocation`. Its whole body only calls `grilling` and `domain-modeling`, which are not reserved, so the manual step buys nothing. Issue #286.

## What Changes

- `think` invokes `grilling` and `domain-modeling` itself, in the same conversation, after a one-line notice.
- The interview starts on its own only when decisions are still open; a simple question is answered. The person can always ask for the interview.
- "Settled so far" is delivered once, when the interview ends, followed by the hand-off to `/relevo:issue` and the offer to save the agreement.
- A `grilling` or `domain-modeling` that becomes reserved is still asked for, with the list and the hand-off in that message.
- `grill-with-docs` is no longer required by `think`, `doctor` or `init`. An installed copy is left alone.
- `think` keeps writing nothing to `GLOSSARY.md` or `docs/adr/`.

Out of scope: making Relevo commands invocable by the model, and editing or copying third-party skills.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `think`: which skills it runs, when the interview starts, the required skills, the hand-off and when the list with ids is written.
- `init-doctor`: `grill-with-docs` leaves the required external tools.

## Impact

`skills/think/SKILL.md` and `references/interface.md`, `scripts/lib/doctor.mjs` (read by `init` and `init-local`), their tests, `NOTICE`, `docs/commands.md`, `docs/commands.es.md` and `CHANGELOG.md`.
