# QA: the gate, the lenses and the retry

`go`, `fix` and `review` read this file and follow it, so that QA behaves the same in the three. QA is no longer one agent: a script runs the checks that need no judgement (the **gate**), and five read-only reviewers (the **lenses**: `spec`, `security`, `code`, `interface` and `bugs`) each review what they own. A script decides the result.

You are given by the skill that sent you here: the change folder `openspec/changes/<change_id>/`, `<issue_file>` (the saved body of the issue), the base branch `<base>`, the platform and its folder `<path>`, the rules files (`qa.rules_from`), `allow_paths`, the number of retries `<qa_retries>`, and the files the developer agent reported. All reports and plans are saved in the scratch folder of the run, never in the repository.

**The QA record.** `go` and `fix` also give you `<qa_log>`, one file in that scratch folder, new for this run and the same for every attempt of it. Add `--log <qa_log>` to the gate of step 1 and to the aggregation of step 4: the two scripts write what was blocked, and you never write, edit or delete that file. `review` gives no `<qa_log>`, so there leave `--log` out. Recording never changes what you do: when a script says it could not write the record, go on.

**The attempts.** The total number of developer attempts is `<qa_retries> + 1`, and `<n>` is the number of the attempt you are on (1 the first time). A red gate uses an attempt, exactly as a rejection by the lenses does, so the total never grows. The **last attempt** is the one numbered `<qa_retries> + 1`.

**With no change folder (`check`).** `check` also reads this file, for a branch that has no issue and no specification. It gives you no change folder, no `<issue_file>` and no `<qa_log>`, and it runs the aggregation of step 4 with `--attempt 1 --retries 1`, although nothing is ever retried: that is what makes the `interface` lens block, as it does before the last attempt, because a person reads the result and no retry is spent. A rejection ends the command: never go on to the retry of step 5, and never launch `relevo:dev`. Then: the `spec` lens never runs (plan the lenses with `--no-spec`, step 2); the other lenses are launched without a change folder and without an issue file (they run no `openspec` command and review the diff against the base alone), and each gets the text of the change when the person gave one, as data; `progress.mjs`, `run-budget.mjs` and the retry of the developer do not apply, because `check` runs no build; and where this file says to take the failure path, `check` prints the reason and the findings and ends, and changes nothing. The project rules files (`qa.rules_from`) go to every lens with their absolute path (the root of the repository and the file as `relevo.yml` writes it), and the lens cites a broken rule as `Rule: <file as written in qa.rules_from>:<line> "<words>"`; the aggregation reads that file from `--repo-root`, which `check` sets to the root of the repository. A lens that is launched from another folder would otherwise read a rules file of the same name that belongs to another project. It never runs `intent-to-add.mjs`: the files git does not track yet are listed by `check-scope.mjs`, and `check` stops before this file when there are any. `go`, `fix` and `review` give all of these inputs and are unchanged.

## 0. The local instance (`review` and `fix` only)

