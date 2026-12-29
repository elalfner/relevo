# Spec Delta

## ADDED Requirements

### Requirement: The `bugs` lens reports a retry that reports success for unsaved input
The `bugs` lens SHALL report a change where a retry with a different input can report success while the server keeps the first one, with the sequence of calls. It SHALL NOT raise a finding for a retry with the same input, for a screen that shows the refusal of a second write with the same key, or for a change that writes nothing or whose write cannot be retried.

#### Scenario: A retry with a different input
- **WHEN** the `bugs` lens reviews a change where a retry with a different input can report success while the server keeps the first one
- **THEN** it reports a finding with the sequence of calls

#### Scenario: No defect
- **WHEN** the retry carries the same input, the screen shows the refusal of the server, the write cannot be retried or the change writes nothing
- **THEN** the lens raises no finding for it

### Requirement: The evaluation seeds the retry after a lost answer
The evaluation harness SHALL include a `bugs` case for this defect, with a bad variant that has the defect and a good variant that differs only by the fix, built from a neutral example.

#### Scenario: The seeded case
- **WHEN** the lens evaluation runs the seeded case of this defect
- **THEN** the lens rejects the bad variant and passes the good one

#### Scenario: The seeded case measures the lines of the lens
- **WHEN** the lens evaluation runs the seeded case on the lens without the lines of `agents/qa-bugs.md` for this defect, three times
- **THEN** the lens misses the defect in at least two of the runs, or, when no case that was tried does that, `agents/qa-bugs.md` carries no line for this defect
