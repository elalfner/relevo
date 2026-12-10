# Proposal

## Why

`/relevo:doctor` warns that a skill "differs from the hash in skills-lock.json" right after a fresh `npx skills add ... --copy`, with the files identical to upstream (#270). The hash the current skills CLI writes cannot be reproduced, so every such warning is noise.

## What Changes

- `doctor` stops comparing skill folders with `skills-lock.json`, at the root and in the folder of a platform. No `skills.lock.*` warning and no note replaces it.
- The code that only feeds the comparison is removed, with its tests.
- The documentation and the specifications stop promising the comparison.
- `skills-lock.json` and the skill folders stay protected paths. `init`, the agents and the `security` and `go` specifications do not change.
- `CHANGELOG.md` gets a `Fixed` entry under `[Unreleased]`. The version is not bumped here; it follows `RELEASING.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-skills`: `doctor` no longer compares skills with the lock; the requirement about which lock file is checked is removed.
- `init-doctor`: reading the skills of the roles no longer includes the warning about a difference with the lock.

## Impact

- `scripts/lib/role-skills.mjs`, `scripts/lib/doctor.mjs`, `scripts/doctor.mjs`.
- `tests/doctor.test.mjs`, `tests/role-skills.test.mjs`.
- `docs/stacks.md`, `docs/stacks.es.md`, `CHANGELOG.md`.
- A skill edited by hand after it was installed is no longer reported by `doctor`. A change to it in a diff is still refused as a protected path.
