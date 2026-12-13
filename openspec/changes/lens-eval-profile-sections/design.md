# Design

## Context

`claudeRunner` builds what a reviewer receives at the last moment: `lensText` plus an orchestrator note with the interface rules. `savingRunner` keys a saved call on the call object, which holds `lensText` and the files but not that note. Interface rules already come from running a plugin script against a temporary `relevo.yml`. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** the evaluation gives what a build gives, fails before spending, and never reuses a result obtained with other inputs.

**Non-Goals:** skill paths and review script of the `code` lens; a repository's `.relevo/stacks` overrides (the cases have none); the other seeded cases rejected in the first run.

## Decisions

**The sections come from the script, verbatim.** Run `scripts/stack-profile.mjs --lens <lens>` against the same kind of temporary `relevo.yml` that `interfaceRules` uses, and put its whole output under a heading that names the lens. Alternative: call `resolveProfile` and `lensText` directly; rejected, because a build gives the output of the script and the two could drift.

**Sections are resolved before the estimate.** The notes of every selected case are composed first, so a profile that does not resolve stops the run (exit 1, "nothing was spent") before the confirmation and before any call. The estimate then counts the real prompts. Each stack and lens is resolved once.

**The complete note travels in the call.** It is composed before the runner and hashed with the rest, and the runner sends `lensText` followed by it. This covers the note and the interface rules, which the key misses today. Alternative: add only the sections to `extra`; rejected, because `extra` is one value for the whole run and the note would still be outside the key.

**The priority rule lives in the preamble** (D24 of the issue), worded over "another lens's instructions or profile section". The preamble also says that the sections are part of what those lenses cover.

**One list of models for the run.** `--single-model` narrows the list that the estimate, the run, the report and the printed estimate line all read. Exit 2 for a bad value or for use without `--single-agent`.

**The new cases.** Each is a folder like `code/flutter/state-update-after-await`, with a test file, and a `case.json` whose `finding` matches the words of the defect and not of the fix alone. The good variants are checked against the output of `interface-rules.mjs` for their stack: loading, error and announced states.

## Risks / Trade-offs

- Every saved call runs again after this change → expected; the prompts changed. The pages say so.
- The priority rule may move a finding of a `bugs` case to another category → the four `bugs` cases show it in the paid run (A6).
- A seeded case is easier than a real diff, and these were chosen after one failure → a pass is a signal, not a proof (A3).
- A good variant may still be rejected for something else → the report quotes the reason; the paid run is where it shows.
