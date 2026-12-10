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
- **THEN** the message says that the branch was not touched and gives the recovery for its content: `/relevo:fix <n>` when it holds implementation commits, or delete the remote branch and apply `ready` again when it holds only the specification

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
