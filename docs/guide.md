# Guide

English · [Español](guide.es.md)

This page answers "what do I do now?". The other pages say what each command and setting is; this one follows an issue from the idea to the merge and says what to do when something does not go as planned.

## Approving an issue and building it

Two steps, with two labels and one command:

- **`ready` approves the issue.** It says that the text is complete and is what should be built. It starts nothing. Anyone with write access may apply it (a maintainer when `trust` is `public`).
- **The `go` label asks the cloud to build an approved issue.** Apply `relevo:go` next to `ready`, and the cloud decides about the issue and removes the label. It is a request, like `ship`: it never stands in for the approval, and on an issue that is not `ready` it is removed with a comment that says why.
- **`/relevo:go <n>` builds an approved issue on your machine**, with no label. The cloud does not start. While it builds, the issue carries `relevo:local` next to `building`: that mark tells everyone it is a local build, keeps it from taking a slot of the cloud, and leaves with `building`. Nobody applies it by hand.

An issue with no lifecycle label is a **draft**: file it as a reminder with a title and a line, and nothing looks at it. When you come back to it, `/relevo:think` explores it and `/relevo:issue <n>` fills it in; `issue` then asks whether to apply nothing, `ready`, or `ready` and `go`. The text that is approved is the text that is built: if the title or the body changes after `ready`, by anyone, the issue is not built, it goes back to a draft, and a comment names who approved it and asks for a new approval. `issue` offers to withdraw the approval before it edits, and to give it again after.

Which path is yours:

- **One person who writes and builds.** Answer "`ready` and `go`" in `issue`, or approve with `ready` and run `/relevo:go <n>` yourself. One step is enough.
- **A team that builds in the cloud.** The writer approves with `ready`; whoever decides that it is time applies `go`. The cloud then works through the queue on its own: an issue that has to wait is `queued` or `blocked` and starts when it can, with no second request.
- **A team with machines only** (no `go` workflow installed). The `go` label has no effect there: approved issues are built with `/relevo:go <n>`, and `/relevo:status` lists the ones assigned to you.

**Upgrading from an earlier version**, where `ready` started the cloud: `ready` no longer starts a build. In each repository, in this order: update the plugin; run `/relevo:init` (it rewrites the workflows so that `ready` stops starting builds, and creates the `go` and `local` labels); merge the workflow files to the default branch; apply `go` to the issues that were `ready` and waiting for the cloud; run `/relevo:doctor`. Until the workflows are merged, an installed workflow still starts on `ready`: do not approve issues in that window, or pause the cloud with `RELEVO_CLOUD_GO`.

## The life of an issue

An issue is always in one state, shown by a label (a `draft` and a `closed` issue have none), and each state has one next step. The same table is what the hand-off messages say.

| State | Next command | Who |
|---|---|---|
| `draft` | `/relevo:issue <n>`; if the idea needs exploring, `/relevo:think #<n>` first | the spec writer |
| `ready` | approved, and nothing starts by itself: `/relevo:go <n>` on your machine, or apply `relevo:go` for the cloud | the assignee |
| `queued` | none: it starts when the assignee has capacity, an agent is free, or the issue that shares a file with it is merged | nobody |
| `building` | none: the agent is building it; if its runner stopped answering, the comment of the run says how to start it again | nobody |
| `blocked` | none: it starts when the issues it depends on are merged | nobody |
| `built` | `/relevo:review <n>` | the assignee |
| `in-review` | `/relevo:review <n>` to continue; if something fails, `/relevo:fix <n>`; in a project with `tracker: files`, `/relevo:ship <n>` once the review passed | the assignee |
| `pr-open` | `/relevo:ship <n>`, after someone other than the author approves on GitHub; or apply `relevo:ship` to the issue | the approver |
| `needs-spec` | `/relevo:issue <n>`; if the question needs exploring, `/relevo:think #<n>` first | the spec writer |
| `build-failed` | `/relevo:go <n>`, which chooses: it continues a build that stopped before QA judged it, or builds from the beginning when there is no branch, or one with no commit of its own; `/relevo:fix <n>` when the finished work was judged defective; `/relevo:go <n> --retry` when the branch has nothing to continue (it asks once and deletes the branch); if QA found something that only a person can supply or decide, `/relevo:issue <n>` first. `/relevo:status` shows which one | the assignee |
| `changes-requested` | `/relevo:fix <n>` | the author |
| `needs-reviewer` | none: assign a reviewer, or ask someone to take it | the spec writer |
| `ship` | none: the ship workflow is merging it; if it stops, its comment says why and the label is removed | nobody |
| `urgent` | none: it travels next to the state above and asks for an early start (see below) | nobody |
| `go` | none: a request next to `ready`; the cloud decides about the issue and removes the label | nobody |
| `local` | none: it marks a build on a machine next to `building`, and leaves with it | nobody |
| `closed` | none: it was delivered; promoting the base branch to the release branch is a separate pull request | nobody |

