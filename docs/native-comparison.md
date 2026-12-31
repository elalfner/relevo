# Comparison with the setup with no plugin

English · [Español](native-comparison.es.md)

This page records the first run of the comparison of [#366](https://github.com/elalfner/relevo/issues/366): one issue built three ways, on 2026-12-28 and 2026-12-29. Read the limits before you rely on the numbers: it is one issue and one run for each way, and it decides nothing on its own.

## What was compared

The issue was a feature of the web panel of a private project, already built once. It was built again from the commit before it, in a private copy with no later history.

| Way | What it received | How it built |
|---|---|---|
| A, native | A request of three sentences | Plan mode, then auto mode, with a hook that runs the type check, the lint and the unit tests when a turn ends |
| B, OpenSpec | The text of the issue | `/opsx:propose`, then `/opsx:apply`, with the same hook |
| C, Relevo 0.27.1 | The text of the issue | `/relevo:go <n> --here` |

A and B built from the same base commit plus a setup commit that added the hook, turned Relevo off and took its lines out of the project rules. The copy had no remote and could not read the issue on GitHub. For A, the setup also took out the OpenSpec rules and skills, although the `openspec/` folder stayed. C built from the base commit, as a project that uses Relevo would. All ran in a cloud session on a subscription, with Claude Sonnet 5.6 as the main model; C used a stronger model for part of its agents. A and B ran without a terminal and were told to end their turn when they had a question. None had a pull request review, so `/code-review` ran on each result instead.

A separate agent graded the three results without knowing which was which. It ran the code against a local backend, and applied the scenarios and edge cases of the issue to the three.

## Results

| | A, native | B, OpenSpec | C, Relevo |
|---|---|---|---|
| Blind rank | 3 | 2 | 1 |
| The 10 scenarios of the issue | 4 met in part, 1 not met | 1 met in part | all met, with one caveat that the three share |
| Machine time to build | about 9 min | about 18 min | about 38 min |
| Cost to build | up to $1.72 | up to $3.35 | $9.82 |
| Separate `/code-review` | $0.38 | $0.38 | $0.43 |
| Questions about the issue | 0 | 0 | 0 |
| Accepted at the first build | not judged | not judged | not judged |
| Minutes of the person | not measured | not measured | not measured |
| Bugs found after the merge | not measured: nothing was merged | not measured | not measured |

The costs are the figures that Claude Code reports for a subscription, not an invoice. For A and B, "up to" means that the figure of the second step may already include the first.

## What the run showed

- **The specification made the largest difference, and the run cannot say how large.** A was graded against requirements that it never received. It also had faults of its own, such as losing the keyboard focus.
- **B came close to C.** B did not recognise one error of the server, which the QA of Relevo caught, and it lost a refusal in silence when the person left the view. C cost about three times as much.
- **No result came out clean.** The three shared two defects: a reason that the person edited before a retry was discarded, and a reason was lost when the window changed width.
- **A real backend showed what green tests hid.** A and B did not recognise the error as the server sends it, and the tests with a simulated server did not show it.

## Fourth way: a Direct build

On 2026-12-31 the same issue was built a fourth way, **D**: Relevo 0.28.0 with `Route: direct` (one developer launch, the gate and each lens once, no automatic retry). It ran under the conditions of C. A new grader of the same kind graded the four results blind.

| | A, native | B, OpenSpec | C, Pipeline | D, Direct |
|---|---|---|---|---|
| Blind rank | 4 | 3 | 2 | 1 |
| Machine time to build | about 9 min | about 18 min | about 38 min | about 23 min |
| Cost to build | up to $1.72 | up to $3.35 | $9.82 | $6.42 |
| Passed its own QA | no QA | no QA | yes, after one retry | no |
| Separate `/code-review` | $0.38 | $0.38 | $0.43 | $0.40 |

- **D cost about a third less than C and took about 40% less time,** and ranked above it. The grader was only moderately sure of that order: C handled errors better, and D did better at not reporting data as saved when it was not.
- **D is not finished.** Its QA rejected it because it did not recognise one error of the server, and a Direct build does not retry. `/relevo:fix` was not run, so its cost and time to an accepted result are higher than the table says.
- **D was the only one that did not discard an edited reason on a retry.** Relevo 0.28.0 adds a rule of the developer for that case (#388). One run does not show that the rule is the cause.
- D still cost about twice as much as B.

## Limits

- One issue, of one platform, and one run for each way.
- The specification was already written, with Relevo, before the run. The time to write it was not measured.
- The request of A was written from that specification, so it already carried some of its decisions. The project rules and documents had also grown with Relevo. A native build with neither would probably have done worse.
- The person who ran the comparison knew the original solution.
- The models were not the same in the three ways.
- The grader is of the same model family as the builders.
- C needed permissions and two changes to the setup before it built. Those attempts cost about $1 more, which the table does not count.

## Capabilities that were not measured

Review on a device with recorded evidence, and builds in your own GitHub Actions with your plan or API key, are things Relevo does that the setup of way A does not include. This run used neither, so it says nothing about their value.

## What is next

A second issue, on another platform, before any decision.
