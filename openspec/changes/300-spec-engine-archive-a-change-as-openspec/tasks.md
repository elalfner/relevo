## 1. The engine

- [x] 1.1 Port the parsers OpenSpec 2.4.1 archives with (requirement blocks, delta sections, code fences, HTML comments, structure, line endings) to `scripts/lib/spec-engine/`, each ported file starting with the credit line of D21; verify with unit tests for fences, comments, CRLF and case or spacing variants
- [x] 1.2 Port the merge of deltas (rename, remove, modify, add), its clashes, new capabilities and retired specifications; verify with one test per scenario
- [x] 1.3 Add `scripts/spec.mjs archive <change> -y`: the checks that make OpenSpec stop, writing the specifications, moving the change to the dated archive folder, refusing a missing or archived change and any path or link that leaves `openspec/`; verify with tests

## 2. Proof and credit

- [ ] 2.1 Add a contract test in `tests/` that replays the archived changes of this repository in date order from empty specifications through the engine and through OpenSpec 2.4.1 and compares both `openspec/` folders after each change, plus fixtures for the edge cases; skipped with a message without OpenSpec 2.4.1; verify with `npm test`
- [ ] 2.2 Update `NOTICE`: reproduce `Copyright (c) 2025 FISSION AI INC` instead of `2024 OpenSpec Contributors` and stop saying the plugin includes no OpenSpec file (C1); verify by reading it and with `npm test`
