# Design

## Context

`protected-paths.mjs` has `HARD_ANY_DEPTH = ['AGENTS.md', 'GEMINI.md']`, compared by exact file name in `hardRule`; `hardPathsInAllow` probes the same list. Every consumer (`commit-change`, the issue check, the build preflight, protected mentions, config validation of design files) goes through `hardRule`, `checkProtected` and `hardPathsInAllow`.

## Decisions

- **D1 (issue)**: `CLAUDE.md` joins the any-depth list, so one rule covers the root, a subfolder and the platform folders.
- **Case**: only the new entry is case-insensitive, as the issue asks; `AGENTS.md` and `GEMINI.md` keep their exact match, to keep the change to what the issue settles. The rule reported is the canonical `CLAUDE.md`.
- **Allow-paths**: `hardRule` already runs before the soft tier and ignores `allow`; `hardPathsInAllow` reports an entry naming it (`claude.md`, `website/CLAUDE.md`) through `hardRule`, and a glob that covers it (`**`, `*.md`) through the probe `CLAUDE.md`.
- No change to `qa.rules_from`: when it lists `CLAUDE.md` the exact rule matches first, so the reported rule is unchanged.

## Risks

A project that lets a run write `CLAUDE.md` on purpose can no longer do so; a person commits it by hand, which is unaffected.
