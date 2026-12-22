## 1. The engine

- [x] 1.1 Port the parsers OpenSpec 2.4.1 archives with (requirement blocks, delta sections, code fences, HTML comments, structure, line endings) to `scripts/lib/spec-engine/`, each ported file starting with the credit line of D21; verify with unit tests for fences, comments, CRLF and case or spacing variants
- [x] 1.2 Port the merge of deltas (rename, remove, modify, add), its clashes, new capabilities and retired specifications; verify with one test per scenario
- [x] 1.3 Add `scripts/spec.mjs archive <change> -y`: the checks that make OpenSpec stop, writing the specifications, moving the change to the dated archive folder, refusing a missing or archived change and any path or link that leaves `openspec/`; verify with tests

## 2. Proof and credit

- [x] 2.1 Add a contract test in `tests/` that replays the archived changes of this repository in date order from empty specifications through the engine and through OpenSpec 2.4.1 and compares both `openspec/` folders after each change, plus fixtures for the edge cases; skipped with a message without OpenSpec 2.4.1; verify with `npm test`
- [x] 2.2 Update `NOTICE`: reproduce `Copyright (c) 2025 FISSION AI INC` instead of `2024 OpenSpec Contributors` and stop saying the plugin includes no OpenSpec file (C1); verify by reading it and with `npm test`

## 3. Review corrections [Iteration 1]

- [x] 3.1 Test: add regression tests that fail without the corrections below: retirement through a link (spec.md or a folder above it leaving openspec/), restricted write target and linked openspec/, failed copy and failed cleanup, the copy fallback refusing a restricted file, a retirement rolled back, a specification changed before the lock, ordinary and rejected .openspec.yaml values
- [x] 3.2 Require the folder that holds each specification to resolve inside openspec/ before any write, delete or prune
- [x] 3.3 Check restricted files on every target, by name and by resolved path relative to the project root, before the first write, including when openspec/ is a link
- [x] 3.4 Handle failures of the copy fallback, the removal of the source and pruning: remove a partial copy, keep a complete one, and never say nothing was archived when something changed
- [x] 3.5 Take the archive lock before reading the specifications, or re-check them under the lock as OpenSpec does
- [x] 3.6 Read .openspec.yaml as OpenSpec does for plain, quoted and block scalars, unknown and x- keys and comments; refuse what OpenSpec rejects (null affected_areas, non-text list items); add contract fixtures
