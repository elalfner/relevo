# Commands

English · [Español](commands.es.md)

Distributed as a plugin named `relevo`, for Claude Code and for Antigravity:

| Command | What it does |
|---|---|
| `/relevo:init` | Sets up config (including the [platforms and their stacks](stacks.md)), labels, branch protection and workflows (idempotent, shows a plan first) |
| `/relevo:think` | Prepares the context before any issue exists: it runs the `openspec-explore` skill and then the `grilling` and `domain-modeling` skills, in the same conversation. The skills do the work; `think` only chains them and hands off to `issue`. When decisions are still open the interview starts on its own, after a one-line notice; a simple question is just answered, and you can always ask for the interview. It writes nothing to the repository (the only files it ever writes are HTML previews, outside it, after your yes): the glossary entries and decision records it settles travel in the issue's `Documentation` section, so nobody has to commit them by hand |
| `/relevo:issue` | Turns an idea into issues that pass the spec check: asks only what is missing, checks, shows, then creates (never starts a build). With an issue number it rewrites that issue instead (its text and, with your yes, its title), only while it is not queued, being built or built |
| `/relevo:go` | Builds a ready issue: spec check, build, QA with one retry (runs automatically in the cloud). It verifies the issue text is the one that was approved, refuses protected paths, and says what to do when the branch already exists |
| `/relevo:review` | Guided on-device review: the person drives, the agent captures and audits logs |
| `/relevo:fix` | Fixes review feedback, updating the spec first |
| `/relevo:ship` | Verifies approval, archives the spec, merges, closes the loop |
| `/relevo:check` | Reviews the branch you are on with the gate and the reviewers of `go`, for a change that did not go through `go` (a bug fixed by hand). It only reads and reports |
| `/relevo:status` | Who is waiting on what, plus a daily digest |
| `/relevo:doctor` | Checks that the environment and repo settings are correct, including the tools and skills each [stack profile](stacks.md) asks for |

In a terminal, `relevo install [--tools claude,antigravity] [--scope user|project|local]` installs the plugin for the tools named, or for the ones on the path (`claude`, `agy`): with both it asks in a terminal and installs for both without one. `local` is Claude Code only. See [Install](install.md).

## Each command, with its arguments

### `/relevo:init [--full] [--local]`

Without arguments it runs the quick setup: it detects the stack, asks you to confirm it, shows one short summary, takes one yes and finishes on its own (files, commit and push of what it created, branch rules, `doctor`, one round of fixes), with defaults for everything else listed in an "Assumed values" block. `--full` asks every question and shows the full plan. Looks at the repository, proposes the platforms, the settings and the workflows (the daily digest only when `digest.issue` is set in `relevo.yml`; a `relevo-digest.yml` that exists without it is reported as not needed and never deleted), shows a plan and applies it only after you agree. It asks one question about the limits of an unattended run, with limits or without limit (without limit turns the turn and cost limits off with `none`, and only the time limit and the quota of the account stop a run); it suggests without limit for a subscription token and with limits for an API key, and never changes the limits of a `relevo.yml` that exists. Safe to run again. A workflow that already exists and differs from the template is updated only when it can be merged with the published templates without a conflict: the plan shows the difference, keeps your own changes (your credential line, your runner) and writes it only when you agree. With a conflict, or when no published version is close to it, it is left as it is and the plan says why. For the go workflow the plan reminds you to check that its build job installs the toolchain of your stacks. It also offers, as an install you confirm command by command, to declare the plugin in the project (`claude plugin install relevo@relevo --scope project`), so that a teammate who clones the repository is offered it; the new `.claude/settings.json` is left for you to commit. It also offers, with a yes to it alone, a `SessionStart` hook in that file that installs OpenSpec at the start of a session of Claude Code on the web, where each new container lacks it; it runs nothing on a terminal. With a yes to it alone it also offers a second hook that installs the Relevo plugin at the start of a web session, at the local scope so that no tracked file changes, because a cloud session does not load a plugin that a repository only declares; a hook that installs at the project scope (0.13.0 and 0.14.x) is shown with the command that replaces it, and only that command changes. For a Vue platform reviewed in a browser it offers, the same way, to add Playwright to the platform's development dependencies (`npm install -D playwright`, with `package.json` and the lock file left for you to commit) and to download its Chromium, and a new `relevo.yml` gets `review.autopilot: precheck`, because a browser review is always driven by the agent.

```text
/relevo:init
/relevo:init --full
```

### `/relevo:think [idea or #issue]`

An idea, or the number of an issue that came back with an open question. It explores, then interviews you, and ends with the agreement that `/relevo:issue` turns into issues. It writes nothing to the repository.

```text
/relevo:think show who has a birthday today on the home screen
/relevo:think #42
```

**When the idea has something you will see** (a screen, a form, a list) and the project has an interface, `think` adds an interface step between the exploration and the interview. It reads your design system from the paths in `design.system` (or asks you to confirm the ones it finds), shows you the table of tokens it read, asks only the appearance questions the conversation has not answered, and shows two or three options as text wireframes with their states: loading with and without data, empty, error, narrow width, long content. Each choice is recorded as a decision with its reason and the discarded options.

For a stack with a web or mobile interface it can then offer HTML previews of the finalists. It asks first, naming a folder outside the repository, and writes nothing without a yes; the files are never committed. Before you see a preview, a script opens it in a headless browser, offline and without scripts, and checks overflow, text contrast and target size. A mobile preview is a labelled approximate sketch, not a render of the app.

