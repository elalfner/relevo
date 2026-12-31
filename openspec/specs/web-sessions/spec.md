# web-sessions Specification

## Purpose
How Relevo reaches GitHub from a session of Claude Code on the web, where the GraphQL API is blocked and only the REST API answers, so that a person who works only there can write, read and label issues with the Relevo commands.

## Requirements

### Requirement: The commands of the person who writes issues work over the REST API in a remote session
In a remote session (`CLAUDE_CODE_REMOTE` set to `true`), `/relevo:issue`, `/relevo:status`, `/relevo:think`, `/relevo:init` and `/relevo:doctor` SHALL read and write GitHub through the REST API only. They SHALL be able to read an issue (its fields and its comments), list and search issues, create an issue with its milestone and assignee, change an issue's title, body and labels, read the name of the repository, and create or update a label, in the repository of the session and in a linked repository named by the command.

#### Scenario: Reading an issue
- **WHEN** a command reads issue 42 in a remote session where GraphQL answers with `HTTP 403`
- **THEN** it gets the number, title, body, state, labels, assignees, milestone and comments of the issue, and no GraphQL request is made

#### Scenario: Looking for similar issues
- **WHEN** `/relevo:issue` searches the open issues of the repository for the words of an idea
- **THEN** it gets the matching issues with their number, title and labels, limited to the number asked

#### Scenario: Creating an issue
- **WHEN** `/relevo:issue` creates an issue with a title, a body, a milestone and an assignee
- **THEN** the issue exists with that milestone and assignee, and the command receives its number and URL

#### Scenario: Changing the labels of an issue
- **WHEN** a command adds one label and removes another from issue 42
- **THEN** the issue ends with the first label and without the second, and its other labels are unchanged

#### Scenario: A linked repository
- **WHEN** a command reads or creates an issue in a repository named with `owner/repo`
- **THEN** it acts on that repository, not on the one of the session

### Requirement: Outside a remote session nothing changes
Outside a remote session the same commands SHALL call the GitHub CLI with the arguments they are given and SHALL return its output unchanged, so that a terminal and the runners of GitHub Actions behave as before.

#### Scenario: A terminal
- **WHEN** `CLAUDE_CODE_REMOTE` is not `true` and a command reads issue 42
- **THEN** the GitHub CLI runs with the same arguments and its output reaches the command as it is

### Requirement: Calls to the REST API itself go through unchanged
A call of the form `gh api ...` sent through the script SHALL be passed to `gh api` with the same arguments in every session, remote or not, and its output and exit code SHALL come back unchanged, because the REST API is what a web session allows.

#### Scenario: Listing the milestones from a web session
- **WHEN** a command sends `api repos/owner/name/milestones` through the script in a remote session
- **THEN** `gh api` runs with those arguments and the titles of the milestones come back

#### Scenario: A subcommand that is not covered
- **WHEN** a command sends `pr merge 5` through the script in a remote session
- **THEN** it is still refused with a message that names it

### Requirement: The REST output has the shape the commands already read
The data a command receives in a remote session SHALL have the shape the GitHub CLI gives for the same fields: the state of an issue is `OPEN` or `CLOSED`, labels and assignees are lists of objects with a `name` or a `login`, and the comments are in the order they were written. A field that is asked for and has no value SHALL be present and empty, not missing.

#### Scenario: The state of an issue
- **WHEN** the REST API reports an issue as `open`
- **THEN** the command receives `OPEN`

#### Scenario: A script that decides on the labels
- **WHEN** a script that checks whether an issue can still be edited reads the state and labels of an issue in a remote session
- **THEN** it reaches the same decision it reaches with the output of the GitHub CLI for that issue

### Requirement: A REST failure is reported, never hidden
When a request fails, the command SHALL stop with a non-zero exit code and show the HTTP status and the message of GitHub. It SHALL NOT answer with an empty result as if nothing were found. A subcommand or flag it does not support SHALL stop with a message that names it and says that the call was not made.

#### Scenario: A repository the token cannot see
- **WHEN** GitHub answers `404` to the read of an issue
- **THEN** the command stops with that status and message, and does not report that the issue does not exist unless GitHub said so

