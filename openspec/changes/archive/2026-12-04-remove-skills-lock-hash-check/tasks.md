# Tasks

## 1. Remove the comparison

- [x] 1.1 In `tests/doctor.test.mjs`, replace the comparison tests ("Altered skill", "Lock file in the folder of a platform", "Skills at the root" and the lock assertions of the `gatherFacts` role-skills test) with a test where `skills-lock.json` at the root and `app/skills-lock.json` hold wrong hashes and no result is `skills.lock.*` or speaks of the hashes; keep the assertion that a platform skill resolves to its path under `app/`. Remove the `folderHash` import and the `skillLockDifferences` and `readFolder` stubs. Verify the new test fails before 1.2.
- [x] 1.2 Remove the lock block of `gatherFacts`, the `skillLockDifferences` fact, the `skills.lock.*` warning, the `readFolder` probe comment and the unused imports in `scripts/lib/doctor.mjs`, and the `readFolder` helper and its wiring in `scripts/doctor.mjs`. Verify `node --test tests/doctor.test.mjs` passes.
- [x] 1.3 Remove `folderHash`, `lockDifferences` and the `createHash` import from `scripts/lib/role-skills.mjs`, and their tests and imports from `tests/role-skills.test.mjs`. Verify `node --test tests/role-skills.test.mjs` passes and `grep -rnE "folderHash|lockDifferences|skillLockDifferences|readFolder" scripts tests` finds nothing.

## 2. Documentation

- [x] 2.1 Remove the clause about a skill that no longer matches `skills-lock.json` from `docs/stacks.md` and `docs/stacks.es.md`; keep the sentences about committing and protecting the lock. Verify both files say the same.
- [x] 2.2 Add a `### Fixed` entry for #270 under `[Unreleased]` in `CHANGELOG.md`, without bumping any version. Verify `git diff` touches no version.

## 3. Verification

- [x] 3.1 Run `npm test` and `openspec validate remove-skills-lock-hash-check --strict` and verify both pass; run `node scripts/doctor.mjs` in this repository and verify the output has no `skills.lock.` line and no message about the hashes.
