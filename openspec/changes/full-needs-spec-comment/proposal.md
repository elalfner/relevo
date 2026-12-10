# Proposal

## Why

When an issue goes back to `needs-spec`, the comment cuts "What is missing" and the next step line at 400 characters, and the open question at 120. The spec writer then runs `/relevo:issue <n>` or `/relevo:think #<n>` without knowing everything that is wrong, and the comment points to "the full log" although it links none (issue #276).

## What Changes

- "What is missing" of the `needs-spec` comment is shown whole, as a list with one point per line, in English and in Spanish.
- The next step line is shown whole in every message kind, `build_failed` included.
- The open question is quoted whole, and every open question of the body is listed, one point each.
- The detail values (`finding`, `rescue_detail`) keep the 400-character cap and its "truncated; see the full log" note.
- The producers of `missing` (the plan and the build preflight) separate the points with a line break instead of `; `. A text with no line break is one point.

## Capabilities

### New Capabilities

### Modified Capabilities
- `issue-lifecycle`: the requirement "Hand-off message content" says that "What is missing" and the next step line are never cut, and that "What is missing" is a list.

## Impact

- `scripts/lib/messages.mjs`: `shorten` and the `needs_spec` template values.
- `scripts/lib/plan.mjs`: builds `missing` with line breaks, lists all open questions, no 120-character cut.
- `scripts/lib/build-preflight.mjs`: `missingText` joins the findings with a line break.
- `tests/messages.test.mjs`, `tests/plan.test.mjs`, `tests/build-preflight.test.mjs`.
- Out of scope: the `files` tracker path (`plan-files.mjs`, the 80-character cut in `issue-check.mjs`), the "see the full log" wording, the `go` skill (`skills/` is protected) and `templates/workflows/relevo-go.yml`.
