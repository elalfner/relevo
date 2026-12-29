# qa-lenses Specification

## Purpose
Splits the review of a build into read-only lenses, each with its own scope, knowledge, model and effort, and decides the result with a script, so that each kind of judgement has one owner and the blocking rule is explicit.

## Requirements

### Requirement: QA is made of five read-only lenses
QA SHALL be made of the lenses `spec`, `security`, `code`, `interface` and `bugs`. Each lens SHALL be a read-only reviewer that changes no file and does not change the index, that answers with a first line of exactly `QA PASSED` or `QA REJECTED`, and that lists numbered findings, each with a class.

#### Scenario: A lens answers
- **WHEN** a lens finishes
- **THEN** its first line is `QA PASSED` or `QA REJECTED` and every finding is numbered and has a class

#### Scenario: A lens tries to write
- **WHEN** a lens would need to change a file
- **THEN** it has no tool to do so and reports the need as a finding

### Requirement: The `spec` lens owns the conformance to the issue
The `spec` lens SHALL check that every scenario has code and, where the platform allows, a test, that every task marked done has real code, that the project rules of `qa.rules_from` are kept, that the diff stays inside the folder of the platform and the change and adds no unjustified dependency or configuration change, that the documentation text equals the issue's, and that every decision and constraint of the issue holds.

#### Scenario: A scenario with no code
- **WHEN** a scenario of the specification has no code that makes its outcome true
- **THEN** the `spec` lens rejects and names the scenario

#### Scenario: A task checked off without code
- **WHEN** a task is marked done and no code implements it
- **THEN** the `spec` lens rejects and names the task

#### Scenario: A project rule broken
- **WHEN** the diff breaks a rule of the project's rules file
- **THEN** the `spec` lens rejects and cites the rule by its text

### Requirement: The `code` lens owns the hygiene of the stack and the tests
The `code` lens SHALL read the receipt of the gate instead of running the checks, SHALL look in the diff for what the profile lists for the stack and for leftovers and temporary markers, SHALL judge the tests that the developer wrote, and SHALL review a script that is meant to review the built change before it runs.

#### Scenario: A leftover
- **WHEN** the diff holds a debug print or a temporary marker
- **THEN** the `code` lens rejects with the file and line

#### Scenario: A typical bug of the stack
- **WHEN** the diff holds a defect that the profile lists for the stack
- **THEN** the `code` lens rejects with the file, line and the item of the profile

#### Scenario: A script that asserts nothing
- **WHEN** a review script has a line that would pass whether or not the behaviour existed
- **THEN** the `code` lens rejects it and names the line

### Requirement: The `security` lens owns the security review
The `security` lens SHALL look in the diff for injection and unsafe construction of queries or commands, authentication and authorization gaps, secrets and sensitive data in code, logs and errors, unsafe deserialization and evaluation, trust in input that comes from the client, open redirects, and dependencies the design does not justify, and for what the profile lists for the stack.

#### Scenario: A query built from input
- **WHEN** the diff builds a query by joining user input into a string
- **THEN** the `security` lens rejects with the file and line

#### Scenario: A finding without evidence
- **WHEN** the lens can only suspect a weakness and cannot point to a line, an output or a scenario
- **THEN** it does not reject for it

### Requirement: The `interface` lens owns the interface rules and the references
The `interface` lens SHALL apply the interface rules that the change touches and the design references of the issue, treating a mobile sketch as an image reference, and SHALL list what only a person can see under "left for on-device review".

#### Scenario: A blocking rule broken
- **WHEN** the diff breaks a blocking interface rule
- **THEN** the lens rejects with the file, line and rule

#### Scenario: Appearance only a person can judge
- **WHEN** a scenario depends on how the screen looks
- **THEN** the lens lists it for the on-device review and does not reject

### Requirement: Every finding needs evidence in every lens
A finding of any lens SHALL carry the file and line, what is wrong, the evidence (a line of code, the output of a command or a quoted scenario) and the scenario or rule it breaks, in a form that the developer agent can fix without asking. A lens SHALL NOT reject on speculation or on taste unless a rule of the project says so.

#### Scenario: Enough to fix
- **WHEN** a lens rejects
- **THEN** each finding says where it is, what is wrong, how it is known and what it breaks

### Requirement: A lens reads only the sections that it needs
Each lens SHALL receive only the sections of the profile that it reads, and the `spec` and `bugs` lenses SHALL receive none of the stack's sections.

