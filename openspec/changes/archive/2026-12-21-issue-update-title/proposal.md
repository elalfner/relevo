# Proposal

## Why

`/relevo:issue <n>` updates the text of an existing issue but never its title. When the text changes its subject the title stays wrong and the person has to fix it outside Relevo (issue #299).

## What Changes

- `/relevo:issue <n>` can change the title under the same rules as the text: an issue with no lifecycle label, one in `needs-spec`, or a `ready` one after its approval is withdrawn.
- The person can ask for a title, or `issue` proposes one when the new text no longer matches the title. It shows "current title → new title" next to the changes of the text, and one clear yes covers both. Changing only the title is possible and leaves the text exactly as it was.
- The new title passes the same check as at creation (at most 72 characters, no emoji, nothing that looks like a credential).
- An issue that already has a branch `feature/<n>-*` keeps its title: the text can change, `issue` says why the title cannot. If the branch cannot be looked up, the title is not changed and the answer says why.
- The tracker gets a command to change the title (GitHub and `tracker: files`, also in a web session) that applies the same rules as the text and the same single withdrawal of `ready`.
- The existing scenario "Approved" no longer says that an update leaves the title as it was.

## Capabilities

### New Capabilities

### Modified Capabilities
- `issue`: update mode may change the title (proposal, one approval, branch rule, check, edge cases); "Approved" scenario and the rule "Never change the title" change.

## Impact

- `skills/issue/references/update.md`, `skills/issue/SKILL.md` (the "Never" list).
- `scripts/tracker.mjs`, `scripts/lib/tracker/{index,github,files,edit-body}.mjs`; `scripts/lib/gh-web.mjs` already accepts `--title`.
- Tests of the tracker, the files tracker and the skill; `docs/commands.md` and `CHANGELOG.md`.
- Out of scope: milestone, assignee, renaming a branch or an existing specification folder.
