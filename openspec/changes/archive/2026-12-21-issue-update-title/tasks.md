# Tasks

## 1. Tracker

- [x] 1.1 Generalize `scripts/lib/tracker/edit-body.mjs` into `editIssue` with optional `title` and `body`, a `hasBranch` lookup, the rules of `can-edit-issue` and one withdrawal of `ready`; keep `editBody`. Verify with new cases in `tests/tracker-edit-body.test.mjs` (same title → unchanged, branch → title kept and text written, lookup error → title kept, state refused → nothing changed, approved without the option → refused).
- [x] 1.2 Add `issueEdit` to `scripts/lib/tracker/index.mjs` (`VERBS`), `github.mjs` (`gh issue edit --title/--body-file`) and `files.mjs` (rewrite with new title, body kept). Verify with `tests/tracker-files.test.mjs` and `tests/tracker.test.mjs`, including the web-session path of `gh-web.mjs`.
- [x] 1.3 Add the command `issue-edit` to `scripts/tracker.mjs` (`--title`, `--body-file`, `--withdraw-approval`) and its header comment. Verify with `tests/tracker-enforcement.test.mjs` and running it against a files project.

## 2. Skill and documentation

- [x] 2.1 Update `skills/issue/references/update.md` (steps 1, 5, 6, 7: read the title, propose or take a new one, check it, show "current → new", apply with `issue-edit`, branch rule and message) and the "Never" list of `skills/issue/SKILL.md`. Verify with `tests/skill-issue.test.mjs` cases for the new wording.
- [x] 2.2 Update `docs/commands.md` and add an entry to `CHANGELOG.md`. Verify with `tests/changelog.test.mjs` and a read of both texts.
- [x] 2.3 Run `openspec validate issue-update-title --strict` and the full test suite (`npm test`) and verify both pass.