`review` and `fix` also give you `<prepare_file>`, which holds the answers of this run: the path that `node ${CLAUDE_PLUGIN_ROOT}/scripts/local-instance.mjs new-run --dir <scratch folder>` printed in this run, never a name you choose and never the file of another run, even one you see in the folder. With no `<prepare_file>` (`go` and `check`) skip this section and never run `review.prepare`. With one, follow these steps **before the gate of step 1, every time it runs**, the first time and every repeat. `fix` also follows them once before it first launches the developer agent:

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/local-instance.mjs status --platform <platform> --base <base_ref> --run <prepare_file>
```

`<base_ref>` is the `--base` that step 1 gives the gate. It prints `{ local_instance, prepare, id, path, action }`. With `action` `none` (no `review.prepare`), `declined` or `current` (nothing changed since it was prepared) go on to the gate. With `ask` or `run`, **check the reservation first**: `node ${CLAUDE_PLUGIN_ROOT}/scripts/reservations.mjs check --kind instance --key <path> --issue <issue>`. On exit `1` another open review holds the local instance: say which issue and since when, and ask; only on a yes run `reservations.mjs take --kind instance --key <path> --from <folder of the holder> --by <issue> --yes`, and without it prepare nothing (`decline`, below). On exit `3` the reservations cannot be read: say so and ask before preparing.

- **`ask`**: show the whole command of `prepare`, word for word, say that it **can change or delete local data**, and ask **in one question** for a yes to run it **and** the confirmation that the data is not production. This is asked in every `review.autopilot` mode, `off` included. End your turn and wait. On a yes with that confirmation run `local-instance.mjs approve --id <id> --run <prepare_file>` and prepare; on anything else run `local-instance.mjs decline --id <id> --run <prepare_file>`, say that you go on without preparing, and go on.
- **`run`**: the person already said yes to this text and the diff changed since: say in one line that you prepare the instance again, and ask nothing.

To prepare, run the command through the script, never yourself:

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/long-run.mjs start --id prepare -- node ${CLAUDE_PLUGIN_ROOT}/scripts/local-instance.mjs run --platform <platform> --base <base_ref> --run <prepare_file>
node ${CLAUDE_PLUGIN_ROOT}/scripts/long-run.mjs wait --id prepare --tail 40
```

Run `git status --porcelain` before and after: if the command left tracked files changed, name them to the person, and do not revert them. A `refused` line (exit 4 of the script) means the text changed: start again at `status`. The closed list of commands of a Supabase review (`supabase-command.mjs`) is not about this command, which is the project's own and was agreed to. You never start or stop the local instance and never read an environment file.

**When it fails** (`failed`, with the end of its output):

- **The developer agent has changed no file in this run**: stop before the gate, show the output, launch no developer agent and leave the issue as it is. No attempt is used.
- **The developer agent has changed a file in this run**: it counts as a red gate, so do not run the gate. Treat it as `red` in step 1, giving the developer agent the output of this command in place of the receipt's.

## 1. Make the new files visible and run the gate

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/intent-to-add.mjs <files the developer reported>
node ${CLAUDE_PLUGIN_ROOT}/scripts/long-run.mjs start --id gate -- node ${CLAUDE_PLUGIN_ROOT}/scripts/validation-gate.mjs --base origin/<base> --platform <platform> --files <the same files, comma separated> --log <qa_log>
node ${CLAUDE_PLUGIN_ROOT}/scripts/long-run.mjs wait --id gate --tail 2
```

When the orchestrator says that the project has no remote, read the local `<base>` where this says `origin/<base>`.

The gate can last longer than the 2 minutes after which your shell tool cuts a foreground command, so it runs through `long-run.mjs`, which runs it in the background with a log: `wait` returns within 110 seconds and prints one line whose first word is `running`, `passed`, `failed` or `interrupted`. **While it says `running`, run the same `wait` again.** Do not use `&`, `sleep` or your own polling loop. When it ends, `exit=<n>` is the exit code of the gate below, and the log (`--tail <n>` of `status`) has the lines the gate printed. `interrupted` means the job was killed: run the same `start` line again (the gate runs only what it has not already run for this diff). `cut` is different: the time limit of the run ended it (or did not let it start). Never start it again: take the failure path with the reason `run limit reached`, and say in the `finding` that the gate was cut.

Announce the phase `qa` with the attempt, as the skill says, when the gate starts. No agent runs the gate. It runs `analyze` and `test` of the profile from the folder of the platform, the scan for temporary markers and credentials and the check for restricted files, and writes a receipt tied to the exact diff. A check that already passed on this same diff and command (the developer's run of the `test` check, see below) is not run again and the receipt marks it `reused`; a check that ever failed on that diff is always run, so reuse never hides a red result. Its first line is `green`, `red` or `could-not-run`, which `exit=` of the wait line says as 0, 1 or 2:

- **`could-not-run`** (`exit=2`): a tool the profile needs is missing, and the developer agent cannot install one. Do not retry. Take the failure path with the reason `automated validation could not run`, naming what the gate printed as missing.
- **`red`** (`exit=1`): do not launch any lens. If this is not the last attempt, raise the developer for the retry (see "The model of a retry" below) and launch `relevo:dev` in **fix** mode with that model and the Agent `description` `fix <attempt>` (for example `fix 2`, with the number of the attempt that failed), as one Agent call in the foreground, never in the background, ending no turn while it runs (with the resolved path of `long-run.mjs`, as for the first launch), giving it the end of the output of what failed: `.relevo-receipt/receipt.json` holds, for each command, its exit code and the capped tail of its output; give it that, not a summary of your own. This used an attempt: go back to step 1 with `<n> + 1`. On the last attempt take the failure path with the reason `automated validation failed after the retries` and the tail of the failing command as the first finding.
- **`green`** (`exit=0`): go on.

**A red `test` with a local instance (`review` and `fix`, and only while the developer agent has changed no file in this run).** Before you launch `relevo:dev` or recommend any command for a red gate, run `node ${CLAUDE_PLUGIN_ROOT}/scripts/local-instance.mjs notice --platform <platform>`. When it prints nothing, go on as above. When it prints a line, show it and offer, once in the run, to bring the instance up to date and repeat the gate, or to go on:

- **Prepare it**, when `status` of section 0 says `ask`, `declined` (ask the question again) or `run`; with `current` or `none` this way is not offered.
- **The person updates it by hand**: wait until they say it is done.
- **Go on**: the run behaves as above (the developer agent, or the command you would recommend).

After either of the first two, run step 1 again with the same `<n>`: repeating the gate uses no attempt. If it is still red, follow the usual path. In `fix` the developer agent has always changed something by its first gate, so its offer comes at its end, after the retries, as the skill says.

## 2. Plan the lenses

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/lens-plan.mjs --platform <platform> --text-file <issue_file> > <plan.json>
```

