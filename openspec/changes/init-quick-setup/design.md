# Design

## Context

`init` is a skill (`skills/init/SKILL.md`) that gathers answers into a JSON file and calls `scripts/init.mjs plan|apply`; `apply` can skip the branch rules (`skipItems`) because they need the workflows on the default branch. `suggestedLimits` and the credential detection already exist in `scripts/lib/init.mjs`. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** one conversation from `/relevo:init` to a configured repository; every default and write named before the yes.

**Non-Goals:** changing `--local`, the interface of `plan` and `apply`, the wording of the `--full` questions, or touching the model credential.

## Decisions

- **Flow lives in the skill, detection in a script.** The quick setup is a rewrite of `SKILL.md` that builds the answers file itself from defaults. Stack detection is a pure function in `scripts/lib/` (with a CLI entry such as `init.mjs detect`) so it can be tested; `plan` and `apply` do not change. Alternative: a new `plan --quick` flag, rejected by constraint C1.
- **Commit and push via the skill with explicit paths.** `apply` first with `--skip protection,push-scope`, then `git add -- <created paths>` (never `-A`), commit, push; then `apply` again for the rules. The created paths come from the plan. A refused push falls back to the manual path (C10).
- **Fix loop.** `doctor` once; apply only the items `plan` already offers as "will do" (labels, workflows, ignore line, rules); `doctor` again; stop. `manual.*` items and secrets go to "what is left to you" (C2, C6).
- **Empty team.** `doctor.mjs` and `status.mjs` treat `team.members: []` with `review.mode: none` as valid and emit no capacity warning (C4).
- **`--full`** keeps today's questions then joins the same execution.
- **Stage output.** Stage lines are printed by the skill; raw output is shown only on failure (C8).

## Risks / Trade-offs

- Pushing to the default branch is more invasive than today → named in the summary, refused pushes fall back to manual.
- A wrong stack guess → confirmation question, and `--full` as the way out.
- Merge conflicts with #303 and #298 in `SKILL.md` → keep the rewrite in distinct sections.
