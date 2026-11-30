# Proposal

## Why

Each Relevo agent starts with a large context before it reads anything of the change (issue #228 reports about 55,000 tokens), and nobody knows what it is made of. A later decision to reduce it must rest on measured facts, not on the unchecked guess that tools and skills are most of it.

## What Changes

- `docs/pilot-findings.md` gets a dated section: how many tokens each of the six agents (`dev` and the five QA lenses) starts with, how it was measured, how many tokens belong to each part that could be told apart, and how many stay unexplained.
- For each part that is a candidate to be reduced, the section says the saving measured and what could stop working without it. When closing tools saves nothing measurable, it says so.
- The section ends with what, if anything, is worth changing. Nothing is changed.

No agent, tool list, model, skill, script of the plugin or workflow template changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `documentation`: a new requirement for the record of the starting context of the agents.

## Impact

- `docs/pilot-findings.md` and one test of the documentation. `CHANGELOG.md` is not touched: nothing a user installs changes.
- The measurement spends model usage (short runs on a fictional project) and one build in the sandbox from a throwaway branch.
- No new dependency. The measuring scripts are throwaway and are not committed.