With no change folder (`check`), add `--no-spec --diff-base <baseRef>` (the interface lens then runs only when the diff adds interface code outside the tests) and give `--text-file` a file with the text the person gave and the list of the paths that changed, so that the interface rules can match them.

`spec`, `security` and `code` are always active. `interface` is active only when the stack of the platform has an interface and the change matches at least one interface rule beyond the always-on ones; otherwise the script records it as `SKIPPED` with the reason, and you launch no agent for it. `bugs` is active unless `qa.bugs` is `off`, in which case the script records it as `SKIPPED` too; its entry in the plan carries the mode (`advisory` or `blocking`), which the aggregation reads, so pass the plan file as it is. In the first round that launches lenses every active lens reviews the change, so that the developer agent receives all the findings at once; a retry runs fewer (below). The plan also has `batches`: the lenses that are launched together. By default it is one batch with every active lens. If the runtime refuses a launch because it limits the subagents that run at once, make the plan again with `--max-parallel <the limit>` and launch the batches it prints, one after the other.

**The lenses of a retry.** `<plan.json>` is the plan of the first round: keep it, never write over it and never edit a plan by hand. Until a round has launched lenses, every round uses it, so a red gate before the first lenses narrows nothing. After a rejection and a fix, the next round does not launch every lens: before step 3, make its own plan with `--rerun`, giving it the names in `blocked` of the output of `qa-aggregate.mjs` for the last round that ran lenses, separated by commas, also when a red gate came between:

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/lens-plan.mjs --platform <platform> --text-file <issue_file> --rerun <blocked> > <retry-plan.json>
```

Add `--max-parallel` when the first plan needed it. The script keeps the `spec` lens and the lenses named, and holds every other active lens (`held: true`, in no batch and not `SKIPPED`): its earlier approval is kept until the final pass of step 6, where it reviews again. Holding turns no lens off and lowers none. In that round launch the `batches` of `<retry-plan.json>`, and aggregate with `--plan <retry-plan.json>` and one `--report` for each lens it runs.

## 3. Launch the active lenses together, in the foreground

The lenses are read-only and independent, so the lenses of a batch are launched **in the same turn**: one message with one Agent call for each, every call in the foreground. Then wait for all the reports. The same rules hold as for one lens, applied once per batch:

1. **Check the budget of the run** (the section "The budget of the run" of the skill): `node ${CLAUDE_PLUGIN_ROOT}/scripts/run-budget.mjs check --max-turns <run_max_turns> --max-minutes <run_max_minutes>`. If it exits 1, launch nothing and take the failure path with the reason `run limit reached`, naming the lenses of this batch and of the next ones as the agents that did not run.
2. **Check the receipt, immediately before the launch:** `node ${CLAUDE_PLUGIN_ROOT}/scripts/receipt-check.mjs`. If it exits 1 the diff changed since the gate ran (or the receipt is not green): run step 1 again before any lens of the batch. **A lens never starts on a diff whose checks did not run**, and that holds for every lens of every batch: launching together never skips this check, and nothing that can change the diff runs between the check and the launch. Check again before each later batch.
3. Once per round, before the first batch, list the files that are still as the preparation left them (the install step, of the job or of a local build, and `worktree.setup`: a lockfile, `analysis_options.yaml`): `node ${CLAUDE_PLUGIN_ROOT}/scripts/tree-baseline.mjs list`. It prints one path per line, and nothing when nothing was recorded. These files are not part of the change: give the list to every lens as `not_the_change`, so that it leaves them out of the diff it reads and reports no finding about them. A file the developer changed after the preparation is not in the list.
4. For each lens of the batch, record that it starts: `node ${CLAUDE_PLUGIN_ROOT}/scripts/progress.mjs lens <lens> --attempt <n>`. It changes no phase and only feeds the seconds of each lens in the usage record. Then launch the agents `relevo:qa-<lens>` together, giving each the **model** and the **effort** that the model plan gives it (`qa.<lens>` in the output of `model-plan.mjs`, made once by `go` before the first launch; when there is no plan, `agents.qa.<lens>` in the output of `node ${CLAUDE_PLUGIN_ROOT}/scripts/validate-config.mjs --effective`, and for a role on `auto` the default model of the role): pass them as the `model` and `effort` parameters of the Agent tool. The effort given at launch is applied (measured in spike S1 of the design). Never start one in the background and never end your turn while one is running.
5. Give every lens the receipt (`.relevo-receipt/receipt.json`) and tell it that the results of the analysis and the tests are in it: **no lens runs the analysis or the tests**, it reads them there. Give each lens only what it reads besides, and with it the `not_the_change` list when it is not empty and the rules files (`qa.rules_from`), so that a lens that finds a broken rule can cite it (see step 4):
   - `spec`: the change folder, `<issue_file>`, the base branch, the rules files, the folder of the platform, `allow_paths`, and the resolved path of the script it runs, `${CLAUDE_PLUGIN_ROOT}/scripts/issue-sections.mjs`, written out in full (the lens has no `CLAUDE_PLUGIN_ROOT` of its own and must never search the filesystem for a script). It is given no stack section.
   - `security`: the change folder, the base branch, the folder of the platform and the output of `node ${CLAUDE_PLUGIN_ROOT}/scripts/stack-profile.mjs --platform <platform> --lens security`.
   - `code`: the change folder, the base branch, the folder of the platform, the receipt (`.relevo-receipt/receipt.json`), the output of `stack-profile.mjs --platform <platform> --lens code`, the skill paths for `qa`, and the review script when there is one. It never runs the analysis or the tests: it reads the receipt.
   - `bugs`: the change folder, the base branch, the folder of the platform, the receipt (`.relevo-receipt/receipt.json`), the patterns of generated files to leave out of the diff and the rules files. It is given no stack section and never runs the analysis, the tests or the app: it reads the code, as the others do.
   - `interface`: the change folder, `<issue_file>`, the base branch, the folder of the platform, `.relevo-design/manifest.json` when the issue has design references, and the output of `node ${CLAUDE_PLUGIN_ROOT}/scripts/interface-rules.mjs --role qa --platform <platform> --text-file <issue_file>` with the count of rules it left out.
   - On a retry, also the previous report of that lens and the files the developer changed since, so that it checks each earlier finding and reviews only what changed.
6. As each report arrives, save its answer in a file, one per lens (the first line is `QA PASSED` or `QA REJECTED`), record that the lens ended (`node ${CLAUDE_PLUGIN_ROOT}/scripts/progress.mjs lens <lens> --attempt <n> --end`) and record what it used: `node ${CLAUDE_PLUGIN_ROOT}/scripts/run-budget.mjs record --agent relevo:qa-<lens> --tool-uses <n> --duration-ms <n> --tokens <n>`, with the numbers of the `<usage>` block that ends its report.

**A lens that gives no report** (the agent failed or ended with nothing): the other lenses finish and their reports are kept. Ask for that lens again once, alone, after the budget check and the receipt check, with the same inputs and model. If it gives no report again, take the failure path with the reason `lens report invalid`, naming that lens; do not retry the developer agent.

## 4. Aggregate

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/qa-aggregate.mjs --plan <plan.json> --attempt <n> --retries <qa_retries> --report spec=<file> --report security=<file> --report code=<file> [--report interface=<file>] [--report bugs=<file>] --rules-file <qa.rules_from, comma separated> --log <qa_log> [--previous spec=<file> --previous security=<file> --previous code=<file> [--previous interface=<file>] [--previous bugs=<file>]]
```

