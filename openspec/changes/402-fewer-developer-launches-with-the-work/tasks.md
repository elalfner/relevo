# Tasks

## 1. Launches

- [x] 1.1 `taskGroups` adds `launches` (up to 8 pending tasks, big group alone, one per group with replicas or `--tool antigravity`); CLI flag, Antigravity rendering and tests
- [x] 1.2 `run-budget.mjs` accepts and reports the `tasks a.b-c.d` label of a launch; tests

## 2. Saving while the developer builds

- [x] 2.1 `scripts/mid-checkpoint.mjs` and its library: `begin`, `end`, the triggers, lock, refusal messages, retry and progress; tests with a temporary repository, one per scenario
- [x] 2.2 Register the hook in `hooks/hooks.json` for `PostToolUse` and `PostToolUseFailure`; structure tests

## 3. Instructions and documentation

- [ ] 3.1 `skills/go/SKILL.md` and `references/qa-run.md`: launches, `begin`/`end`, labels, unmarked tasks per launch, `pushed_groups`, `--allow-empty`
- [ ] 3.2 `agents/dev.md`: sections in order, mark before the next, compare with the base
- [ ] 3.3 `docs/execution.md` and `docs/execution.es.md` ("Checkpoints and resuming"), and `CHANGELOG.md` only if its convention is an unreleased entry per change
- [ ] 3.4 `GLOSSARY.md`: replace the three entries exactly as given under "Documentation from the issue"
