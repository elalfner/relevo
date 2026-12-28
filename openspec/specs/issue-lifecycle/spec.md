# issue-lifecycle Specification

## Purpose
Defines the states an issue passes through and who owns each: a single lifecycle label at a time, side exits, review events, dependencies, reminders and escalation. Requests such as `go`, `ship` and `urgent` are labels that ask for an action and are not states, the next step comes from one source, and every hand-off says who must act and why.

## Requirements

### Requirement: Lifecycle states with a single owner
An issue SHALL move through these states, each represented by a label and each having exactly one owner: `ready` (spec writer), `queued` (agent), `building` (agent), `built` (assignee), `in-review` (assignee), `pr-open` (peer). The final state is the issue being closed as completed; there is no `merged` label. `ready` SHALL be the approval of the issue: it says that the text is complete and is what should be built, and it SHALL start nothing by itself. An issue SHALL leave `ready` only when a build claims it, when a build request leaves it waiting, or when a gate sends it back.

#### Scenario: Normal path
- **WHEN** an issue is built successfully, reviewed on a device, opened as a pull request, approved and merged
- **THEN** it passes through `ready`, `building`, `built`, `in-review`, `pr-open` and ends closed as completed with no lifecycle label, having exactly one lifecycle label at any time before that

#### Scenario: One state at a time
- **WHEN** a command changes an issue's state
- **THEN** it removes the previous lifecycle label and adds the new one in the same operation

#### Scenario: Approved and waiting for a decision
- **WHEN** a person applies `ready` to an issue and nothing else
- **THEN** the issue stays `ready`, no build starts in the cloud or anywhere, and it waits until someone requests the build or starts it on a machine

### Requirement: Side exits
The lifecycle SHALL provide these exits, each with an owner and a message that says why: `needs-spec` (spec writer), `blocked` (nobody, until the dependency merges), `build-failed` (assignee), `changes-requested` (author), `needs-reviewer` (spec writer).

#### Scenario: Exit leaves a reason
- **WHEN** an issue enters a side exit
- **THEN** a comment states the reason, the owner and the next command or action expected

### Requirement: Side exits replace the state, except needs-reviewer
`needs-spec`, `blocked`, `build-failed` and `changes-requested` SHALL replace the current state label, so an issue never shows two states. `needs-reviewer` SHALL be added next to the current state and SHALL NOT replace it.

#### Scenario: QA fails while building
- **WHEN** an issue labelled `building` fails QA after its retries
- **THEN** `building` is removed and `build-failed` is added in the same operation

#### Scenario: Review is overdue
- **WHEN** a pull request labelled `pr-open` exceeds the escalation time
- **THEN** `needs-reviewer` is added and `pr-open` stays

### Requirement: Review events update the label
A workflow reacting to pull request review events SHALL keep the lifecycle label in sync: a review that requests changes sets `changes-requested` and mentions the author; a new push or fix that addresses them returns the issue to `pr-open`.

#### Scenario: Changes requested
- **WHEN** a reviewer submits a review requesting changes on an open pull request
- **THEN** the issue is labelled `changes-requested` and the author is mentioned with the reviewer's summary

#### Scenario: Approval
- **WHEN** a reviewer approves
- **THEN** the issue stays `pr-open` and the person who will run `ship` is mentioned, with both ways to ship: applying the `ship` label when the ship workflow is installed, or running `/relevo:ship <n>`

### Requirement: Reviewer selection
When a pull request is opened, the reviewer SHALL be chosen from `team.members`, excluding the author and the spec writer, as the member with the fewest open review requests, ties broken in rotation. In `roles` mode only members of `team.approvers` are eligible. When nobody is eligible the issue SHALL be labelled `needs-reviewer`.

#### Scenario: Two developers
- **WHEN** Persona B opens a pull request in a team of Persona A (the spec writer) and Persona B and Persona C (developers)
- **THEN** Persona C is requested as reviewer

#### Scenario: Several eligible reviewers
- **WHEN** Persona D joins as a third developer, and when Persona B opens a pull request Persona C has more open reviews than Persona D
- **THEN** Persona D is requested as reviewer

