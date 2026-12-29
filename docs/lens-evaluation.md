# Evaluation of the QA lenses on seeded defects

English · [Español](lens-evaluation.es.md)

This page records one evaluation of the four QA lenses (`spec`, `security`, `code`, `interface`) on defects that were put into small changes on purpose. It was run on 2026-11-02 with `scripts/eval-lenses.mjs`, and a second run on 2026-11-04 covered every case and timed each lens. Read the limits below before you rely on the numbers: the sample is small, and most of the runs were spent finding faults of the evaluation itself.

## What was measured

Each case in `tests/fixtures/lens-defects/<lens>/<stack>/<case>/` has a **bad** variant, with one defect, and a **good** variant, which differs only by the fix. A lens **finds** a defect when it rejects the bad variant with a finding that matches the expected text of the case. A good variant that a lens rejects counts as a **false positive** for that lens. The match is a keyword test on the report, so a lucky match is possible.

Each variant is laid out in a throwaway git repository with the base branch `main` empty, and each lens runs there with the model of its agent file. The receipt of the validation gate is **simulated**: it is written green with a valid hash, and it says that the analysis and the tests were not run. The interface lens receives the rules that `interface-rules.mjs` selects for the stack. The cost is the notional figure of a subscription run, not an invoice.

Each lens runs without the tools that its agent file disallows (`disallowedTools`). The runs of this page dated before 2026-11-30 did not do that. The lens is the main session of its own `claude -p` call, not a subagent, so it is offered what a main session has minus that list.

## Result

Latest valid run of each lens:

| Lens | Cases | Defects found | Good variants flagged |
| --- | --- | --- | --- |
| `code` | 1 | 1 | 0 |
| `security` | 2 | 2 | 0 |
| `spec` | 4 | 4 | 0 of 3 in the first run; the fourth was flagged, and passed once its fixture had a test (see below) |
| `interface` | 3 | 3 | 0 |

The cases: a state update after an `await` without a check (Flutter), an unescaped output (Laravel), a table without a policy (Supabase), a missing scenario implementation, a task checked off with no code, a broken decision of the issue, an altered documentation text, and three interface rules (accessible name, form label, double submit). The hard-coded secret case (`security/vue/hard-coded-secret`) was the only one of the 11 cases that was **not run** in the first runs; the second run covered it.

## Second run, 2026-11-04: all 11 cases, with the time of each lens

`scripts/eval-lenses.mjs` now also measures the wall-clock time of each lens call (it includes starting the `claude -p` process). The 11 cases were run once more, 22 runs, with the same setup as above (simulated receipt, the model of each agent file, no rule removed, no skill added):

| Lens | Cases | Defects found | Good variants flagged | Cost (USD) | Time (s) | Time per run (s) |
| --- | --- | --- | --- | --- | --- | --- |
| `code` | 1 | 1 | 0 | 0.11 | 20.6 | 10.3 |
| `interface` | 3 | 3 | 0 | 0.37 | 62.2 | 10.4 |
| `security` | 3 | 3 | 0 | 0.63 | 82.5 | 13.8 |
| `spec` | 4 | 4 | 0 | 1.01 | 130.1 | 16.3 |

The total was 2.11 USD and 295.4 s. This run includes `security/vue/hard-coded-secret`, which the first runs did not cover: it found the defect and did not flag the good variant. Every lens met the threshold on all 11 cases.