Before there is an issue, `/relevo:think` explores the idea and `/relevo:issue` writes it. `/relevo:status` shows who is waiting on what.

**One conversation per command.** Every turn of a conversation sends again everything said before it, so the longer a conversation is, the more tokens each step costs. Run each Relevo command in a new conversation: the issue, its branch and its comments hold what the next command needs. The one step that depends on the conversation is `think` followed by `issue`: save the agreement when `think` offers it, then run `/relevo:issue <path>`.

## What do I do when…

### I fixed something by hand and want it checked

Run `/relevo:check` on the branch, with a line about what the change does. It runs the gate and the reviewers that need no specification, reports `QA PASSED` or `QA REJECTED`, and changes nothing. For a bug whose cause you do not understand yet, or one that touches authentication, data or money, use the whole flow (`/relevo:think`, `/relevo:issue`, `/relevo:go`) instead: `check` reviews a change, it does not help you decide what to change.

### A review found a failure

Do not edit the code yourself. Write what went wrong on the checklist line (`fail <number> <what happened>`), then run `/relevo:fix <n> <what went wrong>`. It corrects the specification first, then the code, and the issue returns to where it was. Start `/relevo:review <n>` again: lines you confirmed stay confirmed, the failed one is tested again.

### A reviewer asked for changes

When a reviewer requested changes on the pull request, the issue becomes `changes-requested` and the author is told. Run `/relevo:fix <n> <what the reviewer asked>`. When it finishes, the issue returns to `pr-open` and the reviewer is asked to look again.

### Failed build

The issue becomes `build-failed` and the assignee is told, with the first finding. When the cloud build was rejected after the retries, the work is not lost: the branch holds it as a commit `wip: rejected by QA`, and the comment says it is code that QA did not approve. A build that QA never judged keeps its work as `wip: stopped by limit` when it left tasks unfinished, so `go` resumes it. The same happens when a run stops at a limit (the turns of the subagents, the minutes of `limits.run_max_minutes`) or is cut by the runner or the job timeout: the work is on the branch as `wip: stopped by limit`, and the comment says it was kept, how many tasks are done, and that nothing was rejected: run `/relevo:go <n>` (or apply `relevo:go`) and the run continues from the branch and builds only the tasks that are left. A build also leaves a checkpoint after each section of tasks (`wip: checkpoint k/n`), so a cut loses at most one section. With no flag, `/relevo:go <n>` chooses between continuing and building from the beginning; `--retry` starts over (with a branch it asks once and deletes it), and `/relevo:fix` is for work that QA rejected. For that, run `/relevo:fix <n>`: it takes the finding from that comment as the defect, so you do not have to describe it, and runs the checks QA could not run. To rethink the issue instead, use `/relevo:think` and then `/relevo:issue <n>`. If the comment instead says the build was not built because the runner has no tool (for example `flutter`), the build job stopped before the agent and no model turn was spent: enable the toolchain step in `relevo-go.yml`, then apply `relevo:go` so that the cloud builds it again. If the safe commit refused the work (a protected path, a restricted file, a file outside the platform, a marker or a possible credential), nothing is pushed and the comment says so; there is no branch to fix then, so resolve the cause the comment names, then apply `relevo:go` (the cloud builds it again) or run `/relevo:go <n>` on your machine. If the branch has code that you wrote, Relevo cannot decide what follows: `/relevo:go <n>` says why and names no command. If it has only the specification, finished or cut before its `tasks.md` (the build failed before any code), run `/relevo:go <n> --retry`: it asks once, deletes the branch and builds from the beginning. A `build-failed` issue with no branch is rebuilt by `go` without being approved again, as long as its text did not change since the approval. When it changed, a run on your machine where you can answer asks you to approve the current text first; otherwise nothing is built and nothing changes (the cloud withdraws the approval, as for any edited issue).

