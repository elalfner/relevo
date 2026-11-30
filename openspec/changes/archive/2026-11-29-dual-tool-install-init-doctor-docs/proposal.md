# Proposal

## Why

After #231 and #232, Antigravity builds work end to end, but getting there is still Claude-first: `relevo install` stops when `claude` is missing, `/relevo:init --local` hardcodes Claude and a cost limit, `init` and `doctor` emit Claude-only items (`install.plugin-project`, `install.web-hook`, `install.web-plugin-hook`, `plugin.declared`, `plugin.versions`) in Antigravity-only repositories, and a raw `agy plugin install https://github.com/elalfner/relevo` installation, which cannot run (no `.relevo-adapter.json`, unresolved `${CLAUDE_PLUGIN_ROOT}`), is invisible to `doctor`. The docs still say `limits.run_max_tokens` is refused with `claude` and that no full Antigravity build has been tried. Issue #233 (decisions D4 and D15) closes the Antigravity parity milestone by making installation, setup, diagnostics and documentation first-class for both tools.

## What Changes

- **Tool-agnostic `relevo install` (`scripts/lib/cli.mjs`, `scripts/cli.mjs`, `scripts/lib/init-tools.mjs`)**:
  - Detect `claude` and `agy` on the path and accept `--tools claude,antigravity`. With one tool available, install for it; with both in a terminal, ask (both preselected); with both and no terminal, install for both without waiting; with neither, stop naming both tools and their install links, changing nothing.
  - Install Antigravity with the same rendered plugin as `relevo init` (scope `user` → machine, `project` → project; `local` is Claude-only and is refused for Antigravity with the alternatives named). Print the next step (`/relevo:doctor`) for each tool installed.
  - Claude-only behaviour (`relevo install --scope …` with `claude` present and no `--tools`) stays exactly as today (C1).
- **`/relevo:init --local` for Claude, Antigravity or both (`scripts/lib/init-local.mjs`, `scripts/init-local.mjs`, `skills/init/SKILL.md`)**:
  - Ask which tool(s) the person uses; ask `limits.run_max_cost` for Claude, `limits.run_max_tokens` for Antigravity, both for both; write `agent.build` accordingly (`antigravity` only when it is the sole tool) and a `relevo.yml` that validates.
- **Tool-scoped `/relevo:init` and `/relevo:doctor` (`scripts/lib/init.mjs`, `scripts/lib/doctor.mjs`)**:
  - Derive the active tools of a repository: Claude Code when `.claude/settings.json` exists or `agent.build` is not `antigravity`; Antigravity when `agent.build` is `antigravity` or a Relevo Antigravity plugin (rendered or raw) exists for the project or machine.
  - In an Antigravity-only repository, omit the Claude-only plan items and checks; in a dual-tool repository, keep the checks of both tools. Keep the targeted warnings for unapplied `agents.*` fields (C4).
- **Doctor detects a raw `agy plugin install` (`scripts/lib/adapters/install.mjs`, `scripts/lib/doctor.mjs`)**:
  - A Relevo plugin folder for Antigravity (machine or project) with no valid `.relevo-adapter.json`, or whose text still contains `${CLAUDE_PLUGIN_ROOT}`, is a failure that explains why scripts and agents break and gives `relevo init --tools antigravity --scope <scope>` (or `npx @elalfner/relevo init --tools antigravity --scope <scope>`) as the fix.
- **Documentation, English and Spanish (`README*.md`, `docs/install*.md`, `docs/configuration*.md`, `docs/execution*.md`, `docs/security*.md`, `docs/commands*.md`, `docs/pilot-findings.md`)**:
  - Put Antigravity installation next to Claude Code in the README and install page, warn against raw `agy plugin install <url>`, document Gemini 4 defaults, `agents.claude` / `agents.antigravity`, coexisting limits and `go --local --agent`, and correct statements made stale by #232.
  - Record live local and cloud Antigravity E2E outcomes on `agy 1.5.18` in `docs/pilot-findings.md`, and change `docs/security*.md` only for controls verified in those runs (C3).

### Out of Scope

- Committing generated Antigravity plugin files or publishing a prebuilt branch (D4, C1).
- Automatic cloud failover between Claude Code and Antigravity in GitHub Actions.

## Capabilities

### New Capabilities
<!-- None: all changes extend existing capabilities. -->

### Modified Capabilities
- `plugin-distribution`: `relevo install` detects and installs for Claude Code, Antigravity or both without requiring `claude`; `doctor` fails on a raw `agy plugin install` of Relevo with the exact replacement command.
- `init-doctor`: `/relevo:init --local` lets the person choose the tool(s) and asks the matching limits; `init` and `doctor` scope Claude-only items and checks to repositories where Claude Code is active, and check both tools in a dual-tool repository.
- `documentation`: the README and the install, configuration, execution, security and commands pages describe the Antigravity flow, coexistence and verified guarantees in both languages, and the pilot findings record the live E2E runs.

## Impact

- **CLI & installer**: `scripts/cli.mjs`, `scripts/lib/cli.mjs`, `scripts/lib/init-tools.mjs`, `scripts/lib/adapters/install.mjs`.
- **Setup & diagnostics**: `scripts/lib/init-local.mjs`, `scripts/init-local.mjs`, `scripts/lib/init.mjs`, `scripts/lib/doctor.mjs`, `scripts/doctor.mjs`, `skills/init/SKILL.md`, `skills/doctor/SKILL.md`.
- **Docs**: `README.md`, `README.es.md`, `docs/install*.md`, `docs/configuration*.md`, `docs/execution*.md`, `docs/security*.md`, `docs/commands*.md`, `docs/pilot-findings.md`, `CHANGELOG.md`.
- **Tests**: `tests/cli.test.mjs`, `tests/init-tools.test.mjs`, `tests/init-local.test.mjs`, `tests/init.test.mjs`, `tests/doctor.test.mjs`, `tests/doctor-local.test.mjs`, `tests/docs-claims.test.mjs` and the docs parity test.
- **External inputs**: `agy 1.5.18` locally, a sandbox GitHub repository with `GEMINI_API_KEY` for the live cloud run.
- **Depends on**: #231 and #232 (both merged into `dev`).
