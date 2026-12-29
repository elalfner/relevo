## 1. Teach the case and measure it

- [x] 1.1 Add to `agents/dev.md`, in at most five lines, the rule of a retry after a lost answer and its open question, and to `agents/qa-bugs.md`, in at most five lines, the finding with its sequence of calls and what is not a finding.
- [x] 1.2 Add the seeded case `tests/fixtures/lens-defects/bugs/vue/retry-after-lost-answer/` (`case.json`, `bad/`, `good/`), the good variant differing only by the fix.
- [x] 1.3 Update `tests/eval-lenses.test.mjs` for five `bugs` cases and add tests that the two agent files state the rule and that the case loads with its two variants.
