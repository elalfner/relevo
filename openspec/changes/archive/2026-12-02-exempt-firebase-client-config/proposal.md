# Proposal

## Why

`google-services.json` and `GoogleService-Info.plist` are in the base list of restricted files, so a repository that versions them (usual in Flutter, and allowed by the Firebase documentation because they hold client identifiers, not secrets) gets `[FAIL]` in `/relevo:doctor` and every `go` stops. `restricted_paths` only adds, so the project cannot fix it (issue #254, which depends on #253).

## What Changes

- Add `restricted_paths_allow` to `relevo.yml`: a list of names, empty by default, that accepts only `google-services.json` and `GoogleService-Info.plist`. Any other value fails validation and names the setting and the entry.
- An exempted name leaves the whole list: no `[FAIL]` in `doctor`, no stop of `go`, and no read denial in the agent settings or in the `relevo:restricted` block of `relevo-go.yml`. Denials of everything not exempted stay as they are.
- The exemption is by name at any depth; the location still counts (`android/secrets/google-services.json` stays restricted through the `secrets/` folder).
- Fail closed: if `relevo.yml` does not validate, no exemption applies. A stack or platform profile can never exempt a name.
- `/relevo:doctor` prints a `[note]` naming the exempted files; a `relevo:restricted` block written before the exemption is reported by the existing `restricted.workflow` warning, and `/relevo:init` regenerates it.
- Documentation in English and Spanish, `GLOSSARY.md` entries, an ADR, the changelog and the version.
- Not breaking: without the key nothing changes for anyone.

## Capabilities

### New Capabilities

### Modified Capabilities
- `configuration`: the requirement "Restricted paths setting" gains the exception and a new setting `restricted_paths_allow`.
- `security`: "The base list of restricted files" and "Restricted files are not read by an agent" account for exempted names.
- `agent-adapters`: "The restricted files are rendered as read denials for each agent" leaves out exempted names.

## Impact

- `scripts/lib/restricted-paths.mjs` (`restrictedList`, `restrictedListFromText`, the closed set and its validator), `scripts/lib/config.mjs` (new setting and type), `scripts/lib/doctor.mjs` (the `[note]`). No consumer script changes.
- Tests: `tests/restricted-paths.test.mjs`, `tests/restricted-settings.test.mjs`, `tests/doctor.test.mjs`, `tests/config.test.mjs`.
- Docs: `docs/security.md`, `docs/security.es.md`, `docs/upgrading.md`, `docs/upgrading.es.md`, `CHANGELOG.md`, `GLOSSARY.md`, a new file in `docs/adr/`, and the version as `RELEASING.md` says.
- Out of scope: exempting any other name or a path; keeping the read denial for an exempted file; adding `*-adminsdk-*.json` (#253, done).