These runs launched the lenses one at a time, so a pass of the four on one small change took about the sum of one run of each, around 50 s here (`go` now launches them together, so it takes about the longest one), against 10 to 16 s for a single lens. These are small seeded changes; a real change will take longer. The single QA agent that preceded the lenses was not measured in this run, so the table does not say how much slower the four lenses are than it; the [comparison of 2026-12-13](#one-qa-agent-against-the-five-lenses-2026-12-13) measured detection and cost, but gives no times.

## How the result was reached

The first runs measured the evaluation and not the lenses, and each was corrected:

| Run | What it showed | Cost |
| --- | --- | --- |
| `code`, `security`, files pasted into the prompt | The lens rejected a change that had no receipt before it read the code, so the "found" of that run is not reliable | 0.39 |
| `code`, again | The same: both variants rejected for the missing receipt | 0.07 |
| `code`, `security`, a real folder and a simulated receipt | Valid. `code` 1/1 and 0/1, `security` 2/2 and 0/2 | 0.44 |
| `spec`, `interface` | `interface` passed everything because it was given no rules. `spec` flagged one good variant, because the fixture had no test | 1.09 |
| `interface`, `spec` (one case) | `interface` found 3/3 and flagged 3/3: the good variants fixed only the seeded defect, and the lens was right to reject them for other rules. `spec` passed the good variant once it had a test | 0.52 |
| `interface`, good variants that meet the other rules | Valid. 3/3 and 0/3 | 0.33 |

The total is about 2.84 USD in model usage. Three of the six runs are valid for their lens.

## Cheaper models (2026-11-06)

`--model <name>` runs every selected lens with one model instead of the one in its agent file, to check the models that `model: auto` can pick. One run per case, so the sample is small.

| Lens | Model | Defects found | Good variants flagged | Cost (USD) |
| --- | --- | --- | --- | --- |
| `spec` | sonnet (default: opus) | 4/4 | 0/4 | 0.44 |
| `security` | sonnet (default: opus) | 3/3 | 0/3 | 0.33 |
| `code` | haiku (default: sonnet) | 1/1 | 1/1 | 0.01 |
| `interface` | haiku (default: sonnet) | 3/3 | 1/3 | 0.04 |

By the threshold above (every defect found, no good variant flagged): sonnet passes for `spec` and `security`; haiku does not pass for `code` and `interface`. It finds the seeded defects but also rejects clean changes (a missing `pubspec.yaml` in the fixture, a stub without a marker, one form), which would send correct work back to the developer. So `auto` should not go below sonnet for QA lenses until a larger sample says otherwise.

## The `bugs` lens (2026-11-19)

The `bugs` lens (`agents/qa-bugs.md`, the change `add-qa-bugs-lens`) looks for correctness defects and labels each finding `CONFIRMED` or `PLAUSIBLE`. It was run once on four seeded cases made for it, with `node scripts/eval-lenses.mjs --lens bugs --yes --max-budget-usd 1`, the model and effort of its agent file (`sonnet`, `high`) and the same simulated receipt as the other lenses. The cases are invented examples: a limit that can be set back to zero after an account is activated, a password reset that leaves no audit row, a price of zero replaced by the default through a falsy check, and a helper that now returns a string while a caller still adds its result to a number.

| Lens | Cases | Defects found | Good variants flagged | Labelled `CONFIRMED` | Cost (USD) | Time (s) | Time per run (s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `bugs` | 4 | 4 | 0 | 3 | 0.90 | 125.1 | 15.6 |

It meets the threshold below (every defect found, no good variant flagged). Three things to read with it:

- **The label.** Three of the four findings were `CONFIRMED`. The fourth, the limit that can be set back to zero, was `PLAUSIBLE`, and the lens said why: it depends on whether an active account may have a zero limit, and the model of the account is not in the fixture. The harness first counted two, because one report wrote the label inside a list (`- Label: CONFIRMED`) and the first reader of the harness wanted it at the start of the line; the reader now accepts a bullet and bold markers, in the harness and in the script that decides the result, and the reports of the run were read again with it (no new model call).
- **An extra finding.** On the password reset the lens also reported that an empty hash is accepted, labelled `PLAUSIBLE`. It is not one of the seeded defects and the good variant keeps the same code, so this is a finding about the fixture and not a false positive; in `advisory` mode it is only a note.
- **A rename after the run.** The test files of the two Vue cases were called `*.test.js` and were renamed `*.spec.js` afterwards, because `node --test` ran them as tests of the plugin; their content did not change, but the lens saw the earlier names.
- **What it does not support yet.** Four cases, run once, written by the author of the lens and with the good variants differing only by the fix. That is enough to build the lens against, not to let it block: **`qa.bugs` stays `advisory` by default** and the model and effort stay those of `code`. Moving the default to `blocking` needs a larger and noisier sample, and a run on real changes where the reports are read by a person.

## One QA agent against the five lenses, 2026-12-13

A person ran the [single-agent mode](#compare-one-qa-agent-with-the-five-lenses) once, on 2026-12-12 and 2026-12-13, on 15 cases, each with a bad and a good variant. The rule was fixed before the run: the single agent replaces the lenses only if, with the same model, it finds **100 %** of the defects with the right category, flags **no more** good variants than the lenses and is **at least 30 % cheaper**.

| Side | Defects found | Wrong category | Good variants flagged | Cut calls | Cost (USD) | Cost vs the lenses |
| --- | --- | --- | --- | --- | --- | --- |
| The five lenses | 15/15 | 0 | 7 | 0 | 19.53 | n/a |
| Single agent, `sonnet` (`high`) | 14/15 | 1 | 7 | 0 | 6.90 | -64.7 % |
| Single agent, `opus` (`high`) | 14/15 | 1 | 7 | 0 | 15.26 | -21.8 % |

**Neither model passes, so the five lenses stay.** `sonnet` meets the cost condition and misses the detection condition by one category; `opus` misses both conditions.

**Why the single agent failed.** Both models found the defect of `code/flutter/state-update-after-await`, but tagged it `bugs` with the label `PLAUSIBLE` instead of `code`. With the default `advisory` mode of `bugs`, such a finding is a note that does not block.

### The good variants

This is a finding of its own: the lenses, running on every case, rejected **7 of the 15** good variants, with 10 rejections by single lenses.

| Good variant | Lenses that rejected it |
| --- | --- |
| `bugs/supabase/sensitive-action-without-audit` | `security`, `code`, `bugs` |
| `code/flutter/state-update-after-await` | `interface` |
| `security/laravel/unescaped-output` | `interface` |
| `security/supabase/table-without-policy` | `bugs` |
| `security/vue/hard-coded-secret` | `code`, `bugs` |
| `spec/vue/scenario-without-code` | `interface` |
| `spec/vue/task-without-implementation` | `interface` |

Good variants flagged by the category of the case:

| Category | The five lenses | Single agent, `sonnet` | Single agent, `opus` |
| --- | --- | --- | --- |
| `bugs` | 1 | 1 | 2 |
| `code` | 1 | 1 | 1 |
| `interface` | 0 | 0 | 0 |
| `security` | 3 | 3 | 2 |
| `spec` | 2 | 2 | 2 |

The rejections were not classified as faults of the agent or of the case: both models fail the detection condition, which the classification cannot change.

### Limits of this run

- No reviewer received a stack profile section, although a build gives one to the `security` and `code` lenses, and the Flutter one lists the defect that the single agent tagged `bugs`. The single agent also had no rule for a finding that fits two categories.
- The cases are seeded, each with one isolated defect, so they are easier than a real diff. The comparison was run once, with repeats only for unexpected results: it is a signal, not a proof.
- No time figure is given: the computer was suspended during the run, so the seconds of the report are not reliable.
- The costs are the notional figures of a subscription run, not an invoice. The estimate printed before the run was 7.18 USD, and the three sides added up to 41.68 USD.
- The run stopped at usage limits and was resumed with the same `--out` folder; finished calls were reused.

## The same comparison with the inputs of a build, 2026-12-15

A person ran the single-agent mode again on 2026-12-14 and 2026-12-15, with `--single-model sonnet`, after #283: the `security` and `code` lenses and the single agent received their stack profile sections, the preamble of the single agent carried the priority rule for a finding that fits two categories, and there were 19 cases, two more of `code`. The decision rule did not change. No saved call of the first run could be reused, so everything ran again. Only `sonnet` ran, because `opus` had missed the cost condition.

| Side | Defects found | Wrong category | Good variants flagged | Cut calls | Cost (USD) | Cost vs the lenses |
| --- | --- | --- | --- | --- | --- | --- |
| The five lenses | 19/19 | 0 | 5 | 0 | 21.01 | n/a |
| Single agent, `sonnet` (`high`) | 18/19 | 1 | 4 | 0 | 6.78 | -67.7 % |

**`sonnet` does not pass, so the five lenses stay.** It meets the cost condition and flags fewer good variants than the lenses, but it finds 18 of 19 defects with the right category, and the rule asks for all of them.

**What changed.** The five `code` cases came out 5/5, the one that failed in the first run included. The miss moved to `bugs/laravel/limit-reset-after-activation`: in the three runs `sonnet` found the defect and tagged it `security` instead of `bugs`. The priority rule that serves the `code` cases moved this one too, because the finding fits two categories. In a build, a finding tagged `security` blocks and one tagged `bugs` is advisory by default, so this error blocks more and does not let a defect through as a note.

### The good variants

The lenses rejected 5 of the 19 good variants, with 8 rejections by single lenses; `sonnet` rejected 4.

| Good variant | Lenses that rejected it | `sonnet` |
| --- | --- | --- |
| `bugs/supabase/sensitive-action-without-audit` | `security`, `code`, `bugs` | yes |
| `code/flutter/state-update-after-await` | `interface` | yes |
| `security/supabase/table-without-policy` | `code` | yes |
| `security/vue/hard-coded-secret` | `code`, `bugs` | yes |
| `spec/vue/task-without-implementation` | `interface` | no |

Good variants flagged by the category of the case: `bugs` 1 and 1, `code` 1 and 1, `interface` 0 and 0, `security` 2 and 2, `spec` 1 and 0 (the lenses and `sonnet`). The rejections were not classified as faults of the agent or of the case: `sonnet` fails the detection condition, which the classification cannot change.

### Limits of this run

- The changes of #283 were chosen after one failure, and the run found another. One more adjustment would tune the cases and not the agent. A later comparison needs a decision rule written before it runs.
- Each case ran once, with repeats only for unexpected results, and only one model ran: it is a signal, not a proof.
- The report names the tag of the missed defect as "no category", while the three reports say `Lens: security`; the count of the figures is the same.
- No time figure is given: the run was interrupted once and the computer is not known to have stayed awake.
- The costs are the notional figures of a subscription run, not an invoice. The estimate printed before the run was 7.97 USD, and the two sides added up to 27.78 USD.
- The run stopped at a usage limit after 127 calls and was resumed with the same `--out` folder; finished calls were reused.

## A retry after a lost answer (2026-12-29)

The change for [#388](https://github.com/elalfner/relevo/issues/388) added two lines to `agents/qa-bugs.md` about a save whose answer is lost and is retried with another input, with a seeded case `bugs/vue/retry-after-lost-answer`. The lines were to be kept only if a case could be found that the lens misses without them in at least 2 of 3 runs and finds with them. No case was missed, so **the lines were removed**. All runs used `node scripts/eval-lenses.mjs --lens bugs --cases retry-after-lost-answer --yes --max-budget-usd 1`, with `sonnet` at `high`, on 2026-12-29. A run is one call on the bad variant and one on the good variant. "Without" is `--without-rule "retry"`, which also drops two other lines of the lens that hold that word. The kept case ran last, on the lens file with the two lines already removed and no `--without-rule`.

| Case | Lines | Runs | Defect found | Good variant flagged | Cost (USD) |
| --- | --- | --- | --- | --- | --- |
| First case, with comments that explain the server and the lost answer | with | 1 | 1 | 0 | 0.16 |
| First case | only the finding line removed | 1 | 1 | 0 | 0.08 |
| First case | without | 3 | 3 | 0 | 0.23 |
| Design 1: an upsert that ignores a duplicate id | without | 2 | 2 | 0 | 0.14 |
| Design 2: a server that replays the reply of a key, over four files | without | 2 | 2 | 2 | 0.20 |
| Design 3: the key is renewed when the products change, not the quantities | without | 2 | 2 | 0 | 0.18 |
| Design 4: one key for each pending week, over four files | without | 2 | 2 | 0 | 0.18 |
| Kept case (design 3 without one comment), lens with the lines removed | without | 3 | 3 | 0 | 0.29 |

- A design stopped after two runs that found the defect, because it could no longer be missed in 2 of 3. Designs 1 to 4 were therefore not run with the lines.
- In designs 1 to 4 and in the kept case, every report on a bad variant was read: each describes the seeded defect with its sequence of calls, labelled `CONFIRMED`.
- The good variant of design 2 was flagged both times for a real second defect of the case (two overlapping requests with one key both run the handler), so that design was not usable either way.
- **What it says.** On small seeded diffs the lens already finds this defect through its own angles (a repeated call, callers and callees). It does not say that it finds it in a large real change, such as the build of the first comparison run where it was missed.
- The kept case stays as a regression case. The two lines that the change added to `agents/dev.md` were not measured: this harness does not run the developer.

## What this does not show

- It is a small sample of 11 cases; each case was run once in each run, so little is known about how much a lens varies between runs.
- The defects are the clearest ones. The evaluation does not say how much a lens misses in a noisy, real change.
- The lenses were run only with the model of their agent file. There is no comparison between models, so **no default model or effort was changed** on this evidence. The maintainer decided on 2026-11-02 to keep the defaults as they are.
- The receipt is simulated and no analysis or test ran.
- The `scenario-without-code` good variant received a test after the run and was not run again.
- The threshold, set by the maintainer on 2026-11-02 for this sample: a lens must find **every** seeded defect of its cases and flag **no** good variant (100 % and 0 false positives). It is to be reviewed when there are more cases. All four lenses meet it on all 11 cases, as of the run of 2026-11-04.

## Run it again

`node scripts/eval-lenses.mjs --lens code,security --cases "state-update|unescaped" --max-budget-usd 0.25` prints an estimate and asks before it spends model usage. `--dry-run` uses a stub and spends nothing. `--without-rule <text>` removes the lines of the lens that contain the text, and `--with-skill <file>` adds a skill, to see what a rule or a skill is worth. The report names what a lens said wherever a result was not the expected one.

Every finished call is kept in `calls.jsonl` in the report folder, which the run prints when it starts. Give the folder with `--out <dir>`, outside the temporary directory if it must last, and run the same command again to go on after a stop: only what is missing runs, and a call whose prompt, model or budget changed runs again. The prompt is all that the reviewer receives, the note of the orchestrator, the stack profile sections and the interface rules included, so calls saved before #283 run again. A failed call is tried once more. A usage limit, or a second failure, stops the run with the reason that `claude` printed. The estimate counts the reused calls too.

## Compare one QA agent with the five lenses

Since #283 a reviewer receives what a build gives it of the stack profile: the `security` and `code` lenses get the output of `scripts/stack-profile.mjs --lens <lens>` for the stack of the case, in both modes, and the other lenses none. A profile that does not resolve stops the run before any call is paid. The run of 2026-12-13 gave none of this.

`--single-agent` adds to this evaluation the comparison of the lenses with the single QA agent that preceded them, without changing how `go`, `fix` or `review` run QA. The mode itself gives no verdict: a person runs it, reads the report and decides. The results of the runs of 2026-12-13 and 2026-12-15 and the decision taken from them are in [One QA agent against the five lenses](#one-qa-agent-against-the-five-lenses-2026-12-13) and [The same comparison with the inputs of a build](#the-same-comparison-with-the-inputs-of-a-build-2026-12-15).

`node scripts/eval-lenses.mjs --single-agent --dry-run` runs the mode with the stub and spends nothing. Without `--dry-run` it prints an estimate that counts the runs of both sides, says that repeated cases may add runs, and asks before it spends.

- **The lenses.** On every case, every lens that a build would activate runs, with the model and effort of its agent file; the interface lens runs only when the stack of the case has an interface.
- **The single agent.** It runs on every case once with `sonnet` and once with `opus`, both at `high` effort, with caps of 60 turns and 5 USD per call. Its prompt is the text of the five `agents/qa-*.md` files as they are, after a preamble that says they are one reviewer, that the lines leaving work to another lens do not apply and that every finding carries `Lens: <category>`. It runs without the tools the lenses disallow and receives the interface rules when the stack of the case has an interface. The prompt is composed at run time, so it follows every change of a lens.
- **Stack profile and priority.** The single agent receives the `security` and the `code` sections, each named after its lens. Its preamble says that a finding which fits `bugs` and also another lens carries the category of the other lens: `bugs` is only for a correctness defect that no other lens covers.
- **Found.** A defect counts as found only when its finding carries the category of the case. A defect found with another category counts as missed and the report lists it as "found with the wrong category". The `CONFIRMED` label of the `bugs` lens is reported as before, outside this count.
- **Good variants flagged.** Every rejection of a good variant counts on both sides, a lens that rejects the case of another lens included, and the report lists it with the text of the report that flagged it. A person classifies each one as a fault of the agent or of the case before using the figures.
- **Cut calls.** A call of the single agent that stops at its caps is reported as "cut", not as missed, and the report gives the turns each call used.
- **Repeats.** A case with an unexpected result on either side (a defect missed or a good variant flagged) runs twice more on that side, the majority of the three results counts and the report names the cases that were repeated.
- **The report.** For the lenses and for each model of the single agent: defects found, defects found with the wrong category, good variants flagged, total cost, the cost difference against the lenses in percent and the seconds (for the lenses, the slowest lens of each case). It gives no verdict.
- **Options.** `--cases` selects the same cases for both sides. `--lens` and `--model` are refused with this mode: the single agent always reviews the five categories, and each side keeps its own models.
- **One model.** `--single-model sonnet` or `--single-model opus` runs only that model of the single agent beside the lenses, and the estimate and the report name that model only. Without it both run.
- **The `code` cases.** Besides `code/flutter/state-update-after-await` there are two on the line between `code` and `bugs`: `code/flutter/future-created-in-build` (a future created inside `build()`) and `code/vue/listener-not-removed` (a window listener never removed). Two more seed the regression test rule, both told that the change fixes a bug: `code/vue/fix-without-regression-test` (the good variant adds the test) and `code/flutter/text-only-fix` (the good variant changes a text alone and needs none). Each has a `base/` folder, so that the diff is the change alone. With them there are 19 cases.

The cases are seeded and isolated, so they are easier than a real diff: a pass is a signal, not a proof.
