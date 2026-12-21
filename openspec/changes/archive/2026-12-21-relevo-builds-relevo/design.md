# Design

## Context

Profiles live in `stacks/<stack>.md` (front matter plus a body) and are validated by `scripts/lib/stack-profile.mjs`; `vue.md` is the model. The platform whose `path` is the longest prefix of a mentioned path decides the profile (existing behaviour of `platform-of.mjs`). Review adapters are not part of this change.

## Goals / Non-Goals

**Goals:** profiles `node` and `astro`; `relevo.yml` from `templates/relevo.yml`; `website/CLAUDE.md`; tests and bilingual docs.

**Non-Goals:** full Astro hygiene (D19), a review adapter for `astro/web`, per-platform QA rules, protecting `CLAUDE.md` at any depth, the site itself.

## Decisions

- `node` commands: `analyze` omitted (no linter in this repository), `test: npm test`, no `format`. A profile without `analyze` must be accepted by the gate; verified in tests.
- `astro` commands: `analyze: npx --no-install astro check`, `test: npm run build`. Separate from `vue` because it checks a static build.
- `relevo.yml` is written by hand if `/relevo:init` cannot run in a web session; it is checked with `validate-config.mjs`.
- `website/CLAUDE.md` is created by a person (this session), as a file in `qa.rules_from` is protected from unattended builds.

## Risks / Trade-offs

- `/relevo:doctor` may warn that the `website` folder or the CI secret is missing; these warnings are true and left visible.
- `astro/web` has no review adapter, so `/relevo:review` stops for it until a later issue.
