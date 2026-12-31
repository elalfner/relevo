# ship Specification

## Purpose
Merges an approved pull request: it requires the pull request, the approval of a person, the checks and a written confirmation, archives the specification just before the merge, squash-merges and closes out. A label can start an unattended ship that waits for running checks, retries a moved base branch and says why it stopped; it never bypasses branch protection and never releases.

## Requirements

### Requirement: A pull request must exist
`ship` SHALL NOT create the pull request. If none exists for the branch it SHALL stop and direct the person to `/relevo:review`.

#### Scenario: No pull request
- **WHEN** `ship` runs for an issue whose branch has no open pull request
- **THEN** it stops and names `/relevo:review`

### Requirement: Pre-merge checks
`ship` SHALL verify that the pull request is open, has no conflicts, and that required status checks are green. It SHALL scan the diff against the base branch for temporary markers and credential patterns and abort on a match.

#### Scenario: Conflicts
- **WHEN** the pull request has conflicts
- **THEN** `ship` stops and tells the author to synchronise the branch

#### Scenario: No CI configured
- **WHEN** there are no status checks and `ship` runs in a session
- **THEN** `ship` states that there is no objective check and continues only after the person confirms

#### Scenario: No CI configured in an unattended ship
- **WHEN** there are no status checks on the approved head nor on the current head, the ship was started by the label, and `review.ship_without_ci` is not `true`
- **THEN** the run stops before archiving, and its comment says that the repository has no checks and that `/relevo:ship <n>` or `review.ship_without_ci: true` are the ways to ship it

#### Scenario: No CI accepted for unattended ships
- **WHEN** there are no status checks, the ship was started by the label, and `review.ship_without_ci` is `true`
- **THEN** the run goes on, and the final comment says that no check vouched for the code

### Requirement: Who may run ship
When `review.mode` is `peer` or `roles`, the approval SHALL always come from someone other than the author (see below), and who runs `ship` depends on `review.merger`: with `approver` the person invoking it SHALL be a member of `team.members`, SHALL NOT be the author or the `team.spec_writer`, and in `roles` mode SHALL be in `team.approvers`; with `author` the author runs it after a non-author approval exists. A person who is eligible but did not approve SHALL be allowed to run it only after confirming in writing that they did not approve. When `review.mode` is `none` there is no restriction on who runs it.

#### Scenario: Approver merges, author tries to ship
- **WHEN** `review.merger` is `approver` and the author runs `ship` on their own pull request
- **THEN** it refuses and names the peer who should run it

#### Scenario: Author merges
- **WHEN** `review.merger` is `author`, a non-author approval exists and the author runs `ship`
- **THEN** it proceeds to the confirmation step

#### Scenario: Someone other than the author tries to ship when the author merges
- **WHEN** `review.merger` is `author` and a person other than the author runs `ship`
- **THEN** it refuses and names the author

#### Scenario: The spec writer tries to ship
- **WHEN** `review.merger` is `approver` and the `team.spec_writer` runs `ship`
- **THEN** it refuses and says the spec writer never merges

#### Scenario: A person outside the team tries to ship
- **WHEN** `team.members` lists people and the person running `ship` is not one of them
- **THEN** it refuses and says only members run it

#### Scenario: Eligible person who did not approve
- **WHEN** an eligible person other than the approver runs `ship`
- **THEN** the confirmation step also asks them to confirm in writing that they did not approve it

### Requirement: Approval is required and human
When `review.mode` is `peer` or `roles`, `ship` SHALL require an approval from someone other than the author (in `roles` mode, from a member of `team.approvers`) and no outstanding change requests. The agent SHALL NOT approve on its own.

#### Scenario: No approval
- **WHEN** no non-author approval exists
- **THEN** `ship` stops and reports that it is waiting for review

#### Scenario: Explicit confirmation
- **WHEN** approval exists
- **THEN** `ship` shows the summary (changes, QA verdict, review verdict) and merges only after the person confirms in writing

