# Tasks

## 1. Options and selection

- [x] 1.1 Add `--single-agent` to `parseArgs` and refuse `--lens` with it with the message that the single agent always reviews the five categories. Verify: a test in `tests/eval-lenses.test.mjs` for the accepted and the refused combination (exit 2 from the command).
- [x] 1.2 Select, per case, the lenses a build would activate (no interface lens for a stack without interface) and keep `--cases` selecting the same cases for both sides. Verify: a stub test counts the lens runs per case.

## 2. The single agent

- [x] 2.1 Compose the prompt at run time from the five `agents/qa-*.md` files after the preamble, with the union of the disallowed tools and the interface rules only for stacks with an interface. Verify: a test that the prompt contains each file's text, the preamble and `Lens: <category>`, and changes when a lens file in a temp root changes.
- [x] 2.2 Run it with `sonnet` at `high` and `opus` at `high`, with caps of 60 turns and 5 USD, returning turns used and a `cut` flag. Verify: a test with a fake spawn for the arguments and for a cut result.

## 3. Judging and repetition

- [x] 3.1 Judge by category: found, found with the wrong category (counts as missed), cut (not missed), and good variants flagged on both sides including cross-lens rejections, with the report text kept. `confirmed` for `bugs` stays outside. Verify: stub tests for each outcome.
- [x] 3.2 Repeat a case-side with an unexpected result twice more and count the majority; record the repeated cases. Verify: a stub test with a flaky runner.

## 4. Report and estimate

- [x] 4.1 Render the report: figures per side and model (found, wrong category, flagged, cost, cost difference in percent, seconds with the slowest lens per case), turns per call, cut calls, repeated cases, no verdict. Verify: a dry-run test reads the report and checks both sides per category and the absence of a verdict.
- [x] 4.2 Make the estimate count both sides and say repeated cases may add runs, keeping the confirmation. Verify: a test of the printed estimate; `--dry-run` spends nothing and asks nothing.

## 5. Documentation

- [x] 5.1 Describe the mode, without results, in `docs/lens-evaluation.md` and `docs/lens-evaluation.es.md` together. Verify: the parity test passes.
- [x] 5.2 Add the **Lens** entry to `GLOSSARY.md` after the existing ones, exactly as in the issue, and change nothing else. Verify: `git diff GLOSSARY.md` shows only that entry.
- [x] 5.3 Run `npm test` and `node scripts/eval-lenses.mjs --single-agent --dry-run`. Verify: tests pass and the report appears.
