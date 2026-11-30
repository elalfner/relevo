# Spec Delta

## ADDED Requirements

### Requirement: The documentation installs Relevo for Antigravity
The README and the install page, in English and Spanish, SHALL give the Antigravity installation next to the Claude Code one, with the `relevo install` / `relevo init --tools antigravity` command, and SHALL warn that installing the repository URL with `agy plugin install` does not work and say what to run instead.

#### Scenario: A person without Claude Code
- **WHEN** a person who uses only Antigravity reads `README.md` or `docs/install.md`
- **THEN** they find one command that installs Relevo for Antigravity, the next step `/relevo:doctor`, and the warning against a raw `agy plugin install <url>`

### Requirement: The documentation describes Claude Code and Antigravity together
The configuration and execution pages, in English and Spanish, SHALL describe the Gemini 4 defaults of Antigravity, the `agents.main`, `agents.claude` and `agents.antigravity` blocks, that `limits.run_max_cost` and `limits.run_max_tokens` can coexist with the one of `agent.build` required, and `/relevo:go <n> --local --agent`. No page SHALL say that a limit is refused with the other agent.

#### Scenario: A dual-tool team
- **WHEN** a person reads `docs/configuration.md` and `docs/execution.md`
- **THEN** they learn how to declare both tools in one `relevo.yml` and how to build locally with the other tool without editing it

#### Scenario: A stale statement
- **WHEN** a page says that `limits.run_max_tokens` is refused with `claude`, or that `limits.run_max_cost` is refused with `antigravity`
- **THEN** the documentation check fails and names the page

### Requirement: The Antigravity guarantees are recorded from live runs
`docs/pilot-findings.md` SHALL record a full local and a full cloud Antigravity build on `agy 1.5.18` with the Gemini 4 defaults (turns, tokens, parallel QA lenses, the run-time hook and the usage comment), and the security page SHALL state for Antigravity only the controls those runs or the tests verified.

#### Scenario: A claim without a run
- **WHEN** a control of Antigravity was not exercised in a live run or a test
- **THEN** the security page does not claim it, and the pilot findings say it was not exercised
