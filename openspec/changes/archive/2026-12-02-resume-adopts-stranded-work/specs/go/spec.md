## ADDED Requirements

### Requirement: Resume adopts the stranded work of a kept worktree
In a local run, `go --resume` SHALL look, before the resume check and before claiming the issue, for the kept worktree of the issue with uncommitted work whose branch holds only Relevo commits for the issue. When it finds one and the work can be adopted, it SHALL commit the work through `commit-change.mjs` as one Relevo commit for the issue with the `Allow-paths:` line of the issue as it is now, the hash of the current issue text and the tasks that `tasks.md` shows as checked and no earlier commit names, push the branch without force, and continue building only the pending tasks. The commit SHALL be one that the resume check accepts as a tip. It applies to the GitHub tracker and to the files tracker, and not to cloud runs. The work SHALL never be deleted by `go`.

#### Scenario: Stranded work is adopted
- **WHEN** the first checkpoint of a local build was refused for a path that the current `Allow-paths:` line of the issue now covers, the worktree of the issue is kept with uncommitted work, its branch holds only Relevo commits for this issue, and a person with write access runs `/relevo:go <n> --resume`
- **THEN** go commits the stranded work as one Relevo commit for this issue, pushes the branch without force, and continues building only the tasks that are still pending

#### Scenario: The adopted work names no checked task
- **WHEN** the adopted work names no checked task in `tasks.md`
- **THEN** the commit is made without the tasks trailer

#### Scenario: The work was edited by hand
- **WHEN** a person edited the worktree by hand
- **THEN** the work is adopted like any other stranded work, and the scans of the commit and the final QA are the defence

#### Scenario: The worktree or the branch cannot be read
- **WHEN** the branch or the worktree cannot be read
- **THEN** nothing is claimed or changed and the message says what could not be read

#### Scenario: A cloud run
- **WHEN** a cloud run refuses a checkpoint
- **THEN** nothing is adopted and the refusal stays as it is

### Requirement: Stranded work that cannot be adopted is refused with the step to take
Before the issue is claimed, `--resume` SHALL refuse the adoption, changing nothing and leaving the worktree as it is, when the stranded work includes a hard-protected path, a restricted file, a temporary marker, a possible credential, or a path outside the platform or a dependency file that `Allow-paths:` does not list, or when the branch holds a `wip: rejected by QA` commit. No `Allow-paths:` line SHALL allow a hard-protected path. The message SHALL name the path and the reason, and the step that fits: for a hard-protected path, that a person makes that edit on the base branch and reverts the change in the worktree before running `--resume` again; for a restricted file, a temporary marker or a possible credential, that such a file is never adopted; for a path outside the platform or a dependency file, the `Allow-paths:` line to add with `/relevo:issue <n>`; for a QA rejection, `/relevo:fix <n>`. A hard-protected path SHALL refuse the whole adoption.

#### Scenario: A hard-protected path
- **WHEN** the stranded work includes a hard-protected path
- **THEN** the resume is refused before the issue is claimed, nothing changes, and the message names the path and says that a person makes that edit on the base branch and reverts the change in the worktree before running `--resume` again

#### Scenario: A restricted file, a temporary marker or a possible credential
- **WHEN** the stranded work includes a restricted file, a temporary marker or a possible credential
- **THEN** the resume is refused naming the file and the reason, the worktree stays as it is, and the message says that such a file is never adopted

#### Scenario: A path the issue does not allow
- **WHEN** the stranded work includes a path outside the platform or a dependency file that the issue does not list in `Allow-paths:`
- **THEN** the resume is refused naming the path and the `Allow-paths:` line to add with `/relevo:issue <n>`

#### Scenario: A branch rejected by QA
- **WHEN** the branch has a commit `wip: rejected by QA`
- **THEN** the resume is refused and the message sends the person to `/relevo:fix <n>`

## MODIFIED Requirements

### Requirement: A refused checkpoint after earlier checkpoints is reported as a partial push
When a checkpoint is refused by the commit guard (a path outside the platform, a protected path, a restricted file, a temporary marker or a possible credential) and checkpoints of the same run are already on the remote branch, the `build_failed` comment SHALL say that the groups already pushed are on the branch and that the refused group is not, SHALL give the refused path and the reason, SHALL give the line `Allow-paths: <path>` when an `Allow-paths:` line of the issue would allow that path, and SHALL recommend `/relevo:fix <issue>`. It SHALL NOT say that nothing was pushed and SHALL NOT recommend `/relevo:go <issue> --retry`. When no checkpoint was pushed before the refusal, the comment SHALL say that the branch was not pushed and that the work is kept in the worktree, SHALL NOT say to build again, and SHALL recommend `/relevo:go <issue> --resume` when the refusal is for a path that an `Allow-paths:` line can allow (giving that line), or explain the step of a person when the path is hard-protected; for a restricted file, a temporary marker or a possible credential it SHALL say that such a file is never adopted. The push of each checkpoint SHALL NOT change. The files of the refused group stay uncommitted in the worktree of the run.

#### Scenario: Group 4 of 4 refused after three pushed
- **WHEN** checkpoints 1 to 3 were pushed and checkpoint 4 is refused because `docs/x.md` is outside the platform
- **THEN** the comment names groups 1 to 3 as pushed and 4 as not, names `docs/x.md` with `Allow-paths: docs/x.md`, and recommends `/relevo:fix <issue>` in English and in Spanish

#### Scenario: The first checkpoint is refused
- **WHEN** the first checkpoint is refused for `docs/x.md` and nothing was pushed
- **THEN** the comment says the branch was not pushed, names `docs/x.md` with `Allow-paths: docs/x.md`, recommends `/relevo:go <issue> --resume`, and does not say to build again

#### Scenario: The first checkpoint is refused for a hard-protected path
- **WHEN** the first checkpoint is refused for a hard-protected path and nothing was pushed
- **THEN** the comment explains that a person makes that edit on the base branch and reverts the change in the worktree before running `--resume`, and does not say to build again

#### Scenario: A refusal that no Allow-paths line can fix
- **WHEN** the refusal is for a restricted file or a possible credential
- **THEN** the comment names the path and the reason, gives no `Allow-paths:` line and still recommends `/relevo:fix <issue>` for the pushed groups

### Requirement: A build that stopped before it finished is continued with resume
`go` SHALL accept `--resume` with the number of a `build-failed` issue whose branch `feature/<n>-*` exists, and SHALL continue from that branch, building only the pending tasks and writing no specification. The planner SHALL apply the gates of a retry and move the issue from `build-failed` to `building`. `--retry` SHALL keep building from the beginning, and only when no branch exists. When there is no remote branch but the kept worktree of the issue holds stranded work, `--resume` SHALL adopt it as another requirement says.

#### Scenario: A build cut at a limit is resumed
- **WHEN** issue 42 is `build-failed`, its branch ends at `wip: stopped by limit (#42)` with the hash of the current text, and a person with write access runs `/relevo:go 42 --resume`
- **THEN** the issue becomes `building`, the run continues from the branch and builds only the tasks that are still open

#### Scenario: Resume on an issue that is not build-failed
- **WHEN** `--resume` is requested for an issue that is `built`
- **THEN** nothing changes and the message says that only a `build-failed` issue can be resumed

#### Scenario: Resume on an issue with no branch
- **WHEN** `--resume` is requested for a `build-failed` issue that has no branch on the remote and no kept worktree with stranded work
- **THEN** nothing changes and the message says that there is nothing to continue and that `--retry` builds it from the beginning
