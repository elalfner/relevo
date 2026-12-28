## 1. The decision

- [x] 1.1 Add `scripts/lib/recovery.mjs` (facts to one recovery, including undecided, stalled, stranded, files project) with tests in `tests/recovery.test.mjs`, one per scenario it decides.
- [x] 1.2 Add `scripts/recovery.mjs`, which gathers the facts and prints the JSON and the line; test it with injected git and gh.

## 2. The planner and the flags

- [x] 2.1 `go-plan.mjs`/`lib/plan.mjs`: `go` with no flag on a `build-failed` issue resumes or rebuilds as the recovery says; on a fix, retry or undecided case it changes nothing and says it once; `--resume` on judged work gives the fix command; tests.
- [x] 2.2 `--retry` with a branch: the planner reports the branch to confirm (and never in an unwatched run); a `--confirm-delete <branch>` step deletes only that branch of that issue after the yes; replace `retry-refusal.mjs` wording with the recovery; a refusal of the command the recovery gave says it is a defect of Relevo; tests.

## 3. What shows it

- [x] 3.1 `next-step.mjs`, `messages.mjs`, `status.mjs`, `status-files.mjs`: `build-failed` commands come from the recovery; the failure comment keeps what failed and takes its command from the recovery; tests.
- [x] 3.2 `skills/go`, `skills/fix`, `skills/review`, `skills/status` (SKILL.md): ask `recovery.mjs` and show its answer; `fix` changes nothing when the recovery is not fix; `go` asks the one confirmation for `--retry`.

## 4. Documentation

- [x] 4.1 `GLOSSARY.md`: replace **Resume**, **Fix** and **Retry** and add **Recovery** after the existing entries, exactly as in "Documentation from the issue" of design.md; change nothing else there.

## 5. Review corrections [Iteration 1]

- [x] 5.1 Test: regression tests that fail today: the rendered go_use_fix and go_resume_stalled comments (en, es), the command of build_failed comments against the recovery, stepsOfLabels for build-failed, a confirmed retry with a local branch, retry on an edited text, and the plan-files message
- [x] 5.2 Render the recovery's line in the cloud go comments (go_use_fix, go_resume_stalled) in en and es; no command when the recovery gives none
- [x] 5.3 The command of build_failed messages is the recovery's for the branch as it is; skills/go and next-step (partial, delete-branch, existing, files project) word no recovery of their own and ask nobody to delete a branch by hand
- [x] 5.4 stepsOfLabels: a build-failed issue names /relevo:go <n> instead of pointing to the last comment
- [x] 5.5 A confirmed retry also deletes the local branch of the issue; a worktree that holds it stops the retry with its path and nothing deleted
- [x] 5.6 The retry confirmation is asked with --local and in a linked worktree of the person (--can-ask); only an unwatched run is refused
- [x] 5.7 --retry on a text edited after ready asks to approve the current text before deleting or building; on no or when nobody can answer, no branch and no label changes
- [x] 5.8 skills/fix: ask recovery.mjs right after the state check, before branch lookup, folder and switch; a specification-only branch shows the recovery line
- [x] 5.9 skills/go: add --resume from the recovery only when neither --retry nor --resume was given; remove the stale sentences about --retry
- [x] 5.10 plan-files: a build-failed issue listed without --only says that /relevo:go <n> chooses what follows
- [x] 5.11 Remove the old delete-the-branch and --resume/--retry wording in templates/workflows/relevo-go.yml fallback sentences and the docs pages under docs/ that describe it

## 6. Review corrections [Iteration 2]

- [x] 6.1 Test: go past the approval with stranded work: edited text, ready applied again, then the command skills/go documents gives start with stranded (fails today)
- [x] 6.2 After approving an edited text, the run keeps the recovery chosen before the question (skills/go approve step, planners as needed, Antigravity rendering); fix the assertion that pins the old wording
- [x] 6.3 The execution-modes delta keeps every scenario of the main requirement; node scripts/delta-check.mjs --change 311-one-recovery-decides-what-follows-a exits 0

## 7. Review corrections [Iteration 3]