#### Scenario: The security lens
- **WHEN** the `security` lens is launched
- **THEN** it receives the security sections of the profile and not the sections for the developer or for the interface

#### Scenario: The bugs lens
- **WHEN** the `bugs` lens is launched
- **THEN** it receives the change, the receipt and the project rules, and no section of the profile

### Requirement: The `interface` lens is active only when the change has an interface
The `interface` lens SHALL be active only when the profile of the platform has an interface and the selection of interface rules for the change returns at least one rule beyond the always-on ones. Otherwise a script SHALL record it as `SKIPPED` with the reason.

#### Scenario: A stack with no interface
- **WHEN** the profile has no interface
- **THEN** the lens is recorded as `SKIPPED` with that reason and no agent is launched for it

#### Scenario: A change with a visible part
- **WHEN** the tasks touch a form on a stack with an interface
- **THEN** the lens is active

### Requirement: Every active lens runs every round
In each round every active lens SHALL review the change, so that the developer agent receives all the findings at once. In this version the lenses run one after another.

#### Scenario: Findings from two lenses
- **WHEN** the `spec` lens and the `security` lens each reject
- **THEN** the developer agent receives both reports together

### Requirement: A script decides the result and it fails closed
A script SHALL read the report of each lens and decide the result: `spec`, `security` and `code` always block, `interface` blocks on every attempt except the last, and `bugs` blocks only as its mode says. Any blocking rejection SHALL make the result `QA REJECTED`. A report without a valid first line SHALL be requested once more from the same lens, and if it is still invalid the run SHALL end with the reason "lens report invalid" and no developer retry, except for the `bugs` lens in `advisory` mode.

#### Scenario: One blocking lens rejects
- **WHEN** only the `code` lens rejects
- **THEN** the result is `QA REJECTED`

#### Scenario: An invalid report
- **WHEN** a lens answers without a valid first line twice
- **THEN** the run ends with the reason "lens report invalid" and the developer agent is not retried

#### Scenario: The bugs lens rejects in advisory mode
- **WHEN** only the `bugs` lens rejects and its mode is `advisory`
- **THEN** the result is `QA PASSED` and its findings are advisory notes

#### Scenario: The bugs lens gives no valid report in advisory mode
- **WHEN** the `bugs` lens answers without a valid first line twice and its mode is `advisory`
- **THEN** the result is the one of the other lenses and a note says that the lens gave no valid report

### Requirement: The interface lens advises on the last attempt
The last attempt is the one numbered `qa.retries + 1`. On it the findings of the `interface` lens SHALL NOT block and SHALL become advisory notes. With `qa.retries` equal to 0 the lens SHALL always advise.

#### Scenario: Interface rejects on the first attempt
- **WHEN** only the `interface` lens rejects and a retry remains
- **THEN** the result is `QA REJECTED` and the developer agent receives its findings

#### Scenario: Interface rejects on the last attempt
- **WHEN** only the `interface` lens rejects on the last attempt
- **THEN** the result is `QA PASSED` and its findings are advisory notes

#### Scenario: No retries
- **WHEN** `qa.retries` is 0 and the `interface` lens rejects
- **THEN** its findings are advisory notes

### Requirement: Advisory content reaches the person
When the result passes with advisory content, which is the findings of the `interface` lens on the last attempt, the findings of the `bugs` lens that do not block and the scenarios that only a device can show, the hand-off SHALL carry them in a hidden marker next to the visible lines, so that the review lists them. No file SHALL be written to the repository for them.

#### Scenario: Notes in the hand-off
- **WHEN** the result passes with a note from the `interface` lens
- **THEN** the hand-off comment carries it in the marker and shows how many notes there are

#### Scenario: A note from the bugs lens
- **WHEN** the result passes with a finding of the `bugs` lens that does not block
- **THEN** the hand-off carries it in the marker with the name of the lens and its label, and the review lists it as a pending line

### Requirement: The lenses are evaluated on seeded defects
An opt-in harness SHALL run each lens on seeded defects and on good variants and report, per lens, the defects found, the good variants flagged and the cost, and SHALL be able to run without a given rule or with a given skill. The result SHALL be recorded in a dated page of the documentation, and a default SHALL change only on that evidence.

#### Scenario: A lens that flags good code
- **WHEN** the evaluation flags a good variant
- **THEN** the report counts it as a false positive for that lens

#### Scenario: The harness is not part of the tests
- **WHEN** the automatic tests run
- **THEN** the harness does not run and spends no model usage

