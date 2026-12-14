## ADDED Requirements

### Requirement: The evaluation has a single-agent mode
The lens evaluation SHALL offer a single-agent mode that runs, on the same seeded cases, the lenses that a build would activate for each case (the interface lens only when the stack of the case has an interface) and one QA agent, so that a person can compare one agent with the five lenses. The mode SHALL change nothing in how builds run QA. The lenses SHALL run with the model and effort of their agent files, and the single agent SHALL run on every case once with `sonnet` at `high` effort and once with `opus` at `high` effort. With `--dry-run` the mode SHALL spend nothing and the report SHALL hold, per category, the results of the lenses and of the single agent for each model.

#### Scenario: A dry run of the mode
- **WHEN** a person runs the single-agent mode with `--dry-run`
- **THEN** nothing is spent, and the report holds, per category, the results of the five lenses and of the single agent for each of its two models

#### Scenario: A case whose stack has no interface
- **WHEN** the single-agent mode runs a case whose stack has no interface
- **THEN** the interface lens does not run on it and the single agent receives no interface rules

#### Scenario: Both sides run the same cases
- **WHEN** `--cases` is given in the single-agent mode
- **THEN** the lenses and the single agent run the same selected cases

#### Scenario: A lens selection is refused
- **WHEN** `--lens` is given together with the single-agent mode
- **THEN** the evaluation is refused with a message saying that the single agent always reviews the five categories

#### Scenario: The estimate
- **WHEN** a real run of the mode prints its estimate
- **THEN** the estimate counts the runs of both sides, says that repeated cases may add runs, and the evaluation still asks before it spends

### Requirement: The single agent is composed from the lens files
The prompt of the single agent SHALL be composed at run time from the text of the five `agents/qa-*.md` files as they are, after a preamble that says they are one reviewer, that the lines leaving work to another lens do not apply, and that every finding carries `Lens: <category>`. The single agent SHALL run without the tools that the lenses disallow and SHALL receive the union of the inputs of the lenses, the interface rules included when the stack of the case has an interface. No agent file SHALL be added for it.

#### Scenario: A lens file changes
- **WHEN** a lens file changes after this requirement
- **THEN** the prompt of the single agent follows it with no copy to update

### Requirement: Found means found with the right category
In the single-agent mode a seeded defect SHALL count as found only when its finding carries the category of the case. A defect found with another category SHALL count as missed and the report SHALL list it apart as "found with the wrong category". The rule SHALL apply per category, the `bugs` category included, and the `CONFIRMED` label of the `bugs` lens SHALL be reported as before and stay outside the rule.

#### Scenario: The right category
- **WHEN** the single agent finds the seeded defect and tags it with the category of the case
- **THEN** the defect counts as found

#### Scenario: The wrong category
- **WHEN** the single agent finds the seeded defect but tags it with another category
- **THEN** the defect counts as missed and the report lists it as "found with the wrong category"

### Requirement: Good variants flagged are counted on both sides
In the single-agent mode every rejection of a good variant SHALL count as a good variant flagged on both sides, a lens that rejects the case of another lens included, and the report SHALL list it with the text of the report that flagged it.

#### Scenario: A lens rejects another lens's good variant
- **WHEN** a lens rejects a good variant of a case written for another lens
- **THEN** it counts as a good variant flagged and the report lists it with the text of that report

### Requirement: The single agent has its own caps and a cut is not a miss
The single agent SHALL run with caps of 60 turns and 5 USD per call. A call that stops at a cap SHALL be reported as "cut", not as missed, and the report SHALL give the turns that each call of the single agent used.

#### Scenario: A call stops at its cap
- **WHEN** a call of the single agent stops at 60 turns or 5 USD
- **THEN** the report marks that call "cut", not missed, and gives the turns each call used

### Requirement: Unexpected results are repeated
In the single-agent mode a case with an unexpected result on either side, a defect missed or a good variant flagged, SHALL run twice more on that side, the majority of the three results SHALL count, and the report SHALL name the cases that were repeated.

#### Scenario: An unexpected result
- **WHEN** a case gives an unexpected result on either side
- **THEN** that case runs twice more on that side, the majority of the three counts, and the report names it as repeated

### Requirement: The single-agent report gives figures and no verdict
At the end of a run of the single-agent mode the report SHALL give, for the five lenses and for each model of the single agent: the defects found, the defects found with the wrong category, the good variants flagged, the total cost, the cost difference against the lenses in percent, and the wall-clock seconds (for the lenses, the slowest lens of each case). It SHALL give no verdict.

#### Scenario: The run ends
- **WHEN** the run ends
- **THEN** the report gives those figures for the lenses and for each model of the single agent, and states no verdict

### Requirement: The tests of the mode spend nothing
The tests of the single-agent mode SHALL use the stub runner and spend no model usage, and the evaluation SHALL stay out of the automatic tests with a model.

#### Scenario: The automatic tests run
- **WHEN** the automatic tests run
- **THEN** the single-agent mode runs only with the stub runner
