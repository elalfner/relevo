# Proposal

## Why

In a sample of real builds, 8 of 13 final QA rejections were about tests, stories and leftovers that break rules the developer agent already receives. The developer checks only analysis, tests and format; it never rereads what it wrote against those rules. A short self-check should cut QA retries at a small cost per launch (issue #249).

## What Changes

- `agents/dev.md` gets a self-check step: once per launch, at the end, in `build`, `fix` and `replica` mode, over only the files the launch wrote, the developer checks that each test can fail, no scenario is tested twice, nothing dead is left, each task it marked is done and the rules of the project are met.
- A problem inside its own files and the scope of its tasks is corrected and the affected checks are run again. A problem it cannot correct is an open question. In `replica` mode a problem that comes from the template is an open question and the template is not corrected.
- No self-check in `integrate` mode, nor when the time limit of the run was reached.
- The report gets one line saying what was checked and corrected (or that nothing needed correcting).
- `GLOSSARY.md` gets the entry **First-pass build**, exactly as the issue gives it.

## Capabilities

### New Capabilities

### Modified Capabilities
- `go`: the developer agent checks its own work once before it reports, and says so in one line of its report.

## Impact

- `agents/dev.md` (instructions and report format), `GLOSSARY.md` (one entry), `CHANGELOG.md`, tests in `tests/agents.test.mjs`.
- No new agent, no second launch, no change to the QA lenses, to budget reservation or to integration. No safety guard is weakened (C1).
- It is an experiment (D5): removed if retries do not drop after about 20 builds; target in D12.