### Requirement: No bypass of protections
`ship` SHALL NOT use administrator override, bypass rulesets, approve the pull request itself or dismiss reviews. When the platform refuses the merge, `ship` SHALL report the reason and stop.

#### Scenario: Merge refused
- **WHEN** the platform refuses the merge because a protection is not satisfied
- **THEN** `ship` reports the platform's reason, changes nothing further and does not retry with an override

### Requirement: Solo mode
When `review.mode` is `none`, `ship` SHALL require only the invoking person's explicit confirmation.

#### Scenario: Solo confirmation
- **WHEN** `review.mode` is `none` and the person confirms
- **THEN** `ship` proceeds without requiring a peer approval

### Requirement: Archive the specification just before merging
`ship` SHALL archive the change's specification on the feature branch right before merging, commit and push it, so code and specification enter the base branch in one squash commit. It SHALL verify that the archive commit modifies only the specifications directory, and abort otherwise.

#### Scenario: Archive commit touches only specs
- **WHEN** the archive commit modifies only files under the specifications directory
- **THEN** `ship` proceeds to merge

#### Scenario: Archive commit touches code
- **WHEN** the archive commit modifies any file outside the specifications directory
- **THEN** `ship` aborts before merging and reports the files

### Requirement: Squash merge and close-out
`ship` SHALL squash-merge into the base branch with a title that includes the summary and the issue number and a body that only refers to the issue, ensure the issue is closed as completed (which is the final state), remove all lifecycle labels, delete the feature branch locally and on the remote, and update the local base branch first.

#### Scenario: Merge
- **WHEN** the person confirms
- **THEN** the pull request is squash-merged, the issue is closed as completed, lifecycle labels are removed and the feature branch is deleted

#### Scenario: Base branch is not the default branch
- **WHEN** the pull request is merged into a base branch that is not the repository's default branch
- **THEN** `ship` closes the issue explicitly as completed, because GitHub only closes issues automatically when merging into the default branch

#### Scenario: Clean squash commit
- **WHEN** the pull request is squash-merged
- **THEN** the commit message holds only the title and a reference to the issue, with no list of intermediate commits and no links or attribution lines

### Requirement: Confirmation comes before any change
`ship` SHALL ask for the person's written confirmation before it archives or merges anything, and SHALL NOT bypass branch protection, required checks or required reviews. When the ship was started by the `ship` label, the label applied by that person SHALL be the written confirmation.

#### Scenario: Declined
- **WHEN** the person does not confirm
- **THEN** nothing is archived, pushed or merged

#### Scenario: Checks rerun after the archive push
- **WHEN** the archive commit starts new checks or dismisses an approval
- **THEN** `ship` waits for the checks, checks again, and stops if the pull request no longer qualifies

#### Scenario: The label is the confirmation
- **WHEN** an eligible person applies the `ship` label to an issue whose pull request qualifies
- **THEN** the run archives and merges without asking anything else

### Requirement: Release is separate
Promoting the base branch to the release branch SHALL be a separate pull request, with a version tag, and SHALL NOT be performed by `ship`.

#### Scenario: After the last merge of a milestone
- **WHEN** `ship` completes
- **THEN** it reminds the person that releasing is a separate step

### Requirement: Ship can be run again after a failed merge
`ship` SHALL skip the archive when the change is already archived on the branch and continue from the merge. When the archive leaves the pull request in conflict only inside `openspec/`, it SHALL revert the archive commit, bring in the base branch and archive again, all with normal pushes; a conflict outside `openspec/` SHALL stop it.

#### Scenario: Merge failed after the archive was pushed
- **WHEN** the change is archived on the branch and `ship` is run again
- **THEN** it skips the archive step and goes on to check and merge

#### Scenario: Conflict only in specifications
- **WHEN** after the archive the pull request conflicts only in files under `openspec/`
- **THEN** `ship` reverts the archive commit, merges the base branch into the branch, archives again and pushes normally

#### Scenario: Conflict in code
- **WHEN** the conflict includes a file outside `openspec/`
- **THEN** `ship` stops and names the files