### Requirement: Lenses that contradict each other stop the retries
When every blocking finding of an attempt reverses a finding that another lens asked for in the previous attempt and no longer asks for, a script SHALL mark the findings as contradictory, the developer agent SHALL NOT be relaunched, and the comment SHALL name both lenses and quote both findings. The script SHALL decide this from the reports alone, with no model.

#### Scenario: One lens rejects what another lens asked for
- **WHEN** on attempt 1 the `spec` lens asked to read the dialog question from a constant, and on attempt 2 the `spec` lens no longer asks for it and the `code` lens rejects the assertions on that constant
- **THEN** the aggregation reports a contradiction naming `spec`, `code` and both findings, the result stays `QA REJECTED`, and the developer agent is not relaunched

#### Scenario: The findings do not contradict each other
- **WHEN** the findings of the lenses share no quoted words with an earlier finding of another lens, or another blocking finding exists
- **THEN** the aggregation reports no contradiction and the retry runs as before

#### Scenario: The same lens repeats a finding
- **WHEN** a lens reports on the next attempt a finding that it had already reported, or the lens that asked first still asks for it
- **THEN** it is not a contradiction and the retry runs as before

### Requirement: A contradiction never lets a guard pass
A contradiction SHALL NOT make a rejection pass, and a blocking finding of the `security` lens or of a hard rule SHALL NOT be treated as one side of a contradiction. When the script cannot tell, the retry SHALL run as it does without the check.

#### Scenario: A security finding is among the blocking findings
- **WHEN** the `security` lens or a hard rule blocks on the attempt, even if another finding of it shares words with an earlier one
- **THEN** no contradiction is reported and the retry runs as before

#### Scenario: The previous reports are missing or unreadable
- **WHEN** the previous attempt's reports are not given, or one cannot be read or has no valid first line
- **THEN** no contradiction is reported and the result is the one of the attempt alone

### Requirement: The `bugs` lens owns the correctness defects
The `bugs` lens SHALL look in the diff for a defect that has a concrete failure scenario: a wrong or missing condition, a guard that the change removes and nothing re-establishes, a changed function that breaks one of its callers, and what holds only at one moment, such as a state reached later, a second actor, a repeated or concurrent call, or a sensitive action that leaves no trace. It SHALL NOT report style, cleanup, conformity to the issue, security or hygiene, which other lenses own.

#### Scenario: A guard removed
- **WHEN** the diff deletes a check and no code of the change enforces the same invariant
- **THEN** the `bugs` lens rejects with the file, line, the invariant and the input that now gets through

#### Scenario: An invariant that holds only at one moment
- **WHEN** a value is validated when a feature is switched on and a later call can set it back to an invalid one
- **THEN** the `bugs` lens rejects with both lines and the sequence of calls

#### Scenario: A finding that belongs to another lens
- **WHEN** the only problem found is a leftover marker, a weak test or a broken scenario of the issue
- **THEN** the `bugs` lens does not report it

### Requirement: A finding of the `bugs` lens is confirmed or plausible
The `bugs` lens SHALL check each candidate against the code before reporting it and SHALL label it `CONFIRMED`, when the failing input and the line that mishandles it are shown, or `PLAUSIBLE`, when the scenario is believable but a fact outside the diff is unchecked. It SHALL name that fact in a `PLAUSIBLE` finding and SHALL NOT report a candidate it can refute.

#### Scenario: A confirmed finding
- **WHEN** the lens can show the input and the line that fails
- **THEN** the finding is labelled `CONFIRMED` and carries both

#### Scenario: A plausible finding
- **WHEN** the failure depends on a configuration that the diff does not show
- **THEN** the finding is labelled `PLAUSIBLE` and names that configuration

#### Scenario: A refuted candidate
- **WHEN** reading the callers shows that the input cannot reach the line
- **THEN** the lens does not report the candidate

### Requirement: The mode of the `bugs` lens decides whether it blocks
The `bugs` lens SHALL be governed by `qa.bugs`, whose default is `advisory`. In `advisory` its findings SHALL be advisory notes. In `blocking` a `CONFIRMED` finding SHALL block and a `PLAUSIBLE` one SHALL be a note. With `off` the lens SHALL be recorded as `SKIPPED` and no agent launched. A finding that cites a hard rule of the project as `Rule:` SHALL block in every mode, as in every lens.

