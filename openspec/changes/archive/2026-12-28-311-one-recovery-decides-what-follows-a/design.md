# Design

## Context

Today the decision is split: `scripts/lib/next-step.mjs` (18 `build-failed` variants, and `stepsOfLabels` pointing to the last comment), `skills/fix/SKILL.md` step 0, `skills/go/SKILL.md` failure path, `scripts/lib/retry-refusal.mjs`, `scripts/lib/status.mjs` (`build-failed` -> `fix`) and `status-files.mjs` (`--retry`).

## Decisions

- `scripts/lib/recovery.mjs`: a pure function from facts to `{ kind, command, line, facts }`. Kinds: `resume`, `rebuild` (both `/relevo:go <n>`), `fix` (`/relevo:fix <n>`), `retry` (`/relevo:go <n> --retry`), `raise-limit` and `undecided` (no command). The line comes from the next-step table so the wording stays in one place.
- `scripts/recovery.mjs`: gathers the facts (labels, branch through git or REST as `resume-lookup.mjs` does, stalled marker, kept worktree with stranded work) and prints the JSON. Skills call it.
- Branch facts: absent -> rebuild; `resumeState` = resume, or stranded work -> resume; tip `wip: rejected by QA`, or finished work (a `feat:` tip), or `changes-requested` -> fix; only the specification, or the text of the issue changed -> retry; a commit not of Relevo, or a fact unreadable -> undecided.
- Existing `build-failed` reasons that need a person first (toolchain, restricted, schema, protected path, missing input) keep their explanation; the command they end with is the one of the recovery, so `--retry` in their wording becomes `/relevo:go <n>`.

## Corrections after QA

- The failure comment may show a command, but only the recovery's: the earlier wording, "never what to do", was about what the recovery reads from the comment (D3).
- `--retry` on an issue whose text changed after `ready` asks the person to approve the current text before it deletes or builds anything (decided by the person on 2026-12-21).

## Assumptions

- The requirements of `go`, `status` and `issue-lifecycle` that only word a recovery are read as superseded by the `recovery` capability where they differ.
- A branch whose checkpoints carry the hash of an older text is out of scope for resume (another issue), so its recovery is `retry`, which asks before deleting.
- A branch with only the specification has nothing to resume, so its recovery is `retry`.
- A branch without the branch-deletion right (a session on the web) is not deleted: the message says where the person deletes it.

## From the issue: Decisions

### D1. One recovery decides
Decided: one script decides the recovery of a failed build; `go`, `fix`, `review` and `status` ask it and show what it says. It returns one command, and no skill decides on its own.
Why: today `go` and `fix` decide separately and contradict each other.
Discarded: keeping the decision in each skill with shared wording (they would still read different facts).

### D2. Fix, Resume and Retry do not overlap
Decided: Resume is for a build that did not finish and that QA did not judge; Fix is for finished work that someone judged defective (QA, the review of the person, or a reviewer); Retry is starting over, only when the person asks.
Why: the glossary lets a stopped build be both a resume and a fix, which is the back-and-forth.

### D3. Facts decide, the comment informs
Decided: the recovery decides from the labels, git and the state of the review as they are now; the failure comment gives only what failed.
Why: the comment was written at one moment and the branch may have changed since.
Discarded: trusting the comment (it is prose and can be stale).

### D4. go with no flag chooses
Decided: `/relevo:go <n>` with no flag on a `build-failed` issue chooses between resuming and building from the beginning; the flags only force.
Why: the person should not have to know which flag applies.

### D5. The wrong command says it once
Decided: a command run in the wrong case changes nothing and says once, with the command of the recovery. A later contradiction from another command is a defect of Relevo.
Why: one source cannot give two answers.

### D8. Relevo deletes the branch itself, after a confirmation
Decided: when the person asks to start over, Relevo asks one confirmation that names the branch and deletes it itself, instead of asking the person to run `git push origin --delete` and then another command.
Why: deleting by hand was one more step that sent the person back and forth.

### D14. When it cannot decide, it says so
Decided: when the recovery cannot decide, it says so once, with the facts it saw and a single question; it never guesses.
Why: one honest "I cannot decide, because" is better than three answers that contradict each other.

## From the issue: Constraints

- C2: Nothing is destroyed without a confirmation of the person.

## From the issue: Code pointers

