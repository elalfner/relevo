# Proposal

## Why

The restricted-files list has no entry for a Firebase service account (`<project>-firebase-adminsdk-<id>-<hash>.json`). Such a file holds a private key, yet a repository can version it today and neither `/relevo:doctor` nor `go` says anything (issue #253).

## What Changes

- Add `*-adminsdk-*.json` to the base list of restricted files, so it is restricted like the other private credentials: `doctor` fails for a versioned one, `go` stops with "restricted file in the diff", and the generated agent denials include it.
- **BREAKING** for a repository that versions a service account: `/relevo:doctor` starts to fail. The upgrade note says how to take the file out of the repository.
- Document the base list, the limit of the check by name (a renamed service account such as `key.json` is not detected; add it to `restricted_paths`) and the upgrade note, in English and Spanish.
- The pattern is never exemptible by any setting of `relevo.yml` or of a profile.

## Capabilities

### New Capabilities

### Modified Capabilities
- `security`: the requirement "The base list of restricted files" also covers Firebase service account files.

## Impact

- `scripts/lib/restricted-paths.mjs` (`BASE_PATTERNS`); every consumer reads the list from there.
- Tests: `tests/restricted-paths.test.mjs`, `tests/restricted-settings.test.mjs`, `tests/doctor.test.mjs`.
- Docs: `docs/security.md`, `docs/security.es.md`, `docs/upgrading.md`, `docs/upgrading.es.md`, `CHANGELOG.md`, and the version as `RELEASING.md` says.
- Out of scope: the `restricted_paths_allow` exemption (a later issue that depends on this one) and detection by content.
