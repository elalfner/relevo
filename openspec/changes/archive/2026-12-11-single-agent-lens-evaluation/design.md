# Design

## Context

`scripts/lib/lens-eval.mjs` runs one lens per case (`selectCases` filters by `meta.lens`), builds the prompt with `casePrompt`, runs it through an injected runner (`claudeRunner` with 12 turns and 1 USD, or `stubRunner`), and `judge` decides found/flagged. `renderReport` prints a per-lens table. `readLens` already returns each lens's model, effort and `disallowedTools`; `interfaceRules` and `orchestratorNote` already build the inputs. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- Add the mode by extending the existing runner/judge/report seams, so the stub runner covers it.
- Keep the default (lens) mode's behavior and report unchanged.

**Non-Goals:**
- Choosing between the lenses and the single agent (the report gives no verdict).
- Changing builds or adding files under `agents/`.

## Decisions

- **Option `--single-agent`** on `eval-lenses.mjs`. `parseArgs` rejects it together with `--lens` with the message "the single agent always reviews the five categories". `--cases` keeps filtering by case id, now over all 15 cases for both sides.
- **Baseline selection**: in the mode, for each case, the lenses run are `LENSES` minus `interface` when the case's stack has no interface. Both variants (bad and good) run for every lens. A lens that is not the case's own is judged only for rejection (good variant flagged; on the bad variant its rejection of another lens's case also counts as flagged only for good variants; the bad variant's "found" uses the case's own lens).
- **Composed prompt**: `singleAgentPrompt()` reads the five `agents/qa-*.md` bodies via `readLens` and joins them after a preamble (one reviewer, cross-lens deferral lines do not apply, every finding has `Lens: <category>`). Nothing is copied to disk. Disallowed tools are the union of the five lists; the interface rules are added only when the case stack has an interface (same `interfaceRules` call).
- **Judging by category**: the single agent's report is parsed for `Lens: <category>` on the finding that matches `expected.finding`. Match with the case's category → found; match with another → "found with the wrong category" (counted as missed); verdict REJECTED on a good variant → flagged. `CONFIRMED` stays computed by `confirmedOf` for `bugs`.
- **Caps**: `claudeRunner` gains per-call `maxTurns` and `maxBudgetUsd` (60 and 5 for the single agent; lenses keep 12 and `--max-budget-usd`). The runner returns `turns` (`num_turns` from the JSON) and `cut` (the result's subtype is `error_max_turns` or `error_max_budget_usd`); a cut call is reported as "cut", not missed.
- **Repetition**: after the first pass, a case-side with an unexpected result (bad not found, or good flagged) runs twice more; the majority of three decides. Costs of the repeats are added; the case ids repeated are listed.
- **Report**: a new section per side and model with the figures of D4/D28; cost difference = (single − lenses) / lenses in percent; seconds for lenses = sum over cases of the slowest lens of each case, for the single agent the sum of its calls; list "found with the wrong category", flagged good variants with report text, cut calls with turns, repeated cases. No verdict line.
- **Estimate**: counts runs of both sides (lenses per case × 2 variants plus 2 models × 2 variants) and prints that repeated cases may add runs; the confirmation before spending is untouched.
- **Alternatives discarded**: a dedicated prompt file (drifts from the lenses, D10); one lens per case as the baseline (D9).

## Risks / Trade-offs

- Cross-lens runs may flag good variants because fixtures hold only their own case's files → listed with the report text so a person classifies them (D14).
- The stub rejects every bad variant with the case's text and no `Lens:` tag → the stub for the single agent must emit the tag so tests exercise the category path; it takes options to simulate wrong category, cut and flagged.
- Seeded cases are easier than real diffs (A3) → the docs say a pass is a signal, not a proof.

## Migration Plan

None: the mode is opt-in and the default mode is unchanged. Rollback is reverting the commit.
