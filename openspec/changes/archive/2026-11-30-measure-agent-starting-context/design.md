# Design

## Context

- The six agents in `agents/` declare no list of tools; the five lenses only disallow `Write`, `Edit` and `NotebookEdit`.
- The first request of a subagent reports its usage; `input_tokens + cache_creation_input_tokens + cache_read_input_tokens` is the whole context it was sent. `scripts/lib/run-usage.mjs` already relies on the input side being reliable.
- Claude Code 2.1.332 also keeps, in the local transcript of a subagent, the request it sent (system prompt, tools, first messages). The format is not documented.
- A look at the transcripts on one machine while planning showed first requests of about 34,000 to 39,000 tokens, not 55,000. The figure depends on the environment, so each number needs its environment next to it. Those transcripts are not data for the record.
- `tests/cover.test.mjs` reads everything after the heading "Use on real projects" and refuses `github.com`, `owner/repo#n` and `@` followed by a letter. A section appended at the end must obey that.

## Goals / Non-Goals

**Goals:**
- Figures that another person can reproduce from what the page says.
- Every attributed figure comes from a measured difference.

**Non-Goals:**
- Changing agents, tools or models (out of scope in the issue).
- Antigravity: only Claude Code is measured, and the page says so.
- The context of the orchestrator, and how the context grows during a run.
- A measuring tool shipped with the plugin.

## Decisions

### 1. Total: the usage of the first request
Per agent, the sum of the three input figures of its first message. Alternative discarded: counting characters of the files and dividing, which is an estimate and misses what the harness adds.

### 2. Parts: remove one thing and measure again
A baseline, then one variation per part, each differing from the baseline in one thing only. The cost of a part is the difference. The parts: tools (built-in, and those of MCP servers), skills (the listing), project files (the project rules file and memory), the instructions of the agent (its body), and what the harness adds that can be switched off. Variations are made on a copy of the plugin in a scratch folder (loaded with `--plugin-dir`) and on a fictional project, never on `agents/` of the repository. The recorded request is read only to know what to vary and to confirm that the variation removed it.

Alternative discarded: splitting the recorded request by text size. It gives shares, not tokens.

Each measurement is taken twice. A difference no larger than the spread between equal runs is "nothing measurable". What is left after subtracting the measured parts from the total is "unexplained". If parts overlap (their differences add up to more than the total they came from), the page says so and does not rescale them.

### 3. Environments
- **Controlled (the parts are measured here):** a headless local run on a fictional project, with a clean Claude Code configuration holding only the plugin, so that the personal skills and servers of the maintainer are not counted. Then the same run with a fixed, named set of extra skills and MCP servers, to show how the total grows with what a machine has installed.
- **Cloud (the total is checked here):** one build of a small issue in the sandbox, from a throwaway branch with a step that prints, for each agent, only the input figures of its first message from the execution log. It says whether the controlled total holds where Relevo builds, and whether it explains the 55,000 of the issue.

If the clean configuration cannot be signed in, stop and say what is needed; do not fall back to the personal configuration.

### 4. What makes a candidate
A part is a candidate when its measured saving is more than the spread and a project can run without it in at least one role. For each, "what could stop working" is read from what the agent files, the stack profiles and the role skills actually name (for example a stack whose build uses an MCP server), and is marked as not tried when no run showed it.

## Risks / Trade-offs

- The figures age with each version of Claude Code → the page records the version, the models and the date.
- The cache hides or shows tokens between runs → the sum of the three input figures does not depend on where they came from.
- Two models count tokens differently → each agent is measured on its default model and compared only with its own baseline.
- A harness part cannot be switched off → it stays in "unexplained" with its size.
- The cloud log holds the whole conversation → the throwaway step prints figures only, the log is not uploaded, and the branch is deleted afterwards.