Keep the reports of every attempt in files of their own (the report of a lens on attempt `<n>` is not overwritten by attempt `<n> + 1`). From the second attempt, pass the reports of attempt `<n> - 1` as `--previous`, one per lens that ran; on the first attempt pass none. With them the script can tell that a lens now rejects what another lens asked for in the attempt before.

It prints JSON and decides: `spec`, `security` and `code` always block, and `interface` blocks on every attempt except the last, where its findings become advisory notes (and always when `qa_retries` is 0). `bugs` blocks only as its mode says: with `advisory` (the default) every finding is an advisory note and nothing can block; with `blocking` only a finding it labels `CONFIRMED` blocks, and one labelled `PLAUSIBLE` (or with no valid label) is a note. A report of `bugs` that is invalid twice does not end the run in `advisory` mode: the script leaves a note and the other lenses decide. Any blocking rejection makes the result `QA REJECTED`.

**A hard rule always blocks.** A lens cites the rule it finds broken on its own line, as `Rule: <file>:<line> "<the words of that line>"`. With `--rules-file` the script finds those words on that line of the file: when they are there and the rule is not marked `[advice]`, the finding goes to `findings` (it blocks) whichever lens wrote it and on every attempt, so the `interface` lens on the last attempt and the `bugs` lens in `advisory` mode cannot leave it as a note, and a report that says `QA PASSED` but cites one becomes `QA REJECTED`. A rule marked `[advice]` (on its line, or on a heading above it) blocks nothing, and a finding that cites it is a note; but on the `spec`, `security` and `code` lenses only when the text of the finding repeats the words of that line, so a real problem with an advice line cited on the side still blocks. A citation whose words are not on that line is not trusted: it is listed in `unverified` and the finding keeps the treatment its lens gives it; put the `unverified` list in the hand-off as a note. Every blocking verdict of this kind can be reproduced by reading the quoted line of the rules file. Its exit code:

- **0, `QA PASSED`**: go to step 6, the final pass, which says whether one is needed.
- **1, `QA REJECTED`**: go to step 5.
- **4**: a report has no valid first line. Ask that lens again, once, saying only that its first line must be exactly `QA PASSED` or `QA REJECTED`, save the new report, and run this step again with `--reasked <lens>`.
- **5**: a second invalid report. Take the failure path with the reason `lens report invalid`. Do not retry the developer agent.

## 5. A rejection

If `contradiction` is not `null`, every blocking finding reverses what another lens asked for in the attempt before and no longer asks for (for example `spec` asked for the question to be read from a constant, the developer did it, and `code` now rejects the assertions on that constant), so another attempt cannot satisfy both: **do not retry**, whatever attempt this is. The script decided it from the reports alone; do not second-guess it, and do not look for a contradiction yourself when it printed `null`. It never lets a finding of `security` or a hard rule be one side, and the result stays `QA REJECTED`. Take the failure path with the reason `QA rejected: the lenses contradict each other`, with the first of `contradiction.pairs` as the finding: pass `contradiction_first_lens`, `contradiction_first_finding`, `contradiction_then_lens` and `contradiction_then_finding` (the `lens` and `text` of its `first` and `then`) to `render-message.mjs build_failed`, so that the comment names both lenses and quotes both findings. The work is kept on the branch like any other QA rejection.

