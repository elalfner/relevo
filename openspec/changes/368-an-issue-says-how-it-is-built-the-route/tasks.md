# Tasks

## 1. The route line and the planners

- [x] 1.1 Add `scripts/lib/issue-route.mjs` as in design.md, with tests in `tests/issue-route.test.mjs` (no line, both values, a bad value, two lines, fenced code ignored, together with `Model:`).
- [x] 1.2 Make the check of the issue fail on the route problems (`scripts/lib/issue-check.mjs`), add the optional line to `templates/issue.md` (with its placeholder in `PLACEHOLDERS`), with tests.
- [x] 1.3 Put `route`, `route_source` and `qa_retries` in the `start` decision of `scripts/lib/plan.mjs` and `scripts/lib/plan-files.mjs`, send an invalid line back as `needs-spec`, and add `--route` to `scripts/go-plan.mjs` (validated first, refused in the cloud), with tests, including that changing the line changes the issue hash.

## 2. The runners and the skill

- [x] 2.1 Add `--route` to `scripts/go-where.mjs` and to `scripts/go-local.mjs` and `scripts/lib/go-local.mjs` (validate before anything, pass it in the prompt, print the route before the run starts), with tests.
- [x] 2.2 Update `skills/go/SKILL.md` (argument hint, pass `--route` to the scripts, say the route before it starts, the Direct build) and `skills/go/references/qa-run.md` where it needs it, with a test that reads the skill for the scenarios of the Direct build.

## 3. Documentation

- [ ] 3.1 Write the documentation of `design.md`, heading "Documentation from the issue", exactly as given: the entries in `GLOSSARY.md` and the decision record `docs/adr/the-route-of-a-build-is-a-line-of-the-issue.md`.
