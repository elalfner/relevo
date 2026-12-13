# Spec Delta

## ADDED Requirements

### Requirement: The one-agent comparison is recorded
`docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` SHALL record, dated 2026-12-13, the comparison of one QA agent with the five lenses: its figures for each side, the rule fixed before the run, its outcome, why the single agent failed, the good variants that the lenses rejected and the limits of the run. They SHALL give no time figure for it and SHALL name no local path, account or private project.

#### Scenario: The figures
- **WHEN** a person reads the lens evaluation page
- **THEN** a section dated 2026-12-13 gives, for the five lenses and for the single agent with `sonnet` and with `opus`, both at `high` effort, the defects found, the wrong categories, the good variants flagged, in total and per category, the cut calls, the cost and the cost difference against the lenses

#### Scenario: The decision
- **WHEN** a person reads that section
- **THEN** it states the rule (100 % of the defects with the right category, no more good variants flagged than the lenses, at least 30 % cheaper), that neither model passes and that the lenses stay

#### Scenario: Why the single agent failed
- **WHEN** a person reads why the single agent failed
- **THEN** it says that both models found the defect of `code/flutter/state-update-after-await` and tagged it `bugs` with the label `PLAUSIBLE` instead of `code`, and that with the default `advisory` mode of `bugs` such a finding is a note that does not block

#### Scenario: The rejected good variants
- **WHEN** a person reads about the good variants
- **THEN** it says, as a finding of its own, that the lenses rejected 7 of the 15 good variants with 10 rejections by single lenses, names each case with the lenses that rejected it, and says that the rejections were not classified as faults of the agent or of the case

#### Scenario: The limits of the run
- **WHEN** a person reads what the run does not show
- **THEN** it says that the seeded cases are isolated and easier than a real diff, that the comparison ran once with repeats only for unexpected results, that the times are not reliable because the computer was suspended, that the cost is the notional figure of a subscription run (7.18 USD estimated, 41.68 USD for the three sides) and that the run stopped at usage limits and was resumed, reusing the finished calls

#### Scenario: The older text
- **WHEN** a person reads the rest of the page
- **THEN** no sentence says that the single agent was never measured, the section about the single-agent mode points to the recorded result, and the earlier sections keep their figures and their threshold
