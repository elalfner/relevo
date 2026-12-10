# Tasks

## 1. A review has an end

- [x] 1.1 In `scripts/lib/review-state.mjs` and `scripts/review-state.mjs` add `openedAt`, `end <pr|passed|failed|closed>` and `reopen`; verify with tests that a state without `ended` counts as open
- [x] 1.2 Make `owner` exit 3 for an ended review of another change or kind, and `init` move its evidence to `evidence/previous/` (keeping `servers.json` and `servers/`, never overwriting); verify the scenarios of "The state of a review belongs to one change" and "Evidence of a review that is over is kept apart" in `tests/review-state-owner.test.mjs`

## 2. The checkout check

- [x] 2.1 Add `scripts/lib/checkout-check.mjs` and `scripts/checkout-check.mjs`; verify every scenario of "What occupies a checkout" and "An occupied checkout stops the review" in `tests/checkout-check.test.mjs` with made-up project names, and that nothing in the repository changes
- [x] 2.2 Add `--open --issue <n>` across worktrees; verify with a temporary repository with two worktrees, and with none holding a review

## 3. The skill

- [x] 3.1 In `skills/review/SKILL.md` run the check in step 0, add the close section and `--close` to `argument-hint`; verify the order (check before any switch) in `tests/skill-review.test.mjs`
- [x] 3.2 Update steps 2, 7, 8 and the files-project rules (`reopen`, exit 3, `end`, keep `previous/`); verify in `tests/skill-review.test.mjs`

## 4. Documentation

- [x] 4.1 Add the two entries of the issue to `GLOSSARY.md` exactly as written, after the existing ones; verify with `git diff` that nothing else changed
- [x] 4.2 Describe the stop and `--close` in `docs/commands.md` and `docs/commands.es.md`, and add the entry under `[Unreleased]` of `CHANGELOG.md`; verify `node --test tests/docs-claims.test.mjs` passes

## 5. Integration

- [x] 5.1 Run the whole test suite and `openspec validate keep-occupied-checkout-in-review`; both pass (`--strict` only warns about two requirements that were already long)
