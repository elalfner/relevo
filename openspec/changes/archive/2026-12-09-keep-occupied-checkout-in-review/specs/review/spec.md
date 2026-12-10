# Spec Delta

## ADDED Requirements

### Requirement: An occupied checkout stops the review
Before it changes anything, `review` SHALL check whether the checkout it runs in is occupied for the issue. When it is, `review` SHALL stop with no branch, file, label or comment changed, SHALL say what occupies it and SHALL say how to go on. It SHALL NOT stash, delete or move anything to free the checkout.

#### Scenario: Uncommitted changes on another branch
- **WHEN** a person runs `review` in a checkout that has uncommitted changes to tracked files and is not on the branch of that issue
- **THEN** `review` stops, lists those files and gives the `git worktree add` command to review in another folder

#### Scenario: The branch is already in another folder
- **WHEN** the checkout is occupied and another worktree already holds the branch of the issue
- **THEN** `review` names that folder as the place to review instead of giving `git worktree add`

#### Scenario: Open review of another issue
- **WHEN** a person runs `review` in a checkout that holds an open review of another issue, whatever branch it is on
- **THEN** `review` stops and says which issue it is, since when it is open and that `/relevo:review <n> --close` closes it

#### Scenario: Open review that records no issue
- **WHEN** the checkout holds an open review that records no change, and is not on the branch of the issue
- **THEN** `review` stops and says that `evidence/review-state.json` names no issue and that the person decides whether to remove it

#### Scenario: Checkout that is not occupied
- **WHEN** a person runs `review` in a checkout that is not occupied
- **THEN** it behaves as before this requirement

### Requirement: What occupies a checkout
A checkout SHALL be occupied for an issue by an open review of another issue, or by images of another issue's review still waiting to be attached. Off the branch of the issue, it SHALL also be occupied by uncommitted changes to tracked files and by new files that git does not ignore inside a platform folder or `openspec/`. Changes to `relevo.yml` SHALL NOT occupy it.

#### Scenario: Only the configuration changed
- **WHEN** the only uncommitted change is `relevo.yml`
- **THEN** the checkout is not occupied and `review` warns about it as before

#### Scenario: Changes on the branch of the issue
- **WHEN** the uncommitted changes are on the branch of the issue being reviewed
- **THEN** the checkout is not occupied for that issue

#### Scenario: New file of the project
- **WHEN** there is an untracked file inside the folder of a platform or inside `openspec/`
- **THEN** the checkout is occupied

#### Scenario: Stray file
- **WHEN** the only untracked file is anywhere else, such as a note at the root
- **THEN** the checkout is not occupied

#### Scenario: Platform at the root
- **WHEN** a platform's folder is the root of the repository
- **THEN** every untracked file that git does not ignore occupies the checkout

#### Scenario: Images still to attach
- **WHEN** the pull request of another issue's review is open and its images are still in `evidence/`
- **THEN** the checkout is occupied, and `review` names the images and says to attach them and then delete them

### Requirement: A review is open until it ends or is closed
A review SHALL be open from the moment it claims the issue until its pull request is opened, its result is recorded in a `tracker: files` project, or the person closes it. It SHALL NOT expire by time. Resuming a review that ended SHALL open it again.

#### Scenario: Pull request opened
- **WHEN** the review opens or reuses the pull request
- **THEN** the review is no longer open

#### Scenario: Result recorded
- **WHEN** a `tracker: files` project records the review as passed or failed
- **THEN** the review is no longer open

#### Scenario: Left overnight
- **WHEN** a review was started days ago and none of the three endings happened
- **THEN** it is still open

#### Scenario: Reviewing again after a fix
- **WHEN** the person reviews again an issue whose saved review ended
- **THEN** the saved lines are reconciled as for any resume and the review is open

### Requirement: The person can close an open review
`/relevo:review <n> --close` SHALL end the open review of that issue in whichever checkout of the clone holds it, and SHALL move the issue from `in-review` to `built`. It SHALL delete no change and no evidence, SHALL switch no branch and SHALL need no device. It SHALL stop only the servers and local stack that the review itself started.

#### Scenario: Abandoned review
- **WHEN** a person closes an open review
- **THEN** it is no longer open, the issue is `built`, and every change and evidence file is still there

#### Scenario: Closed from another folder
- **WHEN** the open review of the issue is in another worktree of the clone
- **THEN** it is closed there and `review` says which folder it was

#### Scenario: Nothing to close
- **WHEN** no checkout of the clone holds an open review of that issue
- **THEN** `review` says so and changes nothing

#### Scenario: The issue is no longer in review
- **WHEN** the open review belongs to an issue that is not `in-review`
- **THEN** the review is closed and the labels of the issue are not changed

