# Design

## Context

QA is already independent of the build. `skills/go/references/qa-run.md` is read by `go`, `fix` and `review`, and the work is done by scripts that do not need a specification: `validation-gate.mjs` (needs `--base` and the platform), `lens-plan.mjs`, `qa-aggregate.mjs`, `receipt-check.mjs`. The agents `qa-security`, `qa-bugs` and `qa-code` already work on `git diff` against the base. What ties QA to a build is only the inputs that the reference names (the change folder, the issue file) and the `openspec` read commands in the prompts.

## What reading the code showed

- **Gate and aggregation: no change needed.** They take a base ref, a platform and report files.
- **`lens-plan.mjs`** decides `interface` from `--text-file <issue_file>`. With no issue it must take the text the person gave, or an empty file, and fall back to the changed paths to see whether screens are touched. This is the one script to adapt.
- **Platform:** `platform-of.mjs` reads an issue. `check` needs to resolve it from the changed paths against `relevo.yml`, and ask when two platforms match.
- **`qa-spec`** is the only agent that is useless without a specification; it is skipped.
- **`qa-security`, `qa-bugs`, `qa-code`** list the change directory among their inputs and allow two read-only `openspec` commands. Their protocols read the diff; the change directory is context. They must accept its absence. `qa-interface` also uses `issue_file` and the design manifest, both optional.
- **`qa-code`** already reviews "weak tests", so the regression test rule fits its lens and does not need a new agent.

## Decisions

1. **`check` is a skill that reuses `qa-run.md`.** It is the fourth consumer, after `go`, `fix` and `review`. The reference gets one paragraph: the change folder and `<issue_file>` are optional, and with neither the `spec` lens is skipped and no `openspec` command runs. Alternative: a new copy of the QA steps. Rejected: two copies would drift, and the aggregation rules (hard rules, `bugs` mode) must be the same.
2. **Read-only by construction.** `check` never launches `relevo:dev`, so the retry branch of the reference is unreachable. It passes no `<qa_log>`, as `review` does, because nothing is retried. The receipt is written under `.relevo-receipt/`, which git ignores. New files are made visible to the diff with `intent-to-add.mjs`, which changes the index: `check` must not use it. Instead the gate and the lenses see untracked files through `git diff` of the working tree plus the list of untracked files; this is the open point below.
3. **The base branch** is the base of `relevo.yml`, and the diff is the committed branch plus the working tree. Nothing to review when it is empty.
4. **The text of the change** is optional input: free text or an issue number read through the tracker. It goes to the lenses as data, in the same place as `issue_file` today. A bug fix is recognised from that text, from the branch name or from the commit messages (`fix`, `bug`, `hotfix`).
5. **The regression rule lives in the `code` lens**, with the flag "this change fixes a bug" given by the orchestrator. Only `check` gives it today; `go` and `fix` would have to give it for the rule to apply there. It is a finding, not a gate, so a person can still ship a text-only fix.
6. **No automatic verdict beyond QA.** `check` does not label or move any issue; the output names what a person may do next (fix and run `check` again, open a pull request).

## Risks and open points

- **The index (settled while implementing).** `intent-to-add` stages empty entries so that new files appear in a diff, and `check` promises not to change the index. Neither option considered was needed: `scripts/check-scope.mjs` lists the files git does not track yet, and `check` stops before the gate when there are any, asking the person to commit them or run `git add -N`. It fails closed rather than review a diff that leaves a file out without saying so. A test proves that the status and the index are the same before and after.
- **Cost.** Three or four lenses plus the gate is cheaper than a `go` but is not free; the output says which lenses ran.
- **A false sense of safety.** `check` does not review conformance to a specification and does not replace a person; the report says so.
- **Unknown platform.** A monorepo with several platforms needs the person to name one; `check` asks.

## Out of scope

A fast path that builds as well as verifies, the `/think` triage, and a mode that keeps specifications outside the repository.