- [x] 7.1 Test: regression tests that fail without the fix for each correction below, including go-plan and recovery.mjs agreeing on the web with a gh stub that refuses every non-api call
- [x] 7.2 Read the recovery in go-plan with the web-aware client and decide the web case inside the recovery, so every command gives the same kind, command and line
- [x] 7.3 Validate branch names against the pattern of deleteBranch before a retry asks or prints them in a command
- [x] 7.4 Remove or break links, images, mentions and web addresses in text from a branch that is posted (quote)
- [x] 7.5 ship names /relevo:go <n> for a build-failed issue; correct skills/ship/SKILL.md, docs/commands.md and docs/commands.es.md
- [x] 7.6 Re-enter the worktree of a run that has ended instead of exit 3, never removing it; clear its end marks before handing it over; skills/go says the recovery line in a wrong-case run before entering
- [x] 7.7 skills/go: handle a local branch that already exists when a resume or a rebuild creates it, without discarding commits
- [x] 7.8 The line of a failure comment reflects the state after that comment, not an older stall marker

## 8. Review corrections [Iteration 4]

- [x] 8.1 Test: regression tests that fail without the fix for the two corrections below, including a GitHub project on a machine whose failure comment is posted by a person and then read back
- [x] 8.2 Trust the stalled record from a bot or a person with a role, post it from a machine too, and correct skills/go/SKILL.md and docs/execution.md and docs/execution.es.md
- [x] 8.3 Install dependencies and run worktree.setup again when a re-entered worktree moves to a newer base, removing nothing when either fails

## 9. Review corrections [Iteration 5]

- [x] 9.1 Test: regression tests that fail without the fix for the corrections below: a confirmed retry then the next entry with a changed lock file and a setup command; a run that exits without error in a re-entered worktree keeps it and its ignored files; a setup that writes a file git does not ignore, then succeeds or fails
- [x] 9.2 Prepare a kept worktree moved by a confirmed retry (dependencies and worktree.setup) on the next entry
- [x] 9.3 Never remove a worktree that the run entered again, and say where it is
- [x] 9.4 After the preparation is repeated, do not count what it wrote as uncommitted work, and on failure return the worktree to the branch or commit it was on
- [x] 9.5 Say in docs/execution.md and docs/execution.es.md when dependencies and setup run again, and that a re-entered worktree is not removed
- [x] 9.6 In docs/guide.md and docs/guide.es.md, name no command for the case where the recovery cannot decide
- [x] 9.7 Remove the temporary folders that the new tests create, in tests/recovery-corrections.test.mjs, tests/go-recovery.test.mjs and any other new test that leaves one

## 10. Review corrections [Iteration 6]

- [x] 10.1 Test: regression tests that fail without the fix: go-local on a stalled resume that left work and on a never-committed specification, with and without --resume; go and go-local on a clean kept worktree whose recovery is fix
- [x] 10.2 go-local reads the recovery before it rescues, claims or starts an agent on a kept worktree, and prints its line when it is not to build
- [x] 10.3 Do not move a kept worktree whose recovery is to fix, raise a limit or undecided, in go-worktree, go-local and the confirmed retry
- [x] 10.4 Remove the leftover comment in tests/go-local.test.mjs and make the header of scripts/go-plan.mjs match what --input does on a retry

## 11. Review corrections [Iteration 7]

- [x] 11.1 Test: regression tests that fail without the fix for the three corrections below
- [x] 11.2 On the web, go shows the recovery for a failed build, offers relevo:go when it is to resume and no --here when it is not to build (skills/go/SKILL.md, scripts/lib/go-where.mjs)
- [x] 11.3 Restore the files that still match the install baseline before a kept worktree moves, on every entry point
- [x] 11.4 Leave a refused abandoned local build build-failed and ended, with any flag, and never start an agent on an issue that is building
- [x] 11.5 Correct the sentences that say a worktree holding the branch always stops --retry (docs/commands.md, docs/commands.es.md, skills/go/SKILL.md) and that Exit 6 removed a re-entered worktree

## 12. Review corrections [Iteration 8]

- [x] 12.1 Test: the label description and the next-step commands that the deltas name stay covered by the existing tests (npm test passes)
- [x] 12.2 Update the main requirements that contradict the change, one delta each (security, go, documentation, execution-modes, issue-lifecycle, web-sessions), and the sentences of docs/execution.md and docs/execution.es.md about the label question

## 13. Review corrections [Iteration 9]

