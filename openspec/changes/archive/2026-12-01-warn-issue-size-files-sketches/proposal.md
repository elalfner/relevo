# Proposal

## Why

Three problems stop a build, and all three are visible while the issue is written: it is too large for the limits of a run, it needs a file outside its platform, or it asks for a new screen that nobody has seen. Today they show up late, after tokens were spent or at commit time (#248).

## What Changes

- The check of a draft warns when the draft has more than 10 `WHEN` / `THEN` scenarios, says how many it has, and `/relevo:issue` proposes how to split it. Exactly 10 does not warn; edge cases are not counted. If the person decides not to split, the issue is created as it is and the split is not proposed again.
- The check warns when a line of the draft asks to change a file outside the folder of the platform of the issue and no `Allow-paths:` line covers it. `/relevo:issue` proposes the `Allow-paths:` line and writes it only if the person accepts. Nothing is reported when the platform is the root of the repository or the repository declares no platforms, nor for `GLOSSARY.md`, files under `docs/adr/` and the files of `openspec/`.
- `/relevo:issue` asks for a reference or an approved sketch when the draft is for a screen that does not exist yet and has no `Design reference` section. A draft that changes an existing screen is not asked.
- None of the three warnings blocks the creation of the issue.

Out of scope: raising the limits of a run, and checking an issue again when it is approved or built.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `issue`: the check and the skill warn about size, outside files and a new screen without a reference, before the draft is approved.

## Impact

`scripts/lib/issue-check.mjs`, a new helper for the outside files, `scripts/check-issue.mjs` (it learns the folders of the platforms), `skills/issue/SKILL.md`, their tests (`tests/issue-check.test.mjs`, `tests/skill-issue.test.mjs`), `docs/issue-format.md` and `CHANGELOG.md`. No limit, protected path or credential guard changes (C1).