### Requirement: The approval is for the code that will be merged
With `review.mode` `peer` or `roles`, an approval SHALL count only if it was given on the current head commit of the pull request or on the head recorded when `ship` started. A newer approval by the same person replaces an older one as before.

#### Scenario: Approval on an older commit
- **WHEN** the only approval was given on a commit that is not the head and not the recorded head
- **THEN** `ship` stops and says a new approval is needed on the current code

#### Scenario: Archive commit after the approval
- **WHEN** the approval is on the head recorded at the start and the only commit since is the archive
- **THEN** `ship` goes on

### Requirement: Ship requires the issue to be ready for it
`ship` SHALL require the issue to be in the state `pr-open` and, in any other state, SHALL name the command that is missing: `/relevo:review` for `built` and `in-review`, `/relevo:go` for `build-failed`, which chooses what follows, and `/relevo:fix` for `changes-requested`.

#### Scenario: Issue not reviewed yet
- **WHEN** the issue is `built`
- **THEN** `ship` stops and says to run `/relevo:review <n>` first

#### Scenario: Issue with a pull request open
- **WHEN** the issue is `pr-open`
- **THEN** `ship` goes on to the other checks

#### Scenario: Issue whose build failed
- **WHEN** the issue is `build-failed`
- **THEN** `ship` stops and says to run `/relevo:go <n>`

### Requirement: The change is validated before it is archived
Before `openspec archive`, `ship` SHALL run `openspec validate` on the change and SHALL require that no task is unchecked.

#### Scenario: Task left open
- **WHEN** a task of the change is unchecked
- **THEN** `ship` stops before archiving and names the task

#### Scenario: Invalid specification
- **WHEN** `openspec validate` fails
- **THEN** `ship` stops before archiving and shows the failure

### Requirement: A label starts an unattended ship
Applying the `ship` label to an issue SHALL start a ship of that issue on GitHub, without a model and without a local copy of the repository. It SHALL apply the same checks as `/relevo:ship`, judging the person who applied the label as the one who runs it, and SHALL end with the same result: archive, squash merge, issue closed, labels removed, branch deleted.

#### Scenario: Approved issue shipped by label
- **WHEN** the approver applies the `ship` label to a `pr-open` issue whose pull request is approved on the current code, has passing checks and no conflicts
- **THEN** the specification is archived on the branch, the pull request is squash-merged, the issue is closed as completed, every Relevo label is removed and the branch is deleted

#### Scenario: Label applied by an automation
- **WHEN** the `ship` label is applied by a bot or an app, not by a person
- **THEN** nothing is shipped and the label is removed

#### Scenario: Label on an issue that is not ready
- **WHEN** the `ship` label is applied to an issue that is not `pr-open`
- **THEN** nothing is changed except that the label is removed, and the comment names the missing command

### Requirement: Only the merger ships by label
In `peer` and `roles` mode, the `ship` label SHALL be honoured only from the person who ships under `review.merger`: with `approver`, a person whose approval counts for the current code and who is otherwise eligible; with `author`, the author once such an approval exists. An eligible person who did not approve SHALL be directed to `/relevo:ship <n>`, which asks them to confirm that. In `none` mode, anyone allowed to label the issue SHALL be honoured.

#### Scenario: Eligible member who did not approve
- **WHEN** `review.merger` is `approver` and a member who is eligible but did not approve applies the label
- **THEN** nothing is changed except that the label is removed, and the comment says to run `/relevo:ship <n>`, which asks them to confirm that they did not approve

#### Scenario: The author labels when the approver merges
- **WHEN** `review.merger` is `approver` and the author applies the label
- **THEN** nothing is shipped, and the comment names the approver who should do it

### Requirement: An unattended ship that stops says why
When an unattended ship stops for any reason, it SHALL remove the `ship` label, leave the lifecycle label as it was, and comment on the issue the reasons and what to do next, mentioning the person who applied the label. Nothing SHALL be merged. An unexpected error (a failed call to GitHub, for example) SHALL count as a stop whose reason is the error's message, not as a crash.

