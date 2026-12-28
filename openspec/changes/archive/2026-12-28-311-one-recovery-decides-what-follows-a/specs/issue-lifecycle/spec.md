## MODIFIED Requirements

### Requirement: Hand-off message content
Each hand-off message SHALL state what happened, what is expected of the recipient and who acts, the command to run next when there is one, the riskiest area to check first (when known) and the expected time. It SHALL link to long logs instead of embedding them. The text of "What is missing" of a `needs-spec` comment and the next step line of every message SHALL never be cut; the detail values taken from logs, such as a finding or a rescue detail, SHALL still be shortened with a note.

#### Scenario: Successful build
- **WHEN** a build passes QA
- **THEN** the assignee is mentioned with: completed tasks, QA result, the branch, the number of scenarios to test, the riskiest area, the short hash of the issue text it was built from, the command `/relevo:review <n>` and the expected time

#### Scenario: Failed build
- **WHEN** a build fails QA after its retries
- **THEN** the assignee is mentioned with the failing finding (file and line), a note that the branch is pushed, and the command `/relevo:fix <n>`

#### Scenario: Failed because the branch already exists
- **WHEN** a run ends because the feature branch already exists on the remote
- **THEN** the message says that the branch was not touched and gives the recovery for its content: the line of the recovery for what the branch holds, such as `/relevo:go <n> --retry` when it holds only the specification

#### Scenario: Spec returned with a reason
- **WHEN** an issue goes back to the spec writer
- **THEN** the message says whether something is missing or something is ambiguous, and the next step follows from that reason

#### Scenario: A hand-off with no command
- **WHEN** the fix of a hand-off is not a command, as when a reviewer has to be assigned or a workflow edited
- **THEN** the message names who acts and what to do, and gives no command

#### Scenario: What is missing is a list
- **WHEN** an issue goes back to `needs-spec` with more than one thing missing
- **THEN** the comment shows "What is missing" as a list with one point per line, in English and in Spanish, and no point is cut

#### Scenario: What is missing is long
- **WHEN** what is missing is longer than 400 characters in total
- **THEN** every point appears whole and the text "truncated; see the full log" does not appear in the comment

#### Scenario: The next step is long
- **WHEN** a `needs-spec` or `build-failed` comment is written and its next step line is longer than 400 characters
- **THEN** the next step line appears whole, in English and in Spanish

#### Scenario: An open question is quoted whole
- **WHEN** an issue goes back to `needs-spec` because of an open question
- **THEN** the comment quotes the question whole, with no 120-character cut

#### Scenario: Several open questions
- **WHEN** the body of an issue has several open questions
- **THEN** the comment lists all of them, one point each, together with any other missing point

#### Scenario: A detail of a failed build stays shortened
- **WHEN** a `build-failed` comment has a detail such as `finding` or `rescue_detail` longer than 400 characters
- **THEN** that detail is shortened with the "truncated; see the full log" note and the rest of the comment is not cut

#### Scenario: A point with a semicolon
- **WHEN** a missing point contains `; ` inside
- **THEN** it stays one point, on one line

#### Scenario: Missing with no line break
- **WHEN** what is missing arrives as one text with no line break, or has a single point
- **THEN** it is shown as a list with one line, whole

#### Scenario: Open questions and the clarification marker
- **WHEN** an issue has open questions and also asks for clarification with the marker the check already reads
- **THEN** the marker keeps its own point and does not replace the questions

### Requirement: The label descriptions carry the next step
The description of each state label, each exit label and `needs-reviewer` SHALL first say what the label means and then name the next command that the next-step table gives for it or, when the table gives no command, say that nothing is to be done, or who has to do what. It SHALL name no command that the table does not give for that state. It SHALL be in English and have at most 100 characters. The descriptions of `ship`, `urgent`, `go` and `local` SHALL stay as they are.

#### Scenario: A state with a command
- **WHEN** the `built` label is created
- **THEN** its description says that it is built and QA passed, and then names `/relevo:review <n>`

#### Scenario: A state where nobody acts
- **WHEN** the `queued`, `building` or `blocked` label is created
- **THEN** its description says what it is waiting for or doing, and then that nothing is to be done

#### Scenario: Approval
- **WHEN** the `ready` label is created
- **THEN** its description names `/relevo:go <n>` and says that approving starts nothing

#### Scenario: The spec goes back
- **WHEN** the `needs-spec` label is created
- **THEN** its description says that the spec needs work, names `/relevo:issue <n>` and says that the comment says the rest

#### Scenario: A failed build
- **WHEN** the `build-failed` label is created
- **THEN** its description is `Build failed. Next: /relevo:go <n> or /relevo:fix <n>; the comment says which`

#### Scenario: No reviewer
- **WHEN** the `needs-reviewer` label is created
- **THEN** its description says that the spec writer assigns one or asks someone, and does not say that nothing is to be done

#### Scenario: A command the table does not give
- **WHEN** a description names a command that the table does not give for that state
- **THEN** a test fails and names the label

