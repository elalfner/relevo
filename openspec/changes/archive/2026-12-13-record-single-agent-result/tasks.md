# Tasks

## 1. Pages

- [x] 1.1 In `docs/lens-evaluation.md`, add the section dated 2026-12-13 before "What this does not show" with the table of D20, the per-category counts, the rule and outcome, the failed case, the rejected good variants and the limits; verify each figure against D20
- [x] 1.2 In the same page, replace "There is no measurement of the single QA agent..." and the opening of "Compare one QA agent with the five lenses" with pointers to the new section; verify with `grep` that neither old sentence remains
- [x] 1.3 Make the same changes in `docs/lens-evaluation.es.md`; verify that both pages have the same headings and tables and that `node --test tests/readme-sync.test.mjs` passes

## 2. Record and check

- [x] 2.1 Add the entry under Unreleased in `CHANGELOG.md`; verify it names no local path, account or private project
- [x] 2.2 Run the whole test suite and `openspec validate record-single-agent-result --strict`; verify both pass

## Workflow follow-up

- A person compares the table of the two pages with D20 and reads both in full.
- Sync the delta into `openspec/specs/documentation` and archive the change.