If `all_non_fixable` is `true`, every blocking finding needs something that the developer agent cannot supply (an input the issue depends on, a decision of the specification, or something an unattended run may not do), so a retry cannot succeed: **do not retry**. Take the failure path with the reason `QA rejected: nothing the developer agent can fix`, with `finding_class` set to `first_non_fixable_class` and `retries_skipped` set to `true`. A finding with no class, or an unknown one, counts as `fixable`.

Otherwise, if `<n>` is below `<qa_retries> + 1`: check the budget (`run-budget.mjs check`, as in step 3) and, if it exits 1, take the failure path with the reason `run limit reached` instead of retrying; if not, announce `phase development --attempt <n> --of <qa_retries>`, raise the developer for the retry (see "The model of a retry" below) and launch `relevo:dev` in **fix** mode with that model and the Agent `description` `fix <attempt>` (one Agent call in the foreground, never in the background), giving it the complete reports of all the lenses that rejected, together, run `intent-to-add.mjs` on the files of its new report, and go back to step 1 with `<n> + 1`, announcing `phase qa --attempt <n + 1> --of <qa_retries + 1>`.

If it was the last attempt, take the failure path with the reason `QA rejected after the retries` and the first finding of the aggregation; when `first_non_fixable_class` is not null, pass it as `finding_class` (and no `retries_skipped`).

## 6. The final pass

A round that passed is itself the full pass when its plan held no lens (the first round, or a retry in which every active lens ran): go to step 7. When its plan has a `held` lens, **QA has not passed yet**: every active lens reviews the final result once more before the hand-off. The final pass closes attempt `<n>`: it uses no developer attempt and never launches `relevo:dev`.

1. Its plan is `<plan.json>`, the plan of the first round, with its `batches`.
2. Launch them as step 3 says. Check the budget of the run before each batch (`run-budget.mjs check`; if it exits 1, take the failure path with the reason `run limit reached`) and check the receipt immediately before each launch. If `receipt-check.mjs` exits 1, run the gate of step 1 again with the same `<n>` and `--final` added to its command (the QA record then names a red gate as the final pass): `green` goes on; `red` launches no lens and no developer agent, whatever attempt `<n>` is, and takes the failure path with the reason `automated validation failed after the retries` and the tail of the failing command as the first finding; `could-not-run` takes the failure path of step 1.
3. Each lens reviews the whole change, as in the first round: give it no previous report and no list of changed files. Save its report in a file of its own, never over the report of a round.
4. Aggregate as in step 4, with `--plan <plan.json>`, the `--attempt <n>` and `--retries <qa_retries>` of the round it closes, the same `--rules-file`, `--log <qa_log>` and `--final` (the QA record holds it as a round of its own, named the final pass and not an attempt), and one `--previous <lens>=<file>` for each lens that has one: the latest report it wrote **before** attempt `<n>` (for a lens held in attempt `<n> - 1`, the one of an earlier round). Never give a report of attempt `<n>`: that round passed, so it no longer holds what was asked before it. With them the script can still tell that the final pass rejects what another lens asked for:
   - **0**: go to step 7, with the `advisory` list of this final pass.
   - **1**: do not go to step 5, and launch no `relevo:dev`. When `contradiction` is not `null`, take the failure path as step 5 does for it, with the reason `QA rejected: the lenses contradict each other` and the four `contradiction_*` values of the first of `contradiction.pairs`. Otherwise, whatever `<n>` and `all_non_fixable` say, take the failure path with the reason `QA rejected after the retries` (the class of the exit is `qa-fixable-after-retries`) and the first finding of the aggregation; when `first_non_fixable_class` is not null, pass it as `finding_class` (and no `retries_skipped`).
   - **4** or **5**: as in step 4.