### Requirement: Evidence of a review that is over is kept apart
When a review starts in a folder whose `evidence/` holds an ended review of another change or kind, its files SHALL be moved to a folder of their own under `evidence/previous/`, without overwriting anything there, and `review` SHALL say where. Nothing under `evidence/previous/` SHALL be deleted or listed for attaching by a later review.

#### Scenario: After a closed review
- **WHEN** a review of another issue starts where a closed review left its evidence
- **THEN** the old files are under `evidence/previous/`, the new review starts and the person is told where the old ones are

#### Scenario: Same name twice
- **WHEN** `evidence/previous/` already holds a folder for that change
- **THEN** the files go to a new folder and the existing one is untouched

## MODIFIED Requirements

### Requirement: The state of a review belongs to one change
The state of a review SHALL record the name of the change and the kind of review (`device`, `api` or iOS) it was created for. `init` SHALL refuse to overwrite an open state that belongs to another change or kind, and say which; an ended one is kept apart instead. `review-state.mjs owner <change-dir>` SHALL exit 0 when the state is for that change and that kind, and exit 1 naming what differs when it is not and the review is open, or 3 when that other review has ended. A state that records no change SHALL be compared by content: when none of the titles of its lines is a scenario of the change, it SHALL be reported as the state of another review, `init` SHALL refuse to overwrite it and `owner` SHALL exit 1 saying how many of its lines are not in the change; when some are, it SHALL be reported as one whose owner is unknown, and the review SHALL ask the person whether it is theirs before resuming it. `review-state.mjs decide <change-dir>` SHALL refuse to allow the pull request when the state belongs to another change or kind, or is of another review by content, and SHALL behave as before when it is given no change.

#### Scenario: State of another issue
- **WHEN** `evidence/review-state.json` holds an open review of `add-login` and the review of `rename-orders` starts
- **THEN** `init` refuses, names both changes, and leaves the file as it is

#### Scenario: Ended state of another issue
- **WHEN** the state of `add-login` has ended and the review of `rename-orders` starts
- **THEN** `owner` exits 3 and `init` keeps the old evidence apart and creates the new state

#### Scenario: State of another kind
- **WHEN** the file holds an open `api` state and the review is a device review of the same change
- **THEN** `owner` exits 1 and says the state is for an `api` review

#### Scenario: Same change
- **WHEN** the state was created for the change being resumed
- **THEN** `owner` exits 0 and the review resumes

#### Scenario: Older state of another review
- **WHEN** the state records no change and none of the titles of its lines is a scenario of the change
- **THEN** `init` refuses and leaves the file as it is, and `owner` exits 1 saying how many of its lines are not in the change

#### Scenario: Older state
- **WHEN** the state records no change and some of its lines are scenarios of the change
- **THEN** `owner` says the owner is unknown and the review asks the person before resuming it, and `init` does not refuse

#### Scenario: Older state without lines
- **WHEN** the state records no change and holds no line
- **THEN** it is reported as of unknown owner and `init` does not refuse

#### Scenario: Pull request over another review
- **WHEN** `decide` is given the change and the state is of another change, of another kind, or of another review by content
- **THEN** it exits 1 and says that the state is not the review of this change, whatever its lines and audit say

#### Scenario: Decide without the change
- **WHEN** `decide` is given no change
- **THEN** it decides from the state alone, as before

### Requirement: Evidence policy
When `evidence.policy` is `local_only`, screenshots SHALL NOT be attached to the pull request or issue and SHALL be deleted at the end. When it is `attach_to_pr`, the review SHALL tell the person which image files to attach, from every run folder of the evidence directory and no other file, and SHALL keep them until the person confirms; when there is no image, the evidence directory SHALL be deleted without asking. The review cannot upload images itself, because GitHub offers no API for attaching images to a pull request description, so the person drags them in. Deleting the evidence of a review SHALL leave `evidence/previous/` as it is, and its images SHALL NOT be listed.

#### Scenario: Sensitive project
- **WHEN** `evidence.policy` is `local_only`
- **THEN** the pull request contains no images and the evidence of this review is removed

#### Scenario: Screenshots attached by the person
- **WHEN** `evidence.policy` is `attach_to_pr` and the pull request is open
- **THEN** the review lists only the PNG files, including those of extra run folders, keeps the evidence, and removes it only after the person says they attached them

#### Scenario: No screenshots
- **WHEN** `evidence.policy` is `attach_to_pr` and the evidence of this review holds no image
- **THEN** the review deletes it without asking and says there was nothing to attach

#### Scenario: Evidence of an earlier review
- **WHEN** `evidence/previous/` holds files and this review deletes its evidence
- **THEN** those files stay
