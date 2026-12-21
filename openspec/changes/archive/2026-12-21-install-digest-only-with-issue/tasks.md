# Tasks

## 1. Init

- [x] 1.1 In `scripts/lib/init.mjs`, skip the digest in the `WORKFLOW_FILES` loop when `digest.issue` is unset and the file is absent; add the manual `workflow.relevo-digest.yml` item (deletes nothing) when it is present; verify with new cases in the init tests for the four init scenarios and the new-`relevo.yml` and `runs: local` edge cases
- [x] 1.2 Describe the rule where docs list the workflows `init` adds (`docs/commands.md`, `docs/configuration.md` and their Spanish pages) and add an entry to `CHANGELOG.md`; verify with `grep` that each page says the digest needs `digest.issue`

## 2. Doctor

- [x] 2.1 In `scripts/lib/doctor.mjs`, leave the missing-digest result out when `digest.issue` is unset; verify with doctor tests for both doctor scenarios

## 3. Integration

- [x] 3.1 Run the project's test suite and `openspec validate install-digest-only-with-issue --strict`; verify both pass
