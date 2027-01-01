# Design

## Context

`task-groups.mjs` splits `tasks.md` into groups; `checkpoint.mjs` commits them with `rescueWork` (safe commit, push without force). `hooks/hooks.json` holds the time guard, whose script finds the progress folder of the build from the `cwd` of the hook call.

## Decisions

- **Launches.** Keep `groups` as they are (numbering, progress and the small-change rule unchanged) and add `launches` to the output of `task-groups.mjs`: `[{ groups: [1, 2], tasks: [...] }]` (group numbers from 1), packed greedily up to the constant `LAUNCH_TASKS = 8`. When any group is a replica, or with `--tool antigravity` (added by the Antigravity rendering of the skill, as other per-tool differences are), each launch is one group.
- **Arming the hook.** A new script `scripts/mid-checkpoint.mjs` has `begin --decision <base64>`, `end` and `hook` (stdin). `go` runs `begin` right before every developer launch in build or fix mode (Pipeline, Direct, QA retry) and `end` right after it. `begin` writes `mid-launch.json` in the progress folder (decision, time, groups) and does nothing when the change has a `[replica]` task or there is no progress folder. Without that file the hook is silent, so nothing is saved during the gate, QA, replicas or other sessions.
- **Hook.** `PostToolUse` and `PostToolUseFailure` in `hooks/hooks.json`, matcher `*`, timeout 90. Only calls whose `agent_type` is `relevo:dev` (with an `agent_id`) act. The hook process never exits non-zero and never prints a decision: it runs the work in a child process with its own timeout (guarded-fs may exit the process), and prints only `hookSpecificOutput.additionalContext` for a refused path. Antigravity's `hooks.json` is not changed.
- **When.** (a) a section of `tasks.md` whose tasks are all marked has tasks that no commit over the base names (`Relevo-Tasks`) and that were not tried yet: one checkpoint names the unnamed tasks of all complete sections; (b) 5 minutes (`SAVE_EVERY_MS`, constant) since the last checkpoint or `begin`, with changed files (tree baseline applied) or a push to retry. No change: nothing, and the clock is not reset. A lock file in the progress folder (stale after 2 minutes) keeps two parallel calls from committing together.
- **Subject.** Still `wip: checkpoint k/n (#N)` with `Issue-hash:`, so resume of old and new branches is unchanged. `k` is the group of the first section named, or the group in progress for a timed save; a timed save has no `Relevo-Tasks:`. `recordCheckpointed` moves to the count of complete groups.
- **Refusal.** `state: unsafe` with violations (protected, restricted, outside the platform): tell the developer the paths and reasons, once per distinct set. Findings (credential, marker): say nothing. Either way the time is reset so it is retried after 5 minutes, and the section tasks are remembered as tried.
- **Records.** Every developer launch of a group build is labelled `tasks <first>-<last>` (for example `tasks 1.1-2.4`); `run-budget.mjs` counts it in phase `group` under the number of the first section and the usage comment shows the range. `group <k>` stays valid.
- **Failure paths.** A checkpoint subject no longer proves that its group is complete: `pushed_groups` is taken only from checkpoints with a `Relevo-Tasks:` trailer. The "keep the work" commit gets `--allow-empty`, since a timed checkpoint may already hold everything.
- **Developer.** `agents/dev.md`: build the sections of the launch in order, mark each task before the next, and compare with the base branch (not `HEAD`) to see its own changes, since work may be committed under it. It still runs no `git commit` or `git push`.

## Assumptions

- `PostToolUse` input of a subagent carries `agent_id` and `agent_type`, and `additionalContext` reaches that subagent (the issue says the hook was checked with a subagent in `claude -p`).
- The final per-group checkpoints of `go` after a launch stay: they commit what is left, or nothing.

## Documentation from the issue

- Replace these three entries of `GLOSSARY.md`, in their place, exactly as written. They are vocabulary only; nothing else in that file changes.

**Group**:
The tasks of one section of a change, kept by a checkpoint when they are finished.
_Avoid_: batch, chunk, stage

**Checkpoint**:
A commit that keeps the work of a build in progress, made when a group is finished and at intervals while one is being built, so that a cut loses only what came after it.
_Avoid_: save point, partial commit, snapshot