#### Scenario: Nobody eligible
- **WHEN** no member is eligible
- **THEN** the issue is labelled `needs-reviewer` and the spec writer is mentioned

### Requirement: Dependencies in the issue
An issue SHALL declare dependencies with a `Depends-on: #N` line in its body.

#### Scenario: Dependency not merged
- **WHEN** an issue is eligible to start and a `Depends-on` issue is not merged
- **THEN** the issue is labelled `blocked` and is not started

#### Scenario: Dependency merges
- **WHEN** the last dependency of a `blocked` issue is merged
- **THEN** the `blocked` label is removed and the issue re-enters the queue at its original position

### Requirement: Notifications by hand-off only
A comment that notifies a person SHALL be posted only at a hand-off, and SHALL mention only the person who must act. Waiting states (`queued`, `blocked`) SHALL NOT notify.

#### Scenario: Waiting state
- **WHEN** an issue becomes `queued` or `blocked`
- **THEN** its label changes and no person is mentioned

#### Scenario: Blocked states its reason without mentioning anyone
- **WHEN** an issue becomes `blocked`
- **THEN** one comment names the issues it is waiting for and nobody is mentioned; later evaluations that leave it blocked post nothing

#### Scenario: Queued states its reason without mentioning anyone
- **WHEN** an issue becomes `queued`
- **THEN** one comment says whether it waits for the assignee's capacity or for a free agent slot and nobody is mentioned; later evaluations that leave it queued post nothing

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

### Requirement: Review reminders and escalation
When a pull request is not reviewed within `limits.review_sla_hours`, a reminder SHALL be sent to the peer. After a second equal period it SHALL mention the spec writer and add `needs-reviewer`.

#### Scenario: Peer does not review
- **WHEN** a pull request has waited `review_sla_hours` without a review
- **THEN** the peer receives one reminder
- **AND WHEN** another `review_sla_hours` pass
- **THEN** the spec writer is mentioned and `needs-reviewer` is added

### Requirement: The next step comes from one source
The next step shown by every hand-off and failure message SHALL come from one table that gives, for each state of an issue (and the reason or variant where the step depends on one), the command when there is one and who acts, in the language of the repository. Every lifecycle label, and the states `draft` and `closed`, SHALL have an entry. No message or skill SHALL write a command that the table does not give.

#### Scenario: Every state has an entry
- **WHEN** the lifecycle gains a state
- **THEN** a test fails until the table has an entry for it

#### Scenario: Missing information
- **WHEN** the next step is asked for `needs-spec` with the reason `missing`
- **THEN** it is `/relevo:issue <n>`, run by the spec writer

#### Scenario: Ambiguity
- **WHEN** the next step is asked for `needs-spec` with the reason `ambiguous`
- **THEN** it asks the spec writer to decide the open question and then run `/relevo:issue <n>`, and says that `/relevo:think` can explore it first

#### Scenario: Spanish repository
- **WHEN** `language` is `es`
- **THEN** the line is written in Spanish and the command stays unchanged

#### Scenario: A draft
- **WHEN** `next-step.mjs --state draft --issue 7` runs
- **THEN** it prints that the spec writer runs `/relevo:issue 7`, after `/relevo:think #7` if the idea needs exploring

#### Scenario: A closed issue
- **WHEN** `next-step.mjs --state closed --issue 7` runs
- **THEN** it prints that nobody has to act, that the issue was delivered, and that promoting the base branch to the release branch is a separate pull request

#### Scenario: The state read from the labels
- **WHEN** the next step is asked with the labels of an open issue, under their default or configured names
- **THEN** it is the step of its lifecycle state, or of `draft` when no label gives a state

### Requirement: The ship label is a request, not a state
The lifecycle SHALL have a `ship` label (default name `relevo:ship`) that asks for an unattended ship. It SHALL be added next to `pr-open` and SHALL NOT replace it, it SHALL be renamable in `labels` like the others, and every ship run SHALL remove it whether it merges or stops.

#### Scenario: Label applied
- **WHEN** a person applies `relevo:ship` to a `pr-open` issue
- **THEN** the issue has both labels until the run ends

#### Scenario: Run ends
- **WHEN** the run merges or stops
- **THEN** `relevo:ship` is no longer on the issue

