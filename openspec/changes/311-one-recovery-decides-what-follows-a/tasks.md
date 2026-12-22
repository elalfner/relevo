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
