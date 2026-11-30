# Design

## Context

See proposal.md for motivation. Relevant current state, observed in the code on `dev` after #231/#232:

- `execute()` in `scripts/lib/cli.mjs` refuses every non-`doctor` command when `has('claude')` is false; `scripts/cli.mjs` only asks for a scope when `claude` is present.
- `runInit()` in `scripts/lib/init-tools.mjs` already installs Antigravity through `installAntigravity()` (`scripts/lib/adapters/install.mjs`) for the `project` or `machine` scope; `relevo update` already re-renders recorded plugins.
- `findRecords()` / `adapterFacts()` only see folders that hold a `.relevo-adapter.json` with `tool: antigravity`, so a raw `agy plugin install <url>` (copied into `~/.gemini/config/plugins/relevo/`, no record, `${CLAUDE_PLUGIN_ROOT}` left in the text) is invisible.
- `planLocalInit()` / `renderLocalConfig()` in `scripts/lib/init-local.mjs` always ask `cost` and write `limits.run_max_cost`; `skills/init/SKILL.md` says "the agent is Claude".
- `planInit()` (`scripts/lib/init.mjs`) always pushes `install.plugin-project`, `install.web-hook`, `install.web-plugin-hook` and `install.restricted-deny` (Claude) items; `runChecks()` (`scripts/lib/doctor.mjs`) always runs `pluginDeclaredChecks`, `restrictedChecks` (Claude part), web-hook checks (remote sessions) and `plugin.versions` (`claude plugin list`).
- `antigravityAgentDiagnostics(config)` already produces the targeted warnings for unapplied `agents.*` fields (C4); this change keeps it.

## Goals / Non-Goals

**Goals:**
- One pure function decides which tools a repository uses, shared by `init` and `doctor`.
- `relevo install` reuses `runInit()` for Antigravity so there is a single rendering path.
- Every Claude Code-only path stays byte-for-byte compatible (C1).

**Non-Goals:**
- No change to how the plugin is rendered or to the cloud workflow templates.
- No new configuration keys.

## Decisions

