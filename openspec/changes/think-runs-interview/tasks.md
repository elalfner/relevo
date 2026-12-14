# Tasks

## 1. The think skill

- [x] 1.1 In `skills/think/SKILL.md`, replace `grill-with-docs` in the description, the required skills, the grill step and the hand-off: invoke `domain-modeling` and `grilling` after a one-line notice and only with open decisions or on request, keep the reserved path per skill, deliver "Settled so far" once at the end; verify each scenario of the `think` delta has its text in the skill
- [x] 1.2 Update the two mentions of the reserved interview in `skills/think/references/interface.md`; verify no "person launches" wording remains outside the reserved path
- [x] 1.3 Update `tests/skill-think.test.mjs` to the new scenarios; verify `node --test tests/skill-think.test.mjs` passes

## 2. Doctor and init

- [x] 2.1 Remove `grill-with-docs` from `REQUIRED_SKILLS` and `SKILL_INSTALL` in `scripts/lib/doctor.mjs`; verify with a test that a missing `grill-with-docs` is neither reported nor offered
- [x] 2.2 Update `tests/doctor.test.mjs` and `tests/init-local.test.mjs`, using `grilling` as the reserved example; verify `node --test tests/doctor.test.mjs tests/init.test.mjs tests/init-local.test.mjs tests/doctor-local.test.mjs` passes

## 3. Documentation

- [x] 3.1 Update `docs/commands.md`, `docs/commands.es.md`, `NOTICE` and add the entry under `[Unreleased]` in `CHANGELOG.md`; verify `grep -rn grill-with-docs` outside `openspec/`, `.agents/` and `.claude/` shows only history and the "left alone" mentions

## 4. Integration

- [x] 4.1 Run `npm test` and `openspec validate think-runs-interview`; verify both pass

## Workflow follow-up

- Check by hand in a new conversation: `/relevo:think` with open decisions starts the interview on its own, and a simple question is answered without one.
- Do the first of those checks on Antigravity too (not tried yet).
- Archive the change once it is accepted.