**Pipeline build**:
The build of `go`: agents that each build one or more groups in a row, the validation gate, the five QA lenses and the retries.
_Avoid_: full build, normal build

## From the issue: Decisions

### D1. Several groups in one launch
Decided: each launch takes the next groups in order while their pending tasks add up to 8 or fewer. A group of more than 8 is a launch of its own.
Why: in 60 issues of a real project, half have 13 tasks or more and use almost 7 launches each; this takes the total from 286 launches to 131.
Discarded: raising only the limit of a small change from 3 to 8 (255 launches); one launch for any size (nothing shows that it holds for a big change).

### D2. A finished section is saved by a script
Decided: a hook of the plugin runs a script after each tool call of the developer. When every task of a section is marked and no commit names them, it makes the checkpoint through the same safe commit and pushes it.
Why: it does not depend on the model remembering, and it spends no tokens.
Discarded: the agent decides when to save (it can forget, and by its rules it never commits); a checkpoint per task.

### D3. Also every 5 minutes
Decided: it also saves when 5 minutes have passed since the last checkpoint and there are changes.
Why: in a pilot the developer marked four tasks together at the end, so the marks alone are not enough.

### D4. Section by section
Decided: the launch asks the developer to build the sections in order and to mark each task before it starts the next.

### D5. A refused file can be put right
Decided: the developer is told about a refused path while it can still undo the change. What is left at the end of the launch stops the build.
Why: with longer launches, a stop only at the end would waste more work.

### D6. A possible credential is not announced
Decided: the refusal is not told to the developer.
Why: it could look for a way around the scan.

### D7. The Direct build saves too
Decided: the same script covers its only launch.

### D8. Fixed numbers
Decided: the 8 tasks and the 5 minutes are constants in the code, not settings of `relevo.yml`.

### D9. One issue
Decided: the longer launches and the saving go together.
Why: longer launches alone would lose more work on a cut.

### D10. Replicated builds stay as they are
Decided: a change with `[replica]` tasks keeps today's groups and gets no checkpoint in the middle of a launch.
Why: the template of a replica is found through the checkpoints that name the tasks of a section.

### D11. Antigravity stays as it is
Decided: today's groups, with no checkpoint in the middle of a launch.
Why: running a script after a tool call has not been checked there.

### D12. The retry inside go is covered
Decided: the 5 minute checkpoints also apply to the correction launches of `go`.

### D13. It does not wait for #373
Decided: this is measured with real builds.
Why: it is easy to undo by lowering the 8, and a comparison with #373 takes a machine with Flutter and 12 builds.

### D14. What the comments show
Decided: the progress comment still counts groups and moves on as each one is saved; time and tokens are recorded per launch, with its tasks.

## From the issue: Constraints

- C1: the script never forces a push.
- C2: the script never fails or blocks a tool call.
- C3: a branch with checkpoints of an earlier version can still be resumed.
- C4: the developer still runs no `git commit` and no `git push`.

## From the issue: Code pointers

- `scripts/lib/task-groups.mjs`: `SMALL_CHANGE` and `taskGroups`
- `hooks/hooks.json` and `scripts/time-guard.mjs`: the hook that runs before each tool call and finds the build in progress; the new one also needs the decision of the build, which `go` does not leave in the progress folder today
- `scripts/checkpoint.mjs` and `scripts/lib/rescue-work.mjs`: the safe commit, the push and the tasks no commit names
- `scripts/lib/group-progress.mjs`: the group in progress
- `skills/go/SKILL.md` (step 4), `agents/dev.md` and `docs/execution.md` ("Checkpoints and resuming", with its `.es.md` twin)

## From the issue: Verification

- A person compares the time and cost by phase of the next Pipeline builds with `docs/native-comparison.md`.
- A person checks in a cloud build that the checkpoints reach the branch in the middle of a launch. The hook was checked with a subagent in `claude -p` only.

## From the issue: Assumptions

- A1: one launch can build 8 tasks well. It was seen with 7, in one issue.
- A2: fewer launches cost less. It was not measured.