#### Scenario: Approval on older code
- **WHEN** the label is applied and the only approval is on a commit that is not the current head
- **THEN** the run stops, the label is removed, the issue stays `pr-open`, and the comment says that a new approval is needed on the current code

#### Scenario: Run fails without an outcome
- **WHEN** the run ends with an error before it merged or commented
- **THEN** a final step removes the label and comments that the ship did not finish, with a link to the log

#### Scenario: Unexpected error with a message
- **WHEN** a call to GitHub fails in a way the run did not foresee, such as a refusal of the token
- **THEN** the run removes the label and comments the message of GitHub as the reason, mentioning the person who applied the label, and merges nothing

### Requirement: The unattended ship does not run the pull request
An unattended ship SHALL NOT run any code or script from the pull request's branch. Its scripts SHALL come from the published Relevo package, and the configuration it applies SHALL be the one on the base branch.

#### Scenario: The pull request changes the team
- **WHEN** the pull request adds the person who applied the label to `team.members` in `relevo.yml`
- **THEN** eligibility is judged with the `relevo.yml` of the base branch, where that person is not a member, and the run stops

### Requirement: Checks of the approved head count for the archive commit
When the current head differs from the head recorded before the archive only by files under `openspec/` and the current head has no checks of its own, `ship` SHALL judge the checks of the recorded head. When the current head has checks, they SHALL be judged instead. An unattended ship without the ship App SHALL do the same after it merged the base branch.

#### Scenario: Archive pushed with a token that starts no workflows
- **WHEN** the checks passed on the recorded head and the archive commit, which changes only `openspec/`, has no checks
- **THEN** `ship` treats the checks as passing and goes on to merge

#### Scenario: Head changed outside openspec
- **WHEN** a commit between the recorded head and the current head changes a file outside `openspec/`
- **THEN** the checks of the recorded head do not count

#### Scenario: Checks ran on the archive commit
- **WHEN** the archive commit has checks of its own and one fails
- **THEN** `ship` stops and names the failing check

#### Scenario: After merging a base that changed only specifications
- **WHEN** the run merged the base branch and the merged head differs from the approved head only under `openspec/`, and has no checks of its own
- **THEN** the checks of the approved head count, no workflow approval is asked, and in `peer` and `roles` modes the pull request review is still asked again

### Requirement: Repositories that require checks ship with an App
When the base branch requires status checks, the unattended ship SHALL push, merge and close with the token of a GitHub App whose id and private key are repository secrets, so that the project's checks run on the archive commit, and SHALL wait for those checks before checking again and merging. Without those secrets it SHALL stop before archiving and say which secrets to create.

#### Scenario: Required checks and an App
- **WHEN** the base branch requires checks and the App secrets exist
- **THEN** the archive is pushed with the App token, the run waits for the checks of the archive commit, and merges once they pass

#### Scenario: Required checks without an App
- **WHEN** the base branch requires checks and the App secrets do not exist
- **THEN** the run stops before archiving, and the comment names the two secrets and the `/relevo:ship <n>` alternative

#### Scenario: Checks time out
- **WHEN** the checks of the archive commit do not finish within the run's time limit
- **THEN** the run stops without merging, and the comment says that applying the label again resumes from the merge

### Requirement: The queue learns about an unattended ship
After an unattended ship closes the issue, it SHALL start an evaluation of the queue, because a close made with the workflow token starts no other workflow and issues that depend on it would otherwise stay blocked until the next scheduled evaluation.

#### Scenario: A dependent issue is waiting
- **WHEN** an issue that is `blocked` on the shipped issue exists
- **THEN** the queue evaluation runs right after the close and unblocks it

### Requirement: A base branch whose rules the plan does not offer requires no checks
When GitHub refuses to report the rules of the base branch because of the repository's plan or visibility (403 asking to upgrade the plan or to make the repository public), the unattended ship SHALL treat the base branch as requiring no status checks, and SHALL NOT read its classic protection. Any other failure to read the rules SHALL stop the run before anything is archived, with the message of GitHub in the comment.

