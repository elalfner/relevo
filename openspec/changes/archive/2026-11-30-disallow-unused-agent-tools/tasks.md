# Tasks

## 1. The evaluation applies the list of each lens

- [x] 1.1 Make `readLens` return the disallowed tools of the agent file and `claudeRunner` pass them to its call. Verify with tests in `tests/eval-lenses.test.mjs`: the arguments hold the list of the lens, and no tool that writes or edits is among the allowed ones (adjust the existing assertion).
- [x] 1.2 Say in `docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` that each lens runs without the tools its agent disallows. Verify with `node --test tests/eval-lenses.test.mjs tests/docs-claims.test.mjs`.

## 2. The lists

- [x] 2.1 Add an empty entry to `ANTIGRAVITY_TOOLS` for each new name. Verify with a test that the rendered tools of the six agents equal the ones of before, and that an unknown name still stops the render.
- [x] 2.2 Add the list of proposal.md to the six files of `agents/`. Verify with `tests/agents.test.mjs`: each agent has exactly its expected list, `dev` keeps `Write` and `Edit`, and no agent declares `tools`.
- [x] 2.3 Do the local check of design decision 6. Verify that the recorded request offers no tool of the list and does offer the tools of the made-up server.

## 3. The proofs

- [x] 3.1 Ask the person, then run the lens evaluation on every case with the lists. Verify that every defect is found and no good variant flagged, or follow design decision 2 until each failure is explained, and keep the report.
- [x] 3.2 Ask the person before pushing the branch or creating anything in the sandbox, then run the two builds of design decision 5. Verify that the one with the lists ends `built` and that every agent that ran starts with fewer tokens than in the reference one; note the run links and figures.
- [x] 3.3 If 3.1 or 3.2 shows a loss or no saving, apply the edge cases of the `documentation` delta to `agents/` and the tests. Verify by repeating the failed proof, or that no list remains.

Builds of 2026-12-01 in the sandbox: runs 46560650027 (without the lists, issue 216) and 46562520010 (with them, issue 217), both `built`. 3.3 had nothing to apply.

## 4. The record

- [x] 4.1 Add a dated section to `docs/pilot-findings.md` with the figures of both builds, the saving, the evaluation, the tools applied and left out, and what was not tried. Verify against the scenarios of the `documentation` delta, extend `tests/starting-context.test.mjs`, and check that it names nothing identifying.
- [x] 4.2 Add the entry to `CHANGELOG.md`, including that an agent is no longer offered installed skills. Verify with `node --test tests/changelog.test.mjs`.
- [x] 4.3 Run `openspec validate disallow-unused-agent-tools --strict` and `npm test`. Verify that both pass.

## Workflow follow-up

- Open the pull request to `dev`.
- Delete the throwaway branch and close the sandbox issues.
- Archive the change after the pull request is merged.