- `scripts/lib/next-step.mjs`: the table and its 18 `build-failed` variants; `stepsOfLabels` points to the last comment when no reason is known.
- `skills/fix/SKILL.md`: step 0 decides again from git (`branch-work.mjs`, `failure-comment.mjs`, `fix-stash.mjs`).
- `skills/go/SKILL.md`: the failure path that picks a reason, and the flags `--retry` and `--resume`.
- `scripts/lib/resume-check.mjs`: the states `absent`, `resume` and `existing`.
- `scripts/lib/failure-comment.mjs`: what the last failure comment found.

## From the issue: Verification

- On a test issue, make a build stop at a limit and run `/relevo:fix <n>`, `/relevo:go <n>` and `/relevo:status` in turn: all three give the same command, and running it works.
- Run `/relevo:go <n> --retry` on an issue with a branch and answer no once and yes once.

## From the issue: Assumptions

- A1: The cloud (the `relevo:go` label) uses the same recovery and the same rules.
- A2: A project with `tracker: files` follows the same rules, with the local branch.

## Documentation from the issue


- Replace the entries **Resume**, **Fix** and **Retry** of `GLOSSARY.md` with these, and add **Recovery** after the existing entries, exactly as written. They are vocabulary only; nothing else in that file changes.

**Resume**:
To continue, from its branch, a build that stopped before QA judged it, building only the tasks that are still open, even when the text of the issue changed since.
_Avoid_: retry, fix, restart

**Fix**:
To correct finished work that someone judged defective: QA rejected it, the review found a failure, or a reviewer requested changes.
_Avoid_: resume, retry, rebuild

**Retry**:
To build an issue again from the beginning, only when the person asks to start over.
_Avoid_: resume, continue, fix

**Recovery**:
The one command that says how an issue continues after a failed build, decided from what the issue and its branch hold now.
_Avoid_: workaround, guessed next step



## Corrections of the review (iteration 3)

- A finished worktree is re-entered, never removed or made again. Removing it would have needed every check of "nothing would be lost" and would still have refused a worktree with commits that are not pushed, so the command the recovery gave would not have been accepted (C2).
- A run has ended when it recorded its class or its end; those marks are cleared before the worktree is handed to the next run, so two runs never share it.
- A local branch that stands in the way of a build from the beginning is renamed under `relevo-backup/`, outside `feature/<n>-*`, so no lookup of the issue's branch finds it.
- The web case is a fact of the recovery, not a rewrite by the planner.
- A re-entered worktree with no uncommitted work starts from the base, so that the run reads the current configuration and issue, and a confirmed retry leaves no commit without a branch.

## Corrections of the review (iteration 4)

- The record of a resume that finished no task is trusted from a bot or from a person with a role, the same rule as the record of QA, so that it works on a person's machine.
- A worktree that moves to a newer base is prepared again; a failure removes nothing, unlike a worktree that was just created.

## Corrections of the review (iteration 5)

- A run never removes a worktree it entered again, even when it ends well: the files git ignores are not seen by `git status`, and one that `go` made stays until the person removes it (C2).
- That a moved worktree still has to be prepared is kept with the worktree, not in the process that moved it.
- The requirement about the message for an existing worktree is modified, because a clean worktree of an ended run is now entered.
- A resume no longer removes the kept worktree: it enters it, because removing it lost the files git ignores (C2).
- A kept worktree is taken over only for an issue that a build can start or continue on, and never one that `review` or `fix` made.
- A specification that was never committed is not work to resume; the recovery names no command rather than removing it.

## Corrections of the review (iteration 6)

- `go-local` run by a person reads the recovery before it touches a kept worktree, like the skill does.
- A kept worktree is moved only when the recovery is to build in it: `fix` works in the worktree that `go` made, where no marker tells it apart.
- `--retry` forces (D4): a kept worktree does not block its question, whatever the recovery is; nothing moves before the yes (D8, C2).

## Corrections of the review (iteration 7)

- A session on the web that only offers ways out shows the recovery first for a failed build.
- What the install rewrote is a leftover of the install, not work: it is restored before a move, only while it still matches the recorded fingerprint (C2).
- The main requirements that the change contradicts get a delta each, so that no opposite sentences remain after the archive.

