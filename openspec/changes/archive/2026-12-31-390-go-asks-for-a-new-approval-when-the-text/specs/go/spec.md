# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: In a remote session the approval holds only if nothing changed after ready`
- TO: `### Requirement: In a remote session the approval is checked against the record of the approved text`

## MODIFIED Requirements

### Requirement: Trigger
A cloud build SHALL start only for an issue that carries the `ready` label and receives the `go` label, when both labels were applied by users with write permission on the repository, and that has an assignee or can be given one. The `ready` label alone SHALL start nothing. A milestone SHALL NOT be required: an issue without one is evaluated like any other.

#### Scenario: Authorised label
- **WHEN** a collaborator with write access applies `go` to a `ready` issue that a collaborator with write access approved
- **THEN** the issue is evaluated by the gates

#### Scenario: Unauthorised label
- **WHEN** the `ready` label of the issue was applied by a user without write access and a build is requested or started
- **THEN** no run starts, and the `ready` and `go` labels are removed

#### Scenario: No milestone
- **WHEN** a build is requested for a `ready` issue with an assignee and no milestone
- **THEN** the issue passes this gate and is evaluated by the others, and no comment asks for a milestone

#### Scenario: No assignee
- **WHEN** a build is requested for an approved issue with no assignee and the person who asks for it can be assigned
- **THEN** `go` assigns it to that person, says so, keeps `ready` and goes on, without asking

#### Scenario: No assignee and an issue that says its route
- **WHEN** a build is requested for an approved issue with no assignee whose text has a `Route:` line, and the person who asks for it can be assigned
- **THEN** `go` assigns it to that person, says so, and builds it by the route of that line

#### Scenario: No assignee and nobody can be assigned
- **WHEN** a build is requested for an approved issue with no assignee and the person who asks for it cannot be assigned, or is not known
- **THEN** nothing is built, only `go` is removed, `ready` stays and a comment asks to assign the issue and request the build again

#### Scenario: The queue evaluates an issue with no assignee
- **WHEN** the queue in the cloud evaluates an approved `queued` or `blocked` issue with no assignee, such as one whose `go` was just refused for that reason
- **THEN** nothing is built, its labels stay and no comment is posted

#### Scenario: Who is assigned
- **WHEN** an issue with no assignee is built on a machine or on the web, or in the cloud
- **THEN** the person assigned is the one who runs `go` there, or in the cloud the one who applied `go`

#### Scenario: Approval alone
- **WHEN** a collaborator with write access applies `ready` to an issue and nobody applies `go`
- **THEN** no workflow run builds the issue

### Requirement: In a remote session the approval is checked against the record of the approved text
In a remote session the planner SHALL compare the title and the body of the issue with the record of the text that was approved. It SHALL trust only a record written by the workflow, never edited, and made for the latest `ready`; any other counts as no record. With no record it SHALL treat a change after `ready` as not known to be an edit of the text, and SHALL NOT build it without an approval of the current text. Outside a remote session the rule of the last edit of the text and the title is unchanged.

#### Scenario: The record matches
- **WHEN** the record matches the current title and body
- **THEN** the approval holds and the build goes on with no question, even if a milestone, assignee, label or comment changed after `ready`

#### Scenario: The record does not match and the person can be asked
- **WHEN** the record does not match and the person may approve and can be asked
- **THEN** `go` asks them to approve the current text and changes nothing before the answer

#### Scenario: The record does not match and nobody can be asked
- **WHEN** the record does not match and nobody can be asked, on an issue that is not `build-failed`
- **THEN** nothing is built and the approval is withdrawn as for a known edit

#### Scenario: Something changed
- **WHEN** there is no record, something changed after `ready`, and the person may approve and can be asked
- **THEN** `go` says it cannot tell whether the text changed, points to the edit history of the issue on github.com, and asks to approve the current text and build, or stop

#### Scenario: The person stops
- **WHEN** the person stops or does not answer that question
- **THEN** `ready` stays, no comment is posted and no label or branch changes

#### Scenario: No record and nobody to ask
- **WHEN** there is no record, something changed after `ready`, and nobody can be asked or the person may not approve
- **THEN** nothing is built, the labels stay and the message says to apply `ready` again and run `/relevo:go <n> --here`, or to apply `go` only where the cloud can build

#### Scenario: The notice of an unreadable dependency carries the answer of GitHub
- **WHEN** GitHub refuses the read of a dependency in another repository with an error, such as 404 or 403
- **THEN** the report, or the comment of the blocked issue, names the dependency, gives the status code and the message of that answer on one bounded line, and still says which secret or access to check

#### Scenario: Only a comment, a label or the assignee changed
- **WHEN** only a comment, a label or the assignee changed after `ready`
- **THEN** with a matching record it is built, and with no record it counts as a change that may be an edit

#### Scenario: A renamed title and no record
- **WHEN** there is no record and the title was renamed after `ready`
- **THEN** it is a known edit: `go` asks if it can and otherwise withdraws the approval, except for a `build-failed` issue, where nothing changes

#### Scenario: A record of an earlier approval
- **WHEN** `ready` was applied again and only the record of an earlier approval exists
- **THEN** it counts as no record

#### Scenario: A record that cannot be trusted
- **WHEN** the record was not written by the workflow, or was edited
- **THEN** it counts as no record

