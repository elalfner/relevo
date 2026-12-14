# think Specification

## Purpose
A thinking partner that helps a person settle an idea before it becomes an issue. `think` reads the repository and the specifications, runs the exploration and grilling skills, settles an interface step when the idea has a visible part, hands terms and decisions over instead of writing them, and never writes code, commits or creates issues. It follows the depth of the project and ends by handing off to `issue`.

## Requirements

### Requirement: Think is a thinking partner and never builds
`think` SHALL help the person think an idea through, reading the repository and the specifications as needed, and SHALL NOT write application code, commit, push, create issues or apply labels.

#### Scenario: Asked to build
- **WHEN** the person asks `think` to implement the idea
- **THEN** it declines, and points to `issue` for the issues and `go` for the build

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

### Requirement: Writes follow the invoked skills' rules
Any file written while `think` runs, such as OpenSpec artifacts that the person asks for, SHALL be written only as the invoked skill's own rules allow. `think` SHALL NOT write `GLOSSARY.md` or any file under `docs/adr/`, and SHALL NOT write a file itself except the agreement file the person asked for and, after a direct yes, the preview files of the interface step, which are written outside the repository.

#### Scenario: Skill needs permission to write
- **WHEN** an invoked skill requires confirmation before writing
- **THEN** nothing is written until the person gives it

#### Scenario: A preview after a yes
- **WHEN** the interface step has options to show and the person answers yes to the question that names a folder outside the repository
- **THEN** `think` writes the preview files there, and no file inside the repository changes

#### Scenario: A preview is not application code
- **WHEN** `think` writes a preview
- **THEN** it is a proposal for the person to look at, is never committed and is not application code

### Requirement: OpenSpec artifacts created at the person's request stay uncommitted
`think` SHALL NOT commit anything it wrote during the session and, when the person asked it to create or change OpenSpec artifacts, SHALL name those files and say they are not committed.

#### Scenario: Hand-off
- **WHEN** the session ends and OpenSpec artifacts were created at the person's request
- **THEN** `think` lists them and says they are not committed

### Requirement: Think hands settled terms and decisions over instead of writing them
`think` SHALL NOT write `GLOSSARY.md` or any file under `docs/adr/` into the repository. It SHALL keep each settled term in the agreement as a name, a definition of one or two sentences and the words to avoid, and each decision record that is warranted as a title and a text, in a part of the agreement named "To document".

#### Scenario: A term settles
- **WHEN** the person and `think` agree on a term
- **THEN** it is added to the "To document" part of the agreement with its name, definition and words to avoid, and no file is written

#### Scenario: A decision record is warranted
- **WHEN** a decision is hard to reverse, surprising without context and the result of a real trade-off
- **THEN** `think` offers a record, and once the person accepts it, it is added to "To document" as a title and a text without a number

#### Scenario: Easily reversed decision
- **WHEN** a decision is cheap to change later
- **THEN** no record is offered

### Requirement: Redirecting the glossary and decision-record writes is the only exception to the invoked skills' rules
`think` SHALL let the exploration and grilling skills it runs follow their own rules, except where such a skill would write `GLOSSARY.md` or a file under `docs/adr/`: there `think` SHALL keep the entry in "To document" and SHALL NOT write the file. Challenging terms, sharpening language and probing with scenarios SHALL stay as the skill does them.

#### Scenario: The skill would update the glossary
- **WHEN** the grilling skill reaches the point where it updates the glossary for a settled term
- **THEN** `think` records the term in "To document" and writes no file, and the questions go on as the skill defines them

#### Scenario: The skill would write a decision record
- **WHEN** the skill offers a decision record and the person accepts it
- **THEN** its title and text are recorded in "To document" and no file is written

### Requirement: Handed-over entries hold vocabulary only
An entry that `think` hands over SHALL NOT contain implementation details, decisions or general programming terms. `think` SHALL keep reading the existing glossary, calling out terms that conflict with it or are vague, and probing boundaries with concrete scenarios.

#### Scenario: Conflicting term
- **WHEN** the person uses a word the glossary defines differently
- **THEN** `think` points out the conflict and asks which meaning is meant, and the entry it hands over uses the meaning they choose