- [x] 13.1 Test: regression tests that fail without the fix for the code correction below
- [x] 13.2 For uncommitted work on an issue that no recovery applies to, go-local does not name --resume
- [x] 13.3 Add the CHANGELOG.md entry of #311 under Unreleased

## 14. Review corrections [Iteration 11]

- [x] 14.1 Test: the tests of the start-branch change are removed, the other tests stay and npm test passes
- [x] 14.2 scripts/start-branch.mjs is as in commit c5bb630, and CHANGELOG.md and both execution documents describe no change of start-branch

## 15. Review corrections [Iteration 12]

- [x] 15.1 Test: the tests of the stall record are removed, the files-project rescue with nothing to commit keeps a regression test and npm test passes
- [x] 15.2 go-local records and supersedes no stall, as in commit c5bb630; the worktree message, the rescue-work fix and the CHANGELOG entries of both stay, and no document describes a local stall record

## 16. Review corrections [Iteration 13]

- [x] 16.1 Test: regression tests that fail without the fix for the corrections below
- [x] 16.2 start-branch restores what the install rewrote, installs and sets up again, refuses a new or changed symbolic link of the branch before touching anything, and writes nothing back after a failed switch
- [x] 16.3 go-local records and supersedes the stall of a resumed run, counting as resumed only a branch the remote has
- [x] 16.4 The posted comment carries a quoted branch name, and the stall record is read only from a line of its own

## 17. Review corrections [Iteration 14]

- [x] 17.1 Test: regression tests that fail without the fix for the three corrections below
- [x] 17.2 skills/fix/SKILL.md asks for a missing description only after the recovery, so that no instruction of it says to ask before anything else
- [x] 17.3 A branch that holds no commit of its own does not make the next build fail with 'branch already exists'
- [x] 17.4 The failure comment of a files project says nothing about a remote, in English and in Spanish

## 18. Review corrections [Iteration 15]

- [x] 18.1 Test: regression tests that fail without the fix for the two corrections below
- [x] 18.2 start-branch moves aside, and names, an ignored file where the target branch tracks a path, instead of refusing the switch, and restores it when the switch fails
- [x] 18.3 A refused switch names the files git listed, and docs/execution*.md say what happens to a local branch with no commit of its own

## 19. Review corrections [Iteration 16]

- [x] 19.1 In a files project, --resume on an open issue that is not being built and is neither build-failed nor changes-requested says that only an open issue labelled build-failed can be resumed, with the same text as the GitHub planner (scripts/lib/plan-files.mjs)
- [x] 19.2 Test: regression tests in the files planner for --resume on built, in-review, ready and needs-spec issues, and that changes-requested still shows the line of the recovery
- [x] 19.3 With a remote, --resume on such an issue (built, in-review, ready, needs-spec) claims and builds nothing and gives the same message (scripts/lib/plan.mjs)
- [x] 19.4 Test: regression tests with the GitHub planner, with `only` set, asserting the message and that a ready issue is not started

## 20. Review corrections [Iteration 17]

- [x] 20.1 GLOSSARY.md, Resume: say that a build is continued only while the text of the issue is the one its branch was built from, and remove 'even when the text of the issue changed since'
- [x] 20.2 The build_failed message of a run that stopped at a limit says, in English and Spanish, with a remote and in a files project, that QA did not judge the work (scripts/lib/messages.mjs)
- [x] 20.3 Test: regression tests for the limit stop message in both languages and in a files project, and for the glossary sentence

## 21. Review corrections [Iteration 18]

- [x] 21.1 The build_failed comment of a run stopped at a limit says that QA did not judge the work only when no lens gave a verdict in the run, and the run gives the comment what it needs to know that, in every path that takes this reason
- [x] 21.2 GLOSSARY.md, Resume: add that uncommitted work kept in a worktree is continued with a changed text once that text is approved
- [x] 21.3 Test: regression tests for a limit stop after a rejection and after a pass, and for the glossary sentence

## 22. Review corrections [Iteration 19]

