## Context

`scripts/lib/delta-check.mjs` applies the archive's rules to find clashes, but only reads; `ship` uses it, so it is not rewritten here. The code to port is `dist/core/specs-apply.js` and `dist/core/archive.js` of the npm package `@fission-ai/openspec@2.4.1`, with what they import (parsers, spec discovery, path containment, line endings, the validation that makes the archive stop).

## Decisions

- `scripts/spec.mjs` is a thin command line over libraries in `scripts/lib/spec-engine/`, reading through `scripts/lib/guarded-fs.mjs` or `assertNotRestricted` (C3).
- Everything that makes `openspec archive <change> -y` stop (validation of the change and of the rebuilt specification included) makes the engine stop with no file changed. The terminal text of OpenSpec is not part of the promise; the files are.
- No API newer than Node 20.19.

## Assumptions

- The contract test lives in `tests/`, runs when `openspec --version` is 2.4.1 and otherwise is skipped with a message that says why.
- A defect of OpenSpec found by the contract test is written down in the run report for a person to report upstream; an unattended run opens no issue in another repository.

## From the issue: Decisions

### D20. The archive is ported and goes first
Decided: the merge of deltas is ported from the code of OpenSpec 2.4.1 instead of written again, and this is the first issue. It is proven against the archived changes of this repository; if the result is not identical, D5 is revisited before the rest is built.
Why: the merge has many special cases (HTML comments, blank lines, retired specifications), and porting is the shortest way to the same bytes.
Discarded: extending `delta-check.mjs` into a writer (it checks, it does not write, and it would miss cases).

### D5. Archiving gives the same result
Decided: archiving a change with Relevo or with OpenSpec leaves `openspec/specs/` identical, byte for byte. This issue covers that point of the promise; the others come with the rest of the engine.
Why: in a mixed project two people archive into the same files, and any difference becomes noise and conflicts.

### D8. Same command, as a plugin script
Decided: the engine runs as `node ${CLAUDE_PLUGIN_ROOT}/scripts/spec.mjs`, and `archive` takes the arguments of `openspec archive` that Relevo uses (`<change> -y`).
Why: prompts and the contract test change as little as possible, and people who install Relevo from the marketplace have no `relevo` command.

### D10. A contract test, and OpenSpec stays in this repository
Decided: a contract test runs the engine and OpenSpec on the same input and compares the result. This repository keeps using OpenSpec (`/opsx:*` and `openspec validate --all` in the CI).
Why: the repository of Relevo is a mixed project every day, so a broken promise shows up here first.

### D15. The reference version
Decided: the promise is the format of OpenSpec 2.x, tested up to 2.4.1, which the contract test pins. OpenSpec 1.x is not promised.
Why: one fixed version to port from and to compare against.

### D18. Node 20.19 and no dependencies
Decided: the engine runs on Node 20.19, the version Relevo promises, and adds no npm dependency.
Why: OpenSpec 2.4.1 needs Node 22.20, and Relevo has no dependencies today.

### D21. Visible credit
Decided: every ported file starts with the line `Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License`, and a defect of OpenSpec found by the contract test is reported to OpenSpec.
Why: copying under the MIT License is allowed; giving credit and reporting back is what keeps it a fair use of their work.

### D26. Node 20 in the CI
Decided: already in place on `dev`, and no task of this issue changes it: the CI runs the tests on Node 20.19 and, with OpenSpec 2.4.1 installed, on Node 22, so a contract test under `tests/` runs there with `npm test`.
Why: D18 promises Node 20.19, and an unattended run may not change the workflows.

## From the issue: Constraints

- C1: `NOTICE` reproduces the notice of the ported version, `Copyright (c) 2025 FISSION AI INC`, instead of `2024 OpenSpec Contributors`, and no longer says that the plugin includes no OpenSpec file.
- C3: the engine never reads or writes outside `openspec/`, with symbolic links resolved, and reads files through `scripts/lib/guarded-fs.mjs` so that restricted files are respected.
- C6: the engine works on the `openspec/` folder of the repository, in the OpenSpec format (D3).

## From the issue: Code pointers

- `scripts/lib/delta-check.mjs`: applies the rules of the archive in OpenSpec's order to find clashes; its parsers of requirements, scenarios, sections and code fences are a base.
- `scripts/lib/archive-check.mjs` and `scripts/check-archive.mjs`: what `ship` checks after an archive.
- `tests/tasks-contract.test.mjs`: the existing contract test against the installed CLI, skipped when it is not installed.
- `scripts/lib/guarded-fs.mjs`: file access that respects restricted files.
- `.github/workflows/ci.yml`: already covers D26; read it, do not change it.
- `NOTICE`: the current credit to OpenSpec.
- The npm package `@fission-ai/openspec@2.4.1`, files `dist/core/specs-apply.js` and `dist/core/archive.js`: the code to port.


---
_Generated by [Claude Code](https://claude.ai/code)_
