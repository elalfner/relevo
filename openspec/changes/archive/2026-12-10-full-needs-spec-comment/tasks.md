# Tasks

## 1. Messages

- [x] 1.1 In `scripts/lib/messages.mjs`, skip `shorten` for `next_line` and for the missing list; keep it for `finding` and `rescue_detail`
- [x] 1.2 Render `missing` of `needs_spec` as one `- ` line per point (split on line breaks, no empty lines), in English and Spanish; text with no line break is one point
- [x] 1.3 Tests in `tests/messages.test.mjs`: list in both languages, a long missing with no "truncated", a long next step for `needs_spec` and `build_failed` in both languages, a point with `; `, one text with no line break, and the 400-character cut still applied to `finding` and `rescue_detail`

## 2. Producers

- [x] 2.1 In `scripts/lib/plan.mjs`, list every open question whole (marker stripped, no 120 cut), keep the clarification marker as its own point, and join `missing` with a line break
- [x] 2.2 In `scripts/lib/build-preflight.mjs`, make `missingText` join the findings with a line break
- [x] 2.3 Tests in `tests/plan.test.mjs` and `tests/build-preflight.test.mjs`: several open questions, a long question, question plus marker, a point with `; ` stays one line

## 3. Specification

- [x] 3.1 Run `openspec validate full-needs-spec-comment` and the full test suite
