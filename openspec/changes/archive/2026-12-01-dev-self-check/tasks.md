# Tasks

## 1. Developer self-check

- [x] 1.1 Add the section `## Check your own work once` to `agents/dev.md` (five checks, modes `build`, `fix`, `replica`, no check in `integrate` or after the time limit, project rules win, problems it cannot correct and template problems are open questions), add the `Self-check:` line to the report block and mention the skip in the time-limit section; verify with new assertions in `tests/agents.test.mjs`

## 2. Documentation and checks

- [x] 2.1 Append the **First-pass build** entry to `GLOSSARY.md` exactly as the `Documentation from the issue` heading of `design.md` gives it
- [x] 2.2 Add an `[Unreleased]` entry to `CHANGELOG.md`; run `npm test` and `openspec validate dev-self-check --strict`; verify both succeed
