## MODIFIED Requirements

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
