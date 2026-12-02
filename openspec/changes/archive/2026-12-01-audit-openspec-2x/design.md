# Design

## Context

The plugin calls the OpenSpec CLI from `scripts/`, `skills/`, `agents/` and `templates/` (about 19 uses of `instructions`, 12 of `status`, 9 of `archive`, 8 of `validate`, 6 of `list`, 5 of `new change`, 2 of `show`, plus `context`) and reads fields of its JSON output (`artifactPaths`, `applyRequires`, `changeRoot`, `isPlanningComplete`). The workflows install `@fission-ai/openspec@1.14.3`; the local binary is 2.2.0. See proposal.md for why.

## Goals / Non-Goals

**Goals:**
- A report that covers every command and every JSON field the plugin reads, each with a verdict.
- A report that lets each breakage become its own issue and lets the pin be decided.

**Non-Goals:**
- Fixing, or proposing the fix of, anything found.

## Decisions

### D1. Inventory from the plugin, not from the OpenSpec docs
Decided: build the list by searching the plugin sources for `openspec <command>` and for the JSON fields read from each output, then check each against 2.2.0.
Why: the question is what the plugin depends on, and a docs-first list would miss a field the plugin reads that the docs do not stress.
Discarded: reading the 2.0.0 changelog and checking only what it lists (it misses silent shape changes).

### D2. Run each command for real in a scratch directory
Decided: install OpenSpec 2.2.0 and, for comparison, 1.14.3 under the scratchpad, `openspec init` a scratch project there, and run every command with the flags the plugin uses on both, diffing the JSON shapes (keys and types).
Why: only a side-by-side run shows a changed field that does not fail. The repository's own `openspec/` is not touched.
Discarded: running against this repository (it would create changes in it).

### D3. Find the naming rule by bisecting versions
Decided: try `openspec new change 241-x` on 2.2.0, 2.0.0 and the last 1.x, then bisect the releases between the last version that accepts it and the first that refuses it; confirm with its release notes.
Why: the issue asks for the exact version that introduced the rule.

### D4. The report is one comment on #241
Decided: a table, one row per command or output, with columns command or field, status (compatible, changed, broken), evidence and the replacement if any; compatible rows stay in. Posting it is the only outward action.
Why: the issue says the report is a comment, and each breakage is opened as an issue by the person afterwards.

## Risks / Trade-offs

- [A command used only on a path the audit does not exercise] → the inventory of D1 lists every call site, and a call site that cannot be run in a scratch project is reported as not exercised.
- [The scratch project differs from a real Relevo repository] → run the commands also on a copy of this repository's `openspec/` in the scratchpad.
- [2.2.0 moves again before the pin is decided] → the report names the exact version it ran against.
