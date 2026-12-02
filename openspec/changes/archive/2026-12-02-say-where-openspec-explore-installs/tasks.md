# Tasks

## 1. The install text

- [x] 1.1 Change `SKILL_INSTALL['openspec-explore']` in `scripts/lib/doctor.mjs` to say where OpenSpec 1.x and 2.x write the skill and that `--scope project` keeps it in the repository; verify with `node --test tests/doctor.test.mjs` that the fix of the missing skill contains `openspec init`, `~/.agents/skills` and `--scope project`.
- [x] 1.2 Add tests for the three places that show it: the fix of `doctor`, the detail of the install item of `init`, and the detail of the item of `init --local`; verify with `node --test tests/doctor.test.mjs tests/init.test.mjs tests/init-local.test.mjs` that each contains the location sentence.

## 2. Skills

- [x] 2.1 Say the two locations and `--scope project` in `skills/think/SKILL.md` (where it lists how to install `openspec-explore`) and in `skills/init/SKILL.md` (where it offers `openspec init`); verify with `node --test tests/skill-think.test.mjs` and the tests of `skills/init`, and by reading both files.

## 3. Documentation

- [x] 3.1 Say it in `docs/commands.md`, `docs/commands.es.md`, `docs/get-started.md` and `docs/get-started.es.md`, where they mention `openspec init` for this skill, and add an entry under `[Unreleased]` in `CHANGELOG.md`; verify with `grep -n "scope project" docs/commands*.md docs/get-started*.md` that the four pages carry it, and with `node --test` that the whole suite passes.

## Workflow follow-up

- Archive the change once #252 is delivered.
