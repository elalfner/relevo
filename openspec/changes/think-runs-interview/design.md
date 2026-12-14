# Design

## Context

`think` is a prompt (`skills/think/SKILL.md`) with text assertions in `tests/skill-think.test.mjs`. The required skills are one list, `REQUIRED_SKILLS` in `scripts/lib/doctor.mjs`, which `doctor`, `init` and `init-local` read. `grill-with-docs` is one line: call `grilling` and `domain-modeling`.

## Goals / Non-Goals

**Goals:** run the interview without a manual step and keep control when it ends.

**Non-Goals:** changing how the interview works; touching `.agents/skills`, `skills-lock.json` or the development copy of `grill-with-docs`.

## Decisions

- **`think` invokes both skills itself** (D1 of the issue). Discarded: editing `disable-model-invocation` in the local copy, which helps one machine and an update undoes.
- **`domain-modeling` is invoked before `grilling`**, so the glossary discipline is in place from the first round. The exception that redirects its writes to "To document" is stated in `think` before the invocation, because that skill says to update `GLOSSARY.md` inline.
- **The reserved path stays, per skill** (D4). `think` invokes the one that is invocable and asks for the reserved one. When only `domain-modeling` is reserved, `think` asks for it and starts `grilling` in the same message's turn, so the interview is not lost if the person just answers the questions.
- **Removing `grill-with-docs` from `REQUIRED_SKILLS` is enough** for `doctor`, `init` and `init-local`. Discarded: keeping it as optional (D3), since nothing in Relevo uses it.
- **The reserved-skill detection is not changed**: it already works by name over `REQUIRED_SKILLS`.

## Risks / Trade-offs

- [`think` loses its closing steps after a long interview] → the closing is part of its own section, which says what to do when the interview ends; checked by hand.
- [`domain-modeling` writes a file anyway] → the exception is written next to the invocation and in "Never".
- [Antigravity may not let `think` invoke the two skills (A2 of the issue)] → checked by hand; the reserved path covers a refusal through frontmatter only.
- [Something added to `grill-with-docs` by its author is not inherited] → accepted (A1).
