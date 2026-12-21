## Why

`/relevo:init` asks about roles, review mode, language, limits, runners, linked repositories and the agent, which someone who is only starting cannot judge, and it needs a second run because the branch rules need the workflows on the default branch first. Issue #341.

## What Changes

- `/relevo:init` becomes the **quick setup**: it detects the stack, asks one confirmation, shows one summary, takes one yes and finishes on its own.
- Stack detection is new: shipped stacks from project files; `pyproject.toml`, `go.mod`, `Cargo.toml`, `Gemfile` and `pom.xml` propose `.relevo/stacks/<stack>.md`; several stacks in different folders get one list and one yes; nothing detected asks what the project is.
- Defaults without questions: `team.members: []`, `team.spec_writer: null`, `review.mode: none`, `language` of the person, agent `claude`, limits 100 turns and 5 USD (API key) or `none` with `concurrent_agents: 1` (subscription). The run ends with an "Assumed values" block.
- After the yes, `init` shows stage lines only, commits only the paths it created, pushes to the default branch, applies the branch rules, runs `doctor`, fixes once what it knows how to fix, runs `doctor` again and lists what is left to the person. If the push is refused it takes today's manual path.
- Today's questions move to `/relevo:init --full`, which executes the same way afterwards.
- `doctor` and `status` raise no warning for an empty team with `review.mode: none`.
- Glossary entries (Quick setup, Full setup, Assumed values), an ADR, and the docs in English and Spanish.
- No breaking change: `--local`, `init.mjs plan` and `init.mjs apply` keep their interface and a valid `relevo.yml` still skips the questions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `init-doctor`: the requirements where `init` asks questions or a yes per install move to `--full`; new requirements for the quick setup, its defaults and the self-finishing run.

## Impact

`skills/init/SKILL.md`, `scripts/init.mjs`, `scripts/lib/init.mjs`, `scripts/lib/doctor.mjs` (stack detection, empty team), `scripts/lib/status.mjs` (capacity), `scripts/lib/next-step.mjs`, `tests/init.test.mjs`, `GLOSSARY.md`, `docs/adr/`, `docs/get-started*.md`, `docs/configuration*.md`. It may conflict in `skills/init/SKILL.md` with #303 and #298.
