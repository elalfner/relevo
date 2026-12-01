# Proposal

## Why

Each agent starts with tools it never uses. The measurement of #228 found that disallowing them saves about 7,300 tokens per agent in a controlled run, but no build and no review was run with the lists. Issue #239 applies them and keeps them only if the tests show that nothing is lost.

## What Changes

- The six agents disallow, with `disallowedTools`: `Skill`, `Agent`, `ListAgents`, `ReportFindings`, `NotebookEdit`, `SendMessage`, `Monitor`, `TaskStop`, `WebSearch`, `WebFetch`, `PushNotification`, `RemoteTrigger`, `DesignSync`, `CronCreate`, `CronDelete`, `CronList`, `EnterWorktree` and `ExitWorktree`. The lenses also keep disallowing `Write` and `Edit`; `dev` keeps both.
- The lens evaluation runs each lens without the tools that its agent file disallows. Today it ignores that list.
- The Antigravity tool table knows every name of the lists, so the render finishes and gives each agent the same tools as before.
- The lens evaluation and two cloud builds of the same issue (without and with the lists) decide what stays. A tool that causes a loss is taken out; a loss with no identified cause means no list is applied.
- `docs/pilot-findings.md` records what was tried, what it saved and what was applied.
- Accepted loss: an agent is no longer offered a skill installed in the project.

Out of scope: a closed list (`tools:`), the git instructions, the instructions of the agents, the tools of the main agent, and a real build on Antigravity.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-settings`: which tools the agents are not offered, and that MCP tools stay.
- `qa-lenses`: the evaluation runs each lens with the tool list of its agent.
- `agent-adapters`: a disallowed tool with no counterpart does not change or stop the Antigravity render.
- `documentation`: the trial of the lists is recorded.

## Impact

`agents/*.md`, `scripts/lib/lens-eval.mjs`, `scripts/lib/adapters/tools.mjs`, their tests, `docs/pilot-findings.md`, `docs/lens-evaluation*.md` and `CHANGELOG.md`. The evaluation spends model usage of a person, and the two cloud builds need a throwaway branch and issues in the sandbox repository.
