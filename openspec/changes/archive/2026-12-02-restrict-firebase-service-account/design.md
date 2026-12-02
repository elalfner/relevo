# Design

## Context

`BASE_PATTERNS` in `scripts/lib/restricted-paths.mjs` is the single list; `claudeReadRules`, `denyPatterns`, the diff check and `restrictedChecks` in `scripts/lib/doctor.mjs` all derive from it. A pattern without `/` matches at any depth. `EXEMPT_NAMES` is by exact name and only for `.env.*` examples.

## Goals / Non-Goals

**Goals:**
- Restrict `*-adminsdk-*.json` through the existing list, with no new logic.

**Non-Goals:**
- The `restricted_paths_allow` exemption (separate issue); detection by content.

## Decisions

- **One entry in `BASE_PATTERNS`, in the service configuration block.** Every consumer already reads the list, so doctor, the diff check and the denials follow. Alternative: a separate list for credentials (more code, two places to forget).
- **Not exemptible.** `EXEMPT_NAMES` is not touched, so no pattern or setting can exempt it. A service account is not client configuration.
- **By name only.** Relevo never opens a restricted file, so a renamed service account is a documented limit; the project adds it to `restricted_paths`.
- **Upgrade note, not a migration.** A repository versioning one starts to fail in doctor; the note explains how to untrack it (`git rm --cached`, ignore it, rotate the key as it is in the history).

## Risks / Trade-offs

- [A repository versions a service account and now fails] → the intended hardening; `CHANGELOG.md` and `docs/upgrading*.md` explain the fix.
- [A false match on an unrelated `*-adminsdk-*.json`] → unlikely name; the project can rename it.
