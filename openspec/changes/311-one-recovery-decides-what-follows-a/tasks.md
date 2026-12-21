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