### D1. `relevo install` becomes tool-aware by delegating to `runInit`
`parseArgs` accepts `--tools` for `install`. A new pure `resolveInstallTools({ given, has, interactive })` returns `{ tools }`, `{ ask: true, preselected }` or `{ error }`:
- `--tools` given → those tools; any whose command is missing → error naming it and its link (no partial install).
- none given: `claude` only → `['claude']` (today's path, unchanged output); `agy` only → `['antigravity']`; both → ask in a terminal (both preselected), otherwise `['claude', 'antigravity']` with a printed reason; neither → error naming Claude Code (https://code.claude.com/docs) and Antigravity CLI (https://antigravity.google/docs/getting-started?tab=cli).

When the tools are exactly `['claude']`, `execute({ command: 'install' })` runs as today. Otherwise the install scope maps to `runInit` (`user` → `machine`, `project` → `project`) and `local` with Antigravity is an error before anything runs. The scope list hides `local` when Antigravity is among the tools. `runInit`'s trailing `/relevo:init` note stays for `init`; `install` ends with the per-tool "run /relevo:doctor" lines that both paths already print.

*Alternative considered*: make `install` an alias of `init`. Rejected: `install` has the `local` scope and its output is relied on by Claude Code users and tests (C1).

### D2. Active tools are derived, not configured
New pure `activeTools({ claudeSettings, agentBuild, antigravityPlugins })` in `scripts/lib/doctor.mjs` (exported for `init.mjs`) returns `{ claude, antigravity }`:
- `claude` = `.claude/settings.json` exists, or `agentBuild !== 'antigravity'` (a missing `relevo.yml` counts as Claude, preserving today's behaviour).
- `antigravity` = `agentBuild === 'antigravity'`, or any Relevo Antigravity plugin folder (rendered or raw) for the project or machine.

`gatherFacts` stores it as `f.tools`. Claude-only items/checks are gated on `f.tools.claude`: `install.plugin-project`, `install.web-hook`, `install.web-plugin-hook`, `install.restricted-deny` (Claude part) in `planInit`; `plugin.declared`, `web.openspec-hook`, `web.plugin-hook*`, Claude `restricted.denial*` / `restricted.settings`, `plugin.versions` in `runChecks`. `restricted.versioned` (git history) applies to every tool and stays. Antigravity checks (`adapters.antigravity.*`, `agents.settings`, raw-install) run when `f.tools.antigravity`.

*Alternative considered*: a new `tools:` key in `relevo.yml`. Rejected: D15 asks to scope by what is "present or declared", and a new key would be one more thing to keep in sync.

### D3. Raw installation detection lives next to the record logic
`scripts/lib/adapters/install.mjs` gains `rawInstallFacts({ root, home })`: for each of `pluginDirFor('project')` and `pluginDirFor('machine')` that exists, report `{ scope, dir, reason }` when the record is missing/invalid (`reason: 'no-record'`) or when any text file (`.md`, `.json`, `.mjs`, `.yml`) contains the literal `${CLAUDE_PLUGIN_ROOT}` (`reason: 'unresolved-root'`). Only folders whose `plugin.json` names Relevo count, so an unrelated plugin named the same way is not misjudged. `doctor` turns each into `fail('adapters.antigravity.raw.<scope>', …)` with the fix `relevo init --tools antigravity --scope <scope>` (or `npx @elalfner/relevo init --tools antigravity --scope <scope>`). `installAntigravity` already uninstalls/overwrites the folder, so the fix needs no `--force` (a folder with no record has no "edited" files).

### D4. `init --local` answers gain `tools` and `tokens`
`answers` = `{ platforms, tools: ['claude'|'antigravity'…], cost?, tokens?, language }`. A missing `tools` defaults to `['claude']` so existing answer files keep working. Questions: `cost` when `claude` ∈ tools, `tokens` when `antigravity` ∈ tools. `renderLocalConfig` writes `agent:\n  build: antigravity` only when Antigravity is the sole tool, and `limits.run_max_cost` / `limits.run_max_tokens` for the tools chosen; the generated text is validated with `loadConfig` as today. The skill suggests 5 USD and 2,000,000 tokens (the template's commented value). An existing `relevo.yml` is never rewritten (unchanged idempotency).

*Assumption recorded*: with both tools `agent.build` stays `claude`, the default, because the cloud is out of scope for a local project and #232 lets `go --local --agent antigravity` use the token limit.

### D5. Docs follow verified behaviour only
Docs are updated in the same task group as the behaviour they describe; `docs/pilot-findings.md` and the Antigravity parts of `docs/security*.md` are updated only after the live runs (C3). `tests/docs-claims.test.mjs` gets assertions that no page says a limit is "refused" with the other agent and that the install pages mention `relevo init --tools antigravity` and warn against `agy plugin install https://github.com/elalfner/relevo`.

## Risks / Trade-offs

- [A Claude Code user with `agy` also installed now gets Antigravity installed non-interactively by `relevo install`] → the output names both tools and the reason; `--tools claude` restores the old behaviour; documented in the install page and CHANGELOG.
- [`.claude/settings.json` present only for unrelated settings marks Claude as used in an Antigravity repo] → acceptable: D15 scopes by what is present, and the warnings are the existing, accurate ones.
- [Scanning plugin folders for `${CLAUDE_PLUGIN_ROOT}` costs time] → only the two Relevo folders and text files are read; doctor is read-only.
- [The live cloud run depends on a sandbox repository and a `GEMINI_API_KEY` quota] → it is the last task, and an unexercised control is recorded as such rather than claimed.

## Migration Plan

No data migration. Existing `relevo install` invocations on Claude-only machines behave identically. Raw Antigravity installations start failing `doctor` with the replacement command; running it fixes them. Rollback is reverting the release.