```text
You:    /relevo:think a screen that lists the customer's orders
Claude: I read the tokens from lib/theme (12 colours, 2 unresolved: the primary colour comes from a seed). What is your primary colour?
You:    #1d4ed8
Claude: Two options for the reload while rows are on screen. A: keep the rows and show a thin progress bar … B: dim the rows and show a spinner … (table of states for each)
You:    A
Claude: Recorded D4: A, because the rows stay readable; discarded B. May I write two previews to /tmp/relevo-previews/ (not committed)?
You:    yes
Claude: Checked both. Preview A: pass. Preview B: fail (the button is 40 dp, needs 48), fixed and checked again: pass.
```

### `/relevo:issue [what to build, the path of a saved agreement, or the number of an issue to update]`

What to build, the path of a saved agreement, or the number of an issue to rewrite. It asks only what is missing, checks every draft, shows them, creates them after you approve and then asks, as a separate question, whether to apply nothing, `ready` (the approval, which starts nothing), or `ready` and `go` (`go` is offered only where the cloud can build). Given a `ready` issue to rewrite, it offers to withdraw the approval first and to give it again after the edit. It can also change the title: you ask for it, or it proposes one when the new text no longer fits, shows "current title → new title" next to the changes of the text and one yes covers both; an issue that already has a branch `feature/<n>-*` keeps its title (the branch is named after it), and the text still updates. The tracker enforces it: `tracker.mjs issue-edit` (title and text) and `issue-edit-body` (text) refuse to edit an issue that is `ready` unless they are given `--withdraw-approval` (which removes `ready` before they write), and refuses `queued`, `blocked`, `go`, `building` and later states outright; a body equal to the current one changes nothing.

```text
/relevo:issue a reset button on the counter screen
/relevo:issue 42
```

### `/relevo:go [issue-number] [--local|--here] [--route pipeline|direct] [--retry|--resume] [--decision <base64>]`

**An approved issue with no assignee** is assigned to the person who runs `go` (in the cloud, the one who applied `go`): `go` says so, keeps `ready` and goes on, without asking. When that person cannot be assigned, or is not known, nothing is built, only the `go` label is removed, `ready` stays (a `queued` or `blocked` issue keeps that label) and a comment asks to assign the issue and request the build again.

