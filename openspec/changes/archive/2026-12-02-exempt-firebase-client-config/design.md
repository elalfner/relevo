# Design

## Context

`restrictedList(config)` and `restrictedListFromText(text)` in `scripts/lib/restricted-paths.mjs` are the single point every consumer reads (doctor, the diff check, `claudeReadRules`, the `relevo:restricted` block, `go-local`, `init`, and a dozen scripts). `BASE_PATTERNS` holds both Firebase names. `restrictedListFromText` is built to fail closed: a file that does not parse still yields the `restricted_paths` entries. An exemption goes the other way, so it needs the opposite rule.

## Goals / Non-Goals

**Goals:**
- Let `relevo.yml` take `google-services.json` and `GoogleService-Info.plist` out of the list, with no change in any consumer script.

**Non-Goals:**
- Exempting any other name or a path; keeping a read denial for an exempted file; profile-level exemptions.

## Decisions

- **Key `restricted_paths_allow`, a list of names, empty by default** (D1, D6, D7). Opt-in, mirrors `restricted_paths`. Declared in `SETTINGS` of `scripts/lib/config.mjs` with a new type `restricted-allow`.
- **Closed set, by name** (D2). An exported constant `ALLOWABLE_NAMES = ['google-services.json', 'GoogleService-Info.plist']` next to `EXEMPT_NAMES`, and `invalidAllowEntries(entries)` beside `invalidRestrictedEntries`; the config validator uses it, so the error names `restricted_paths_allow` and the entry.
- **The exemption removes the pattern from the list** (D3, C5). `restrictedList(config)` filters `config.restricted_paths_allow` (intersected with the closed set, as a second guard) out of `BASE_PATTERNS`. Because every consumer derives its checks and denials from the list, doctor, `go` and the denials follow without change. Alternative: a second "may be versioned" list (two lists in every script, rejected).
- **Fail closed in `restrictedListFromText`** (D4). It applies the exemption only when `loadConfig(text).ok` is true; on a parse error or a validation error it builds the list with no exemption, as today. `loadConfig` lives in `config.mjs`, which already imports `restricted-paths.mjs`; the circular import is safe because both are used only at call time, but if the loader complains the config-side validation is moved to a small shared module. A text whose `restricted_paths_allow` is invalid is not valid, so nothing is exempted.
- **Only the repository's `relevo.yml`** (D8). Nothing reads profiles for this key; a profile that declares it is ignored, and a test pins it.
- **The folder still counts** (D10). Removing only the name patterns leaves `secrets/` and the platform `secrets/` folders in the list, so `android/secrets/google-services.json` stays restricted with no extra code.
- **`doctor` note** (D9). `restrictedChecks` in `scripts/lib/doctor.mjs` adds `note('restricted.allow', ...)` naming the exemption when the validated config has a non-empty `restricted_paths_allow`; nothing when absent or invalid (the config error is reported elsewhere).
- **Stale block, no migration** (D11). `restrictedBlockState` already compares the block with the list, so an exemption makes it `stale`; `/relevo:init` rewrites it.

## Risks / Trade-offs

- [A typo in `relevo.yml` makes the exemption disappear and `doctor` fail again] → the intended fail-closed behavior; the validation error says why.
- [An exempted file no longer has a read denial] → documented in `docs/security*.md` and the ADR; the file holds client identifiers, not secrets.
- [Circular import between `config.mjs` and `restricted-paths.mjs`] → call-time use only; tests exercise both entry points.
- [The exemption by name lifts the file at any depth] → assumption A1 of the issue; both files are client configuration wherever they are.
