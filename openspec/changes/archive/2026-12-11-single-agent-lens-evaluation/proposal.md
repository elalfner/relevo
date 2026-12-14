# Proposal

## Why

Relevo split QA into five lenses without measuring the single QA agent that preceded them; `docs/lens-evaluation.md` says so. Anthropic's "Unhobbling agent harnesses" reports that one agent often beats a fixed team of specialists, but its figures are hypotheses for Relevo (A2). This change gives a person the instrument to compare one QA agent with the five lenses on the same seeded cases, before any structure is removed (D1). Issue #280.

## What Changes

- Add a single-agent mode to the lens evaluation (`scripts/eval-lenses.mjs`, `scripts/lib/lens-eval.mjs`).
- In that mode, every lens a build would activate runs on every case (the interface lens only when the stack has an interface), and one QA agent runs on every case with `sonnet` at `high` and with `opus` at `high` (D9, D12).
- The single agent's prompt is composed at run time from the five `agents/qa-*.md` files plus a preamble, with the union of the inputs and the tools the lenses disallow (D3, D10). Nothing new under `agents/`.
- A defect counts as found only with the category of the case; otherwise it is listed as "found with the wrong category" (D11).
- Good variants flagged are counted on both sides, across lenses too, and listed with the report that flagged them (D14).
- The single agent runs with caps of 60 turns and 5 USD; a cut call is reported as "cut", with the turns each call used (D13).
- A case with an unexpected result on either side runs twice more, the majority of three counts, and the report names the repeated cases (D17).
- The report gives, per side and model: defects found, found with the wrong category, good variants flagged, total cost, cost difference in percent against the lenses, and wall-clock seconds (slowest lens per case for the lenses). It gives no verdict (D4, D18, D28).
- `--cases` selects the same cases for both sides; `--lens` with the mode is refused (D28).
- The estimate counts both sides and says repeated cases may add runs.
- Document the mode, without results, in `docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` (D19, C4); add the **Lens** entry to `GLOSSARY.md`.

Out of scope: any change to how `go`, `fix` or `review` run QA, running the paid evaluation, recording its results and the D5 decision, and a new agent file (D2, D8, D10).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `qa-lenses`: the evaluation requirements gain a single-agent mode and its report.

## Impact

- `scripts/eval-lenses.mjs`, `scripts/lib/lens-eval.mjs`, `tests/eval-lenses.test.mjs` (stub runner, no model).
- `docs/lens-evaluation.md`, `docs/lens-evaluation.es.md`, `GLOSSARY.md`.
- No change to builds, protected paths, credential scan, tool lists, labels or limits (C1); the evaluation stays opt-in and asks before spending (C3).