#### Scenario: Private repository on a free plan
- **WHEN** the label is applied and the rules of the base branch answer 403 asking to upgrade the plan
- **THEN** the run does not stop for that, does not read the classic protection, needs no App, and judges the pull request as it does for a base branch with no required checks

#### Scenario: Refusal for permissions
- **WHEN** the rules of the base branch answer 403 for the permissions of the token
- **THEN** the run stops before archiving and the comment gives the message of GitHub, because it cannot tell whether checks are required

#### Scenario: Server error reading the rules
- **WHEN** the rules of the base branch answer a server error
- **THEN** the run stops before archiving and the comment gives the error, and applying the label again retries

#### Scenario: No rules, everything else holds
- **WHEN** the base branch has no rules available and the pull request is approved on the current code, is not a draft, has no conflicts and has green checks
- **THEN** the run archives, merges and closes the issue as it does with a base branch that requires none

### Requirement: The workflow token is enough to learn the required checks
The unattended ship SHALL learn which status checks the base branch requires from its rulesets and from the summary of its classic protection that anyone who can read the branch gets, and SHALL NOT depend on a permission to administer the repository. A failure to read that summary SHALL stop the run before anything is archived.

#### Scenario: Classic protection that requires checks
- **WHEN** the label is applied, no ruleset requires checks, and the classic protection of the base branch requires the checks `build` and `lint`
- **THEN** the run counts `build` and `lint` as required, and without the App secrets it stops before archiving as it does for any base branch that requires checks

#### Scenario: Classic protection that requires no checks
- **WHEN** the label is applied, no ruleset requires checks, and the classic protection of the base branch has no required status checks or the base branch is not protected
- **THEN** the run treats the base branch as requiring no checks and does not stop for that

#### Scenario: Rulesets and classic protection together
- **WHEN** a ruleset requires the check `test` and the classic protection requires the check `build`
- **THEN** the run counts both `test` and `build` as required

#### Scenario: The branch cannot be read
- **WHEN** reading the base branch fails with an error, such as a server error or a branch that does not exist
- **THEN** the run stops before archiving and the comment gives the message of GitHub, and nothing is merged

### Requirement: The local tidy after a merge follows the working tree
After the merge, `ship` SHALL switch to the base branch, bring it up to date and delete the local branch only when it runs in the main checkout and no other worktree holds the base branch. Otherwise it SHALL change nothing locally and say which branch the working tree stays on. A failure of the tidy SHALL NOT change the outcome of the ship, because the pull request is already merged.

#### Scenario: Ship in the main checkout
- **WHEN** the pull request is merged and `ship` runs in the main checkout with no other worktree holding the base branch
- **THEN** the checkout is switched to the base branch, brought up to date, and the local feature branch is deleted

#### Scenario: Ship in a worktree
- **WHEN** the pull request is merged and `ship` runs in a linked worktree, or the base branch is checked out in another worktree
- **THEN** `ship` does not switch, does not delete the branch the working tree is on, says which branch it stays on, and the report says the issue is closed and the labels removed as usual

#### Scenario: The tidy fails
- **WHEN** a command of the tidy fails after the merge
- **THEN** the failure is reported as a note, the merge, the closed issue and the removed labels are not undone, and the ship is not reported as failed

### Requirement: A transient mergeability state is retried
When GitHub reports the mergeability of the pull request as not computed yet, the unattended ship SHALL wait and look again, a bounded number of times, before it decides, and SHALL leave the `ship` label on the issue while it waits. A pull request that GitHub reports as conflicting SHALL NOT be waited for. The wait SHALL run inside the existing workflow, with no other permission. When the state is still not computed after the last try, the run SHALL stop like any other stop: it removes the label and comments that GitHub never settled the state and that applying the label again retries.

#### Scenario: Mergeability unknown at first, computed a moment later
- **WHEN** GitHub reports the mergeability as unknown on the first reads and as mergeable on a later read within the limit
- **THEN** the run waits, keeps the label, and goes on to merge

