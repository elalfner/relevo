## MODIFIED Requirements

### Requirement: Go does not build in a remote session
In a remote session, `/relevo:go <issue>` without `--here` SHALL build nothing and claim nothing. It SHALL say why, in terms of the limits and the context and not of the toolchain (there are no hard limits of turns or cost, the build would use the model and the context of the conversation, and tools of the project may be missing), name the ways out (`--here`, the `go` label, a session on the person's own machine), and ask one yes/no question: whether to apply the `go` label so that the cloud builds the issue. It SHALL apply the label only on a clear yes, to a `ready` issue, when the person has the permission of `ready`. `--local` SHALL NOT build there, with or without `--here`: the message SHALL say that `--local` does not work on the web and name the same ways out. A run that the workflow starts with its decision is not a remote session.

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

## ADDED Requirements

### Requirement: Go builds in a remote session when the person types --here
In a remote session, `/relevo:go <issue> --here` SHALL plan, claim and build the issue in the container of the session, with the same preflight, claim, budget guard of the subagents, safe commit, gate, five QA lenses and scans of protected paths and credentials as any build, and SHALL end in `built` like any other. It SHALL work only for an issue that is `ready` and whose approval holds; otherwise it builds nothing and says the reason, as in any session. The option SHALL be explicit: no command SHALL offer it, detect it or add it on its own. The claim SHALL give the issue `building` and `local`, so that the cloud does not take it.

#### Scenario: Building in the session
- **WHEN** a person runs `/relevo:go 42 --here` in a remote session on a `ready` issue
- **THEN** the issue is planned, claimed and built in the session and ends in `built`

#### Scenario: The claim
- **WHEN** a build with `--here` claims the issue
- **THEN** the issue gets `building` and `local`, and the cloud does not take it

#### Scenario: The issue is not ready
- **WHEN** `/relevo:go 42 --here` runs on an issue that is not `ready`
- **THEN** nothing is built and the reason is said, as in any session

#### Scenario: Nothing offers the option
- **WHEN** `/relevo:go 42` runs in a remote session without `--here`
- **THEN** no part of the answer builds, and the only thing the person is asked is whether to apply the `go` label

#### Scenario: A run of the workflow
- **WHEN** a run that the workflow started with its decision builds an issue
- **THEN** nothing changes: it is not a remote session and `--here` plays no part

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
