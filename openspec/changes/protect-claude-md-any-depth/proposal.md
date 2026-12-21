# Proposal

## Why

Relevo protects the file named in `qa.rules_from` and, at any depth, `AGENTS.md` and `GEMINI.md`, so an unattended run cannot rewrite its own instructions. A `CLAUDE.md` inside a folder (`website/CLAUDE.md`) is read by Claude Code when it works there, but it is protected only when `qa.rules_from` lists it, so a build could create or edit it (issue #332).

## What Changes

- A file named `CLAUDE.md` is a hard protected path at any depth, with or without `qa.rules_from`. The match is case-insensitive (`claude.md` too, because file systems differ in case); `NOTCLAUDE.md` and `claude.md.bak` are not protected.
- No `Allow-paths:` line can allow it: the issue check reports it like `AGENTS.md`.
- The pages that list the protected paths (English and Spanish) name `CLAUDE.md` at any depth next to `AGENTS.md` and `GEMINI.md`.
- `CHANGELOG.md` gets an `[Unreleased]` entry.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `security`: one added requirement, `CLAUDE.md` is protected at any depth.

## Impact

- `scripts/lib/protected-paths.mjs` and `tests/protected-paths.test.mjs`; `docs/security.md`, `docs/issue-format.md` and their Spanish pages; `CHANGELOG.md`.
- Out of scope: reading a `CLAUDE.md` for QA (`qa.rules_from` is unchanged), `.claude/` settings other than the skill folders, a commit made by hand outside a run.
