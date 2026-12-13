# Design

## Context

Both pages tell the evaluation in dated sections, followed by "What this does not show", "Run it again" and "Compare one QA agent with the five lenses". The parity test (`tests/readme-sync.test.mjs`) reads both pages.

## Goals / Non-Goals

**Goals:** one new section per page that can be read on its own, with the same content in both languages.

**Non-Goals:** classifying the rejections, fixing seeded cases or the cost estimate, running the evaluation again, changing the rule.

## Decisions

- **One section, between "The `bugs` lens" and "What this does not show".** It keeps the dated results in order. Putting it inside the section about the mode would bury a result under usage instructions.
- **The limits of this run stay inside the new section.** "What this does not show" speaks of the earlier runs of 11 cases; mixing the two samples would make both unclear.
- **Figures copied from D20, not recomputed.** The costs there are rounded from unrounded values, so sums and percentages computed from the table can differ in the last digit (41.69 against 41.68).
- **A CHANGELOG entry.** The issue does not ask for it; the repository records documentation changes there.

## Risks / Trade-offs

- [The report is not in the repository, so the figures cannot be checked against it] → the person who ran it compares the pages with D20.
- [A reader takes the result as proof] → the section states that it is a signal from one run.