### Requirement: The agreement says what to document
When the interview ends, the agreement SHALL include the "To document" part, even when it is empty, so `issue` knows whether there is anything to carry. `think` SHALL tell the person that these entries reach the repository through the issue and are not written by `think`.

#### Scenario: Nothing to document
- **WHEN** no term settled and no decision record was warranted
- **THEN** the agreement says "To document: nothing"

#### Scenario: Hand-off
- **WHEN** the session ends with terms in "To document"
- **THEN** `think` says they will go into the issue as a documentation section and that nothing was written to the repository

### Requirement: The agreement keeps ids and is delivered once
`think` SHALL give what was settled as a list with ids (decisions `D<n>`, constraints `C<n>`, assumptions `A<n>`, open questions `Q<n>`), once, when the interview ends, so that `issue` receives the whole list. When a grilling skill is reserved for the person, `think` SHALL write the list before asking them to run it, and `issue` SHALL complete it with what the interview settles, in the same conversation.

#### Scenario: Interview run by think
- **WHEN** `think` starts the interview itself
- **THEN** it does not deliver the list and the hand-off before the interview, and delivers them once when it ends

#### Scenario: Interview reserved for the person
- **WHEN** `think` asks the person to run a reserved grilling skill
- **THEN** the same message holds the list of what the exploration settled, each item with its id

### Requirement: Think can start from an issue that needs its specification
`think` SHALL accept an issue number (`42` or `#42`), read the body and the last `needs-spec` comment with read-only `gh` commands, and start from them. The `needs-spec` comment SHALL say whether the reason is `missing` (go straight to `/relevo:issue <n>`) or `ambiguous` (decide, and think first if exploration is needed).

#### Scenario: Ambiguous issue
- **WHEN** the person runs `/relevo:think #42` and issue 42 was sent back as ambiguous
- **THEN** `think` reads its body and the last comment, and starts the exploration from what is unclear

#### Scenario: Missing information only
- **WHEN** the comment says the reason is `missing`
- **THEN** the next step named is `/relevo:issue 42`, without a `think`

### Requirement: Think uses only read-only OpenSpec commands
`think` SHALL use only `openspec list`, `openspec show` and `openspec status`, in addition to what the invoked skills do under their own rules, and SHALL NOT run `init`, `update`, `validate` or `sync`. When it needs the code of another repository it SHALL ask the person to add it to the session.

#### Scenario: Forbidden command
- **WHEN** a step would need `openspec validate`
- **THEN** `think` does not run it and says it is for the builder

### Requirement: An idea with a visible part gets an interface step
When the idea has something the person will see, `think` SHALL run an interface step after the exploration and before the interview, and SHALL ask the person to confirm that the idea has a visible part when it cannot tell. An idea with nothing visible SHALL skip the step.

#### Scenario: A screen
- **WHEN** the idea is a new screen
- **THEN** `think` runs the interface step after the exploration

#### Scenario: A background task
- **WHEN** the idea has nothing the person will see
- **THEN** `think` skips the step and says nothing about it

### Requirement: The design system is read, and what is detected is confirmed
The interface step SHALL read the design system with read-only commands, from the paths the project declares, or from the ones it detects and lists for the person to confirm, and SHALL ask the person when it finds nothing. It SHALL NOT assume the name of a folder.

#### Scenario: Declared paths
- **WHEN** the project declares the paths of its tokens and components
- **THEN** `think` reads those and no others

#### Scenario: Nothing found
- **WHEN** nothing is declared and nothing is detected
- **THEN** `think` asks the person where the design system lives, or whether there is none

### Requirement: Only the open appearance questions are asked
The interface step SHALL take its questions from the interface rules and the questions of the stack, and SHALL ask only what the idea and the conversation have not already answered, one at a time, as `think` already asks.

#### Scenario: A state already answered
- **WHEN** the person has already said what the screen shows while it loads
- **THEN** `think` does not ask it again

### Requirement: Options are shown as wireframes with their states
For each open appearance decision the interface step SHALL show two or three options as text wireframes with a table of the states they cover, reusing the components of the design system and inventing none. It SHALL show no more than three options for one decision.

#### Scenario: A loading state with data on screen
- **WHEN** the decision is how a reload shows while rows are already on screen
- **THEN** `think` shows the options, each with the states loading with data, loading without data, empty and error

