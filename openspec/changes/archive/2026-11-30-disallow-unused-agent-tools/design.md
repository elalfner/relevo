# Design

## Context

- `agents/dev.md` declares no list; the lenses declare `disallowedTools: Write, Edit, NotebookEdit`.
- `claudeRunner` (`scripts/lib/lens-eval.mjs`) pastes the body of the agent into its own `claude -p` call. `readLens` reads only `model` and `effort`, and `--allowedTools` grants permissions without removing anything.
- `antigravityToolsOf` builds its list from `CLAUDE_AGENT_TOOLS` minus the denied ones, and throws for any denied name that the table does not have.
- The figures of #228 and their method are in `docs/pilot-findings.md`, "The starting context of each agent".

## Goals / Non-Goals

**Goals:** apply the lists in `agents/`, and prove with the evaluation and a cloud build that nothing is lost.

**Non-Goals:** see "Out of scope" in proposal.md. No measuring tool is shipped with the plugin.

## Decisions

### 1. The evaluation passes the list to its own call
`readLens` returns the `disallowedTools` of the agent file and `claudeRunner` passes them as `--disallowedTools`. Alternative discarded: launching the lens as a real subagent with `--plugin-dir`, which changes how every earlier evaluation was run and adds the cost of an orchestrating turn. Limit: in this call the lens is the main session, so it is offered what a main session has minus the list. The record says so.

### 2. A comparison run only for what fails
The evaluation runs once with the lists. A case that fails is run again without the list of that lens: if it fails there too, it is not a loss. To find the tool, the case is repeated with one tool given back at a time, starting with the ones the report or transcript mentions. Alternative discarded: always running both, which doubles the quota spent.

### 3. One list, written in each agent file
The six files carry the names literally, as Claude Code requires. A test compares each with one expected list, so they cannot drift. If a tool is taken out for one agent, it is taken out of all six unless the loss belongs to that agent's work, and the record says which.

### 4. Antigravity: entries with an empty list
Each new name gets `[]` in `ANTIGRAVITY_TOOLS`. None of them is in `CLAUDE_AGENT_TOOLS`, so the rendered lists cannot change; a test pins the rendered tools of the six agents to the ones of today.

### 5. Cloud comparison
The method of #228: in the sandbox, from a throwaway branch, a step that prints only the input figures of the first message of each agent. Two builds the same day of the same small issue (two issues with identical text), one with the plugin commit of `dev` and one with the commit of this branch. Both need this branch pushed, so a person allows the push and the sandbox changes first. A lens that did not run in a build is reported as not measured.

### 6. Checking what is offered
Before the cloud build, one local run of an agent with a made-up MCP server confirms, in the recorded request, that no tool of the list is offered and the tools of the server are. This also confirms that each name matches what Claude Code calls the tool; a misspelt name is silently ignored.

## Risks / Trade-offs

- A tool name changes in a later Claude Code and is offered again → only tokens are lost; not guarded.
- The Antigravity table gains names that are not file tools → harmless, and an unknown name still stops the render.
- One build and one pass of a small set of cases is a small sample → the record says so.
- The person declines the spending or the sandbox builds → the change is not merged with the lists; the issue asks for both proofs.
- No list can be applied → the `agent-settings` and `agent-adapters` deltas are removed from this change before archiving, and the record keeps the result.

## Migration Plan

None. Reverting the frontmatter lines restores the previous behaviour.