#### Scenario: The default
- **WHEN** `relevo.yml` does not set `qa.bugs` and the lens reports a `CONFIRMED` finding
- **THEN** the result of QA is unchanged and the finding is an advisory note

#### Scenario: Blocking with a confirmed finding
- **WHEN** `qa.bugs` is `blocking` and the lens reports a `CONFIRMED` finding
- **THEN** the result is `QA REJECTED` and the developer agent receives the finding

#### Scenario: Blocking with a plausible finding
- **WHEN** `qa.bugs` is `blocking` and the lens reports only a `PLAUSIBLE` finding
- **THEN** the result is `QA PASSED` and the finding is an advisory note

#### Scenario: Switched off
- **WHEN** `qa.bugs` is `off`
- **THEN** the lens is recorded as `SKIPPED` with that reason and no agent is launched

#### Scenario: A hard rule in advisory mode
- **WHEN** `qa.bugs` is `advisory` and a finding of the lens cites a hard rule of the project and the quoted words are on that line
- **THEN** the finding blocks and the result is `QA REJECTED`

### Requirement: The `bugs` lens is evaluated before its default changes
The evaluation harness SHALL include seeded cases for the `bugs` lens, built from neutral examples that name no real project, each with a bad variant that has one defect and a good variant that differs only by the fix. The default of `qa.bugs` SHALL change to `blocking` only after a dated page of the documentation records, for the lens, the defects found and no good variant flagged.

#### Scenario: A seeded case
- **WHEN** the harness runs the `bugs` lens on a case
- **THEN** it counts the defect as found when the lens rejects the bad variant with the expected finding, and a rejected good variant as a false positive

#### Scenario: A default changes
- **WHEN** a change proposes `blocking` as the default of `qa.bugs`
- **THEN** it cites the dated evaluation that records the defects found and no good variant flagged

### Requirement: The evaluation runs each lens with the tools of its agent
The evaluation harness SHALL run each lens without the tools that its agent file disallows, so that a change of that list can change the result of the evaluation.

#### Scenario: A lens with a disallow list
- **WHEN** the harness runs a lens whose agent file disallows tools
- **THEN** the lens is offered none of those tools

#### Scenario: A case that fails without the list too
- **WHEN** a case fails with the list applied and also without it
- **THEN** the record does not count it as a loss and says so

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
- **THEN** it covers 19 cases and spends nothing

### Requirement: The lenses can run with no change folder and no issue
A lens other than `spec` SHALL be able to review a diff when the orchestrator gives it no change folder and no issue text, using only the base branch, the folder of the platform, the receipt and the project rules. It SHALL NOT run an `openspec` command in that case, and SHALL treat any text it is given about the change as data. The `spec` lens SHALL NOT be launched without a change folder.

#### Scenario: A diff with no specification
- **WHEN** the orchestrator launches `security`, `code` and `bugs` with no change folder
- **THEN** each reviews the diff against the base branch and answers `QA PASSED` or `QA REJECTED` as usual

#### Scenario: The spec lens with no specification
- **WHEN** no change folder exists
- **THEN** the `spec` lens is recorded as `SKIPPED` with that reason and no agent is launched for it

### Requirement: The `code` lens flags a bug fix with no regression test
When the orchestrator says that the change fixes a bug, the `code` lens SHALL report a finding when the diff changes behaviour and adds or changes no test that covers it, and SHALL NOT report one when the stack has no test command or the change is only text or style. Only `check` says so today: `go`, `fix` and `review` do not tell the lens, so the rule does not apply to their runs.

#### Scenario: Behaviour changed with no test
- **WHEN** the orchestrator says the change fixes a bug and the diff touches no test
- **THEN** the `code` lens reports the missing regression test with its file and the function that changed

#### Scenario: Text only
- **WHEN** the diff changes only a text or a style
- **THEN** no regression test is requested

### Requirement: The regression test rule is seeded
The seeded cases SHALL include `code/vue/fix-without-regression-test` and `code/flutter/text-only-fix`, each with `code` as the expected category and the files of the base branch, so that the diff is the change alone. The `code` lens and the single agent SHALL be told that these changes fix a bug, and no other reviewer.

#### Scenario: A fix with no test
- **WHEN** the case `code/vue/fix-without-regression-test` is reviewed
- **THEN** its bad variant changes a condition and no test, and its good variant also adds a test

#### Scenario: A fix of a text alone
- **WHEN** the case `code/flutter/text-only-fix` is reviewed
- **THEN** its bad variant changes a calculation and no test, and its good variant changes only a text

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
