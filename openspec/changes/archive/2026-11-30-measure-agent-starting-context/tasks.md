# Tasks

## 1. Controlled measurement

- [x] 1.1 In a scratch folder, set up a fictional project, a clean Claude Code configuration and a copy of the plugin; verify that the recorded first request of an agent names no personal skill, server or memory of the machine
- [x] 1.2 Measure the total of the first request of `dev` and of the five lenses, twice each; verify that every agent has two figures and their spread is noted with the Claude Code version and model
- [x] 1.3 Measure one variation for each part of design decision 2, twice each; verify from the recorded request that each variation removed that part and nothing else, and that each part has a difference or is marked as not separable
- [x] 1.4 Measure closing the tools of an agent (an allow list and a disallow list, on the copy of the plugin); verify that the saving, or "nothing measurable", is written down
- [x] 1.5 Measure the total again with the fixed set of extra skills and MCP servers; verify that the set is listed and the growth noted

## 2. Cloud check

- [x] 2.1 Build one small sandbox issue from a throwaway branch with the step that prints the first-request input figures per agent; verify that the figures of the agents that ran are in the run output and that the branch is deleted afterwards (ask before creating anything outside this repository; if it cannot run, the record says the cloud was not measured)

## 3. Record

- [x] 3.1 Add the dated section to `docs/pilot-findings.md` with the environment, the method, the table of totals and parts per agent, the unexplained size, the candidates with saving and risk, what is worth changing, and what was not tried; verify each scenario of the `documentation` delta against the text and that no real project, client or person is named
- [x] 3.2 Add a test that finds the section and checks that it names the six agents, the four parts of the issue and the unexplained figure; verify that `node --test` passes, `tests/cover.test.mjs` and `tests/readme-sync.test.mjs` included
- [x] 3.3 Check that the change touches no file under `agents/`, `skills/`, `scripts/` or `templates/`; verify with `git diff --stat` against the base branch