#### Scenario: Mergeability never computed
- **WHEN** GitHub still reports the mergeability as unknown after the last try
- **THEN** nothing is merged, the label is removed, and the comment says that the state never settled and that applying the label again retries

#### Scenario: Conflicting pull request
- **WHEN** GitHub reports the pull request as conflicting
- **THEN** the run does not wait for the state and stops as before

#### Scenario: Local ship meets the same state
- **WHEN** `/relevo:ship` finds that GitHub has not computed the mergeability yet
- **THEN** it looks again after a short wait, a few times, before it stops and tells the person to try in a minute

### Requirement: The merge comment records which checks were relied on
The comment of a merged unattended ship SHALL name the commit whose checks it relied on and why: the merged head, when the checks ran on it, or the approved head, when the merged head is an archive commit with no checks of its own. It SHALL also state the checks of the merged head at the moment of the merge: finished and passing, or none of its own. A repository where no check ran SHALL keep saying so.

#### Scenario: Checks ran on the merged head
- **WHEN** the merged head has checks and all of them finished passing
- **THEN** the comment names the merged head and says that its checks had finished and passed

#### Scenario: Archive commit without checks
- **WHEN** the merged head is an archive commit with no checks of its own and the checks of the approved head were used
- **THEN** the comment names the approved head as the one relied on, and says that the merged head had no checks of its own at the moment of the merge

#### Scenario: No check at all
- **WHEN** no check ran on the code and `review.ship_without_ci` is `true`
- **THEN** the comment says that no check vouched for the code

### Requirement: Checks that are still running are waited for
When the only reason an unattended ship would stop is that the checks of the approved head have not finished, the run SHALL keep the `ship` label, look again at a regular interval and go on once they have finished and pass. It SHALL NOT wait for a pull request that has any other reason to stop, and SHALL stop at once when a check has failed.

#### Scenario: Checks finish while the run waits
- **WHEN** the label is applied while the checks of an approved pull request are running and they pass within the limit
- **THEN** the run keeps the label while it waits and then archives and merges as for any other ship

#### Scenario: A check fails while the run waits
- **WHEN** a check of the approved head fails while the run waits
- **THEN** the run stops, removes the label, merges nothing and names the failing check

#### Scenario: Another reason to stop besides the running checks
- **WHEN** checks are running and the pull request also has a conflict or lacks an approval on the current code
- **THEN** the run does not wait and stops with every reason

#### Scenario: Checks that never finish
- **WHEN** the checks are still running when the time the run may wait is used up
- **THEN** the run stops, removes the label, merges nothing, and the comment names the checks that were running and says that applying the label again retries

### Requirement: One time limit covers all the waiting of a run
The wait for the checks of the approved head, the wait for GitHub to compute mergeability and the wait for the checks of the archive commit SHALL share one limit, which SHALL end before the time limit of the workflow.

#### Scenario: Long waits add up
- **WHEN** the run has already waited for the checks of the approved head and then waits for the checks of the archive commit
- **THEN** the second wait ends when the shared limit is used up, not a full limit later

### Requirement: A merge refused because the base branch moved is retried once
When GitHub refuses the merge because the base branch was modified since the pull request was read, the unattended ship SHALL read the pull request again, decide again with the same rules and, if it still qualifies, try the merge a second time. It SHALL NOT try a third time.

#### Scenario: Another pull request entered the base a moment before
- **WHEN** GitHub refuses the merge with a message that the base branch was modified and the pull request still qualifies on the second reading
- **THEN** the run merges it and finishes as for any other ship

#### Scenario: The base change conflicts with the pull request
- **WHEN** the second reading shows that the pull request now has conflicts
- **THEN** the run stops with the conflict reason and merges nothing

#### Scenario: The second merge is also refused
- **WHEN** GitHub refuses the second attempt
- **THEN** the run stops, removes the label, and the comment gives GitHub's message and says that applying the label again retries

