# Design

## Context

The `start` decision of the planner (`scripts/lib/plan.mjs`, `scripts/lib/plan-files.mjs`) carries what the run needs, and the skill `skills/go` follows it, in the cloud (`--decision`) and on a machine. The line `Model:` (`scripts/lib/issue-model.mjs`) is the pattern for a line of the issue.

## Decisions of this design

- `scripts/lib/issue-route.mjs` exports `ROUTES`, `parseIssueRoute(body)` -> `{ route, problems }` (fenced code is not read), `routeFlagProblem(value)` and `applyRoute(body, flag, retries)` -> `{ route, route_source, qa_retries }` where `route_source` is `flag`, `issue` or `default`, and `qa_retries` is 0 for `direct`.
- The check of the issue reports the route problems as problems. The planner of GitHub adds them to the missing parts of the spec gate (`needs-spec`); the files planner already runs the check.
- Both planners put `route`, `route_source` and `qa_retries` in the `start` decision. A decision with `qa_retries: 0` already gives one gate run, one pass of each lens and the failure path "QA rejected after the retries", whose next step is `/relevo:fix`: no new failure path.
- `go-plan.mjs --route <value>` overrides the line. It is validated before anything is read and refused with `--place cloud`. `go-where.mjs --route <value>` validates it too, since it is the first script of a run. `go-local.mjs <n> --route <value>` validates it, passes it in the prompt, and prints the route before the run starts.
- The skill: for `route: "direct"` there is one `relevo:dev` launch in build mode with all the pending tasks (no groups, no replicas), one checkpoint `1/1`, then step 5 unchanged. It says the route before it starts.
- The workflow files do not change: the decision carries the route.

## Assumptions

- The route is not stored on the branch: a later resume without `--route` follows the line of the issue.
- A files project reads the same line.

## From the issue: Decisions

### D14. Two builds, named by how they build
Decided: **Pipeline build** is the build of `go` with an agent per group, the gate, the five lenses and the retries; **Direct build** is the build in one step with the gate and each lens once; **Local build** stays for where a build runs.
Why: "local" says where a build runs and not how, so it cannot tell the two apart.
Discarded: calling the short one a fast path or a quick build (it sounds like less review, and no lens is turned off).

### D15. The route is a line of the issue
Decided: the route is the line `Route: direct` in the text of the issue, with no comment and no label.
Why: the labels of Relevo are states of the lifecycle and a comment goes stale when the text changes; the line travels with the approved text, and changing it withdraws the approval, as the `Model:` line does.
Discarded: a label of route (a third dimension among the states), a comment (it can disagree with the text).

### D18. A Direct build in the cloud has one launch and one pass
Decided: one developer launch builds all the tasks, then the gate and each active lens run once, with no automatic retry; a rejection ends as a failed QA.
Why: it is the work of `apply` and `check`, done without a person to launch them.
Discarded: a Direct build that is only on a machine (the cloud would have no short route).

### D19. Without the line, the same build as today
Decided: an issue with no `Route:` line is a Pipeline build.
Why: no issue that exists changes.
Discarded: a default of direct (it changes what every existing issue does).

### D20. A run can override the route
Decided: `/relevo:go <n>` on a machine follows the line, says so, and accepts `--route pipeline` or `--route direct` for that run only.
Why: a single test run should not withdraw the approval of the issue.
Discarded: editing the issue to try the other route.

## From the issue: Constraints

- C5: no lens is turned off in either route; a Direct build runs every active lens once.
- C6: a Pipeline build behaves exactly as before for every issue without the line.

## From the issue: Code pointers

- `scripts/lib/issue-model.mjs`: reads the `Model:` line of an issue, the pattern for the `Route:` line.
- `scripts/lib/issue-check.mjs`: where the check of an issue reads those lines.
- `scripts/go-plan.mjs`: plans the build and carries the decision to the run.
- `skills/go/SKILL.md`: the build, in the cloud and on a machine.
- `skills/go/references/qa-run.md`: the gate and the lenses of a build.
- `templates/issue.md`: the template that lists the optional lines.

## From the issue: Assumptions

- A4: `check` can only be launched by a person today, so the cloud needs its own run of the lenses; it reuses the scripts of the gate and the lenses.

## Documentation from the issue


- Add these entries to `GLOSSARY.md`, under its existing heading, after the existing ones, exactly as written. They are vocabulary only; nothing else in that file changes.

**Pipeline build**:
The build of `go`: an agent for each group of tasks, the validation gate, the five QA lenses and the retries.
_Avoid_: full build, normal build

**Direct build**:
The build in a single step, with the validation gate and each QA lens run once and no automatic retry.
_Avoid_: quick build, fast path, light build

**Route**:
Which of the two builds an issue gets, written as a line of the issue.
_Avoid_: mode, track

- Add this decision record to `docs/adr/`, with no number:

**The route of a build is a line of the issue, not a label or a comment**
The route is the line `Route: direct` in the text of the issue. The labels of Relevo are states of the lifecycle, and the decision about labels already separates the approval from the request to build, so a label of route would be a third dimension among them. A comment goes stale when the text changes. The line travels with the approved text, and changing it withdraws the approval, as the `Model:` line does. Discarded: a label of route and a comment.

