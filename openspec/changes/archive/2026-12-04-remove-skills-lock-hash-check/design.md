# Design

## Context

`doctor` computes a hash of each installed skill folder (`folderHash`, `lockDifferences` in `scripts/lib/role-skills.mjs`), compares it with `computedHash` in `skills-lock.json` and emits `skills.lock.*`. The recipe was inferred from one lock file and no longer matches what the CLI writes. See proposal.md - Why.

## Goals / Non-Goals

**Goals:**
- Remove the comparison and everything that exists only for it.

**Non-Goals:**
- Any other use of `skills-lock.json` (protected paths, `init`, agents, `security`, `go`).
- Verifying skills by another means.
- Bumping the version.

## Decisions

- **Delete rather than fix the algorithm.** Re-deriving the recipe of the CLI can break again at its next release, and a wrong guess means false alarms. The lock is a convenience file, not a security boundary. Discarded: re-deriving it, with or without a self-test that silences the warning.
- **No replacement note.** A permanent "hashes are not verified" line is noise.
- **Remove the dead code.** `folderHash`, `lockDifferences`, the `createHash` import, the lock block in `gatherFacts`, the `skillLockDifferences` fact, the warning in the results, and the `readFolder` probe with its helper in `scripts/doctor.mjs`, whose only reader is that block. Imports left unused (`SKILL_DIRS`, `platformFolders` in `scripts/lib/doctor.mjs`) go too, after checking there is no other reader.
- **One behavior test replaces the comparison tests.** It runs `gatherFacts` and `runChecks` on a project whose locks (root and platform) hold wrong hashes and asserts that no result id starts with `skills.lock.` and no message mentions a hash of the lock. The assertion that `doctor` resolves the skills of a platform the way `go` does, which today lives in a comparison test, is kept.

## Risks / Trade-offs

- A skill modified on disk outside a run goes unreported. → Changes in a diff are still refused as protected paths and reviewed in git.
