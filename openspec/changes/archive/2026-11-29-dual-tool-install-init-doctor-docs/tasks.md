# Tasks

## 1. Tool-agnostic `relevo install`

- [x] 1.1 In `scripts/lib/cli.mjs`, let `parseArgs` accept `--tools` (and `--tools=`) for `install`, validated against `TOOLS`, and add the pure `resolveInstallTools({ given, has, interactive })` of design D1 (given tools with a missing command → error; claude only → `['claude']`; agy only → `['antigravity']`; both → ask in a terminal or both with a reason; neither → error naming Claude Code and Antigravity CLI with their links); update `USAGE`; add cases to `tests/cli.test.mjs` and verify `node --test tests/cli.test.mjs` passes.
- [x] 1.2 In `scripts/cli.mjs` and `scripts/lib/init-tools.mjs`, route `install`: tools exactly `['claude']` → today's `execute` path (output unchanged); otherwise map `user` → `machine`, `project` → `project`, refuse `local` with Antigravity before anything runs, hide `local` from the scope list when Antigravity is chosen, show the tool list (both preselected) in a terminal, and install via `runInit` without its `/relevo:init` note, ending with `/relevo:doctor`; add tests in `tests/init-tools.test.mjs` and `tests/cli.test.mjs` with fake `run`/`has` for agy-only, both non-interactive, neither, missing chosen tool and `local` + Antigravity, plus a regression asserting the Claude-only output is identical, and verify `node --test tests/cli.test.mjs tests/init-tools.test.mjs` passes.
- [x] 1.3 Document the new `relevo install` behaviour (`--tools`, detection, the non-interactive rule for both tools, `local` being Claude-only) in `docs/install.md`, `docs/install.es.md`, `docs/commands.md`, `docs/commands.es.md`, `README.md` and `README.es.md` (Antigravity install next to Claude Code, warning against `agy plugin install <url>`), and verify the docs parity test and `node --test tests/docs-claims.test.mjs` pass.

## 2. Doctor detects a raw `agy plugin install`

- [x] 2.1 Add `rawInstallFacts({ root, home })` to `scripts/lib/adapters/install.mjs` per design D3 (Relevo plugin folders for project/machine with no valid record → `no-record`, or any text file containing `${CLAUDE_PLUGIN_ROOT}` → `unresolved-root`), wire it into `scripts/doctor.mjs` facts, and add `fail('adapters.antigravity.raw.<scope>', …)` in `scripts/lib/doctor.mjs` explaining why scripts and agents break, with the fix `relevo init --tools antigravity --scope <scope>` (or `npx @elalfner/relevo init --tools antigravity --scope <scope>`); add fixture tests in `tests/doctor.test.mjs` (missing record, unresolved root, rendered plugin passes, unrelated plugin ignored) and verify `node --test tests/doctor.test.mjs` passes.
- [x] 2.2 Verify that `installAntigravity` replaces a raw folder for both scopes without `--force` with a test in `tests/init-tools.test.mjs` (raw folder → install → record present, no `${CLAUDE_PLUGIN_ROOT}` left) and verify `node --test tests/init-tools.test.mjs` passes; mention the failure and its fix in `docs/install*.md` and `skills/doctor/SKILL.md`.

## 3. `init` and `doctor` scoped to the active tools

- [x] 3.1 Add the pure `activeTools({ claudeSettings, agentBuild, antigravityPlugins })` of design D2 to `scripts/lib/doctor.mjs`, store it as `f.tools` in `gatherFacts` (antigravity plugins = rendered records plus raw folders), and gate `pluginDeclaredChecks`, the web-hook checks, the Claude parts of `restrictedChecks` and `plugin.versions` on `f.tools.claude`, and the Antigravity checks on `f.tools.antigravity`; add tests in `tests/doctor.test.mjs` for Antigravity-only (no Claude-only results), dual-tool (both sets present) and Claude-only (unchanged results), and verify `node --test tests/doctor.test.mjs tests/doctor-local.test.mjs` passes.
- [x] 3.2 In `scripts/lib/init.mjs` `planInit`, gate `install.plugin-project`, `install.web-hook`, `install.web-plugin-hook` and the Claude `install.restricted-deny` item on `facts.tools.claude`, keep `install.restricted-deny.antigravity` and the `warn.agent-settings` targeted warning (C4) when Antigravity is used, and update `skills/init/SKILL.md` to say these items appear only when Claude Code is used; add tests in `tests/init.test.mjs` for Antigravity-only, dual-tool and Claude-only plans and verify `node --test tests/init.test.mjs` passes.

## 4. `/relevo:init --local` for Claude, Antigravity or both

- [x] 4.1 Extend `planLocalInit` / `renderLocalConfig` in `scripts/lib/init-local.mjs` and the answers comment of `scripts/init-local.mjs` per design D4 (`tools` defaulting to `['claude']`, `cost` asked when `claude` is chosen, `tokens` when `antigravity` is chosen, `agent.build: antigravity` only when it is the sole tool, every generated `relevo.yml` validated with `loadConfig`); add tests in `tests/init-local.test.mjs` for Claude-only (unchanged output), Antigravity-only, both, and a missing token limit, and verify `node --test tests/init-local.test.mjs` passes.
- [x] 4.2 Update the `--local` section of `skills/init/SKILL.md` to ask the tool(s) first, then the cost limit (suggest 5) and/or the token limit (suggest 2000000), and to write `{ "platforms", "tools", "cost", "tokens", "language" }`; verify by running `node scripts/init-local.mjs plan --answers <file>` on a temporary folder for each of the three tool choices and checking the planned `relevo.yml` passes `node scripts/validate-config.mjs`.

## 5. Configuration, execution and security docs

- [x] 5.1 Update `docs/configuration.md` / `.es.md` (Gemini 4 defaults, `agents.main`, `agents.claude` / `agents.antigravity`, coexisting limits with the active one required, removing "refused with" wording) and `docs/execution.md` / `.es.md` (`/relevo:go <n> --local --agent claude|antigravity`, runtime auto-detection, the token-limit pre-check, `init --local` tool choice); add assertions to `tests/docs-claims.test.mjs` that no page says a limit is refused with the other agent and that the install pages name `relevo init --tools antigravity`, and verify `node --test tests/docs-claims.test.mjs` and the docs parity test pass.

## 6. Live end-to-end verification and recorded guarantees

- [x] 6.1 In an environment where `agy` is on `PATH` and `claude` is not, run `relevo install` (from the branch via `node scripts/cli.mjs install`) and confirm it installs the rendered Antigravity plugin and prints `/relevo:doctor`; then install Relevo raw with `agy plugin install https://github.com/elalfner/relevo` in a throwaway home and confirm `node scripts/doctor.mjs` reports `adapters.antigravity.raw.machine` with the replacement command, and that running it clears the failure.
- [x] 6.2 Run a full local build (`/relevo:go <n> --local`) and a real GitHub Actions cloud build on a sandbox repository with `agy 1.5.18` and the Gemini 4 defaults; record turns, tokens, parallel QA lenses, the time-guard hook and the usage comment in `docs/pilot-findings.md`, update the Antigravity parts of `docs/security.md` / `.es.md` and the "not tried end to end" sentence of `docs/install*.md` only with what was verified (C3), and verify the docs parity test passes.

## 7. Integration

- [x] 7.1 Add the `CHANGELOG.md` entry (tool-agnostic `relevo install`, raw-install failure in `doctor`, tool-scoped `init`/`doctor`, `init --local` tool choice, docs), run `npm test` and verify every test passes with no regression on the Claude Code paths.

## Workflow follow-up

- Archive the change after the pull request to `dev` is merged.
