# Tasks

## 1. Rule

- [x] 1.1 In `scripts/lib/protected-paths.mjs`, protect `CLAUDE.md` at any depth, case-insensitively, in `hardRule` and `hardPathsInAllow`; verify with tests for subfolder, root outside `qa.rules_from`, `claude.md`, `NOTCLAUDE.md`, `claude.md.bak` and an `Allow-paths:` entry or glob

## 2. Documentation

- [x] 2.1 Name `CLAUDE.md` at any depth next to `AGENTS.md` and `GEMINI.md` in `docs/security.md`, `docs/issue-format.md` and their Spanish pages, and in `skills/issue/SKILL.md` if it lists them; add an `[Unreleased]` entry to `CHANGELOG.md`

## 3. Integration

- [x] 3.1 Run `npm test` and `openspec validate protect-claude-md-any-depth --strict`; verify both pass