#### Scenario: A flag that is not covered
- **WHEN** a command is called with a subcommand or a flag the REST version does not implement
- **THEN** it stops naming that subcommand or flag, and changes nothing on GitHub

### Requirement: GitHub access is judged by reading the repository
In a remote session, `/relevo:status`, `/relevo:init` and `/relevo:doctor` SHALL decide whether the session can reach GitHub by reading the repository over the REST API, and SHALL NOT use the sign-in status of the GitHub CLI for it. When the read fails they SHALL say why (no repository found, no token, the answer of GitHub) and what to do. Outside a remote session they SHALL keep the current check.

#### Scenario: A remote session whose sign-in status fails but whose token works
- **WHEN** the sign-in status of the GitHub CLI reports an invalid token and the REST read of the repository succeeds
- **THEN** the commands continue, and `doctor` reports GitHub access as passed

#### Scenario: A remote session with no usable token
- **WHEN** the REST read of the repository fails with `401`
- **THEN** the commands stop before doing any work and say that the session has no usable GitHub token

### Requirement: The token of the session is used as it is
The commands SHALL use the token the session already has, SHALL NOT ask for a token, look for another one, or sign in, and SHALL NOT print the token in any output.

#### Scenario: A failed request
- **WHEN** a request fails and the command shows the error
- **THEN** the error does not contain the token or the authorization header