### Requirement: A stop says whether applying the label again helps
The comment of an unattended ship that stops SHALL say, for each reason, whether applying the label again can succeed without anything changing (a wait that ran out, a state that never settled, a merge refused twice) or whether something must be done first (a conflict, an approval on older code, a failed archive, a failing check).

#### Scenario: A reason that only needs time
- **WHEN** the run stops because the checks were still running after the limit
- **THEN** the comment says that applying the label again retries, and does not ask the person to change anything

#### Scenario: A reason that needs action
- **WHEN** the run stops because the pull request has conflicts
- **THEN** the comment says that the author must synchronise the branch first and does not suggest applying the label again before that

### Requirement: The local ship waits and retries on the same terms
`/relevo:ship` SHALL wait, for a bounded time, for the checks of the pull request when they are the only reason to stop, and SHALL try the merge a second time when GitHub refuses it because the base branch moved, before it tells the person to run it again.

#### Scenario: Checks still running in a session
- **WHEN** the checks of the approved pull request are running and are the only reason to stop
- **THEN** `/relevo:ship` waits for them up to the limit and goes on to ask for the confirmation once they pass

#### Scenario: The limit is used up in a session
- **WHEN** the checks are still running after the limit
- **THEN** `/relevo:ship` stops, names the checks and says that it can be run again

### Requirement: The delta is checked against the base before the archive
Before it archives, `ship` SHALL check that the delta of the change agrees with the main specifications on the base branch, by their requirement headers, in the local and in the unattended run. A clash SHALL stop it before anything is archived or pushed, with the capability, the header and the operation.

#### Scenario: Clash found in an unattended ship
- **WHEN** the label is applied and the delta ADDS a requirement that the base branch's main specification already has
- **THEN** the run stops before archiving, removes the label, and the comment names the capability and the header and says that applying the label again does not help until the specification is corrected with `/relevo:fix <issue>`

#### Scenario: Clash found in a session
- **WHEN** `/relevo:ship` finds the same clash
- **THEN** it stops before the confirmation and says the same, changing nothing

#### Scenario: No clash
- **WHEN** the delta agrees with the base branch
- **THEN** `ship` archives as before

### Requirement: The check follows the rules of the archive and does not rewrite the delta
The check SHALL apply to the delta the rules `openspec archive` applies, in its order (rename, remove, modify, add), against the main specification. It SHALL compare names ignoring case and spacing where the archive does, SHALL only read, and SHALL exit non-zero when it finds a clash.

#### Scenario: Renamed requirement
- **WHEN** the delta renames a requirement whose old name exists and whose new name does not
- **THEN** the check passes for it

#### Scenario: Nothing is changed
- **WHEN** the check finds a clash
- **THEN** no file of the repository is modified

### Requirement: What counts as a clash is what makes the archive stop
A clash SHALL be: an ADDED requirement whose name exists with different text or differs from an existing name only in case or spacing; a MODIFIED requirement, or the old name of a rename, that does not exist; a MODIFIED block that lacks a scenario the current requirement has; a rename to a name that exists; and a REMOVED name that is only a variant of an existing one.

#### Scenario: Header differing only in spacing
- **WHEN** an ADDED header differs from an existing one only in spacing
- **THEN** the check reports the clash, as the archive would

#### Scenario: A sibling issue added a scenario to a requirement this change modifies
- **WHEN** the main specification's requirement has a scenario that the MODIFIED block does not
- **THEN** the check reports that the block would drop that scenario

### Requirement: What the archive accepts is not a clash
The check SHALL NOT report a REMOVED name that is absent, an ADDED requirement with the same text as the existing one, or a rename that was already applied. In a capability with no main specification it SHALL accept ADDED requirements and report MODIFIED or renamed ones.

#### Scenario: Removed requirement already gone
- **WHEN** the delta REMOVES a requirement that the main specification no longer has
- **THEN** the check passes for it, as the archive treats it as already removed

