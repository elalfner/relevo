## REMOVED Requirements

### Requirement: A retry is refused when there is something to fix instead
**Reason**: a retry is a request to start over: with a branch it now asks a confirmation and deletes it (`recovery`).
**Migration**: a retry of an issue that is not `build-failed` is still refused.

### Requirement: A refused retry says how to recover from a specification-only branch
**Reason**: a retry no longer refuses because of a branch.
**Migration**: `/relevo:go <n> --retry` asks and deletes it.

### Requirement: A refused retry on a branch with checkpoints says to use fix
**Reason**: a retry no longer refuses because of a branch, and unfinished work is a resume, not a fix.
**Migration**: `/relevo:go <n>` resumes it.

## MODIFIED Requirements

### Requirement: Resume saves the work of an old worktree before it continues
`go-local <n> --resume` SHALL, when the kept worktree of the issue has uncommitted work and its branch holds only Relevo commits for this issue, commit that work first through the adoption step of stranded work as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, push it without force, and continue in that same worktree building only the tasks that are still pending. When the old worktree has no uncommitted changes the resume SHALL enter it without a rescue. A resume SHALL NOT remove the worktree or a file that git ignores in it. When the scans of the safe commit refuse the work, nothing SHALL be pushed, the worktree SHALL NOT be removed and the resume SHALL stop naming the file and the line that were refused. When the remote branch has commits that this build does not have, nothing SHALL be pushed, the worktree SHALL stay and the resume SHALL stop with the message of the resume check. When the rescue fails for another reason no work SHALL be deleted and the message SHALL say why.

#### Scenario: The old worktree has work
- **WHEN** the person runs `go-local <n> --resume` and the worktree is kept with uncommitted work whose branch holds only Relevo commits for the issue
- **THEN** the work is committed as `wip: stopped by limit (#N)`, pushed without force, the worktree and its ignored files are kept, and the resume builds only the pending tasks in it

#### Scenario: The old worktree is clean
- **WHEN** the old worktree is kept with no uncommitted changes
- **THEN** the resume enters it without a rescue, and its ignored files are still there

#### Scenario: A scan refuses the work
- **WHEN** the safe commit refuses the work of the old worktree
- **THEN** nothing is pushed, the worktree is not removed and the resume stops naming the file and the line

#### Scenario: The remote branch is ahead
- **WHEN** the remote branch has commits this build does not have
- **THEN** nothing is pushed, the worktree stays and the resume stops with the message of the resume check

### Requirement: A worktree of go runs the setup command
When `go` creates a worktree and `worktree.setup` is declared on the base branch, it SHALL run that command there before anything else and, if it fails, SHALL stop, show its output, remove the worktree and change no label or comment. When none is declared it SHALL name the files that the main checkout has and the worktree lacks. `go` SHALL keep its own worktree and remove it when the build ends well, except a worktree that the run entered again, which it SHALL keep.

#### Scenario: Setup before the build
- **WHEN** `go` creates the worktree of an issue and a setup command is declared
- **THEN** the command runs there before the dependencies are used

#### Scenario: Setup fails
- **WHEN** the setup command fails
- **THEN** `go` stops, shows the output, removes the worktree and leaves the labels and comments as they were

#### Scenario: Build ends well
- **WHEN** a build ends well in the worktree of `go`
- **THEN** the worktree the run created is removed as before