### Requirement: Go does not build in a remote session
In a remote session, `/relevo:go <issue>` without `--here` SHALL build nothing and claim nothing. It SHALL say why, in terms of the limits and the context and not of the toolchain (there are no hard limits of turns or cost, the build would use the model and the context of the conversation, and tools of the project may be missing), name the ways out (`--here`, the `go` label, a session on the person's own machine), and ask one yes/no question: whether to apply the `go` label so that the cloud builds the issue. It SHALL apply the label only on a clear yes, to a `ready` issue or to a failed build whose recovery is to resume, when the person has the permission of `ready`. `--local` SHALL NOT build there, with or without `--here`: the message SHALL say that `--local` does not work on the web and name the same ways out. A run that the workflow starts with its decision is not a remote session.
For a `build-failed` or `changes-requested` issue it SHALL show the line of the recovery. The ways out and the question about the `go` label SHALL appear only when the recovery is to resume; otherwise it SHALL offer none of them and ask nothing, also with `--local`.

#### Scenario: Approved issue, cloud available
- **WHEN** a person runs `/relevo:go 42` in a remote session, issue 42 is `ready` and the cloud can build
- **THEN** nothing is built, the skill explains why, names `--here`, the `go` label and a session on their own machine, asks whether to apply `go` to issue 42, and applies it only after a yes

#### Scenario: The cloud cannot build
- **WHEN** the `go` workflow is not installed, has no credential or is paused
- **THEN** the skill applies nothing and says that the issue needs a machine or the cloud, and the message still names `--here` and their own machine

#### Scenario: Draft
- **WHEN** issue 42 has no lifecycle label
- **THEN** the skill applies nothing and says that the issue needs `ready` first

#### Scenario: Local flag
- **WHEN** a person runs `/relevo:go 42 --local` in a remote session, with or without `--here`
- **THEN** nothing is built, and the message says that `--local` does not work on the web and names `--here`, the `go` label and a session on their own machine

#### Scenario: A failed build that is not to resume
- **WHEN** `/relevo:go <n>` runs without `--here` in a session on the web on a `build-failed` or `changes-requested` issue whose recovery is not to resume
- **THEN** it shows the line of the recovery, names no way out, asks nothing and applies nothing

#### Scenario: A failed build that is to resume
- **WHEN** `/relevo:go <n>` runs without `--here` in a session on the web on a `build-failed` issue whose recovery is to resume and the cloud can build
- **THEN** it shows the line of the recovery, asks whether to apply `go`, and applies it only after a yes from a person with the permission of `ready`

### Requirement: A script of the plugin can create and edit a comment in a remote session
In a remote session, the comment verbs of the tracker that create one comment of an issue and edit one comment SHALL work over the REST API with the token of the session, and a refusal SHALL be reported with its reason, as for the other calls.

#### Scenario: Creating and editing a comment
- **WHEN** a script of the plugin creates a comment on an issue and then edits it in a remote session
- **THEN** the comment is created and changed through the REST API and nothing else is touched

#### Scenario: The edit is refused
- **WHEN** GitHub refuses the edit
- **THEN** the failure is reported with its reason and is not hidden

### Requirement: The preflight of go and fix judges GitHub access over REST in a remote session
In a remote session the preflight of `go` and `fix` SHALL decide whether GitHub can be reached by reading the repository over the REST API, and SHALL NOT use `gh auth status`. Outside a remote session it SHALL keep the current check.

#### Scenario: The sign-in status fails but the token reads the repository
- **WHEN** the preflight of `go` or `fix` runs in a remote session whose token can read the repository and `gh auth status` fails
- **THEN** the GitHub access check passes

#### Scenario: A terminal
- **WHEN** the preflight runs outside a remote session
- **THEN** it runs `gh auth status` as before

### Requirement: Every GitHub step of go and fix works without GraphQL in a remote session
In a remote session the claim, the comments, the changes of state, the read of the last edit of an issue and the check of merged pull requests before a worktree is removed SHALL be answered over REST. A failure SHALL be reported with its reason and never taken as "nothing found".

#### Scenario: Cleaning the worktree of a merged issue
- **WHEN** the worktree of an issue is checked for removal in a remote session
- **THEN** the merged pull requests of its branch are read over REST and no GraphQL request is made

### Requirement: A repeated build in a remote session needs a new approval or an unchanged text
In a remote session, `--resume` SHALL compare the text of the issue with the hash the branch carries and continue only when they are equal. `--retry` SHALL be refused with a message that says to apply `ready` again and run `go` without `--retry`.

#### Scenario: Resume with the same text
- **WHEN** a build is continued with `--resume` and the text of the issue equals the hash on the branch
- **THEN** the build goes on

#### Scenario: Resume with a changed text
- **WHEN** a build is continued with `--resume` and the text differs from the hash on the branch
- **THEN** it stops with the line of the recovery, which for a changed text says to apply `ready` again

#### Scenario: Retry
- **WHEN** a build is repeated with `--retry`
- **THEN** it is refused and the message says to apply `ready` again and run `go` without `--retry`

### Requirement: A branch is deleted from GitHub, not from the session
In a remote session, a message that tells the person to delete a branch SHALL give the branches page of the repository on GitHub, and SHALL NOT give a `git push --delete` command. Outside a remote session the message is unchanged.

#### Scenario: Branch left by a failed build
- **WHEN** a refusal tells the person to delete the branch of an issue in a remote session
- **THEN** it names the branches page of the repository

### Requirement: Go builds in a remote session when the person types --here
In a remote session, `/relevo:go <issue> --here` SHALL plan, claim and build the issue in the container of the session, with the same preflight, claim, budget guard of the subagents, safe commit, gate, five QA lenses and scans of protected paths and credentials as any build, and SHALL end in `built` like any other. It SHALL work only for an issue that is `ready`, or a `build-failed` one whose recovery is to resume, and whose approval holds; otherwise it builds nothing and says the reason, as in any session. The option SHALL be explicit: no command SHALL offer it, detect it or add it on its own. The claim SHALL give the issue `building` and `local`, so that the cloud does not take it.

#### Scenario: Building in the session
- **WHEN** a person runs `/relevo:go 42 --here` in a remote session on a `ready` issue
- **THEN** the issue is planned, claimed and built in the session and ends in `built`

#### Scenario: The claim
- **WHEN** a build with `--here` claims the issue
- **THEN** the issue gets `building` and `local`, and the cloud does not take it

#### Scenario: The issue is not ready
- **WHEN** `/relevo:go 42 --here` runs on an issue that is neither `ready` nor a failed build whose recovery is to resume
- **THEN** nothing is built and the reason is said, as in any session

#### Scenario: Nothing offers the option
- **WHEN** `/relevo:go 42` runs in a remote session without `--here`
- **THEN** no part of the answer builds, and the only thing the person is asked is whether to apply the `go` label

#### Scenario: A run of the workflow
- **WHEN** a run that the workflow started with its decision builds an issue
- **THEN** nothing changes: it is not a remote session and `--here` plays no part

#### Scenario: A failed build that is to resume
- **WHEN** `/relevo:go 42 --here` runs on a `build-failed` issue whose recovery is to resume
- **THEN** the build continues from the branch in the session

### Requirement: A build with --here prints one notice and asks nothing
When a build with `--here` starts, the skill SHALL print one notice, once, with no question and no wait: the turn and cost limits are not enforced for the main agent, there are no closed tool lists, it uses the model and the context of the conversation, the guard of the subagents still applies, and the build depends on the session staying alive.

#### Scenario: The notice
- **WHEN** a build with `--here` starts
- **THEN** one notice with those five facts is printed, no answer is waited for, and the build goes on

#### Scenario: Not in the cloud or in a person's machine
- **WHEN** a build runs in the cloud, in `go-local.mjs` or in a terminal session
- **THEN** this notice is not printed

### Requirement: --here outside a remote session is ignored with a note
Outside a remote session, `--here` SHALL be accepted, SHALL change nothing in how the build runs, and SHALL be answered with one line that says the option was not needed.

#### Scenario: A terminal
- **WHEN** a person runs `/relevo:go 42 --here` outside a remote session
- **THEN** it builds in the session as it does without the option, and one line says the option was not needed

### Requirement: --here combines with --resume and --retry as a web session defines them
`--here` SHALL be accepted together with `--resume` and `--retry`, and each SHALL behave in the remote session as "A repeated build in a remote session needs a new approval or an unchanged text" defines.

#### Scenario: Resume
- **WHEN** `/relevo:go 42 --here --resume` runs and the text of the issue equals the hash on the branch
- **THEN** the build goes on in the session

#### Scenario: Retry
- **WHEN** `/relevo:go 42 --here --retry` runs in a remote session
- **THEN** it is refused and the message says to apply `ready` again and run `go` without `--retry`

### Requirement: A project whose tools are missing is not claimed
In a remote session, when a tool of the project is missing or its dependencies cannot be installed, a build with `--here` SHALL claim and build nothing, and the message SHALL name the `go` label and a session on the person's own machine. The script that makes the worktree SHALL decide it before any claim, and no new check of the tools SHALL be added before it.

#### Scenario: Missing tool
- **WHEN** `/relevo:go 42 --here` runs in a remote session and the dependencies of the platform cannot be installed
- **THEN** the issue is not claimed, nothing is built, and the message names the `go` label and their own machine

### Requirement: An issue left in building by a lost container can be recovered
When the container of the session is lost during a build with `--here`, the groups of tasks already pushed SHALL stay on the branch, and the documentation SHALL say how to recover the issue that stayed in `building`, without a new mechanism.

#### Scenario: The container is lost
- **WHEN** the container of the session is lost after some groups of tasks were pushed
- **THEN** those groups are on the branch, and the documentation tells how to continue or restart the issue

### Requirement: A new issue gets its milestone in a second request in a remote session
In a remote session an issue with a milestone SHALL be created without it, and a second request SHALL set it. A failure of the second request SHALL NOT count as a failed creation: the issue is neither deleted nor created again, its link is given, and the person is told that the milestone is missing, why, and how to set it. Outside a remote session the creation does not change.

#### Scenario: Creating with a milestone
- **WHEN** `/relevo:issue` creates an issue with a milestone in a web session
- **THEN** the issue is created without the milestone, a second call sets it, and the person gets the link of the issue

#### Scenario: Setting the milestone fails
- **WHEN** the call that sets the milestone fails
- **THEN** the issue stays, its link is given, and the person is told that the milestone is missing, why, and how to set it

#### Scenario: The milestone does not exist
- **WHEN** the named milestone does not exist
- **THEN** no issue is created and the message is unchanged

#### Scenario: No milestone
- **WHEN** the issue has no milestone
- **THEN** one call creates it

#### Scenario: A terminal
- **WHEN** the session is not remote
- **THEN** the GitHub CLI creates the issue with the arguments it was given
