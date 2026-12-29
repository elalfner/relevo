# Spec Delta

## ADDED Requirements

### Requirement: The developer handles a retry after a lost answer
The developer SHALL treat a write that a person can retry and whose answer can be lost as one whose retry MUST NOT report success for an input that the server did not save. It SHALL report an open question, and not guess, when neither the specification nor the code settles what the person sees and the choice changes visible behaviour.

#### Scenario: A retry with a different input
- **WHEN** the developer builds a write that a person can retry and whose answer can be lost
- **THEN** a retry with a different input does not report success as if that input had been saved

#### Scenario: Nothing settles what the person sees
- **WHEN** neither the specification nor the code settles what the person should see after a lost answer, and the choice changes visible behaviour
- **THEN** the developer reports it as an open question and does not guess

#### Scenario: The same input or a refusal
- **WHEN** the retry carries the same input, or the server refuses a second write with the same key
- **THEN** reporting success for the same input is right, and the screen shows the refusal

#### Scenario: Nothing to retry
- **WHEN** the change writes nothing, or the write is not repeatable and nothing lets the person retry it
- **THEN** nothing changes and no open question is raised