Record a commit as approved by QA (`qa_commit`, `record-qa`) only after the final pass passed, or after a passing round that held no lens: a passing round that held one approves nothing.

## 7. A pass, and the notes

The `advisory` list of the output holds the findings of the `interface` lens on the last attempt, the findings of the `bugs` lens that do not block (each starts with its label, `CONFIRMED` or `PLAUSIBLE`) and the scenarios that only a person on a device can confirm. When it is not empty, the hand-off carries it: pass it to `render-message.mjs built` as `qa_notes` (a list of `{ lens, text }`). The message shows how many there are and names the lens of the first three, and a hidden marker `relevo:qa-notes` carries all of them so that `review` lists each one in its checklist, pending after the retries and naming its lens. Write no file in the repository for them.

## The tests of the developer, and what the gate reuses

The developer runs the full suite once, at the end, as the `test` check of the profile: `node <long-run.mjs path> start --id test --check test --base origin/<base> --platform <platform>`, then `wait --id test` until it stops saying `running` (`go` gives it the resolved path). The command comes from the profile, not from the developer. When it passes on a diff that did not change while it ran, the gate that follows does not run it again; the seconds of each check, with `reused`, go to the comment of the run from the receipt. Nothing records a result without a run. When the orchestrator says that the project has no remote, read the local `<base>` where this says `origin/<base>`.

## What this guards

The receipt guards against an omission or a mistake: a lens cannot start on code whose checks did not run. It is not a defence against an agent that writes a false file, and the same holds for the record of results that the gate reuses (`.relevo-receipt/checks.json`); the guards of the commit (the protected paths, the restricted files, the scan) remain the enforcement.

## The model of a retry

**The clock for the developer.** When this run is a build of `go`, every launch of `relevo:dev` in fix mode, after a red gate or after a rejection, runs `run-budget.mjs check` right before and gives the line with the UTC times of the minutes limit and of the hard stop, as "The clock for the developer" in `go` says. In `fix` and `review` the launch gives no times.

**Saving while it works.** When this run is a build of `go`, every launch of `relevo:dev` in fix mode also runs between the `begin` and the `end` of `mid-checkpoint.mjs`, as "Saving while the developer builds" in step 4 of `go` says. `fix` and `review` run neither.

When a launch of `relevo:dev` in **fix** mode ends, `go` records what it used as "The budget of the run" says: with `--label "tasks <task id>-<task id>"` when it corrected one replica after its gate, and with no label otherwise, so that it counts as corrections.

Before each launch of `relevo:dev` in **fix** mode, ask a script for its model; do not choose it yourself:

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/model-plan.mjs escalate --from <the model the developer ran with last time> --attempt <the number of the attempt that starts> --reason <gate-red | qa-rejected>
```

It prints `{ model, escalated, why }`. Launch the developer with `model`, and keep the effort of the plan. A developer on `auto` goes one name up `agents.ladder` on each retry and never past its `ceiling`; a developer whose model is set in `relevo.yml` stays where it is (`escalated` is `false`). The lenses keep the model of the plan. When the command prints anything else, launch with the model of the last attempt. `<the model the developer ran with last time>` is `dev.model` of the plan the first time and the `model` that this command printed afterwards. The cost limits are checked as for any launch, so a stronger model never raises them.
