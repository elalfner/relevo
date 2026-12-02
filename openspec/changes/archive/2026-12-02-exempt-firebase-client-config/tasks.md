# Tasks

## 1. Logic

- [x] 1.1 In `scripts/lib/restricted-paths.mjs`, add `ALLOWABLE_NAMES` and `invalidAllowEntries`, and make `restrictedList(config)` drop the names of `config.restricted_paths_allow` that are in the closed set from the base patterns; verify with the tests of group 3.
- [x] 1.2 In `restrictedListFromText`, apply the exemption only when the text parses and `loadConfig` validates it; otherwise build the list with no exemption (keep the existing `restricted_paths` fallback).
- [x] 1.3 In `scripts/lib/config.mjs`, declare `restricted_paths_allow` (default `[]`) with a validator that rejects any value outside the closed set, naming the setting and the entry; make sure a profile cannot set it.
- [x] 1.4 In `scripts/lib/doctor.mjs` `restrictedChecks`, add the `[note]` `restricted.allow` that names the exempted files when an exemption is active.

## 2. Documentation

- [x] 2.1 Update `docs/security.md` and `docs/security.es.md`: the paragraph "A versioned mobile configuration file fails every run" and the table "Three levels of hiding" (an exempted name has no denial and may be versioned); verify both pages.
- [x] 2.2 Update `docs/upgrading.md` and `docs/upgrading.es.md` with the note (how to exempt, then run `/relevo:init` to refresh `relevo-go.yml`); verify both.
- [x] 2.3 Add the two entries to `GLOSSARY.md` after the existing ones, exactly as the issue writes them, and add the ADR "The exemption of restricted files is by name and from a closed set" to `docs/adr/` without a number.
- [x] 2.4 Add the entry to `CHANGELOG.md` (#254) and set the version as `RELEASING.md` says.

## 3. Tests

- [x] 3.1 In `tests/restricted-paths.test.mjs`: the exempted name is not restricted at any depth and the other name still is; `*-adminsdk-*.json` still is; `android/secrets/google-services.json` stays restricted; an empty or absent key changes nothing; an invalid `relevo.yml` exempts nothing and keeps `restricted_paths`; `restrictedList` ignores a value outside the closed set; run `node --test tests/restricted-paths.test.mjs`.
- [x] 3.2 In `tests/config.test.mjs`: `.env`, `key.properties`, `*-adminsdk-*.json` and an arbitrary name in `restricted_paths_allow` are rejected with the setting and the entry; the two names are accepted; run the file.
- [x] 3.3 In `tests/restricted-settings.test.mjs`: the Claude read rules and the `relevo:restricted` denials drop the exempted name and keep every other denial unchanged; run the file.
- [x] 3.4 In `tests/doctor.test.mjs`: a versioned exempted file gives no `[FAIL]`, a versioned `*-adminsdk-*.json` still does, the `[note]` appears with an active exemption, and a block written before the exemption gives the `restricted.workflow` stale warning; add a case that `/relevo:init` regenerates the block without the exempted names; run the file.

## 4. Verification

- [x] 4.1 Run the full test suite and `openspec validate exempt-firebase-client-config`; both pass.