**In a session on the web.** `go` builds nothing there by default. For a `ready` issue it offers the `go` label, naming `--here`, the `go` label and a session on your own machine; `--local` does not work there. For a `build-failed` or `changes-requested` issue it shows the line of the recovery, and names those ways out and asks about the label only when the recovery is to resume; otherwise it offers and asks nothing, also with `--local`. `--here` builds in the container of the session (see [Execution](execution.md#in-a-session-of-claude-code-on-the-web)): you type it, it prints one notice, claims the issue with `building` and `local`, and ends in `built`; outside a web session it is ignored with one line. Its planner reads GitHub over REST: the approval is checked against the record of the approved text, a comment the workflow writes when `ready` is applied (only a record written by the workflow, never edited and made for the latest `ready` counts). When it matches the title and body, the build goes on with no question, even if a milestone, an assignee, a label or a comment changed after `ready`. When it does not match, `go` asks a person who may approve issues to approve the current text and changes nothing before the answer; when nobody can be asked, the approval is withdrawn (a `build-failed` issue keeps its labels). With no record (a project without the Relevo workflows, or the job failed), the approval holds only if nothing in the issue changed after `ready`. Otherwise `go` says it cannot tell whether the text changed, points to the edit history of the issue on github.com and asks to approve the current text and build, or stop, and a stop changes nothing; when nobody can be asked or the person may not approve, nothing is built, the labels stay and the message says to apply `ready` again and run `/relevo:go <n> --here`, or to apply `go` where the cloud can build. A title renamed after `ready` with no record is a known edit. `--resume` compares the text with the hash on the branch, `--retry` is refused (apply `ready` again and run `go` without it), and the messages that ask you to delete a branch point to the branches page of the repository on GitHub.

The number of a `ready` issue. In the cloud it runs when someone applies the `go` label to an approved issue (`ready` alone starts nothing); by hand, `/relevo:go` in a Claude Code session builds it on your machine with no label, claiming it with `building` and `local`, in a worktree of its own (so two can run at once), and `--local` builds in a separate process with the closed tool lists and the limits of the workflow (the worktree is the same; the rest differs, see below). `--decision` is passed by the workflow, not typed. In a session of Claude Code on the web it builds nothing without `--here`: it offers to apply the `go` label for a `ready` issue or a failed build whose recovery is to resume, and for any other failed build it only shows the line of the recovery. With `--here` it builds a `ready` issue, or a failed build whose recovery is to resume, in the session. If QA rejects the build after the retries the work is not lost: it is committed to the branch as `wip: rejected by QA`, the issue is `build-failed`, and the comment says it is code QA did not approve ([Failed build](guide.md#failed-build)). Unfinished work (tasks left, a limit) is committed as `wip: stopped by limit`, which `go` continues.

```text
/relevo:go 42 --local
```

`--retry` starts over: it builds an issue that is `build-failed` again from the beginning, without approving it again: `/relevo:go 42 --local --retry`. It applies the same gates as a normal start, with you in the place of whoever requested the build (write access, or maintainer when `trust` is `public`). If the issue has a branch, on the remote or on your machine, it asks you once, naming the branch: on yes it deletes it, remote and local, and builds; on no nothing changes. A branch that a worktree holds stops the retry and names that folder, except the kept worktree of a failed build: when its run has ended, `review` or `fix` did not make it and it holds no uncommitted work, the yes moves it to the base branch first. A run nobody watches and a session on the web delete nothing. If the title or body changed after `ready`, a person who may approve issues is asked to approve the current text before anything is deleted or built.

`/relevo:go 42` with no flag on a `build-failed` issue chooses what follows: it continues a build that stopped with its `tasks.md` written and before QA judged it, or builds from the beginning when there is no branch, or one with no commit of its own. A text that changed after `ready` is not built that way either: on your machine a person who may approve issues is asked to approve it first, and when nobody can answer nothing changes. In any other case it changes nothing and gives the command that fits. `--resume` forces the first: a build that stopped before it finished (a limit or a cut) continues from its branch, `/relevo:go 42 --local --resume`. The run keeps the branch, writes no specification and builds only the tasks that are still open. The `go` label does the same in the cloud. It applies the gates of a retry, and before it claims anything it checks the branch: when it cannot be continued it changes nothing and says what follows. A resumed run that stops at a limit without finishing a task says so and is not resumed again until a limit in `relevo.yml` (`limits.run_max_turns`, `limits.run_max_minutes`, `limits.run_max_cost`) is higher than it was. Resume continues, retry builds again from the beginning, and `/relevo:fix` corrects finished work that was judged defective.

The route says how an issue is built. An issue whose text has the line `Route: direct` gets a Direct build: all its tasks are built in one developer launch, the validation gate and each active lens run once, and no retry starts by itself; if QA rejects it, `/relevo:fix` corrects it. An issue without the line, or with `Route: pipeline`, gets a Pipeline build, the one described above. On your machine `--route pipeline` or `--route direct` chooses for that run only, without changing the issue or its approval: `/relevo:go 42 --route direct`. The cloud takes no flag and follows the line.

#### In the session or on its own

| | `/relevo:go 42` in a session | `/relevo:go 42 --local` |
|---|---|---|
| Who builds | your own Claude Code session | a new `claude -p` process (`agy -p` with Antigravity) |
| Tools | those of your session | the closed lists of the workflow |
| Limits | none of `relevo.yml` | the turn and cost limits of `relevo.yml` (none for a limit that is `none`) |
| What you see | the build, live; you can step in | the output when it ends |
| Context | uses the context of your session | does not touch it |
| Worktree | its own, under `.relevo-worktrees/` | the same place |

Use the session when you want to watch and step in; use `--local` to leave it running under the same limits as the cloud.

**One conversation per command.** Every turn of a conversation sends again everything said before it, so the longer a conversation is, the more tokens each step costs. Run each Relevo command in a new conversation: the issue, its branch and its comments hold what the next command needs. The one step that depends on the conversation is `think` followed by `issue`: save the agreement when `think` offers it, then run `/relevo:issue <path>`.

### `/relevo:review [issue-number] [--close]`

The number of a `built` issue. It starts the review on the device, in a browser or, for a backend such as Laravel or Supabase, with the project's tests, shows a short brief, the shot list (none for a backend) and the checklist, and waits for you. You write `ok 1 2`, `fail 3 <what happened>`, `capture <name>`, `waive <n> <reason>` or `done`.

```text
/relevo:review 42
```

`review` never changes the branch of a folder that is occupied: one with uncommitted changes to tracked files, new files in a platform folder or `openspec/`, or an open review of another issue, when it is not on the branch of this issue. Instead it works in the folder where the issue already is or, when there is none, in a worktree that it makes without asking ([where each command works](execution.md#building-on-your-machine)); the folder you started it in is left as it was. A change only to `relevo.yml`, or a note outside those folders, does not occupy it. A review is open from the moment it takes the issue until its pull request is opened, its result is recorded (`tracker: files`) or you close it; it never expires. `/relevo:review 42 --close` closes it, in whichever folder of the clone it is, puts the issue back to `built` and deletes nothing. The evidence of a review that is over is kept in `evidence/previous/` when another review starts there, and `review` never deletes it. When the review ends well in a worktree that Relevo made and nothing in it would be lost, the worktree is removed; `fix` and `ship` follow the same folder rule.

An open review also reserves what the machine cannot share: the device it tests on, the ports of the servers it started and, for a backend, its local instance. A second review that needs a device another open review holds stops before it installs, launches or clears anything, says which issue holds it and since when, and offers another device or taking this one; on a yes the other review is marked to be tested again (its lines go back to pending and its audit is discarded). A held port is never taken, and a held local instance stops a backend review until the person answers. `go` does not stop for an instance in use: its report says so. A reservation is free as soon as its review stops being open; for a review whose session ended, close it with `/relevo:review <n> --close`.

### `/relevo:fix [issue-number] [what is wrong]`

**In a session on the web.** `fix` works from start to end on a built issue, with no extra option: its preflight, the pull request, the comment and the change of state go over REST.

The issue and what is wrong, in your words. It writes the correct behaviour into the specification first, then the code, and returns the issue to where it was. When the branch holds the work that a rejected cloud build kept (`wip: rejected by QA`), you can leave out what is wrong: it takes the finding from the failure comment and runs the checks QA could not run.

```text
/relevo:fix 42 the total shows 3 when there are 4 clients
```

### `/relevo:ship [issue-number]`

The number of a `pr-open` issue whose pull request someone other than the author approved. It shows what will happen, asks for a written yes, archives the specification, merges and closes the issue.

```text
/relevo:ship 42
```

**Or apply the label `relevo:ship` to the issue.** When the ship workflow is installed, GitHub runs the same steps with no model and no local copy, so you can ship from the browser or a phone. The label is your written confirmation, and the rest is checked as in the command. Only the person who ships under `review.merger` may use it: the approver, or the author with `merger: author`. Someone eligible who did not approve uses the command, which asks them to confirm that. When anything stops it (no approval on the current code, failing checks, conflicts, an open task, no checks at all, or a base branch that requires checks without the App), the run comments why, mentions you and removes the label. If it only needed time (checks still running past the limit, a merge refused twice), the comment says that applying the label again retries; otherwise solve what it names first. A label applied while checks are still running waits for them instead of stopping. [Where `go` runs](execution.md#shipping-with-a-label) explains the checks and the App.

### `/relevo:check [what the change does | #issue] [--platform name]`

Reviews the branch that is checked out, for a change that did not go through `/relevo:go`: a bug fixed by hand, a quick patch, the work of someone who does not use Relevo. It runs the validation gate and then the `security`, `code` and `bugs` lenses (and `interface` when the diff has screens), and prints `QA PASSED` or `QA REJECTED` with the findings and the notes. The `spec` lens does not run, because there is no specification, and the report says so. The text you give (the description of the bug, or the number of an issue) is passed to the lenses as what the change is meant to do; when the change is a bug fix, the `code` lens flags a fix that adds no test that would have failed before it.

It only reads. It never edits a file, stages, commits, pushes, merges or touches an issue, and it never fixes what it finds: you decide. It stops, asking you to commit them or to run `git add -N <file>`, when there are files that git does not track yet, because the diff the reviewers read does not show them. A pass is a safeguard, not a guarantee: read the diff yourself.

```text
/relevo:check the discount was never applied to the last item
/relevo:check #42 --platform api
```

### `/relevo:status`

No arguments. Who is waiting on what, the `ready` issues assigned to you with the ways to build them, the `go` labels that nothing answers, any approved issue of yours whose title or body changed after `ready` (it is listed under "Waiting on you" with "approve it again with ready", never as approved; when the last edit cannot be read, it is listed under "Could not read" instead), and any build that has stopped reporting (a local one names who started it). When a read from GitHub fails (for example a 403 on the repository variable that pauses the cloud), the report says which one under "Could not read" and that it may be incomplete, and an empty answer reads "Nothing is waiting on you. (from what could be read)".

The daily digest posted by the digest workflow has the same content for the team, plus one line with the usage of the cloud runs of the last seven days when they left a usage marker ([what it counts](execution.md#what-a-cloud-run-reports)). `/relevo:status` itself does not show that line.

`/relevo:status` and the digest also print, for the runs of the last seven days, how many ended in each outcome class and the seconds of each phase of a build, and say how many runs have no record ([what it counts](execution.md#what-a-cloud-run-reports)). For a branch that has fallen behind the base branch, the alert says whether merging the base would conflict and in which files; it asks the clone it runs in, changes nothing, and says it does not know when the git of that clone cannot tell (it needs git 2.38 or later).

The digest also ends with the time of each stage of an issue, as the median of the stages that finished in the last seven days and how many they were, for example `Stages, last 7 days (median): gate 13 s (4), build 6 min (3), waiting for you 3 h (3), device review 24 h (2)`. [What it counts](execution.md#how-long-each-stage-takes).

When runs of the last seven days left a QA record, the digest also says how many, in how many QA stopped something and how many corrections of `fix` were defects, for example `QA, last 7 days: 4 runs recorded, 2 stopped by QA, 1 defect corrected by a person.` ([what is recorded](#what-qa-stopped)).

```text
/relevo:status
```

### `/relevo:doctor`

One optional argument, `--all`. Checks the tools, the skills, `relevo.yml`, the workflows and the repository settings, and says how to fix each problem. It also checks the installed plugin (its folders and version), that each workflow pins a version of the package (`RELEVO_VERSION`) and that the go workflow installs the toolchain of the stack of each Flutter or Laravel platform. It warns when the repository does not declare the plugin in `.claude/settings.json`, because a teammate who clones it would not be offered it. In a web session it also warns when the repository has no hook that installs OpenSpec at the start of the session; on a terminal it says nothing about it. It also warns, in a web session, when the repository has no hook that installs the Relevo plugin or when that hook installs at the project scope (which rewrites `.claude/settings.json`), and it judges there whether GitHub can be reached by reading the repository over the REST API, because the sign-in status of `gh` fails in a web session with a token that works.

It also reports four things that are visible in the configuration before any build runs. A linked repository in `links` that cannot be read fails with the repository's name and what to grant (read access to issues, pull requests and contents through the secret `RELEVO_LINKS_TOKEN`, or copy the file into the repository); for a private one it notes that it cannot know what the token covers, because it never reads a secret. When a workflow takes `runs-on` from a repository variable, it reads the variable and, if the effective runner differs from `runner.labels`, warns with both and says the variable wins. It compares the pinned `RELEVO_VERSION` with the version published on npm and warns, naming what the newer versions changed, when the pin is older; offline or with a private package it skips the comparison with a note. It warns when the base branch does not require status checks, since `ship` relies on them, and says it could not check when the rules cannot be read. `/relevo:init` lists each as a step for you (it changes no token, variable or branch rule), and the workflow update it already offers moves a stale pin.

The report starts with a line that says what it judged: the repository, and whether the workflows were read from the default branch (which is what GitHub runs) or from the working copy. Then it lists, in this order, the `FAILURES` (each `[FAIL]` line with its `fix:`), the `WARNINGS` (`[warn]`, which do not stop you) and the `NOTES` (`[note]`, information that asks nothing of you). The `NOTES` include a line with the versions it can read here, without the network: the plugin in use, each installation that Claude Code lists (the user scope and the scope of this repository) and the pins of the workflows on the default branch. If the user and the project scope are on different versions, a warning gives the command that updates the lagging one (`claude plugin update relevo@relevo --scope user`); if the text of a workflow is older than its pin, or has no `# relevo-template:` line, another says that `/relevo:init` updates it by merging it with the new template and keeping your changes. The checks that passed are only counted: `--all` lists them too, each as `[pass]`. Files that fail for the same reason are one line that names them all, and the closing line counts those lines. The exit status is 1 only when a check failed; `relevo doctor --json` always lists every check, with its level.

```text
/relevo:doctor [--all]
```

## Checking the gate and the CI without throwaway pull requests

`node scripts/gate-selftest.mjs [--base <ref>] [--platform <name>] [--config relevo.yml]` seeds three cases in a scratch worktree (a failing unit test, a failing browser story and a docs-only change), runs the validation gate on each and prints what it returned and whether that is what the case expects (`ok`, `unexpected` or `could-not-run`). It exits 0 when every case that ran agreed, 1 when one did not. The worktree is detached from the base ref (by default `origin/<branches.base>`) and removed at the end: it never writes to the base branch or to your working tree, creates no branch and pushes nothing.

A case that the stack cannot seed is skipped and the report says why: the browser story is seeded only when the `test` check of the platform runs Playwright. An `unexpected` result on a failing case means the check does not run what was seeded. If the repository has no `relevo.yml`, the platform has no stack profile or no `test` check, the command runs nothing and prints the cases as instructions. The report ends with the commands that show the remote CI aggregate on the same cases from a scratch branch and delete it afterwards; the command does not run them.

## What QA stopped

`go` and `fix` keep, for each attempt, what the gate and the reviewers blocked and how many notes they left, and the comment that ends the run carries that record in a hidden marker. `fix` also says in its comment what kind of correction it made: a defect (`defect`), a gap in the specification (`spec-gap`), a change of mind (`change`), an integration (`integration`) or the completion of unfinished work (`unfinished`); you can correct the kind it names. The command line adds those records up, from your terminal. It reads the comments of the repository with `gh` and writes nothing:

```bash
npx @elalfner/relevo qa-report --list
```

`--repo owner/name` names another repository than the one of the folder, `--since YYYY-MM-DD` keeps the comments created from that day (UTC) and `--list` adds each run with its finding texts, so that you can judge a sample. The report leads with the blocking findings of the first attempt, by reviewer and class (a later attempt may repeat a finding in other words), and says which of them were in runs that ended passed. It also counts the runs recorded, the runs in which QA stopped something and the corrections of `fix` by kind. With nothing recorded it says so and gives no figures.

It counts only what has a record: not the QA of `review`, not a run cut before its comment, not a build by an earlier version (in the cloud, until the workflows pin a version that records) and not a project with `tracker: files`. A finding that blocked is not proof of a defect: it can be a false positive or a matter of style. [What the record holds](security.md#what-the-qa-record-holds).

## The issue format

`/relevo:issue` writes the issue and `/relevo:go` builds it, so the issue is the only thing the builder is given. Besides the scenarios and edge cases, it can carry what the agreement settled, in optional sections: `Outcome`, `Decisions` (each with an id `D1`, what was decided, why and what was discarded), `Constraints` (`C1`), `Code pointers`, `Verification`, `Assumptions` and `Open questions`. `go` copies them word for word into the change's design, and QA rejects a build that breaks a decision or a constraint, citing its id. An issue with an open question, or with the text `NEEDS CLARIFICATION`, is sent back to its writer as ambiguous. The format is in [Writing an issue Relevo can build](issue-format.md).

- `/relevo:think` gives what it settled with ids when the interview ends, and `/relevo:issue` shows a table of which id went to which section; an id is dropped only if you say so.
- `/relevo:think #42` starts from an issue that came back with an open question.
- After creating issues, `/relevo:issue` asks one separate question: apply nothing, `ready`, or `ready` and `go`? `ready` alone starts nothing; nothing is applied without your answer.
- Before drafting, `/relevo:issue` searches the open issues for similar ones.
- `/relevo:review` begins with a short brief (what was asked, the outcome, what to check first) computed from the issue.

## What `review` checks

`review` is where a person closes the loop, so its guards do not pass by accident.

- **An empty log proves nothing.** If the device log is empty, or none of its lines was written by the app, the audit says `REVIEW INCONCLUSIVE`. It is not a pass and it cannot be waived: start the app again, repeat the steps and audit once more.
- **You can accept a known finding, in writing.** `waive <number> <reason>` is yours alone; the agent never suggests it. When every finding is waived the verdict reads `REVIEW PASSED (with waivers)` and the pull request body lists them with your reasons. A finding you did not waive still blocks, and waivers are cleared if a fix changes the specification.
- **The log is kept as you test**, so a long review does not lose lines to the device's buffer.
- **A micro-fix is a commit** before the pull request opens.
- **It tests the current code**: it brings in the remote branch before it merges the base, and it asks you to confirm in writing if you are not the assignee.
- **The specification must still fit the base**: after it merges the base, it checks the headers of the change's specification against the main specifications there. If a sibling issue already added the same requirement, or removed or changed one this change modifies, it stops before you test and names the capability, the requirement and what the specification must become; the way out is `/relevo:fix`, which updates the specification first.
- **No second pull request**: an existing one for the branch is reused, and a rejected push stops with the reason.

## Reviewing a Laravel backend

A Laravel platform has no screen, so its review has no device, no browser and no screenshot. The checklist still has one line per scenario, and you still confirm every line.

- **With `review.autopilot` `off`** (the default) you run the project's tests in your terminal and tell the review the result: `ran <exit code>`, with `--tests <n>` when you know how many ran. Then you write `ok` or `fail` for each line, as in any review.
- **With `precheck` or `verify`** the agent runs the existing feature test that covers each line and records the test and its exit code. It never writes a test, a filter that matches no test proves nothing, and a line with no test stays for you. The pull request says which runs were yours and which were the agent's.
- **The audit reads the log since the review started**, by default `storage/logs`, and never empties or deletes it. A test run that passes writes nothing there, so a recorded run is what shows that the code was exercised: a clean run with a quiet log is `REVIEW PASSED`, and no run at all is `REVIEW INCONCLUSIVE`.
- **The database matters.** Before it runs a test the review reads the database that `phpunit.xml` declares, never your `.env`. In-memory SQLite, which a new project uses, needs nothing; any other database needs your written confirmation that it is not production.
- **A server is optional.** Add a `serve` block to the `review` block of `.relevo/stacks/laravel.md` ([Stacks and platforms](stacks.md)) and, with `precheck` or `verify`, the agent can start it on a free local port for the lines that need requests. Without it, no server is started.
- **Missing dependencies stop it**: when there is no `vendor/`, the review gives the `composer install` command for you to run and installs nothing.

## Reviewing a Supabase database

A Supabase platform has no screen either, so its review has no device, no browser and no screenshot. The checklist has one line per scenario, and you still confirm every line.

- **It only touches the local database.** The review runs `supabase test db` against the local containers, never with `--linked` or `--db-url`, and never runs `link`, `db push` or `db pull`, even when the folder is linked to a remote project. It does not read `.env` files or `supabase/.temp`, and it asks no confirmation about the database because it can only be the local one.
- **With `review.autopilot` `off`** (the default) you run `supabase test db` in your terminal and tell the review the result: `ran <exit code>`. Then you write `ok` or `fail` for each line.
- **With `precheck` or `verify`** the agent runs the pgTAP file in `supabase/tests/` that already covers each line, records the file, how many assertions ran and the exit code, and never writes a test. A file that does not exist or that ran no assertion proves nothing, and a line with no pgTAP file stays for you. It also records the names of the assertions of the file that cover the `THEN` of the line (`--covers`): the proof is refused if it names none, if a name is not in the file or if that assertion failed. The check is mechanical and does not prove that a name really asserts the `THEN`; that stays with the agent's reading and your confirmation, and the pull request lists the names. The pull request says which runs were yours and which were the agent's.
- **The audit reads the log of the database container since the review started**, `supabase_db_<project_id>`, and never restarts or empties it. A `throws_ok` catches its denial inside the test, so it is not written to the log: the proof that a policy denies is the recorded run and its assertions, not the log. A permission, row-level-security or constraint error that does reach the log is an expected denial, counted in the report and not a finding. The one entry `FATAL: role "postgres" does not exist`, which `supabase db reset` writes while it recreates the database, is listed as an expected startup entry and is not a finding. Any other `FATAL`, a deadlock, an out-of-memory message or any other `ERROR` (a missing table, a syntax error) is a finding. A clean run with a quiet log is `REVIEW PASSED`, and no run at all is `REVIEW INCONCLUSIVE`.
- **The local stack must be running.** If it is stopped, with `off` you run `supabase start`; with `precheck` or `verify` the agent lists `supabase start` in the plan of the walk and runs it only after you confirm, and stops it at the end only if it started it. A missing CLI, a stopped Docker or a missing `supabase/config.toml` stops the review with the command for you to run.

### Reviewing an iOS app

For a platform whose target is `ios` (Flutter, or a SwiftUI stack defined in `.relevo/stacks/`), the device is an iOS Simulator and the review is observe-only by default: you drive the app, the agent saves captures on request (`xcrun simctl io screenshot`; opened only as the UI review of the next section says) and audits the log of the app when you say `done`. With `review.autopilot` set to `precheck` or `verify` the agent may also walk the checklist in the simulator (see the next section). It needs macOS with Xcode and a booted simulator; with several booted, set `IOS_SIMULATOR` to a UDID or a name. You start the simulator and the app yourself: the review never boots a simulator and never installs or launches the app. In the audit, a `Fault` (it includes the runtime issues SwiftUI reports) is a finding, and so is an `Error` unless it is system noise: its subsystem begins with `com.apple.`, or it has no subsystem and a system image wrote it (under `/System/Library/` or `/usr/lib/`, also inside the simulator runtime). System noise is counted and is not a finding; the report also lists those ignored because of the image (image, message, times; at most five). A finding with no subsystem names the file of the image that wrote it. An empty log, or a simulator that is no longer booted, is inconclusive. A crash report of the app newer than the start of the review is a finding, even when the log is empty. A physical iPhone is not supported.

## When the local instance may be outdated

A project with a local instance (a `compose:` log, a declared adapter or the `supabase` stack) can fail `test` because the instance lags behind the branch. Relevo does not claim that is the cause, but says it may be:

- **`review` and `fix`** offer `review.prepare` of the [stack profile](stacks.md#preparing-the-local-instance) when your profile declares it (`review` before the gate, `fix` before the developer agent runs anything), after checking that no other open review holds the instance. You can say no, and the run goes on.
- **`review`**: while the developer agent has changed nothing, a failing `test` offers to prepare (or to wait while you update the instance) and repeat the gate before any developer attempt or `/relevo:fix`.
- **`fix`**: when it ends with `test` still failing, after its retries, it makes the same offer, even if you had said no, before it saves your work and recommends a next step.
- **`go` and `check`** run nothing: they only say that the instance may be outdated.

## Letting the agent help with the review

By default the person does everything in `review` and the agent only observes. With `review.autopilot` set to `precheck` or `verify` the agent may also walk the checklist, and the person still confirms the lines and gives the agreement before a pull request opens.

- **Where it works.** A Flutter app on an Android device is started by you with `lib/main_driver.dart` (it needs `enableFlutterDriverExtension()`); the agent never launches it, connects to the running app through the Dart tooling daemon and drives it with `flutter_driver_command`, and the log is read from `adb logcat` as in a manual review; a web app (Vue, or Flutter on the web) is driven in a browser of its own by a Playwright script that the agent writes from the scenarios and `qa` reads first. A web target has no manual review, so it needs `precheck` or `verify`. An iOS app (Flutter or SwiftUI) is driven in the iOS Simulator through the `control` tool of Claude Desktop, with the live panel open so you watch; you start the simulator and the app, and with `off` the review stays manual. On iOS the agent taps by coordinates measured on a screenshot, reads the screen only to drive and to note what it saw, and a line it only read on the screen is pre-checked, never verified automatically: `verify` marks a line only when the log of the app or a project command proved it. It changes the appearance (light or dark) only when a line needs it and restores it at the end, and a line it cannot drive after two attempts is left to you.
- **What it may not do.** On Android and the web it never uses coordinates, and it never uses `adb shell input`, Appium or Maestro, never your own browser, never a site that is not `localhost`, the page under review or in `review.allowed_origins`, and never sends a message or makes a call in another app. Before it starts you confirm in writing that the app points to data that is not production. A test login is given as the name of an environment variable; the agent never sees the value.
- **What it records.** In `precheck` it records its own result per line and you confirm each one. In `verify` it can mark a line `ok (auto)` only when the `THEN` was proved by an assertion, a finder, the log or the exit code of a project command (typecheck, lint, test, build), and the pull request lists those lines. A line it checks by reading code, CI or docs is only pre-checked. Appearance, animation and fidelity to an image stay yours. With `precheck` or `verify` the brief says up front which lines the agent walks and how.
- **Before a browser review.** `scripts/web-preflight.mjs` checks that `node_modules` exists and matches `package-lock.json` (the merge with the base branch can change it), that Playwright and its Chromium resolve from the project, and that the address and the module scripts of its page answer. When the dependencies are missing or out of date, the review offers the frozen install of the lock file (`npm ci --ignore-scripts`, `pnpm install --frozen-lockfile --ignore-scripts` or `yarn install --immutable`) and runs it only if you agree; it never runs package scripts, and without a lock file it asks you to install. Playwright is a development dependency of the project: when it is missing the review installs nothing and points you to `/relevo:init`. Its Chromium is downloaded only if you agree. When the app does not answer, you get the command to start it and the variable names of `.env.example`.
- **Screenshots in a browser review.** The shot list becomes `capture(name, check)` calls in the script: the check proves the page shows that shot's state, and when it fails no screenshot is taken. The files go to `evidence/`, the agent sees only their paths, and they are taken while you test, never after you agree. With `evidence.policy: attach_to_pr` you are offered only the PNG files. The script receives no image; with `precheck` or `verify` the agent opens the saved PNG files to review the UI (see below).
- **UI review from captures.** With `review.autopilot` `precheck` or `verify` and your confirmation that the data is not production, the shot list gets one more capture for each checklist line about appearance, and the agent opens the captures of that list (iOS, web and Android emulator) to look for cut off text or overlapping elements. What contradicts a line is recorded as `precheck <n> fail` with a note that describes the defect and copies no data from the screen; any other defect goes in the final report and blocks nothing. A line the agent only saw is never marked automatically. On a physical Android phone the agent reads only the image of the Flutter driver `screenshot` command and opens no saved capture; on an emulator, after a finder fails twice, it may read the screen with `adb screencap` into a temporary file and tap by coordinates. These limits are instructions to the agent, not code. With `off`, or without the confirmation, it opens no capture and reads no screen.
- **Other configurations.** For a line that needs the app started differently (a missing or invalid variable), the agent starts its own server with `scripts/extra-server.mjs` on a free port, runs the script against it with an output folder of its own, and stops it. Only the log of the normal run is audited. Your server is never stopped; if `.env` files exist, a line that needs a variable removed is left for you, because the dev server would load it anyway.
- **Gates in the runner.** `scripts/web-review.mjs` itself refuses to start without your confirmation of the data, with `review.autopilot: off`, after you agreed, or with a script that `qa` did not pass in that exact form. When the page itself fails, it says so before the script's error.
- **Back to the base branch.** The review does not switch branches while your dev server runs from the working tree (`scripts/dev-server-guard.mjs`): it would lose its files. It tells you instead.
- **The default is `off`** because the driven review has not yet run against a real app; a repository turns it on.
- **A script is not sandboxed.** The runner refuses a script that reaches the file system, the process or the network outside the browser, takes a screenshot itself or passes a file path to the browser, and it keeps the script's console out of the agent's view; but that is a tripwire; read a script that will touch anything sensitive.

## What `fix` and `ship` check

`fix` and `ship` change a branch after a person has looked at it, so scripts hold what must not vary.

- **A fix that QA rejects is saved, not lost.** After the retries `fix` stashes the work under `relevo-fix #<n> iteration <k>` and leaves the tree clean. The next `/relevo:fix <n>` offers it back (the stash lives in that clone only). A conflict on restore stops and keeps the stash; discarding it needs your written confirmation.
- **A branch with only the specification is not "fixed".** `fix` changes nothing and gives `/relevo:go <n> --retry`, which asks once, deletes the branch and builds from the beginning.
- **The task list is checked.** Before the developer runs, the only open tasks are the corrections; one of them starts with `Test:` (a regression test) unless every correction ends with `(device only)`. After QA, none is open.
- **The specification is checked against the base before the archive.** `delta-check.mjs` applies to the change's delta the rules `openspec archive` applies (an ADDED requirement that exists with other text, a MODIFIED one that is gone or that would drop a scenario, a rename whose old name is missing or whose new name exists) and only reads. A clash stops `ship` before anything is archived or pushed, in a session and from the label, and applying the label again does not help until `/relevo:fix` corrects the specification.
- **`ship` can be run again.** If the change is already archived on the branch, `ship` goes on from the merge. If the archive leaves conflicts only inside `openspec/`, it reverts the archive commit, brings in the base branch and archives again, with normal pushes. A conflict in code stops it.
- **An approval counts for the code it saw.** An approval given on an older commit does not count; after the archive commit, the approval on the head recorded at the start still does. So do its checks, when the archive commit has none of its own and changes only `openspec/`.
- **The issue must be `pr-open`**, and `ship` names the missing command otherwise: `/relevo:review`, `/relevo:go` for a failed build (it chooses what follows), or `/relevo:fix` for requested changes. The change is validated and has no open task before it is archived.
- **Who runs `ship`.** With `review.merger: approver`, a member of `team.members` who is not the author or the spec writer (and, in `roles` mode, one of `team.approvers`). Someone eligible who did not approve confirms in writing that they did not.

## Review and ship without a pull request

With `tracker: files` there is no pull request, so the same commands end differently:

- **`/relevo:review <n>`** reviews the local branch of the issue against the base branch, with the same steps. When it passes it records the result with `scripts/ship-local.mjs record-review`; it opens no pull request and picks no reviewer.
- **`/relevo:ship <n>`** archives the specification on the branch and squash-merges it into the base branch as one commit, after your written yes. It stops, changing nothing, when the issue was not reviewed, when the branch changed after the review, when the validation gate has not passed on the commit that would be merged, or when the branch does not merge cleanly. It deletes the branch and its worktree and closes the issue.

```
node scripts/ship-local.mjs check --issue 3
```

Nothing is pushed: the merge exists only in this repository.

## Skills that `think` uses

`/relevo:think` does not reimplement anything: it runs existing skills directly, so their behaviour is exactly theirs.

| Skill | Comes from | Role in `think` |
|---|---|---|
| `openspec-explore` | [OpenSpec](https://github.com/Fission-AI/OpenSpec) (`openspec init`) | explores the idea and the code |
| `grilling`, `domain-modeling` | [mattpocock/skills](https://github.com/mattpocock/skills) | interview you until every decision is made; `think` starts them, and asks you to launch one only if its author reserves it for the person; the glossary and decision-record entries they settle are handed to `issue`, not written |

The plugin does not contain them: what is installed is the plugin only: its scripts, skills, agents, stack profiles and templates. Install them in your project (`openspec init`, and `npx skills add mattpocock/skills`); if one is missing, `think` stops and says which. `openspec init` writes the `openspec-explore` skill into the project's `.claude/skills` on OpenSpec 1.x, and into `~/.agents/skills`, for every project on your machine, on OpenSpec 2.x; add `--scope project` to keep it in the repository.

This repository does keep copies for working on it: the OpenSpec skills and commands under `.claude/` (generated by OpenSpec 1.14.1; refresh them with `openspec update`) and the skills from mattpocock/skills under `.agents/skills/`, linked from `.claude/skills/` (installed with `npx skills add`, pinned in `skills-lock.json`). Their licence notices are in [NOTICE](../NOTICE).