### Requirement: The urgent label is a request, not a state
The lifecycle SHALL have an `urgent` label (default name `relevo:urgent`) that asks for an issue to be started before the others and without waiting for the assignee's review capacity. It SHALL be added next to the current state and SHALL NOT replace it, it SHALL be renamable in `labels` like the others, and it SHALL NOT change the owner or the next step of the issue. It SHALL NOT close the issue to editing: an issue that is `needs-spec` and `urgent` can still be corrected by its spec writer. It SHALL be a request for cloud builds alone: on a `ready` issue it waits with the issue and takes effect when the build is requested, and a local build SHALL ignore it.

#### Scenario: Label applied to a queued issue
- **WHEN** a person applies `relevo:urgent` to a `queued` issue
- **THEN** the issue has both labels, and `queued` is replaced by `building` only when the issue starts

#### Scenario: Label stays through the lifecycle
- **WHEN** an urgent issue is built
- **THEN** it is `built` with `relevo:urgent` still on it, and the label is removed with the other Relevo labels when the issue is closed

#### Scenario: Issue sent back to the spec writer
- **WHEN** an urgent issue is labelled `needs-spec`
- **THEN** it keeps `relevo:urgent`, can be edited, and the next step is the one of `needs-spec`

#### Scenario: Renamed label
- **WHEN** `labels.urgent` is set in `relevo.yml`
- **THEN** every behaviour of the label applies to the configured name

#### Scenario: Urgent on an approved issue with no request
- **WHEN** a `ready` issue carries `relevo:urgent` and nobody has applied `go`
- **THEN** nothing starts, and the label takes effect when `go` is applied

#### Scenario: Urgent and a local build
- **WHEN** a person starts a local build of an issue that carries `relevo:urgent`
- **THEN** the build starts or not exactly as it would without the label

### Requirement: Dependencies are not skipped by urgent
A `blocked` issue SHALL stay `blocked` while a `Depends-on` issue is not merged, whether or not it is `urgent`, and the notice that makes it `blocked` SHALL say so when the issue carries `urgent`.

#### Scenario: Urgent and blocked
- **WHEN** an urgent issue becomes `blocked`
- **THEN** the notice names the issues it waits for and says that `urgent` does not skip dependencies

#### Scenario: Dependency merges
- **WHEN** the last dependency of a `blocked` urgent issue is merged
- **THEN** the issue is evaluated before the non-urgent ones

### Requirement: A build-failed issue with no branch is rebuilt, not fixed
The next-step table SHALL give `build-failed` a variant for an issue whose build left no branch on the remote. It SHALL have no command, SHALL be owned by the assignee, and its hint SHALL say that nothing was pushed, that the cause named in the comment has to be resolved first, and that the assignee then builds it again with `/relevo:go <n>` or by applying `relevo:go`. It SHALL exist in every supported language. In a files project, which has no remote, the text SHALL name no push and no remote, whatever else this requirement says.

#### Scenario: Rebuild variant
- **WHEN** the next step is asked for `build-failed` with the reason `rebuild`
- **THEN** it has no command, the owner is the assignee, and the hint says to build it again with `/relevo:go <n>` or the `go` label

#### Scenario: Spanish repository
- **WHEN** `language` is `es` and the reason is `rebuild`
- **THEN** the hint is written in Spanish and the label names stay unchanged

### Requirement: `needs-spec` has the reasons `inputs` and `policy`
A build that cannot succeed because of what the issue depends on SHALL send the issue to `needs-spec` with the reason `inputs` (an input cannot be read or is not available) or `policy` (a task needs a protected path, or a dependency the issue did not allow). Each reason SHALL have an entry in the table of next steps and a message, in both languages, that names what is missing and the command to run. The next step of `policy` SHALL be true for both causes: a person makes the edit that an unattended run cannot make, or the issue changes so that no task needs it, and only a dependency manifest can be allowed, with an `Allow-paths:` line.

#### Scenario: The next step for `inputs`
- **WHEN** the next step is asked for `needs-spec` with the reason `inputs`
- **THEN** it says that an input of the issue is not available, names the writer as the owner and gives the command that completes the issue

