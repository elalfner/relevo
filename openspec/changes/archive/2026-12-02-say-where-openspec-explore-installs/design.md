# Design

## Context

One constant, `SKILL_INSTALL['openspec-explore']` in `scripts/lib/doctor.mjs`, is the text of the fix that `doctor` shows and the `detail` of the install item of `init` and of `init --local` (`init.mjs:415`, `init-local.mjs:97`). `skills/think/SKILL.md` and `skills/init/SKILL.md` repeat the command in prose, and four doc pages mention it. `doctor` and `init` already search `~/.agents/skills` (`defaultSkillDirs`), so detection works on 2.x. See proposal.md for why.

## Goals / Non-Goals

**Goals:**
- One wording, written once in the constant and reused, and the same facts in the skills and the docs.
- A text that is true for OpenSpec 1.13.2 and later.

**Non-Goals:**
- Detecting the installed OpenSpec version to choose a shorter text.
- Passing `--scope` to OpenSpec.

## Decisions

### D1. One text for every version
Decided: the text states both behaviours: "OpenSpec 1.x writes the skill into the project's `.claude/skills`; OpenSpec 2.x writes it into `~/.agents/skills`, for every project on this machine, unless you add `--scope project`".
Why: `doctor` runs when the tool may be missing or old, and the text is read before the command is run; the person knows their version better than the script can say.
Discarded: reading `openspec --version` to print only the matching half (more code and a second source of truth for a sentence).

### D2. Reuse the constant, change no code path
Decided: change the string; the places that already use it (`doctor` fix, `init` detail, `init --local` detail) pick it up, and `init.mjs` keeps `command: 'openspec init'`.
Why: the issue says texts only.
Discarded: a second constant for the offer (two sentences to keep in step).

### D3. Skills and docs say it in their own words, with the same three facts
Decided: where `think`, `init` and the docs name this install, they give the two locations and `--scope project`; they do not repeat the whole sentence of the constant.
Why: a skill file is read by a model and a page by a person; the facts must match, the wording need not.

## Risks / Trade-offs

- [`init-local.mjs:97` passes the whole text as the `command` of the item, so the longer text now appears as the "command"] → observed, not changed here: it already did so for the other skills; a test records what is shown, and the command of that item is left to a later issue.
- [A test that matches the old text] → `tests/doctor.test.mjs:95` matches `/openspec init/`, which the new text still contains; the new scenarios assert the new facts.
- [The docs in Spanish drift from English] → both are changed in the same group and the existing parity checks run.
