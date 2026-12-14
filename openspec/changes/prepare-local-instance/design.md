# Design

## Context

See proposal.md. The gate and its retries live in `skills/go/references/qa-run.md`, shared by `go`, `fix`, `review` and `check`. `review` reserves the local instance only at step 2, after its gate; `fix` takes no reservation. The `review` block is validated in `scripts/lib/stack-profile.mjs`. Rules that must not vary live in scripts, not in the skills.

## Goals / Non-Goals

**Goals:** make "was it agreed to, has the diff changed, is there a notice" decisions of a script, so the two skills cannot drift.

**Non-Goals:** knowing anything about migrations or a backend; a security boundary (the guard is the person reading the command).

## Decisions

### A script owns the preparation

`scripts/local-instance.mjs`, with its logic in `scripts/lib/local-instance.mjs`:

- `status --platform <p> --base <ref> --run <file>`: prints `local_instance`, `prepare` (the command), its `id` (a hash of the text) and `action`: `none` (not declared), `ask`, `run`, `current` (same diff) or `declined`.
- `approve --id <id> --run <file>` and `decline --id <id> --run <file>`: record the answer.
- `run --platform <p> --base <ref> --run <file>`: refuses (exit 4) unless the approved id is the id of the command as it is now; skips when the diff is the one of the last successful run; else runs it from the folder of the platform, prints the tail of its output and records the diff hash on success only.
- `notice --platform <p>`: prints the localized notice, or nothing, from the receipt of the gate: a `test` command that ran and failed, and a local instance.

`--run <file>` lives in the scratch folder, so a yes lasts one run. `run` is started through `long-run.mjs` (a rebuild of a database takes minutes). The diff hash is `treeHash`, the one the gate's reuse already uses, taken after the command ran so that a command that regenerates files does not trigger itself.

Alternative: prose in the skills. Rejected: "ask again when the text changed" and "do not run on the same diff" would be left to the model's memory.

### Where it sits in `qa-run.md`

A new step before the gate, applied only when the calling skill hands over a `<prepare_file>`: `review` and `fix` do, `go` and `check` do not. A failure with no developer change stops; after one, it is treated as `red` with the command's output, without running the gate.

The offer after a red `test` is also there, between the red result and the retry, gated by "the developer has changed no file in this run" (which for `fix` is false before its first gate, so `fix` gets the offer only at its end, after its retries and before `fix-stash.mjs save`; a no given earlier does not remove it). Repeating the gate keeps the same attempt number.

### `fix` asks before the developer

`review` asks right before its gate, as the issue says (D3). `fix` asks before it first launches the developer agent: the developer runs the tests, and a trial with a real session showed it doing so against the outdated instance. It is still before the first gate, and section 0 runs again before each gate, so a migration the developer adds is applied when the diff changed.

### Reservation

Both skills call `reservations.mjs check --kind instance --key <folder of the platform>` before `run`; `take` on a yes, as today. `fix` checks and does not reserve: it has no review state to hold the claim.

### Which project has a local instance

`review.log` starts with `compose:`, or `review.adapter` is `api`, or the stack is a generic `api` adapter, or the stack is `supabase` (D10). A `laravel` project that declares `prepare` is offered it but gets no notice.

### `go` puts the notice in the failure comment

`build_failed` gets an optional line filled with the output of `notice`. In the cloud the comment is the only report anybody reads; the `finding` field is capped and would cut it.

### The data confirmation stays separate

A declared adapter in `precheck` or `verify` still asks its own confirmation at step 2 (data and instance up). Merging the two is not part of this change.

## Risks / Trade-offs

- [The command comes from the checkout under review, so a branch can change it] → shown whole, needs a yes, and a changed text asks again. Same trust as `review.test`.
- [The remote-target refusal is a tripwire: a bare host or an environment file escapes it] → the question asks to confirm the data is not production.
- [The command may leave tracked files modified, which blocks a later `fix`] → the skill compares `git status` before and after and names them; it does not revert them.
- [The notice appears on a `test` that fails for a real defect] → it says "may", offers, and the person can go on.
