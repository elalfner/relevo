## 1. Teach the case and measure it

- [x] 1.1 Add to `agents/dev.md`, in at most five lines, the rule of a retry after a lost answer and its open question, and to `agents/qa-bugs.md`, in at most five lines, the finding with its sequence of calls and what is not a finding.
- [x] 1.2 Add the seeded case `tests/fixtures/lens-defects/bugs/vue/retry-after-lost-answer/` (`case.json`, `bad/`, `good/`), the good variant differing only by the fix.
- [x] 1.3 Update `tests/eval-lenses.test.mjs` for five `bugs` cases and add tests that the two agent files state the rule and that the case loads with its two variants.

## 2. Review corrections [Iteration 1]

- [x] 2.1 Find a seeded case for `bugs/vue/retry-after-lost-answer` that the lens misses without the lines of this change in at least 2 of 3 runs and finds with them; if none is found, remove those lines from `agents/qa-bugs.md` and keep a valid case.
- [x] 2.2 Test: keep a test without model calls that fails when the outcome of the correction is undone (the defect of the case real in bad and gone in good, without the comments that give it away; or no line for this defect in `agents/qa-bugs.md`).
- [x] 2.3 Record in `docs/lens-evaluation.md` the results with and without the lines, with the number of runs.