#### Scenario: Nothing changed
- **WHEN** there is no record and nothing changed after `ready`
- **THEN** the approval holds

#### Scenario: A failed build
- **WHEN** a failed build is resumed in a web session
- **THEN** the text is compared with the hash its branch carries and not with the moment of the last change, so an unchanged text is resumed even if something else changed after `ready` and a changed text is refused, and a rebuild follows the rules of this requirement

#### Scenario: A dependency in a repository the session cannot reach
- **WHEN** a dependency lives in another repository that the session cannot read
- **THEN** nothing is claimed and the answer of GitHub is shown

#### Scenario: The moment cannot be read
- **WHEN** there is no matching record and the moment of the last change or of the approval cannot be read
- **THEN** nothing is claimed, the labels stay and the reason is said

### Requirement: An interactive go offers to approve the text that was edited
When `/relevo:go <n>` runs interactively on an issue edited after `ready`, or in a remote session on an issue whose text cannot be known to be the approved one, and the person may approve issues, it SHALL ask one question before claiming anything: approve the current text and build, or stop. For a known edit it SHALL say who approved it and when and what was edited and when, and a stop withdraws the approval. Approving applies `ready` again. For a `build-failed` issue that is recovered on a machine, or with `--retry`, and when it is not known that the text was edited, any other answer changes no label and deletes nothing.

#### Scenario: The person approves
- **WHEN** the person answers approve
- **THEN** `ready` is applied again, the planner runs again and the build goes on if the other gates pass

#### Scenario: The person stops
- **WHEN** the person answers stop on a known edit of an issue that is not `build-failed`
- **THEN** the labels leave and the `approval_withdrawn` comment is posted

#### Scenario: Nobody can answer
- **WHEN** `go` runs in the cloud or a non-interactive session on a known edit of an issue that is not `build-failed`
- **THEN** the approval is withdrawn and nothing is asked

#### Scenario: The person may not approve
- **WHEN** a person who may not build or approve issues runs `go`
- **THEN** nothing is asked and nothing is built

#### Scenario: A session on the web
- **WHEN** a session on the web has no record and only knows that something changed
- **THEN** the question says so and points to the edit history, and a stop changes nothing

#### Scenario: A failed build and no approval
- **WHEN** the recovery of a `build-failed` issue meets an edited text and the person answers stop, or nobody can be asked
- **THEN** nothing is built, no label changes and no comment withdraws the approval; on a stop the skill runs nothing more, not even the planner without `--can-ask`

### Requirement: A build-failed issue without a branch can be retried
When the planner is asked to retry an issue (`--retry`, together with `--only <n>`), it SHALL treat that issue, when it is `build-failed`, as if it were `ready`: the same gates apply and the claim SHALL move it from `build-failed` to `building`. It SHALL NOT add or require the `ready` label, and the claim SHALL post no comment of its own. In place of the person who applied `ready` it SHALL use the person who runs the retry: only write access, or a maintainer when `trust` is `public`, may retry.

#### Scenario: Retry of a qa-failed issue without a branch
- **WHEN** issue 67 is `build-failed`, has no remote branch, and a person with write access runs the planner with `--only 67 --retry --apply --claim`
- **THEN** the decision is `start`, the issue loses `build-failed` and gains `building`, no `ready` label is added and no comment is posted

#### Scenario: The person may not start work
- **WHEN** the person who runs the retry has only read access, or `trust` is `public` and the person is not a maintainer
- **THEN** the decision is `denied` and nothing is claimed

#### Scenario: Gates still apply
- **WHEN** the retried issue has no assignee or an incomplete specification
- **THEN** the same decision as for a `ready` issue is returned: with no assignee, whoever retries it is assigned and the build goes on, and nothing is built when they cannot be assigned or the specification is incomplete

#### Scenario: A retried issue without a milestone
- **WHEN** the retried issue has no milestone and passes the other gates
- **THEN** the decision is `start`, as for a `ready` issue without one

#### Scenario: Without the flag
- **WHEN** the planner runs without `--retry` and without naming the issue
- **THEN** a `build-failed` issue is still ignored

#### Scenario: Named without a flag
- **WHEN** `/relevo:go 67` runs with no flag on a `build-failed` issue whose recovery is to resume or to build from the beginning
- **THEN** it does what the recovery says, with the gates of a retry

## ADDED Requirements

### Requirement: Applying ready records the approved text
In a repository with the Relevo workflows, applying `ready` SHALL record a fingerprint of the title and the body as they were at that moment, in a short comment on the issue. The job SHALL use only the token of its run, read no secret and SHALL NOT be paused by `RELEVO_CLOUD_GO`. It SHALL follow the name of the `ready` label in `relevo.yml`.

#### Scenario: Ready is applied
- **WHEN** `ready` is applied to an issue
- **THEN** a comment on the issue records the fingerprint of the title and body that were approved

#### Scenario: The text is edited before the record is written
- **WHEN** the text is edited after `ready` was applied and before the job runs
- **THEN** the record is of the text as it was when `ready` was applied, so the edited text does not match

#### Scenario: No record can be made
- **WHEN** the project has no Relevo workflows or the job fails
- **THEN** there is no record and `go` follows the rules without one