- [x] 22.1 An interactive go that cannot enter the worktree of the issue (EnterWorktree refused or failed) builds nothing and records no failure; it removes a worktree that this run made when nothing would be lost, records the run as ended on one it keeps, and says which; also on the other paths of go that leave a worktree behind before the run starts, if any
- [x] 22.2 CHANGELOG.md, entry of #311: say that --resume on an issue that is not a failed build builds nothing and says that only an open issue labelled build-failed can be resumed, where before it started a normal build of a ready issue
- [x] 22.3 Test: regression test for a worktree left by a session that could not enter it, which the next go can use

## 23. Review corrections [Iteration 20]

- [x] 23.1 go-worktree.mjs abandon never removes a worktree: it records the run as ended, unless review or fix made the worktree or its run is still going; remove the code that only served the removal (the made flag, the prepared-tree record and their tests); the skill text and the CHANGELOG say the worktree stays; keep the CHANGELOG sentence about --resume
- [x] 23.2 Test: regression tests that abandon leaves the worktree and what it holds and that the next go can enter it

## 24. Review corrections [Iteration 21]

- [x] 24.1 A local build records in its baseline what worktree.setup left too, in go-local.mjs and in go-worktree.mjs, with or without an install, and records only paths whose content can be read or that were deleted
- [x] 24.2 docs/execution.md and docs/execution.es.md: say that when the session cannot enter the worktree go builds and removes nothing, ends its own run with go-worktree.mjs abandon and the next go enters it; and that what worktree.setup wrote is not taken for uncommitted work
- [x] 24.3 Test: regression tests for a setup that writes a non-ignored file in both local modes, for an edited setup file and for a nested repository

## 25. Review corrections [Iteration 22]

- [x] 25.1 go-local.mjs decides whether to remove its worktree from the status of that worktree and its recorded baseline, keeps it on any doubt, and looks for stranded work in the folder it really uses, also from a linked worktree
- [x] 25.2 start-branch.mjs refuses for a symbolic link only when a tracked file has to be restored
- [x] 25.3 Going back to the branch of a kept worktree sets aside an untracked file of the preparation that the branch tracks, and puts it back when that fails
- [x] 25.4 Test: regression tests for a linked worktree, a separate git folder, an unreadable worktree, a tracked node_modules file, a new link with a setup file on the branch, and a setup that fails on re-entry

## 26. Review corrections [Iteration 23]

- [x] 26.1 The preparation records only what it changed, plus what an earlier record already held unchanged, in go and go-local, on success and on failure
- [x] 26.2 The worktree guard keeps a worktree with an initialised submodule, refuses a copied folder, and works when the linked worktree it came from is gone
- [x] 26.3 go-local status and /relevo:status find the build in the worktree that go and go-local use
- [x] 26.4 The preflight uses the configured restricted list; fingerprints hash from the top of the tree; docs and CHANGELOG say that only files git does not ignore and still as the preparation left them are set aside
- [x] 26.5 Test: a regression test for each of the above that fails without its fix

## 27. Review corrections [Iteration 24]

- [x] 27.1 go-worktree and go-local write the restricted list they use to the state folder on every start, and every later step of the run joins it with the list of the worktree
- [x] 27.2 The rescue and the stranded-work checks also use the list of the worktree's relevo.yml
- [x] 27.3 The patterns of restricted and protected paths match names with line breaks; fix-guard skips names that are not on disk; file names go to git as literal paths where a check depends on it
- [x] 27.4 The changelog says names are checked only in the scripts that do so
- [x] 27.5 Test: a regression test for each of the above that fails without its fix

## 28. Review corrections [Iteration 25]

- [x] 28.1 time-guard.mjs reads its own files without the restricted-path guard, so no error of it ends the process or denies a tool call; the changelog names that a .relevo-worktrees folder that is a link to another name does not carry the list to later steps
- [x] 28.2 Test: the hook exits 0 with a damaged record, in a worktree and with RELEVO_PROGRESS_DIR set

## 29. Review corrections [Iteration 26]

- [x] 29.1 The state folder of a worktree is found when .relevo-worktrees is a link to a folder with another name, by every step, the checkpoint and the rescue; CHANGELOG, docs/execution.md and .es.md drop the limit (replaced by section 31)
- [x] 29.2 With a damaged record, scripts that never fail a run print their documented cannot-decide answer, and checks refuse with one clean message and an exit code that means neither findings nor still running
- [x] 29.3 Test: regression tests for both, in the linked layout and with a damaged record

