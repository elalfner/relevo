# Relevo

The workflow that takes a GitHub issue from an idea to a merged pull request, where an agent builds and people verify. This glossary fixes the words for the states an issue passes through and for the decisions people make about it.

## Language

**Draft**:
An open issue with no lifecycle label: an idea filed so that it is not forgotten, free to change, which nothing builds.
_Avoid_: vague issue, reminder, backlog item

**Approval**:
The decision of a person with the required permission that the text of an issue is complete and is what should be built, expressed by the `ready` label.
_Avoid_: ready to build, trigger, sign-off

**Build request**:
The decision that an approved issue should be built in the cloud now, expressed by the `go` label and consumed when the cloud decides about the issue.
_Avoid_: trigger, start label, launch

**Cloud build**:
A build that the workflow runs on a runner, with the credential and the limits of the repository, in answer to a build request.
_Avoid_: remote build, Actions run, automatic build

**Local build**:
A build that a person starts with the `go` command on their own machine, with their own credential, for an approved issue and with no build request.
_Avoid_: manual build, machine build, terminal run

**Build job**:
The job of the cloud that installs the tools of the project and runs the agents to build one issue.
_Avoid_: agent job, heavy job, go job

**Light job**:
Any other job of the Relevo workflows: it decides, moves labels, reports or waits, and builds nothing.
_Avoid_: small job, quick job, helper job

**Build runner**:
A runner that takes build jobs; how many of them a machine has is how many cloud builds it runs at once.
_Avoid_: agent runner, build machine, heavy runner

**Failed build**:
A build that ended without a hand-off, whatever the reason: QA rejected the work, a limit stopped it, or it could not start or finish.
_Avoid_: QA failure, rejected build, broken build

**Group**:
The tasks of one section of a change, kept by a checkpoint when they are finished.
_Avoid_: batch, chunk, stage

**Checkpoint**:
A commit that keeps the work of a build in progress, made when a group is finished and at intervals while one is being built, so that a cut loses only what came after it.
_Avoid_: save point, partial commit, snapshot

**Resume**:
To continue, from its branch, a build that stopped before QA judged it, building only the tasks that are still open, only while the text of the issue is the one its branch was built from. The exception is uncommitted work kept in a worktree: it is continued with a changed text once that text is approved.
_Avoid_: retry, fix, restart

**Retry**:
To build an issue again from the beginning, only when the person asks to start over.
_Avoid_: resume, continue, fix

**Fix**:
To correct finished work that someone judged defective: QA rejected it, the review found a failure, or a reviewer requested changes.
_Avoid_: resume, retry, rebuild

**Hand-off**:
The point where Relevo stops and a specific person must act. It names who acts and what to do, and the command when there is one.
_Avoid_: pause, handover

**Wait**:
The point where nobody has to act yet, and it says why.
_Avoid_: idle, stopped

**Next step**:
What the single table says for a state: who acts and what to do.
_Avoid_: follow-up, what follows

**Closed**:
An issue that was delivered, with every Relevo label removed.
_Avoid_: done, finished

**System noise**:
An error in the app's log that Apple wrote: the audit counts it, but it is not a finding.
_Avoid_: warning, ignored error

**First-pass build**:
An issue that reaches `ship` after one build, with no QA retry, no failed build and no fix. A fix for a change the person decided on seeing the result, or for integrating the base branch, does not count against it.
_Avoid_: clean build, green build

**Restricted file**:
A file that no agent and no script of Relevo reads or publishes.
_Avoid_: secret, protected file ("protected path" means something else: what a diff may write)

**Exempted name**:
A name of the base list that a project takes out of the restriction with `restricted_paths_allow`. Only `google-services.json` and `GoogleService-Info.plist` can be one.
_Avoid_: exception, whitelist

**Stranded work**:
Work that the developer finished in the kept worktree of an issue and that no commit holds, because a commit was refused.
_Avoid_: lost work, dirty worktree, rescue

**Build report**:
The one comment of an issue that says how a local build is going and, when it ends, what it consumed. It is edited in place.
_Avoid_: progress comment, status comment, usage comment

**Occupied checkout**:
A working folder that holds work or an open review that another issue must not disturb.
_Avoid_: busy folder, dirty tree

**Open review**:
A review that has started and has no pull request, recorded result or explicit close yet.
_Avoid_: active session, pending review

**Reservation**:
The claim an open review has on something that cannot be shared, such as a device, a port or a local instance.
_Avoid_: lock, lease

**Capture**:
An image of the app under review, saved as evidence.
_Avoid_: screenshot

**Screen reading**:
The agent looking at the screen to act or to judge. It never proves a checklist line.
_Avoid_: capture, screenshot

**Lens**:
One of the read-only agents that judge a built change from a single angle (specification, security, code, interface or correctness) before the hand-off; together they decide whether QA passes.
_Avoid_: reviewer (in Relevo, a person), checker, QA agent

**Local instance**:
The services that a project's tests need running on the person's machine, shared by every checkout of the repository; the person starts and stops it.
_Avoid_: stack, environment, server, database

**Session build**:
A build that runs in the container of a session of Claude Code on the web, at the express request of the person, with the model and the context of the conversation and without hard limits.
_Avoid_: remote build, web build, here build

**Queue re-evaluation**:
The decision, made after an event that can free a place for a waiting issue or at a scheduled time, of which waiting issues may start now.
_Avoid_: requeue, queue run

**Quick setup**:
The normal `/relevo:init`: it detects the stack, asks for one confirmation and one yes, and takes defaults for everything else.
_Avoid_: simple mode, fast mode

**Full setup**:
`/relevo:init --full`: the init that asks every question of the quick setup and more.
_Avoid_: advanced mode

**Assumed values**:
The block at the end of the quick setup that lists each default `init` chose for the person and how to change it.
_Avoid_: defaults list

**Cold launch**:
A launch of an agent that starts with nothing from earlier launches, so it reads the change, the rules and the code again.
_Avoid_: fresh start, new session

**Recovery**:
The one command that says how an issue continues after a failed build, decided from what the issue and its branch hold now.
_Avoid_: workaround, guessed next step

**Pipeline build**:
The build of `go`: agents that each build one or more groups in a row, the validation gate, the five QA lenses and the retries.
_Avoid_: full build, normal build

**Direct build**:
The build in a single step, with the validation gate and each QA lens run once and no automatic retry.
_Avoid_: quick build, fast path, light build

**Route**:
Which of the two builds an issue gets, written as a line of the issue.
_Avoid_: mode, track

**Hand-off time**:
The time between a hand-off and the action of the person it names. It is counted apart from the time a run works.
_Avoid_: waiting time, dead time, latency

**Workflow approval**:
The permission that a person with write access gives on GitHub so that the held workflow runs of a pull request start.
_Avoid_: approval (on its own)