#### Scenario: Added requirement already synced with the same text
- **WHEN** an ADDED requirement has exactly the text of the existing one
- **THEN** the check passes for it

### Requirement: Ship works in the folder of the issue
`ship` SHALL work in the folder that `issue-folder` chooses for the issue: the one that holds its branch or open review, the current checkout when it is not occupied, or a worktree it creates. It SHALL say which folder in one line when it is not the current one. A worktree it created and in which nothing would be lost SHALL be removed when it ends well.

#### Scenario: A failed go left its worktree
- **WHEN** `ship` runs for an issue whose branch is checked out in a worktree that a failed `go` kept
- **THEN** `ship` works in that worktree, with no stop and no question

#### Scenario: Worktree cannot be entered
- **WHEN** the session cannot enter the folder of the issue
- **THEN** `ship` stops with the path, archiving, pushing or merging nothing

### Requirement: Held workflow runs stop an unattended ship
Without the ship App, when the commit to merge has workflow runs waiting for approval and the checks of the approved head do not count for it, the run SHALL stop without merging and say to open the pull request, select **Approve workflows to run** and apply the label again when the checks pass. It SHALL never approve the runs, SHALL allow for the delay with which GitHub creates them, and `review.ship_without_ci` SHALL NOT skip them.

#### Scenario: Runs waiting and no checks that count
- **WHEN** the merged head has workflow runs waiting for approval and the checks of the approved head do not count for it
- **THEN** the run stops at once, without merging, and the comment gives the three steps

#### Scenario: Shipped after the approval
- **WHEN** the person approves the runs, the checks pass and they apply `relevo:ship` again
- **THEN** the pull request is shipped without setting `review.ship_without_ci`

#### Scenario: Applied again while still waiting
- **WHEN** the label is applied again and the runs are still waiting for approval
- **THEN** the run stops again with the same instructions

#### Scenario: Ship without CI does not skip held runs
- **WHEN** `review.ship_without_ci` is `true` and runs on the head are waiting for approval
- **THEN** the run stops and asks for the workflow approval instead of merging

#### Scenario: Stale review and held runs
- **WHEN** `review.mode` is `peer` or `roles`, the runs are waiting for approval and the approval of the pull request is out of date
- **THEN** one comment asks for both the new review and the workflow approval

#### Scenario: Held runs that appear late
- **WHEN** GitHub takes some seconds to create the held runs after the push
- **THEN** the run waits for them before it concludes that there is none

#### Scenario: Archive commit with held runs and passing approved checks
- **WHEN** the head is an archive commit with no merge of the base, its runs are waiting for approval and the checks of the approved head passed
- **THEN** those checks count and the pull request is shipped

#### Scenario: Pull request closed or merged during the wait
- **WHEN** the pull request is closed or merged while the run waits for held runs
- **THEN** the run merges nothing and the comment gives that reason, not an unexpected error

#### Scenario: Ship without CI and an approved head without checks
- **WHEN** `review.ship_without_ci` is `true`, the approved head has no checks, and runs are waiting on the commit to merge
- **THEN** the run stops and asks for the workflow approval

### Requirement: A merged head without checks says how to get them
When the approved head had checks and the commit to merge has no checks and no run waiting for approval, and the checks of the approved head do not count for it, the unattended ship SHALL NOT merge unless `review.ship_without_ci` is `true`, and SHALL say that no check ran on the merged head, to close and reopen the pull request and apply the label again when the checks pass, and that `/relevo:ship <n>` merges without checks only if the person confirms it.

#### Scenario: No checks and nothing waiting
- **WHEN** the approved head had checks, and the merged head has no checks and no run waiting for approval
- **THEN** the run does not merge and the comment gives both ways

#### Scenario: Ship without CI accepts a merged head without checks
- **WHEN** `review.ship_without_ci` is `true`, the approved head had checks, and the merged head has no checks and no run waiting
- **THEN** the run merges

#### Scenario: Repository without CI
- **WHEN** neither head has checks or runs waiting
- **THEN** the message and the meaning of `review.ship_without_ci` stay as before