#### Scenario: The next step for `policy`
- **WHEN** the next step is asked for `needs-spec` with the reason `policy`
- **THEN** it says which task needs something an unattended run may not do, names the writer as the owner and gives the command that rewrites the issue

#### Scenario: A protected path that is not a dependency manifest
- **WHEN** the `policy` comment is for a task that changes the project rules file
- **THEN** the next step says that a person makes that edit or the issue changes, and does not offer `Allow-paths:` for it

#### Scenario: Both languages
- **WHEN** the repository language is Spanish and a message for either reason is rendered
- **THEN** it is in Spanish and has the same content as the English one

### Requirement: Missing installed dependencies end in `build-failed` before the agent
A build that stops before the agent because the dependencies of the platform are not installed SHALL leave the issue `build-failed`, as a build that stops for a missing tool does, and SHALL NOT use `needs-spec`, because the cause is the configuration of the runner and not the issue.

#### Scenario: The install step is missing
- **WHEN** the paths that the profile requires do not exist after the install step
- **THEN** the issue is `build-failed` and the comment names the path and the step to enable

### Requirement: The hand-off can carry advisory notes
When a build passes with advisory notes, the hand-off message SHALL say how many there are and name the lens that produced each of the first few, and SHALL carry all of them in a hidden marker. It SHALL NOT notify anyone beyond the person who must act and SHALL add no lifecycle state.

#### Scenario: A passed build with notes
- **WHEN** a build passes and the `interface` lens left two notes
- **THEN** the message says that there are two notes and names the lens, and the marker holds both

#### Scenario: A passed build without notes
- **WHEN** a build passes with no advisory content
- **THEN** the message is as it was and carries no marker

#### Scenario: Many notes
- **WHEN** there are more notes than the message shows
- **THEN** it says how many more there are and the marker still holds all of them

### Requirement: A contradiction sends the issue back with the reason `conflict`
When the check before the build finds that the issue contradicts the project rules or itself, the issue SHALL go back to `needs-spec` with the reason `conflict`, assigned to the spec writer, with a comment that quotes both lines of each pair. Its next step SHALL be to settle which one wins (change the issue, or record an override decision) and label it ready again.

#### Scenario: The comment of the conflict
- **WHEN** the build preflight finds an `Out of scope` line that a rule contradicts
- **THEN** the issue is `needs-spec`, the comment quotes the rule line with its file and line and the `Out of scope` line, and the next step says a person settles which wins

#### Scenario: Next step
- **WHEN** `next-step.mjs --state needs-spec --reason conflict` runs
- **THEN** it prints the command `/relevo:issue {n}` for the spec writer and a hint that names the override decision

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

### Requirement: The hand-off lists the assumptions and the shared code
The hand-off message SHALL show, when there are any, a line `Assumed, not confirmed` near the top, with the assumptions about names outside the repository that nothing in the repository settled, and a line `Shared code touched` with the files of the build that more than one file uses or that live in a shared folder. Both lines SHALL be left out when empty. Neither SHALL notify anyone beyond the person who must act or add a lifecycle state.

#### Scenario: Assumptions in the hand-off
- **WHEN** the build passes with an unsettled assumption about a permission name
- **THEN** the message has the line `Assumed, not confirmed` before the branch line, naming the permission

#### Scenario: Shared code in the hand-off
- **WHEN** the build changed a component that two screens import
- **THEN** the message has the line `Shared code touched` naming that file

#### Scenario: Neither
- **WHEN** nothing is assumed and no shared file changed
- **THEN** the message is as it was

### Requirement: A queued issue says its position and what it waits for
The comment posted when an issue becomes `queued` for a free agent SHALL state how many runs are active or about to start and which issues they are, how many issues are ahead of it, and the typical duration of the recent builds with how many builds it is taken from. The line SHALL NOT say that an issue is running when it is only about to start. The figures SHALL be read from the repository (the issues and the recent runs of the go workflow) and SHALL NOT be estimated. A figure that cannot be read SHALL be written as `unknown`. The comment for the capacity of the assignee SHALL list the built issues that are waiting for review. Nobody is mentioned, and a later evaluation that leaves the issue queued posts nothing.

