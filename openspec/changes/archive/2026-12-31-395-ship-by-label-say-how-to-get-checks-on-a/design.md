# Design

## Context

`runUnattendedShip` judges the pull request with `shipDecision` and `labelRules`. After merging the base it calls `check(undefined)`, which drops both the approval baseline and the checks baseline. A push with the workflow token does create workflow runs, but they are held (conclusion `action_required`) and have no check runs.

## Decisions

- `ship-github.mjs` gets `heldRuns(gh, repo, sha)`: lists `repos/{repo}/actions/runs?head_sha=<sha>` and returns those whose `status` or `conclusion` is `action_required`. The workflow already grants `actions: write`, which covers reading.
- The approval baseline and the checks baseline are separate. The approval baseline stays as today. The checks baseline is the approved head: from `HEAD`, walk first parents past the commits the ship itself makes (the archive commit, its revert, the merge of the base). `changedOnlySpecs` still guards it, so code never borrows checks. `baselineChecks` may carry its own `oid`, which `shipDecision` reports as `checksOid`.
- One verdict function wraps `labelRules` for every place that calls it, only when there is no App (C2): if the checks do not come from the baseline, and the head is the commit that would be merged (archived) or has no checks, look for held runs; found → `ship_held`, with any other reasons of the decision in the same comment. Else, when `labelRules` says `ship_no_ci` and the approved head (different from the head) had checks → `ship_no_head_ci`.
- When the run pushed the head and it has no checks, poll for held runs for a bounded settle time (option `heldSettleMs`, default 60 s, poll `pollMs`), inside the shared deadline.
- New messages `ship_held` and `ship_no_head_ci`, in English and Spanish.
- C4: correct the header of `templates/workflows/relevo-ship.yml`, `ship_needs_app`, the `ship.app` check of doctor, the comment in `ship.mjs` and the matching paragraphs of `docs/execution.md` and `docs/execution.es.md`. The copy of the workflow installed in this repository is not touched.

## Assumptions

- The workflow token can list the runs of a commit and a held run shows `action_required` (external input marked manual; a person verifies it on a real repository).
- Held runs on a head are any run of that commit waiting for approval, whatever its workflow.

## From the issue: Decisions

### D1. Stop at once when runs are waiting for approval
Decided: the run stops and the comment gives the three steps (open the pull request, approve the workflows, apply `relevo:ship` again when the checks pass).
Why: the person has to act either way.
Discarded: keeping the label and waiting up to the time limit for the approval (it holds a runner).

### D2. A person approves the runs
Decided: the ship run never tries to approve them.
Why: the approval is GitHub's guard against automation starting automation.

### D3. No checks and nothing waiting
Decided: the comment proposes closing and reopening the pull request, and names `/relevo:ship <n>` as the alternative, saying that it merges without checks if confirmed. A repository with no CI keeps today's message.
Why: reopening by hand starts the workflows that listen to `pull_request`, and needs no terminal.
Discarded: proposing `/relevo:ship <n>` as the way to start CI (the specification is already archived, so it pushes nothing); proposing the ship App for this head (nothing pushes to it again).

### D4. One comment for both approvals
Decided: in `peer` and `roles` modes the comment asks for the new review and the workflow approval together.
Why: otherwise the person learns about the second step only after doing the first and applying the label again.

### D5. Required checks without the App stay as they are
Decided: no change.
Why: it is a separate idea.

### D6. `review.ship_without_ci` does not skip held runs
Decided: with `true`, waiting runs still stop the ship.
Why: the checks exist and only wait for a click.
Discarded: merging anyway (it leaves untested a code that has CI).

### D7. The checks of the approved head also count after merging the base
Decided: when the merged head differs from the approved head only under `openspec/` and has no checks of its own, the checks of the approved head count, also after the run merged the base. The pull request review is still asked again in `peer` and `roles` modes, as today.
Why: the code outside `openspec/` is the one already checked.
Discarded: leaving today's behaviour (the run would ask for an approval for code that was already checked).

## From the issue: Constraints

- C1: no code is merged without checks unless the person confirms it.
- C2: with the ship App, behaviour does not change.
- C3: when the merged head differs from the approved head only under `openspec/`, the checks of the approved head count. Every archive commit pushed with the workflow token has held runs, so held runs alone never stop a ship whose approved checks count.
- C4: the texts that say that a push with the workflow token starts no workflow, or that its checks never arrive, are corrected: the header of the ship workflow template, the `ship_needs_app` message and the `ship.app` check of `doctor`.

## From the issue: Code pointers

- `scripts/lib/ship-unattended.mjs`: `runUnattendedShip` calls `check(undefined)` after merging the base, so the approved head is not consulted there; `labelRules` returns `ship_no_ci`.
- `scripts/lib/ship.mjs`: `shipDecision` carries the checks of the baseline only when `archiveOnly`; `baseline` also decides whether a review approval is current.
- `scripts/lib/messages.mjs`: the ship messages, in English and Spanish.
- `templates/workflows/relevo-ship.yml`: the header to correct; the workflow already grants `actions: write`.

## From the issue: Verification

- A person checks on a real repository without the ship App that a pull request updated by the ship run shows **Approve workflows to run**, and that after approving and applying `relevo:ship` again it is merged.

## From the issue: Assumptions

- A1: on #354 (pull request #394, head `7adbbd5`) the runs were waiting for approval. This is inferred from GitHub's documentation and from `ci` and `relevo-review` runs with no jobs; the banner was not seen.
- A2: the workflow token can tell a held run apart, and the run may take some seconds to appear.
- A3: only a conflict under `openspec/` after the archive makes the ship run merge the base branch.

## Documentation from the issue


- Add this entry to `GLOSSARY.md`, under its existing heading, after the existing ones, exactly as written. It is vocabulary only; nothing else in that file changes.

**Workflow approval**:
The permission that a person with write access gives on GitHub so that the held workflow runs of a pull request start.
_Avoid_: approval (on its own)

