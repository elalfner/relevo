# Design

## Context

`scripts/lib/messages.mjs` applies `shorten` (400 characters) to every placeholder value of every template, so `missing` and `next_line` are cut like a log. `plan.mjs` joins the missing points with `; ` and cuts the first open question to 120 characters; `build-preflight.mjs` `missingText` also joins with `; ` although some points contain `; `. The workflow and the `go` skill pass `missing` through as one text (C3).

## Goals / Non-Goals

**Goals:**
- `missing` and `next_line` are never cut; `missing` renders as one bullet per line.
- Every open question is listed whole.
- `finding` and `rescue_detail` keep the cap and its note.

**Non-Goals:**
- The `files` tracker path, the "see the full log" wording, the `go` skill and the workflow template.

## Decisions

- **D1/D2. Exempt the two values from `shorten`.** The final substitution step in `messages.mjs` already lists values that skip `shorten`; add `missing` and `next_line` there. Alternative: raise the cap, rejected because a large case loses points again.
- **D3. Line break is the separator.** Producers join with `\n`. In the `needs_spec` kind the renderer splits `missing` on line breaks, drops empty lines, and renders each as `- point` under `What is missing:` / `Qué falta:` (the label line has no inline value, so the template is `What is missing:` followed by `{{missing_list}}`). No line break means one point. This keeps old callers working (C3).
- **D4/D5. Open questions.** `plan.mjs` maps every entry of `parsed.openQuestions` to `an answer to the open question "<question>"` with the list marker stripped and no cut; the clarification marker point stays separate.
- The `reason` (`ambiguous`/`missing`) logic is unchanged.
- The requirement "Hand-off message content" in `issue-lifecycle` is updated (C1).

## Risks / Trade-offs

- A very long comment could exceed the GitHub limit of 65536 characters; accepted, as the points are the input of the spec writer.
- A point that itself contains a line break would split into two points; the producers write single-line points.
