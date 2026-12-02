# Design

## Context

Step 1 of `skills/review/SKILL.md` merges the base and, whenever the merge "brought in changes", follows `skills/go/references/qa-run.md` with the gate and every active lens. The files-project section already runs only the gate when the merge brought nothing. `go` already treats conflicts only in generated files as clean when it integrates the base. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- Decide in step 1 whether the lenses run, by who wrote code in the synchronisation.
- Tell the person what was checked.

**Non-Goals:**
- A setting for the behaviour, detecting commits that never passed QA, or changes to how `go` or `fix` run QA.

## Decisions

- **The trigger is a file written by the developer agent.** The lenses run only if the integrate agent wrote at least one file (conflict resolution, or a retry fix); a clean merge, a generated-only conflict rebuilt by the project tool, and a pull alone run section 1 of `qa-run.md` (the gate) only. Alternative: run lenses when the base touched files of the branch; rejected, shared files would trigger it often.
- **The base is merged with `scripts/integrate-base.mjs`, as `go` does.** It already resolves a conflict only in `integration.generated` files with `integration.regenerate`, handles a files project, and leaves the tree untouched on `conflict`. `review` then runs `git merge --no-edit` to bring the conflict into the tree and keeps the existing developer-agent flow. Alternative: detect generated files in `review` by hand; rejected, it duplicates `go`. Before this the raw `git merge` plus `conflict-scope.mjs --handoff` had no path for generated-only conflicts.
- **Fixed behaviour, no setting.** Nobody asked for one and it would need documentation and tests.
- **One line after a clean merge:** base merged, gate green, lenses not run again.
- **Red gate without agent code:** no lens, tell the person to run `/relevo:fix`, issue stays `built`. If a retry then writes files, the gate and lenses run with `qa.retries`.
- **Files project:** the existing "gate only" branch generalises to this rule; `record-gate` still runs after a green gate.
- **Micro-fix unchanged:** it is new unreviewed code.

## Risks / Trade-offs

- A clean merge can interact badly with the branch without a conflict → the gate and the tests check the merged result.
- Commits that never passed QA reach the person untouched by lenses → covered by a separate issue; until then they are not sent to the lenses.
