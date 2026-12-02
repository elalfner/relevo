# Tasks

## 1. Logic

- [x] 1.1 Add `'*-adminsdk-*.json'` to the service configuration block of `BASE_PATTERNS` in `scripts/lib/restricted-paths.mjs`; verify with the tests of group 2.

## 2. Tests

- [x] 2.1 In `tests/restricted-paths.test.mjs`, test that `my-app-firebase-adminsdk-abc12-0123456789.json` is restricted at the root and at depth, that `key.json` is not, and that no exemption applies; run `node --test tests/restricted-paths.test.mjs`.
- [x] 2.2 In `tests/restricted-settings.test.mjs`, test that the generated Claude read rules and the `relevo:restricted` denials of `relevo-go.yml` contain `**/*-adminsdk-*.json`; run the file.
- [x] 2.3 In `tests/doctor.test.mjs`, test that a versioned `*-adminsdk-*.json` gives `[FAIL]` under `restricted.versioned`, and that the diff check refuses it; run the file.

## 3. Documentation

- [x] 3.1 Update `docs/security.md` and `docs/security.es.md`: the base list and the limit "the check is by name" naming the service account; verify both mention `*-adminsdk-*.json`.
- [x] 3.2 Update `docs/upgrading.md` and `docs/upgrading.es.md` with the upgrade note (a versioned service account now fails; how to take it out of the repository); verify both pages.
- [x] 3.3 Add the entry to `CHANGELOG.md` (#253) and set the version as `RELEASING.md` says.

## 4. Verification

- [x] 4.1 Run the full test suite and `openspec validate restrict-firebase-service-account`; both pass.