#### Scenario: Slots full, issues ahead
- **WHEN** an issue is queued because 2 of 2 agents are running and 1 issue is queued before it
- **THEN** the comment says 2 runs active or starting and their issue numbers, 1 ahead, and the typical build duration with its sample size

#### Scenario: An issue about to start holds the slot
- **WHEN** an issue is started by the same evaluation that queues another one for lack of a slot
- **THEN** the comment of the queued issue lists the started issue under "Running or starting now", not "Running now"

#### Scenario: No recent runs
- **WHEN** the repository has fewer than three completed builds, or their durations cannot be read
- **THEN** the typical duration is `unknown` and no number is written in its place

#### Scenario: Capacity of the assignee
- **WHEN** an issue is queued because its assignee has too many built issues waiting
- **THEN** the comment lists those issues by number, and says the limit

#### Scenario: Two languages
- **WHEN** `language` is `es`
- **THEN** the same comment is written in Spanish with `desconocido` where `unknown` would be written

### Requirement: A stop that is not a QA rejection is not reported as one
The `build-failed` comment SHALL say that QA rejected the work only for a QA rejection (the reasons `QA rejected after the retries` and `QA rejected: nothing the developer agent can fix`) and for a comment with no reason. For any other reason, including one the catalog does not know, the title and the line that says what happened SHALL say that the run stopped for that reason and that QA did not reject the work, and SHALL NOT say that QA rejected it or that QA did so after the retries. The line that says what happened for the reasons that have wording of their own (a run limit, a protected path in the diff) and the next step of the comment SHALL be as before; their title follows the same rule as any other stop that is not a QA rejection.

#### Scenario: The branch already exists
- **WHEN** a `qa_failed` message has the reason `branch already exists`
- **THEN** its title does not say `failed QA`, it says that the run stopped for that reason and that QA did not reject the work, and the next step is the one of the state of the branch

#### Scenario: `fix` still finds the comment
- **WHEN** a `build-failed` comment was written for a stop that is not a QA rejection, or for a QA rejection, in either language
- **THEN** the reader that `fix` uses finds it by its title and reads its finding, and it still finds the comments written with the earlier titles

#### Scenario: A reason the catalog does not know
- **WHEN** a `qa_failed` message has a reason that no text of the catalog names
- **THEN** it says that the run stopped for that reason and does not say that QA rejected anything

#### Scenario: QA rejected the work
- **WHEN** a `qa_failed` message has the reason `QA rejected after the retries` or `QA rejected: nothing the developer agent can fix`
- **THEN** the comment is as before

#### Scenario: No reason
- **WHEN** a `qa_failed` message has no reason
- **THEN** the comment is as before

#### Scenario: Both languages
- **WHEN** the language is Spanish
- **THEN** the same comments are written in Spanish, with the reason as the skill names it

### Requirement: A queued issue can wait for a file shared with another issue
`queued` SHALL have a third reason, a file that another issue names, besides the capacity of the assignee and a free agent slot. Entering it SHALL post one comment that names the file and the issue it waits for and mentions nobody. Later evaluations that leave it queued for that reason SHALL post nothing, and a change of the file or of the issue SHALL post one new comment.

#### Scenario: Entering the wait
- **WHEN** an eligible issue becomes `queued` because it names `router.ts` and issue 12 is active
- **THEN** one comment says so, with the file and `#12`, and nobody is mentioned

#### Scenario: Staying in the wait
- **WHEN** the next evaluation leaves it queued for the same file and the same issue
- **THEN** no comment is posted

#### Scenario: The reason changes
- **WHEN** issue 12 is merged and the issue then waits for the same file because issue 18 is active
- **THEN** one new comment names issue 18

#### Scenario: Language of the comment
- **WHEN** `language` in `relevo.yml` is Spanish
- **THEN** the comment is in Spanish, like every other message

### Requirement: An issue without a lifecycle label is a draft
An open issue that carries no lifecycle label SHALL be a draft: its text is free to change, no gate looks at it and nothing builds it. An issue whose approval is withdrawn SHALL return to being a draft, with no lifecycle label.

#### Scenario: A reminder filed for later
- **WHEN** a person creates an issue with a title and one line, and applies no label
- **THEN** nothing evaluates or builds it, and `issue` can update it

