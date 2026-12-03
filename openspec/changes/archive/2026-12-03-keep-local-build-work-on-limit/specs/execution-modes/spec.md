## ADDED Requirements

### Requirement: A local build cut by a limit keeps its work
When the runner of a local build ends with an error, `go-local` SHALL commit what the worktree holds through the safe commit as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, push it to the branch of the issue as a fast-forward, never forced and never over a remote branch that has commits this build lacks, and move the issue from `building` and `local` to `build-failed` without posting a comment. The rescue SHALL NOT depend on the runner and SHALL work with `tracker: files`, where the state of the issue changes through the tracker of the project. When the rescue cannot commit or push, no work SHALL be deleted and the message SHALL say why.

#### Scenario: The runner ends with an error and the worktree has work
- **WHEN** the runner of a local build ends with an error and the worktree has uncommitted work
- **THEN** the work is committed as `wip: stopped by limit (#N)` with the `Issue-hash:` trailer, pushed to the branch of the issue without force, and the issue moves from `building` and `local` to `build-failed` with no comment

#### Scenario: The runner ends with an error and the worktree is clean
- **WHEN** the runner of a local build ends with an error and nothing is uncommitted
- **THEN** nothing is committed and the issue still moves from `building` and `local` to `build-failed`

#### Scenario: The scans refuse the work
- **WHEN** a protected path, a restricted file, a temporary marker or a possible credential is found in the work
- **THEN** nothing is pushed, the worktree is kept and the message names the file and the line that were refused

#### Scenario: The remote branch is ahead
- **WHEN** the branch on the remote has commits that this build does not have
- **THEN** nothing is pushed and the worktree is kept

#### Scenario: The build ran on Antigravity
- **WHEN** the runner that ended with an error is Antigravity
- **THEN** the rescue behaves as with Claude

### Requirement: The message for an existing worktree does not offer to delete work
When `go-local <n>` finds the worktree of the issue and it has uncommitted changes, the message SHALL NOT tell the person to run `git worktree remove --force`; it SHALL say that `go-local <n> --resume` saves that work before it continues. When the worktree has no uncommitted changes, the message SHALL be the one `go-local` prints today.

#### Scenario: The worktree has uncommitted changes
- **WHEN** the person runs `go-local <n>` without `--resume` and the worktree of the issue has uncommitted changes
- **THEN** the message says that `go-local <n> --resume` saves that work before it continues and does not mention `git worktree remove --force`

#### Scenario: The worktree is clean
- **WHEN** the worktree of the issue exists with no uncommitted changes
- **THEN** the message is the one `go-local` prints today
