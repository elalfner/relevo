# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: The agreement is written in two moments with ids`
- TO: `### Requirement: The agreement keeps ids and is delivered once`

## ADDED Requirements

### Requirement: The interview starts when something is open or the person asks
After the exploration, `think` SHALL start the interview without asking for confirmation, after a one-line notice, only when decisions are still open. It SHALL also start it whenever the person asks for it.

#### Scenario: Nothing left to decide
- **WHEN** what the person wrote is a simple question and no decision is open
- **THEN** `think` answers it and does not interview them

#### Scenario: The person asks for the interview
- **WHEN** the person asks for the interview although `think` has not started one
- **THEN** `think` runs it

## MODIFIED Requirements

### Requirement: Think runs the exploration and grilling skills, it does not restate them
`think` SHALL run the `openspec-explore` skill and then the `grilling` and `domain-modeling` skills, in the same conversation, and SHALL let each skill's own rules govern its part. `think` SHALL invoke a skill itself only when that skill allows model invocation; a skill whose frontmatter sets `disable-model-invocation` is reserved for the person, so `think` SHALL ask the person to run it in this same conversation and SHALL NOT replicate its flow by another route. `think` SHALL NOT reimplement, restate or override how those skills explore, interview, challenge terms or sharpen the project's language. The one exception is where such a skill would write the glossary or a decision record: there `think` keeps the entry in "To document", as the requirement about redirecting those writes says.

#### Scenario: Idea still vague
- **WHEN** the person's idea is still shapeless
- **THEN** `think` stays in `openspec-explore` and compares options with them instead of starting the interview

#### Scenario: Shape of the idea is clear
- **WHEN** the exploration has made the shape of the idea clear and decisions are still open
- **THEN** `think` says in one line that the interview starts, invokes `grilling` and `domain-modeling` in the same conversation and interviews the person, without asking for `/grill-with-docs`

#### Scenario: Grilling skill is reserved for the person
- **WHEN** `grilling` or `domain-modeling` is installed and sets `disable-model-invocation`
- **THEN** `think` does not invoke that skill and asks the person to run it in this same conversation, with the list of what is settled and the hand-off in that same message

#### Scenario: The old skill is still installed
- **WHEN** `grill-with-docs` is installed
- **THEN** `think` does not invoke it, and the person can still launch it by hand

### Requirement: Think stops when a required skill is missing
`think` SHALL require the `openspec-explore`, `grilling` and `domain-modeling` skills. When any is missing, it SHALL NOT start, SHALL name the missing skills and SHALL show how to install them. Relevo SHALL NOT bundle or copy these skills. A skill that is installed but reserved for the person (`disable-model-invocation`) is available but not invocable: it is not missing, and `think` SHALL NOT stop because of it. A skill listed among the available skills is invocable; a skill found only as a folder SHALL have its frontmatter read to tell whether it is.

#### Scenario: A skill is not installed
- **WHEN** `think` runs and `domain-modeling` is not installed
- **THEN** it stops, names `domain-modeling` and shows how to install it

#### Scenario: A skill is installed but reserved for the person
- **WHEN** `think` runs and `grilling` is installed as a folder whose frontmatter sets `disable-model-invocation`
- **THEN** `think` continues, and later asks the person to launch that skill instead of invoking it

#### Scenario: The old skill is not installed
- **WHEN** `think` runs and `grill-with-docs` is not installed
- **THEN** `think` continues and does not name it

### Requirement: Think hands off to issue
When the exploration and the grilling end, `think` SHALL point to `/relevo:issue` as the next step, whatever next step the invoked skills suggest on their own. When a grilling skill is reserved and launched by the person, `think` SHALL give this pointer, and the note that the settled terms stay in "To document" and that nothing was written to the repository, in the message that asks the person to launch it, because `think` may not regain control when that skill ends; that message SHALL also say that when the interview ends they are offered to save the agreement and continue with `/relevo:issue <path>` in a new conversation. It SHALL write the agreement to a file only after the person says yes or asks to keep it.

#### Scenario: Invoked skill suggests another next step
- **WHEN** `openspec-explore` suggests `/opsx:propose` as the next step
- **THEN** `think` points to `/relevo:issue` instead

#### Scenario: Keeping the agreement
- **WHEN** the person asks to keep the agreement, or says yes to the offer
- **THEN** `think` writes the file, says it is not committed, and gives `/relevo:issue <path>` in a new conversation as the next step

#### Scenario: Hand-off when the person launches the skill
- **WHEN** `think` asks the person to run a reserved grilling skill
- **THEN** the same message says that when the interview ends they are offered to save the agreement and continue with `/relevo:issue <path>` in a new conversation, and that nothing was written to the repository

#### Scenario: The interview ends
- **WHEN** an interview that `think` started ends
- **THEN** `think` gives "Settled so far" once, with its ids, points to `/relevo:issue` and offers to save the agreement

### Requirement: The agreement keeps ids and is delivered once
`think` SHALL give what was settled as a list with ids (decisions `D<n>`, constraints `C<n>`, assumptions `A<n>`, open questions `Q<n>`), once, when the interview ends, so that `issue` receives the whole list. When a grilling skill is reserved for the person, `think` SHALL write the list before asking them to run it, and `issue` SHALL complete it with what the interview settles, in the same conversation.

#### Scenario: Interview run by think
- **WHEN** `think` starts the interview itself
- **THEN** it does not deliver the list and the hand-off before the interview, and delivers them once when it ends

#### Scenario: Interview reserved for the person
- **WHEN** `think` asks the person to run a reserved grilling skill
- **THEN** the same message holds the list of what the exploration settled, each item with its id

### Requirement: An idea with a visible part gets an interface step
When the idea has something the person will see, `think` SHALL run an interface step after the exploration and before the interview, and SHALL ask the person to confirm that the idea has a visible part when it cannot tell. An idea with nothing visible SHALL skip the step.

#### Scenario: A screen
- **WHEN** the idea is a new screen
- **THEN** `think` runs the interface step after the exploration

#### Scenario: A background task
- **WHEN** the idea has nothing the person will see
- **THEN** `think` skips the step and says nothing about it

### Requirement: The interface step does not change the interview or the hand-off
The interface step SHALL NOT change the order of the exploration and the interview, how the interview starts, the list of what was settled, or the hand-off to `issue`. The decisions it records SHALL be in that list.

#### Scenario: After the interface step
- **WHEN** the interface step ends and decisions are still open
- **THEN** `think` starts the interview, and the list it delivers at the end holds the decisions of the interface step with their ids

#### Scenario: The interview is reserved for the person
- **WHEN** `think` asks the person to run a reserved grilling skill
- **THEN** the same message holds the list, including the decisions of the interface step with their ids