#### Scenario: A component that does not exist
- **WHEN** an option would need a component that the design system lacks
- **THEN** `think` says so in the option instead of drawing it as if it existed

### Requirement: The choice is recorded as a decision
Each choice SHALL be recorded in the list that `think` keeps as a numbered decision with the reason and the options that were discarded, and the constraints it implies as numbered constraints, so that `issue` carries them into the issue.

#### Scenario: An option chosen
- **WHEN** the person chooses one option
- **THEN** the agreement has a decision with its reason and the discarded options

### Requirement: Previews are offered for the finalists
After the wireframes the interface step SHALL offer previews of the finalists, SHALL show the table of tokens first, and SHALL write and check them as the `interface-preview` capability says. It SHALL offer previews for a stack with a `web` or `mobile` interface and SHALL NOT offer them for a stack with none.

#### Scenario: A web stack
- **WHEN** the stack has a `web` interface and the person asks for previews of two finalists
- **THEN** `think` shows the tokens, writes two previews after a yes, checks them and shows them

#### Scenario: A stack with no interface
- **WHEN** the stack has no interface
- **THEN** `think` offers no preview

### Requirement: The interface step does not change the interview or the hand-off
The interface step SHALL NOT change the order of the exploration and the interview, how the interview starts, the list of what was settled, or the hand-off to `issue`. The decisions it records SHALL be in that list.

#### Scenario: After the interface step
- **WHEN** the interface step ends and decisions are still open
- **THEN** `think` starts the interview, and the list it delivers at the end holds the decisions of the interface step with their ids

#### Scenario: The interview is reserved for the person
- **WHEN** `think` asks the person to run a reserved grilling skill
- **THEN** the same message holds the list, including the decisions of the interface step with their ids

### Requirement: Think follows the depth of the project
`/relevo:think` SHALL read `depth` from `relevo.yml` before it interviews, and with `prototype` SHALL apply the rule of the capability `project-depth`. With `standard`, or when `relevo.yml` cannot be read, it SHALL interview as it did before this change. It SHALL NOT ask the person which depth to use.

#### Scenario: Standard
- **WHEN** `depth` is `standard`
- **THEN** the interview is the one of the previous version

#### Scenario: Prototype
- **WHEN** `depth` is `prototype`
- **THEN** the skill states what the project already settles and asks only the open decisions

### Requirement: Think hands over to the issue skill in a files project
In a files project, `/relevo:think` SHALL point to `/relevo:issue` as the next step and SHALL NOT mention GitHub issues, milestones or assignees.

#### Scenario: End of the conversation
- **WHEN** the interview ends in a files project
- **THEN** the hand-off names `/relevo:issue` and no GitHub concept

### Requirement: The agreement can always be continued in a new conversation
When the interview ends, whether the session is long or short, the closing message of `think` SHALL offer to save the agreement in a file outside the repository and SHALL ask a direct yes/no question that names the file. It SHALL write the file only after a direct yes. When the person says no or does not answer, it SHALL write nothing, SHALL give `/relevo:issue` in this same conversation as the next step, SHALL NOT insist and SHALL NOT recommend a new conversation.

#### Scenario: Offer in a short session
- **WHEN** the interview ends after a few turns
- **THEN** `think` offers to save the agreement, names the file and writes nothing before a yes

#### Scenario: Yes
- **WHEN** the person says yes
- **THEN** the file is written, the message says it is not committed, and the next step is `/relevo:issue <path>` in a new conversation

#### Scenario: No or no answer
- **WHEN** the person says no, or goes on without answering
- **THEN** nothing is written and the next step is `/relevo:issue` in this same conversation, with no second offer

### Requirement: The interview starts when something is open or the person asks
After the exploration, `think` SHALL start the interview without asking for confirmation, after a one-line notice, only when decisions are still open. It SHALL also start it whenever the person asks for it.

#### Scenario: Nothing left to decide
- **WHEN** what the person wrote is a simple question and no decision is open
- **THEN** `think` answers it and does not interview them

#### Scenario: The person asks for the interview
- **WHEN** the person asks for the interview although `think` has not started one
- **THEN** `think` runs it