## 30. Review corrections [Iteration 27]

- [x] 30.1 go-worktree create and go-local stop, removing nothing, when the record cannot be found from the real folder of the worktree; remove the lookup through a link and its callers' changes; CHANGELOG and docs in both languages say this (replaced by section 31)
- [x] 30.2 Test: the four link layouts stop and commit nothing; a link that keeps the name goes on (replaced by section 31)

## 31. Review corrections [Iteration 28]

- [x] 31.1 Write the state folder of a worktree in its git data on create and every entry, and have every reader use it; remove the link check and its message; CHANGELOG and docs in both languages say links work
- [x] 31.2 Test: every link layout, a session inside, submodule and separate git folder commit nothing restricted; a missing written place stops

## 32. Review corrections [Iteration 29]

- [x] 32.1 create asks for a damaged record before reading it; create and go-local record the list and write the place before git writes the files of a new worktree (worktree add without checkout, then checkout) (the checkout part is undone by section 33)
- [x] 32.2 (the checkout cases are undone by section 33) Test: a damaged record with no worktree; go-local cut in its setup and create and go-local cut during the checkout, with and without a link

## 33. Review corrections [Iteration 30]

- [x] 33.1 (create recording before the add is undone by section 34) A new worktree is made by one git worktree add with its checkout again, without signal holding; the list is still recorded before it; CHANGELOG and docs state the limit of a run killed during the checkout
- [x] 33.2 Test: the run cut during the install and the damaged record cases still hold

## 34. Review corrections [Iteration 31]

- [x] 34.1 create records nothing before git worktree add, and the status filter for a folder without a build record is removed; a worktree left by a failing add still gets its list and its place; CHANGELOG and docs widen the stated limit for create
- [x] 34.2 Test: a failing post-checkout hook leaves list and place, with and without a link, for both commands

## 35. Review corrections [Iteration 32]

- [x] 35.1 go-local does not take as abandoned a build, with or without a worktree, whose state folder holds only what a preparation writes (list, owner, claim lock, temporary files); status is not changed
- [x] 35.2 Test: after a create with a failing setup, a failing post-checkout hook or a run cut during the setup, aged over 15 minutes, go-local, --resume and --retry change no label and start no agent; a folder with a build record and no worktree is still judged abandoned

## 36. Review corrections [Iteration 33]

- [x] 36.1 go-local counts a resumed branch with no tasks.md as a resume with 0 tasks done, so a run cut at a limit with no task finished records the stall; a count that cannot be read for any other reason stays unknown (scripts/lib/go-local.mjs)
- [x] 36.2 Test: a go-local resume of a branch with no tasks.md, cut at a limit, records the stall and the recovery then asks to raise a limit; it fails without the fix

## 37. Review corrections [Iteration 34]

- [x] 37.1 The resume check and the recovery answer a branch with no tasks.md and no code with retry, never resume or raise-limit, in go, go-local, status, fix and the failure comment, with a remote and in a files project; a read that fails is not taken as unfinished; the now unused count of 0 in go-local is removed
- [x] 37.2 Test: a limit commit on a branch with no tasks.md gives /relevo:go <n> --retry from the recovery and from status, and --resume builds nothing; a branch with tasks.md still resumes; fails without the fix

## 38. Review corrections [Iteration 35]

- [x] 38.1 The recovery of an issue that does not exist answers `none` with a line that says so (files and GitHub, en/es), with no command and no question; every command that shows the recovery shows that line or goes on to its own "not found" answer; an issue that exists and cannot be read stays `undecided` (scripts/lib/recovery-facts.mjs, scripts/lib/recovery.mjs)
- [x] 38.2 Test: a regression test that fails without the fix for a missing issue in a files project and a 404 on GitHub, and that a read that fails otherwise is still `undecided`

## 39. Review corrections [Iteration 36]

- [x] 39.1 In a session on the web, /relevo:go <n> on an issue that does not exist shows the recovery's line and stops, with any flag: it offers no --here and no go label
- [x] 39.2 In a files project the planner skips a missing issue with the recovery's line, in the language of the repository
- [x] 39.3 go-plan --only with a number that is not a positive integer answers as before this change, with no uncaught error
- [x] 39.4 Test: a regression test for each of the three corrections above, failing without the fix