### Requirement: The comment of a build that stopped says how much was done
The `build_failed` comment of a build that stopped at a limit with its work kept SHALL say how many tasks of `tasks.md` are done out of the total, and SHALL name the cloud way (apply the `go` label) next to the local one (`/relevo:go <n>`). It SHALL NOT say that QA rejected the work.

#### Scenario: Four of nine tasks
- **WHEN** a run stops at the turns limit with four of nine tasks checked
- **THEN** the comment says that four of nine tasks are done, names `/relevo:go <n>` and the `go` label, and says that QA did not judge the work

#### Scenario: A stop at a limit says that QA did not judge
- **WHEN** the comment of a run that stopped at a limit is written, in English or in Spanish, with a remote or in a files project, and no lens gave a verdict in the run
- **THEN** it says that QA did not judge the work

#### Scenario: A stop at a limit after a verdict of QA
- **WHEN** a run stops at a limit after a lens gave a verdict, whether it rejected the work or passed it
- **THEN** the comment does not say that QA did not judge the work

#### Scenario: The tasks cannot be read
- **WHEN** the number of tasks done or the total is not known
- **THEN** the comment names the next step without the figure and does not invent one

### Requirement: The next-step table gives a build that stopped before it finished its own variant
The next-step table SHALL give `build-failed` a variant for a build that stopped at a limit or was cut with its work kept on the branch. It SHALL be owned by the assignee, its command SHALL be `/relevo:go {n}`, and its hint SHALL say that it continues the build from where it stopped and that `/relevo:fix {n}` is for work that QA rejected. The variant for work that QA rejected SHALL keep `/relevo:fix {n}`; the one for a refused checkpoint after earlier ones were pushed SHALL be `/relevo:go {n}`.

#### Scenario: A run stopped at a limit
- **WHEN** a `build_failed` comment has the reason `run limit reached` and the branch state is `kept`
- **THEN** its next step is `/relevo:go <n>` and not `/relevo:fix <n>`

#### Scenario: QA rejected the work
- **WHEN** a `build_failed` comment has the branch state `kept` for a QA rejection
- **THEN** its next step is `/relevo:fix <n>`, as before

#### Scenario: Both languages
- **WHEN** the repository language is Spanish
- **THEN** the variant, its hint and its progress line are in Spanish, and a test fails when either language lacks it

### Requirement: A failed build has one label, whatever the reason
A build that ends without a hand-off SHALL leave the issue with the `build-failed` label, whatever the reason: QA rejected the work, a limit stopped the run, or the build could not start or finish. There SHALL be one such label, owned by the assignee, and its description SHALL name the common recoveries and say that the comment says which applies. The name of the label SHALL NOT name one of the reasons.

#### Scenario: QA rejected the work
- **WHEN** QA still rejects the work after the retries
- **THEN** the issue is labelled `build-failed` and the comment gives the reason "QA rejected after the retries"

#### Scenario: A limit stopped the run
- **WHEN** a run stops at its turn limit with work in progress
- **THEN** the issue is labelled `build-failed`, the same label as for a QA rejection, and the comment says that the run stopped at a limit

#### Scenario: The description of the label
- **WHEN** the label is created in a repository
- **THEN** its description names `/relevo:go <n>` and `/relevo:fix <n>`, says that the comment says which, and does not say that QA rejected the work

### Requirement: A build-failed issue with no branch is rebuilt, not fixed
The next-step table SHALL give `build-failed` a variant for an issue whose build left no branch on the remote. It SHALL have no command, SHALL be owned by the assignee, and its hint SHALL say that nothing was pushed, that the cause named in the comment has to be resolved first, and that the assignee then builds it again with `/relevo:go <n>` or by applying `relevo:go`. It SHALL exist in every supported language. In a files project, which has no remote, the text SHALL name no push and no remote, whatever else this requirement says.

#### Scenario: Rebuild variant
- **WHEN** the next step is asked for `build-failed` with the reason `rebuild`
- **THEN** it has no command, the owner is the assignee, and the hint says to build it again with `/relevo:go <n>` or the `go` label

#### Scenario: Spanish repository
- **WHEN** `language` is `es` and the reason is `rebuild`
- **THEN** the hint is written in Spanish and the label names stay unchanged

### Requirement: A protected path that the commit guard refused is reported as a policy
When a run ends because the safe commit refused a protected path (`protected path in the diff`), the `build-failed` comment SHALL say that an unattended run cannot edit that path, that QA did not reject the work, and that nothing was pushed, and SHALL NOT say that QA rejected it after the retries. Its next step SHALL be the command that rewrites the issue, with a hint that a person makes the edit or the issue changes. A run that QA rejected keeps its wording. In a files project, which has no remote, the text SHALL name no push and no remote, whatever else this requirement says.

#### Scenario: The commit guard refuses the rules file
- **WHEN** a `qa_failed` message has the reason `protected path in the diff`
- **THEN** it says that an unattended run cannot edit that path and that QA did not reject it, names the file, and the next step is `/relevo:issue <n>`

#### Scenario: QA rejected the work
- **WHEN** a `qa_failed` message has the reason `QA rejected after the retries`
- **THEN** it says that QA still rejected it after the retries, as before

#### Scenario: Both languages
- **WHEN** the language is Spanish
- **THEN** the same content is written in Spanish
