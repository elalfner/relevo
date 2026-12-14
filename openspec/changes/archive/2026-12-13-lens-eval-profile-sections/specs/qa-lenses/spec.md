# Spec Delta

## ADDED Requirements

### Requirement: The evaluation gives the stack profile sections of a build
The evaluation SHALL give the `security` and `code` lenses, in both of its modes, the output of `stack-profile.mjs --lens <lens>` for the stack of the case, as a build does, and SHALL give the single agent both outputs, each named after its lens. The other lenses SHALL receive none. The orchestrator note SHALL NOT say that there is no stack profile section.

#### Scenario: A lens that a build gives a section
- **WHEN** the evaluation runs a case with the `security` or the `code` lens
- **THEN** that lens receives the section of its own lens for the stack of the case

#### Scenario: A lens that a build gives none
- **WHEN** the evaluation runs a case with the `spec`, `interface` or `bugs` lens
- **THEN** that lens receives no stack profile section

#### Scenario: The single agent
- **WHEN** the single agent reviews a case
- **THEN** it receives the `security` and the `code` sections, each one named after its lens

#### Scenario: A profile that cannot be resolved
- **WHEN** the stack profile of a selected case cannot be resolved
- **THEN** the run stops with the message of the resolution before any call is paid

### Requirement: The single agent gives bugs the lowest priority
The prompt of the single agent SHALL say that a finding which fits `bugs` and also the instructions or the profile section of another lens carries the category of that other lens, and that `bugs` is only for a correctness defect that no other lens covers. It SHALL state the rule in general and SHALL name no defect and no case.

#### Scenario: A finding that fits two categories
- **WHEN** the prompt of the single agent is composed
- **THEN** it says that `bugs` yields to the other lens, and names no defect and no seeded case

### Requirement: One model of the single agent can be run on request
The single-agent mode SHALL accept `--single-model sonnet` or `--single-model opus` and then run only that model of the single agent beside the lenses. The estimate and the report SHALL name that model only. Without the option both models SHALL run.

#### Scenario: One model
- **WHEN** a person runs `--single-agent --single-model sonnet`
- **THEN** only the `sonnet` single agent runs beside the lenses, and the estimate and the report name that model only

#### Scenario: No model chosen
- **WHEN** a person runs `--single-agent` without `--single-model`
- **THEN** both models run

#### Scenario: A value that is not a model of the single agent
- **WHEN** `--single-model` has a value other than `sonnet` or `opus`
- **THEN** the command is refused with a message and nothing runs

#### Scenario: The option without the mode
- **WHEN** `--single-model` is given without `--single-agent`
- **THEN** the command is refused with a message and nothing runs

### Requirement: A saved call is reused only for the same prompt
The evaluation SHALL reuse a call saved in the `--out` folder only when everything the reviewer would receive is the same, the orchestrator note, the stack profile sections and the interface rules included.

#### Scenario: The prompt did not change
- **WHEN** a run finds a saved call whose prompt, model and budget are the same
- **THEN** it reuses it and pays nothing for it

#### Scenario: Something the reviewer receives changed
- **WHEN** the note, a profile section or the interface rules of a saved call differ
- **THEN** the call runs again

### Requirement: The code category is seeded on the line with bugs
The seeded cases SHALL include `code/flutter/future-created-in-build` and `code/vue/listener-not-removed`, each with `code` as the expected category and a good variant that differs from the bad one only by the fix. Each good variant SHALL meet the blocking interface rules that apply to it.

#### Scenario: A future created in build
- **WHEN** the case `code/flutter/future-created-in-build` is reviewed
- **THEN** its bad variant creates the future of a `FutureBuilder` inside `build()` and its good variant creates it once in `initState`

#### Scenario: A listener that is never removed
- **WHEN** the case `code/vue/listener-not-removed` is reviewed
- **THEN** its bad variant adds a listener in `onMounted` and never removes it, and its good variant removes it in `onUnmounted`

#### Scenario: A dry run over the cases
- **WHEN** a person runs the evaluation with `--dry-run`
- **THEN** it covers 17 cases and spends nothing

## MODIFIED Requirements

### Requirement: The evaluation has a single-agent mode
The lens evaluation SHALL offer a single-agent mode that runs, on the same seeded cases, the lenses a build would activate for each case (the interface lens only for a stack with an interface) and one QA agent, to compare one agent with the five lenses. The mode SHALL change nothing in builds. The lenses SHALL run with the model and effort of their agent files; the single agent SHALL run each case once per chosen model (by default `sonnet` and `opus`) at `high` effort. With `--dry-run` it SHALL spend nothing.

#### Scenario: A dry run of the mode
- **WHEN** a person runs the single-agent mode with `--dry-run`
- **THEN** nothing is spent, and the report holds, per category, the results of the five lenses and of the single agent for each model that ran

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