## Corrections after iteration 8
- A local resume cut at a limit with no task finished is the one cut that posts a comment: the record of the stall lives there, and a later run that progresses or starts over supersedes it.
- Restoring a file and installing again can write through a link the branch brings in, so `start-branch` refuses any new or changed symbolic link before it touches anything, instead of checking each path the install or the setup command may write.
- A switch that fails does not put the restored files back.
- The stall record is read only from a line of its own, so that text quoted elsewhere in a comment (the title of the issue) is not a record.

## Corrections after iteration 14

- An ignored file that sits where the target branch tracks a path is moved to a backup under the git folder before the switch. Discarded: `--no-overwrite-ignore`, which refused the switch for ever when the install step writes that file again; and git's default, which overwrites it (C2).

## Corrections after iteration 16

- The glossary sentence for Resume does not follow the text under "Documentation from the issue" where that says a build is continued "even when the text of the issue changed since": a build whose branch was made from another text is not continued, as the scenarios and the scope of the proposal say. Decided by the person on 2026-12-24.

## Corrections after iteration 17

- The comment of a stop at a limit says that QA did not judge the work only when no lens gave a verdict in the run: a budget can run out after a rejection, or after QA passed and the base branch was merged.
- The Resume sentence of the glossary names the one case that is continued with a changed text: uncommitted work kept in a worktree, once the current text is approved.

## Corrections after iteration 18

- A session that cannot enter the worktree of the issue (a `claude -p` run without approval for `EnterWorktree`) left it with no ended run, so the next `go` refused it as one that is being built. `go` now records the end of that run.
- It never removes the worktree. A first version removed one that the run had just made; telling whether it holds work is not reliable (a nested repository, a link, the index), and the person decided that nothing is deleted.
- Whether another session is using a worktree cannot be read from the state folder (a run that is planning records nothing yet), so `abandon` asks for the identifier that `create` gave to the run.
- The CHANGELOG entry also says that `--resume` no longer starts a normal build of a `ready` issue.

## Corrections after iteration 20

- A `worktree.setup` that writes files git does not ignore stopped a local build at the clean-tree preflight, and those files counted as stranded work of a kept worktree. The baseline of the preparation now records them too, as it records what the install rewrote. This was also so on the base branch; the person asked for it to be fixed in this change.
- A path whose content cannot be read is left out of the baseline, so nothing done in it is ever taken for a leftover.
- `docs/execution.md` says what happens when the session cannot enter the worktree.
- The first round of QA on the setup fix showed that the end of a build must not ask the stranded-work search whether the worktree may be removed: that search finds its own path and leaves folders out. The removal reads the worktree it built in, and anything it cannot read keeps it. The person asked for all of it to be fixed in this change (2026-12-25).
- A folder under `.relevo-worktrees/` is read or moved only when git there answers for that folder and this repository. The interactive `go` removes its worktree under the same conditions as `go-local.mjs`; two of these gaps were already on the base branch and are closed here because the person asked for all of it.
- Iterations 23 and 24: checks read file names as they are and both sides of a rename. The list of restricted paths of a run is written to its state folder, so a later step uses it. When a worktree is created or entered, the path of its state folder is written in the data git keeps for that worktree, and the lookup reads it before looking at any folder name. Deducing that place from the folders, and then stopping when a link hid it, were both tried and each left a layout in which a restricted file could be committed. A known limit: a run killed while git is still writing the files of a new worktree can leave it without its written place in either command, so that behind a link its list is not found, and `go-worktree create` leaves it without the list in every layout; covering it meant splitting git's checkout, which brought worse defects, so it was not kept; a list that outlives its restriction errs on the safe side.

## Corrections after iteration 33

A branch with no `tasks.md` cannot be finished by a resume, because a resumed run writes no artifact. The recovery answers it with `--retry`, which asks once and loses only the unfinished specification. Completing a partial specification on resume was left out: it changes what a resumed run does. A `tasks.md` cut halfway is not covered. This replaces the count of 0 tasks of iteration 33.

## Corrections after iteration 34

- An issue that the tracker says it has not (`issue N not found` in a files project, a 404 on the issue in a GitHub one) is not an unreadable fact: the recovery answers `none` with a line that says so. It asked "keep or start over?" about nothing. Any other failure to read the issue stays `undecided`. A GitHub 404 also means a token that cannot see the repository, so the line says both.
