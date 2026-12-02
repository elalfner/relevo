# Tasks

## 1. Inventory

- [x] 1.1 List every `openspec` command, flag and JSON field the plugin uses (search `scripts/`, `skills/`, `agents/`, `templates/`), with the file of each call site, in a scratchpad file; verify that every command found by `grep -rn "openspec "` appears in it.

## 2. Run against both versions

- [x] 2.1 Install OpenSpec 1.14.3 and 2.2.0 under the scratchpad (not globally), create a scratch project with `openspec init` and a copy of this repository's `openspec/`; verify `openspec --version` of each binary.
- [x] 2.2 Run every inventoried command with its flags on both versions and diff the exit codes, the JSON keys and their types; verify that each inventory row has a result for both versions.
- [x] 2.3 Mark each row compatible, changed (name the field that moved) or broken (name the replacing command, if any); verify that no row is left without a verdict.

## 3. Naming rule

- [x] 3.1 Find the OpenSpec release that introduced "a change name must start with a letter" by trying `openspec new change 241-x` across releases and confirming with its release notes; verify the report can cite the version and the evidence.

## 4. Report

- [x] 4.1 Write the report as a table (command or field, status, evidence, replacement) and post it as a comment on #241 with `gh issue comment`; verify with `gh issue view 241 --comments` that it is there and that compatible rows are included.
- [x] 4.2 Verify that `git status` shows no change outside `openspec/changes/audit-openspec-2x/` and that `OPENSPEC_VERSION: '1.14.3'` is unchanged in `templates/workflows/relevo-go.yml` and `relevo-ship.yml`.

## Workflow follow-up

- Archive the change once #241 is delivered.
