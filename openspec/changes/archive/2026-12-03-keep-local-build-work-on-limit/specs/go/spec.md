## ADDED Requirements

### Requirement: Resume saves the work of an old worktree before it continues
`go-local <n> --resume` SHALL, when the kept worktree of the issue has uncommitted work and its branch holds only Relevo commits for this issue, commit that work first through the adoption step of stranded work as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, push it without force, remove the old worktree, and continue from the branch building only the tasks that are still pending. When the old worktree has no uncommitted changes it SHALL be removed without a rescue and the resume SHALL continue as it does without one. When the scans of the safe commit refuse the work, nothing SHALL be pushed, the worktree SHALL NOT be removed and the resume SHALL stop naming the file and the line that were refused. When the remote branch has commits that this build does not have, nothing SHALL be pushed, the worktree SHALL stay and the resume SHALL stop with the message of the resume check. When the rescue fails for another reason no work SHALL be deleted and the message SHALL say why.

#### Scenario: The old worktree has work
- **WHEN** the person runs `go-local <n> --resume` and the worktree is kept with uncommitted work whose branch holds only Relevo commits for the issue
- **THEN** the work is committed as `wip: stopped by limit (#N)`, pushed without force, the old worktree is removed, and the resume builds only the pending tasks

#### Scenario: The old worktree is clean
- **WHEN** the old worktree is kept with no uncommitted changes
- **THEN** it is removed without a rescue and the resume continues

#### Scenario: A scan refuses the work
- **WHEN** the safe commit refuses the work of the old worktree
- **THEN** nothing is pushed, the worktree is not removed and the resume stops naming the file and the line

#### Scenario: The remote branch is ahead
- **WHEN** the remote branch has commits this build does not have
- **THEN** nothing is pushed, the worktree stays and the resume stops with the message of the resume check

### Requirement: Resume accepts a local build that was abandoned
`--resume` SHALL accept an issue that is `building` and `local` as it accepts a `build-failed` one when `ended.json` of its local state exists, or when it does not exist and the last change of the build is more than 15 minutes old. When `ended.json` does not exist and the last change is 15 minutes old or less (exactly 15 included), it SHALL refuse, say that a build seems to be running and how many minutes ago it last changed, and change nothing. There SHALL be no way to force it.

#### Scenario: The build ended
- **WHEN** the issue is `building` and `local` and `ended.json` of its local state exists
- **THEN** `--resume` accepts it

#### Scenario: The build has been quiet
- **WHEN** `ended.json` does not exist and the last change is more than 15 minutes old
- **THEN** `--resume` accepts it

#### Scenario: The build seems to be running
- **WHEN** `ended.json` does not exist and the last change is 15 minutes old or less
- **THEN** `--resume` refuses, says that a build seems to be running and how many minutes ago it last changed, and changes nothing