#### Scenario: Approval withdrawn
- **WHEN** the `ready` label of an issue is removed and no other lifecycle label is applied
- **THEN** the issue is a draft again

### Requirement: The go label is a build request, not a state
The lifecycle SHALL have a `go` label (default name `relevo:go`) that asks the cloud to build an approved issue. It SHALL be added next to `ready` and SHALL NOT replace it, it SHALL be renamable in `labels` like the others, and it SHALL NOT change the owner of the issue. It SHALL be removed when the cloud decides about the issue, whatever the decision.

#### Scenario: Request on an approved issue
- **WHEN** a person with the permission of `ready` applies `relevo:go` to a `ready` issue
- **THEN** the cloud evaluates the issue, and after its decision the issue no longer carries `relevo:go`

#### Scenario: Request withdrawn
- **WHEN** a person moves a `queued` issue back to `ready` by hand
- **THEN** the issue is approved with no request, and the cloud does not build it until `go` is applied again

#### Scenario: Renamed label
- **WHEN** `labels.go` is set in `relevo.yml`
- **THEN** every behaviour of the label applies to the configured name

### Requirement: The local label marks a local build
The lifecycle SHALL have a `local` label (default name `relevo:local`) that marks an issue as being built on a person's machine. A local build SHALL add it next to `building` when it claims the issue, and it SHALL be removed in the same operation that takes the issue out of `building`. No person is asked to apply it. A `local` label on an issue that is not `building` SHALL mean nothing and SHALL be removed the next time a command changes the state of the issue. It SHALL be renamable in `labels`.

#### Scenario: Local build claimed
- **WHEN** a person starts a local build of issue 42 and its gates pass
- **THEN** issue 42 carries `relevo:building` and `relevo:local`

#### Scenario: Local build ends
- **WHEN** that build ends in `built` or in `build-failed`
- **THEN** `relevo:local` is removed together with `relevo:building`

#### Scenario: Stray label
- **WHEN** a `ready` issue carries `relevo:local`
- **THEN** the gates ignore the label, and it is removed when the issue next changes state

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

### Requirement: Every message says the next step or why nobody acts
Every kind of message SHALL be classified as `hand-off` (says who acts and what to do), `wait` (says that nothing is to be done now and why) or `info`. `info` SHALL be a closed list: the messages printed on the terminal about a local build, and the closing of the progress comment, which only says where the result is. This SHALL hold in every supported language.

#### Scenario: A message with no class
- **WHEN** a kind of message is added and given no class
- **THEN** a test fails and names the kind

#### Scenario: Shipped
- **WHEN** `ship_done` is posted
- **THEN** it says that nothing is left to do for the issue and that promoting the base branch to the release branch is a separate pull request

#### Scenario: Go on an issue already built
- **WHEN** `go_already_built` is posted
- **THEN** it gives the next step, from the table, of the state the issue is in

#### Scenario: A review reminder
- **WHEN** `review_reminder` is posted
- **THEN** it asks the reviewer to approve the pull request or request changes

#### Scenario: A refused label
- **WHEN** a `go`, `ready` or `urgent` label is removed because the person may not apply it
- **THEN** the comment says who can do what was asked, or that nothing is to be done and why

#### Scenario: A fix that tells nobody
- **WHEN** a fix ends on an issue that is `built`, `in-review` or `pr-open`
- **THEN** its comment gives the next step of that state without mentioning anyone

#### Scenario: A build in progress
- **WHEN** the progress comment of a cloud build is posted
- **THEN** it says that nothing is to be done now because the agent is building

### Requirement: A lost runner is a hand-off with the restart
The table SHALL give `building` a variant for a build whose runner stopped answering, with no command and the assignee as who acts. It SHALL say to read the run, remove `relevo:building`, apply `relevo:ready` again (it starts nothing), and then apply `relevo:go` or run `/relevo:go <n>`. The comment that closes the progress of that build SHALL carry the same words in the language of the repository, and SHALL NOT change any label.

#### Scenario: The runner is lost
- **WHEN** the build job ends as failed or cancelled with its progress comment still open
- **THEN** the comment is closed with the run link and the restart of the table, and the issue keeps its labels