A build also stops, before any agent starts, with the reason `unsupported schema: <name>` when the OpenSpec schema of the change is not `spec-driven`; the comment says what to set in `openspec/config.yaml`, and `/relevo:doctor` reports it earlier (see [the schema and how the tasks are counted](execution.md#the-schema-and-how-the-tasks-are-counted)).

### Who rejected it: the gate or one of the reviewers

QA is no longer one agent. First a script (the **gate**) runs the analysis, the tests and the scans once, with no model; then five reviewers (the **lenses**) each look at what they own; the fifth, `bugs`, looks for correctness defects and by default only leaves notes ([configuration](configuration.md#the-model-and-the-effort-of-each-agent)). The comment names the one that stopped the build:

| It says | What it means | What to do |
|---|---|---|
| the gate is red | analysis, a test, the scan for temporary markers and credentials or the check for restricted files failed; no reviewer ran | `/relevo:fix <n>`; the comment has the end of the failing output |
| automated validation could not run | a tool the profile needs is missing on the runner | install it (the developer agent cannot); nothing was reviewed |
| `spec` | the code does not do what a scenario, a task, a decision or a constraint of the issue says, or it touches a file outside the platform, a configuration file or a dependency the issue does not allow | read the finding; `/relevo:fix <n>` or change the issue |
| `security` | a security problem in the diff, with the line that shows it | `/relevo:fix <n>` |
| `code` | a weak test, a leftover or what the stack profile lists as a defect | `/relevo:fix <n>` |
| `interface` | the change breaks an interface rule or does not match a design reference | `/relevo:fix <n>`. On the **last** attempt this reviewer only advises: its findings do not block |
| lens report invalid | a reviewer did not answer in the expected form twice | run it again; nothing was wrong with the code |

When the gate is red the developer agent fixes it before any reviewer runs, and that uses one of the attempts, so the total is still `qa.retries + 1`.

**The advisory notes.** When the build passes, QA can still leave notes for you: the findings of the `interface` reviewer on the last attempt, and the scenarios that only a person on a device can confirm. The `built` comment says how many there are and names the reviewer of the first three, and `/relevo:review` adds each one to the checklist, pending, with the reviewer that doubted. Look at those first.

### The quota ran out

A cloud run that stops at a usage limit or an empty credit says so in the last comment, and the issue goes back to `queued` by itself: the comment says when it will retry (after the reset time that the log of the run gives, in UTC, or, when the log does not give one, after a back-off of 30 minutes, then 2 hours, then 5 hours, and it says that the time is a guess; the waits are minimum waits, because the queue looks every 2 hours and after every build, so the retry starts at the first look after its time). The retry continues from the work that was kept on the branch, starts alone (the other waiting issues follow when it ends) and is made at most 3 times; after that the issue is `build-failed` and the comment asks you to look. A run cut while it wrote the specification left nothing to continue, so it does not retry by itself: the issue is `build-failed` and the comment gives `/relevo:go <n> --retry`. The issue stays recoverable: the cloud retries it by itself until then, and afterwards you can request the build again later with the `go` label, or build it on your machine with `/relevo:go <n>`. With a subscription the quota is shared with the interactive use of the same account, so a busy day can use it up.

### I do not know the correct behaviour

Do not guess in a fix. Run `/relevo:think` to explore it (or `/relevo:think #<n>` for an issue that came back with a question), then `/relevo:issue <n>` to write the answer into the issue. An issue with a question left open does not pass the check and is not built.

### An issue cannot wait

Apply `relevo:urgent` to the issue, next to its state, when it must not wait in the queue behind others or behind the assignee's unreviewed work. An urgent issue is looked at before the rest and it is not held back because the assignee already has `limits.built_unreviewed_per_person` built issues waiting. It still needs everything else: a complete specification, merged dependencies (an urgent issue that depends on an open issue is `blocked` and the notice says so) and a free agent slot (`limits.concurrent_agents`). When it starts over the limit, the hand-off message tells the assignee how many built issues are now waiting.

The label counts only when the person who applied it could mark the issue `ready`: write access, or maintainer access when `trust` is `public`. Otherwise the label is removed and a comment says why. Applying it to a `queued` issue starts the queue evaluation at once. It is a request for the cloud alone: on a `ready` issue it waits and takes effect when `go` is applied, and a local build ignores it.

### The issue went back to needs-spec

Read the last comment: it says what is missing. If information is missing, run `/relevo:issue <n>` and complete it. If a question is open, decide it, with `/relevo:think #<n>` first if you need to explore. Then approve it with `ready` again: that starts nothing, because the request was used up when the cloud sent the issue back, so request the build again with the `go` label or run `/relevo:go <n>`.

The comment names why, and the build stopped before the agent started, so no model turn was spent:

- **`missing`** a reference of the issue could not be read (a design file, a linked repository): fix the reference, or the access of `RELEVO_LINKS_TOKEN`.
- **`inputs`** the issue declares something in its `External inputs` section that is not there: a file that is not on the base branch, or a variable that is not set. Add it, or write what the issue should do without it. A secret or a manual input that the job cannot check is not a reason to stop: it is listed in the hand-off as `Inputs to confirm before you test`.
- **`policy`** a task of the specification changes a protected path or a restricted file, or adds a dependency that the issue does not allow. Add the manifest to `Allow-paths:` if the dependency is intended, or change the task. A protected file is never edited by an unattended run.

### Two issues name the same file

Screens built in parallel from the same pattern tend to edit the same registry files: a navigation list, a router, a translation file, generated types. The queue reads the files each issue names (the local paths of its Code pointers and Design reference, its `file:` inputs and its `Allow-paths:`). An issue that names a file that another issue also names waits, `relevo:queued`, until that other issue is merged: the other issue is either already being built, reviewed or in a pull request, or ahead of it in the queue. One comment says which file and which issue, and mentions nobody.

A local build (`/relevo:go <n>`) does not wait for it: it goes on, and its hand-off lists the shared files.

The wait is bounded by `limits.shared_file_wait_hours` (24 by default). After that the issue starts anyway and its hand-off message lists the files it shares, so you know to expect a conflict when merging. An issue that names no file is never held, and the queue never reads the tasks: only what the issue says. To let issues share a file, list it under `queue.append_only` when they only add lines to it, or under `integration.generated` when it is generated. See [Configuration](configuration.md).

### A branch that conflicts with the base

`/relevo:review <n>` first merges the base branch into the branch. When files conflict, the conflicts inside the paths the change may touch are handed to the developer agent in its integrate mode; QA then checks the result, and only after that is the merge committed. When the merge brings no conflict (or only lock or generated files rebuilt with the project's tool), or the pull brings only commits of the branch, `review` runs only the validation gate and no QA lens, and says so in one line; the lenses run again only when the developer agent wrote a file or the branch holds a commit that never passed QA. A conflict in any other file, or one that QA does not accept, ends with the merge aborted and nothing changed, and the review tells you which files to resolve yourself. `/relevo:status` shows, for a branch that has fallen behind the base, whether the merge would conflict and in which files.

A commit made by hand on the branch would otherwise reach you without any lens having read it. `go`, `fix` and a `review` that ran the lenses record the last commit that passed QA in a hidden marker of a comment of the issue (in the local data of the issue with `tracker: files`), and only a bot or a person with write access can write it. `review` runs the gate and the lenses before you test when the branch holds any commit after it, whatever its content, a merge of the base you resolved by hand included; clean merges of the base and merges that only rebuild generated files do not count, and a branch with nothing to count spends no lens. When the lenses pass the new commit is recorded, so the next review does not read the same commits again; when they reject, `review` stops, the issue stays `built` and you run `/relevo:fix <n>`. With no record, for example an issue built before this change, the gate and the lenses run once.

When the build ends, `go` also merges the base branch into the branch before it hands off, if the base moved, and runs the validation gate again. A conflict in a generated file (`integration.generated`) is resolved by running `integration.regenerate`; a conflict in any other file ends in `relevo:build-failed` with the files named and the branch pushed without the merge, and `/relevo:fix <n>` is the way forward.

## How to read the check of a preview

When `think` shows an HTML preview it tells you the result of the automatic check for each item:

- **pass**: the item was measured and is within the threshold.
- **fail**: it is outside the threshold, and `think` names the element. It fixes the file and checks again, at most twice; if it still fails you see the preview with the failing item named.
- **not checked**: the check could not decide (text over an image, a gradient or a partly transparent colour). It is not a pass: look at it yourself.
- **approximate**: a value came from an approximation, such as a colour derived by opacity, so the ratio is not exact.

If the machine has no browser automation, nothing was checked and `think` says so; it never shows a preview as checked when it was not. A mobile preview is an approximate sketch in a phone frame: it checks that text fits, targets are big enough and contrast holds, and says nothing about how the app really renders. The on-device review is where appearance is decided.

## Fix or a new issue

- Use `/relevo:fix <n>` when the built work does not do what its issue says, or the reviewer asked for a change to the same feature: the defect is in what was built.
- Write a new issue when the work is correct but you want something else, or something more: that is a different feature, with its own scenarios.
- If the correct behaviour was never written down, it is a gap in the issue, not a defect: `fix` writes it as a scenario first, so describe it as the behaviour you expect.

## Cloud, local or both

- **Both** (the default) builds in the cloud when `go` is applied to an approved issue, and you can still build any approved issue by hand: a local build takes no slot of the cloud and never joins its queue.
- To build by hand, run `/relevo:go <n>` in your session to watch and step in, or add `--local` to leave it running under the limits of the cloud: [the difference](commands.md#in-the-session-or-on-its-own).
- **Cloud only** is for building without anyone waiting; **machines only** has no model secret in the repository and each person uses their own session.
- To switch without a pull request, set the repository variable `RELEVO_CLOUD_GO` to `off` and the cloud stops. A `go` label applied meanwhile stays on the issue as a pending request; delete the variable to resume, and the queue serves those requests with nothing applied again. The details are in [Where `go` runs](execution.md).

## Credentials and limits

- With an API key, `limits.run_max_cost` is a real ceiling on spending; with a subscription it is only notional and the controls are `limits.run_max_turns` and a low `limits.concurrent_agents`.
- Every cloud run leaves a comment with its turns, cost and tokens when the log has them.
- A run that reaches its turn or cost limit stops and the issue is `build-failed` with the reason. Both limits can be set to `none` in `relevo.yml` (or with the question of `/relevo:init`); the time limit still stops a run.

## Public repositories

- Set `trust: public`. Only an issue that a maintainer approved with `ready`, and whose build a maintainer requested with `go` or started with `/relevo:go`, is built, and `review.mode` cannot be `none`.
- An issue written by a stranger is not built until a maintainer has read it: copy it into an issue of your own, or edit it, and apply `ready` yourself. What you read is what is built: a later edit withdraws the approval at once, wherever it is made: the label leaves and a comment says who edited, who approved and that the issue must be approved again (where the Relevo workflows are installed; `/relevo:go` also checks it before it builds).
- Read [Security model](security.md) before you start: it says what is protected and what is not.