#### Scenario: The words drift apart
- **WHEN** the line the workflow writes differs from the table in either language
- **THEN** a test fails

### Requirement: The table has a variant for the local delivery
For a project with `tracker: files`, the table SHALL give an issue whose review passed its own variant: `/relevo:ship <n>`, run by the person. It SHALL speak of no pull request and no approval on GitHub.

#### Scenario: Review passed in a files project
- **WHEN** `review` records a passed review in a project with `tracker: files`
- **THEN** its report ends with `/relevo:ship <n>` from the local variant

### Requirement: The reports of the commands end with the next step
The final report of `review`, `fix` and `ship` SHALL end with the next step, read from the table, of the state the issue is in when the command ends. The report of `init` SHALL end, after its steps by hand, with `/relevo:think` and then `/relevo:issue`, read from the same source. A command that stops with instructions of its own to run again SHALL keep them.

#### Scenario: Review opens the pull request
- **WHEN** `/relevo:review <n>` opens the pull request
- **THEN** the report ends with `/relevo:ship <n>`, run by whoever merges, after someone other than the author approves on GitHub

#### Scenario: Nobody can review
- **WHEN** the review opens the pull request and no member is eligible to review it
- **THEN** the report also gives the step of `needs-reviewer`

#### Scenario: Fix finishes
- **WHEN** `/relevo:fix <n>` finishes on an issue with no pull request
- **THEN** the report ends with the step of `built` or `in-review`, whichever the issue is in

#### Scenario: Fix of an issue with a pull request
- **WHEN** `/relevo:fix <n>` finishes on an issue that had a pull request
- **THEN** the report ends with the step of `pr-open`

#### Scenario: Ship stops
- **WHEN** `/relevo:ship <n>` stops without merging
- **THEN** the report names the state the issue is in and gives the step of that state, and does not say `pr-open` for an issue that is not

#### Scenario: Init ends
- **WHEN** `/relevo:init` ends
- **THEN** the report names `/relevo:think` and then `/relevo:issue` after the steps by hand

### Requirement: The guide has a row for every state
The table of "The life of an issue" in the guide, in English and in Spanish, SHALL have a row for every state of the table, including `draft` and `closed`, with the same commands and owner.

#### Scenario: Reading the guide
- **WHEN** the table of the guide is compared with the table of next steps
- **THEN** `draft` and `closed` have a row, and every command of a state or of its variants is in its row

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

### Requirement: The reports recommend a new conversation
When a command that a person ran ends or stops, and its next step is a command that the same person can run, now or later, the report in the conversation SHALL say in one short sentence, next to the next step, to run it in a new conversation, in the language of the repository (`en` or `es`). It SHALL NOT say so when nobody has a command to run, when the step waits for the approval of another person, when the build was requested from the cloud, or when nobody is watching the run. A message that Relevo posts on an issue SHALL NOT carry the sentence. The exception is the hand-off of `think` to `issue` in this same conversation, which the capability `think` defines.

#### Scenario: A command to run
- **WHEN** a command that a person ran ends and its next step is `/relevo:review <n>`
- **THEN** the report says next to it to run it in a new conversation

#### Scenario: A command to run later
- **WHEN** the next step has no command to run now and its text names a command the person can run afterwards, such as a retry after deleting a branch
- **THEN** the report carries the sentence

#### Scenario: Nothing to run
- **WHEN** the next step is a wait (`queued`, `closed`) or a build requested from the cloud
- **THEN** the report has no recommendation of a new conversation

#### Scenario: Waiting for another person
- **WHEN** the next step is that of a pull request that waits for the approval of another person
- **THEN** the report has no recommendation of a new conversation

#### Scenario: Nobody watching
- **WHEN** a build runs in the cloud or in the process that `--local` starts
- **THEN** neither its report nor its comments carry the sentence

#### Scenario: Local build typed in a conversation
- **WHEN** `/relevo:go <n> --local` was typed in a conversation and the build ends with a command for the person
- **THEN** the report shown in that conversation carries the sentence

#### Scenario: A posted message
- **WHEN** Relevo posts a message on an issue
- **THEN** the message does not carry the sentence

#### Scenario: Spanish repository
- **WHEN** `language` is `es`
- **THEN** the sentence is in Spanish
