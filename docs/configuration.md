# Configuration

English · [Español](configuration.es.md)

Relevo reads its behaviour from one `relevo.yml` per repository, at the root. `/relevo:init` creates and updates it: the quick setup writes defaults (`team.members: []`, `team.spec_writer: null`, `review.mode: none`) and lists them in an "Assumed values" block; edit this file or run `/relevo:init --full` to change them. Never put API keys or tokens in it: they belong in the repository's secret store.

Validate the file with:

```bash
node scripts/validate-config.mjs relevo.yml
```

The shipped template, with a comment on every line, is [templates/relevo.yml](../templates/relevo.yml). The rules are in [the specification](../openspec/specs/configuration/spec.md).

| Setting | What it controls | In the template |
|---|---|---|
| `branches.base` | integration branch: every build branch starts from it and its pull request targets it, whatever the default branch of the repository is | `dev` |
| `branches.release` | release branch, promoted from the base in a separate pull request | `main` |
| `links` | repositories an issue may depend on with `Depends-on: owner/repo#N`, or point to with `owner/repo:path` in `Design reference` and `Code pointers` (a closed list); a private one is read with the secret `RELEVO_LINKS_TOKEN`, a fine-grained token with read access to issues, pull requests and contents | none |
| `tracker`, `git_provider`, `platforms` | where the issues and pull requests live, and the platforms that are built ([Stacks and platforms](stacks.md)); the older `platform: flutter-android` still works | `github`, `github`, one Flutter platform for Android |
| `tracker`, `git_provider` (local) | `tracker: files` with `git_provider: local` is a project of one person with no remote: the issues are files under `.relevo/issues/` and a built issue is merged locally by `/relevo:ship`. The pair must agree, and `review.mode` is `none` | `github`, `github` |
| `depth` | `standard` is how Relevo works. `prototype` lowers the default effort of the developer and of each lens by one step, makes the `spec` and `security` lenses default to `sonnet` instead of `opus`, and makes `/relevo:think` settle first what the code and the rules already answer. It never removes a lens, goes under the `sonnet` floor of the lenses or changes `qa.retries` or the validation gate, and a value you write under `agents` wins; the saving is mostly effort and those two lenses, not a cheaper model everywhere | `standard` |
| `team.members` | GitHub usernames of the people who build and review | empty |
| `team.spec_writer` | who writes the specs; never reviews or merges | none |
| `team.approvers` | who may approve, only used when `review.mode` is `roles` | empty |
| `review.mode` | `none` (solo), `peer` or `roles` | `peer` |
| `review.merger` | who runs `/relevo:ship`: `author` or `approver` | `approver` |
| `review.autopilot` | how much of the review the agent may drive: `off` (the person does everything), `precheck` (the agent walks the lines and records its result; the person confirms every line) or `verify` (the agent may also mark lines it proved with an assertion, a semantic finder, the log or the exit code of a project command; the person confirms the rest and agrees). A web target needs `precheck` or `verify`, and the review recommends `verify`; commit the setting to the base branch | `off` |
| `review.ship_without_ci` | `true` lets the `relevo:ship` label merge a pull request on which no check ran; `/relevo:ship` asks the person instead | `false` |
| `review.allowed_origins` | web origins a driven review may visit besides `localhost`, for example `https://staging.example.com` | `[]` |
| `restricted_paths` | paths or globs, relative to the repository, that no agent or script of Relevo reads, added to the built-in list (`.env` and `.env.*` except the example files (`.env.example`, `.env.sample`, `.env.template`, `.env.dist`), private keys and certificates, credential files such as `.npmrc` and `.netrc`, mobile service configuration, `secrets/`). It only adds: it cannot remove a built-in entry, a profile cannot weaken it, and an absolute path or one that leaves the repository is rejected ([Security](security.md)) | `[]` |
| `restricted_paths_allow` | names that leave the restricted files, only `google-services.json` and `GoogleService-Info.plist` (Firebase client configuration), at any depth; any other value is rejected. An exempted name may be versioned and has no read denial; `secrets/` and `*-adminsdk-*.json` stay restricted, a profile cannot set it and an invalid `relevo.yml` exempts nothing ([Security](security.md)) | `[]` |
| `queue.append_only` | paths or globs, relative to the repository, of files that issues only add lines to (a navigation list, a translation file): naming one does not make two issues wait for each other | `[]` |
| `integration.generated` | paths or globs of generated files (GraphQL types, a lockfile of a code generator): they never make issues wait, and a conflict in one is resolved by running `integration.regenerate` when the base branch is merged into a build | `[]` |
| `integration.regenerate` | the command that regenerates the files of `integration.generated`, run from the folder of the platform; required when that list is not empty | none |
| `worktree.setup` | optional command that Relevo runs in every worktree it creates (`go`, `review`, `fix`, `ship`), after the dependencies and before anything else; it covers what only the project knows, such as environment files and ports. It is always read from the base branch, never from the branch of an issue. Without it, Relevo only lists by name the files the main checkout has and the new worktree lacks | none |
| `skills.allow_scripts` | names of the extra skills that have scripts and may be used; a skill with scripts that is not listed is left out, and `/relevo:doctor` says so | empty |
| `limits.built_unreviewed_per_person` | built issues one person may have waiting; an issue with a valid `relevo:urgent` label starts anyway | 2 |
| `limits.concurrent_agents` | unattended runs at the same time | 3 |
| `limits.review_sla_hours` | hours before a reminder, and the same time again before escalation | 8 |
| `limits.run_max_turns` | turns per unattended run: the runner limits the main agent, and Relevo limits the subagents together to the same number; `none` turns the limit off (see the note on turning the turn and cost limits off below) | 100 |
| `limits.run_max_minutes` | minutes after which an unattended run starts no further agent (at least 5). What is already running is cut 10 minutes later ([the hard stop](execution.md#when-a-run-stops-at-a-limit-or-is-cut)). Keep it at least 5 below the `timeout-minutes` of the build job of the go workflow, which is 60 | 50 |
| `limits.building_alert_hours` | hours without activity before an issue on `building` is reported as stuck ([Where `go` runs](execution.md)) | 3 |
| `limits.shared_file_wait_hours` | hours an issue waits for a file that an active or earlier issue also names before it starts anyway (a whole number of at least 1; [Where `go` runs](execution.md)) | 24 |
| `limits.run_max_cost` | **required** with `agent.build: claude` (the default); may coexist with `limits.run_max_tokens` for dual-tool teams: US dollars per unattended run, or `none` for no limit; choose your own | 5 |
| `limits.run_max_tokens` | **required** with `agent.build: antigravity`; may coexist with `limits.run_max_cost` (for example to run `/relevo:go <n> --local --agent antigravity` in a Claude repository): tokens per unattended run, which Relevo's run guard enforces because Antigravity has no limit of its own | none |
| `runner.labels` | runner of every Relevo workflow, as a list of labels (`[self-hosted, linux-build]`); `/relevo:init` writes it into the workflow files and `/relevo:doctor` checks that they agree. Relevo assumes any runner persists between jobs, so there is no setting for that ([Self-hosted runners](execution.md#self-hosted-runners)) | `[ubuntu-latest]` |
| `runner.build_labels` | runner of the build job of the `go` workflow only, as a list of labels (`[self-hosted, relevo-build]`); every other job keeps `runner.labels`. `/relevo:init` writes it into the build job and `/relevo:doctor` checks each job against its own setting. The number of runners with these labels is how many cloud builds a machine runs at once ([Self-hosted runners](execution.md#self-hosted-runners)) | absent: the build job runs on `runner.labels` |
| `agent.build` | which agent builds in the cloud: `claude`, or `antigravity` (what each can and cannot enforce is in [Security](security.md)) | `claude` |
| `qa.retries` | developer attempts after QA rejects | 1 |
| `agents.main.model`, `agents.main.effort` | model and effort of the main orchestrator agent (optional; under Antigravity, defaults to `gemini-4-neon` and `high`, lowered to `medium` with `depth: prototype`) | tool default |
| `agents.claude.*`, `agents.antigravity.*` | optional tool-scoped blocks (`main`, `ladder`, `dev`, `qa.*`) so Claude Code and Antigravity can coexist in one `relevo.yml`; falls back to top-level `agents.*` and then the tool defaults | tool defaults |
| `agents.dev.model`, `agents.dev.effort` | model (an alias such as `sonnet`, a native Antigravity tier, or a full identifier) and effort (`low`, `medium`, `high`, `xhigh`, `max`) of the developer agent | Claude: `sonnet`, `high`; Antigravity: `inherit` |
| `agents.qa.<lens>.model`, `agents.qa.<lens>.effort` | the same for each QA reviewer: `spec`, `security`, `code`, `interface` or `bugs`. An unknown lens fails; only the `bugs` reviewer can be turned off, with `qa.bugs` | Claude: `spec` and `security`: `opus`, `high`; `code` and `bugs`: `sonnet`, `high`; `interface`: `sonnet`, `medium`; Antigravity: `inherit` on all five |
| `qa.bugs` | whether the `bugs` reviewer, which looks for correctness defects, can block: `advisory` (its findings are notes and never block), `blocking` (a finding it labels `CONFIRMED` blocks, a `PLAUSIBLE` one is a note) or `off` (it does not run) | `advisory` |
| `qa.rules_from` | project rules QA reads at every run: one file or a list | `CLAUDE.md` |
| `evidence.policy` | `attach_to_pr`, or `local_only` for sensitive data | `attach_to_pr` |
| `digest.issue` | number of the issue where the daily digest is posted as a comment; `/relevo:init` adds the digest workflow only when it is set | none |
| `language` | language of every comment the bot posts (`en`, `es`): hand-offs, queue, usage, and the comments about a run that failed or was cut | `en` |
| `design.images` | `true` downloads a picture pasted into an issue and shows it to the model (a screenshot can show customer data); files already in the repository do not depend on it | `false` |
| `design.system.tokens` | Files or folders inside the repository that hold the colours, spacing and type styles (a theme file, a CSS file of variables). The interface step of `think` reads only these paths, or the ones you confirm. Each must exist and be neither restricted nor protected | `[]` |
| `design.system.components` | Folders with the reusable components that a new screen should use | `[]` |
| `design.system.references` | Folders inside the repository with screenshots or sketches to look at | `[]` |
| `trust` | `private-team` or `public` | `private-team` |
| `run.full_output` | `true` prints a redacted rendering of the agent output in the log of every cloud run and keeps the first part of each result in the transcript of a run that ends abnormally. It may expose a secret the redactor does not know, and it is refused with `trust: public` ([Seeing what the agent did](security.md#seeing-what-the-agent-did)) | `false` |
| `labels` | rename any label; the keys are fixed, the names are yours | `relevo:ready`, `relevo:built`, … |
| `labels.go` | name of the build request: applied to a `ready` issue, it asks the cloud to build it, and the cloud removes it when it decides | `relevo:go` |
| `labels.local` | name of the mark of a local build: a local build adds it next to `building` and it leaves with `building`; nobody applies it by hand | `relevo:local` |

## Platforms, profiles and checks

- Each entry of `platforms` has a `stack`, a `path` and, for stacks that have them, `targets`. [Stacks and platforms](stacks.md) explains the shipped profiles.
- The profile of a stack comes in layers: the file `stacks/<stack>.md` of the plugin, then `.relevo/stacks/<stack>.md` of your repository. Yours adds hygiene text, tools, skills and commands the plugin does not have; it cannot replace a command of the plugin. Commit it, because the cloud and your teammates read it from git.
- To replace a command, write it in `platforms.<name>.checks`, in the open, for example `analyze: "vendor/bin/pint --test && vendor/bin/phpstan analyse"`. Only the commands the profile names (`analyze`, `test`, `format`) can be replaced.

## The model and the effort of each agent

QA is made of five reviewers (see [What each QA reviewer reads of a profile](stacks.md#what-each-qa-reviewer-reads-of-a-profile)), and the developer agent and each reviewer have their own `model` and `effort` under `agents`. Set only what you want to change; everything else keeps its default.

```yaml
agents:
  qa:
    security: { model: sonnet }   # the reviewer of security with the model it would otherwise not use
```

- **The keys**, spelled out: `agents.dev.model`, `agents.dev.effort`, `agents.qa.spec.model`, `agents.qa.spec.effort`, `agents.qa.security.model`, `agents.qa.security.effort`, `agents.qa.code.model`, `agents.qa.code.effort`, `agents.qa.interface.model`, `agents.qa.interface.effort`, `agents.qa.bugs.model`, `agents.qa.bugs.effort`.
- **The cost of the defaults.** `spec` and `security` use the stronger model (`opus`) by default, so QA costs more than when it was one agent on `sonnet`. To keep the previous cost, set both to `sonnet`:
  ```yaml
  agents:
    qa:
      spec: { model: sonnet }
      security: { model: sonnet }
  ```
  The defaults change only on the evidence of an evaluation of the reviewers on seeded defects.
- **A model is a name, not a list.** Write an alias or a full identifier; Relevo does not check it against a list because the list changes, and the runtime refuses one it does not know.
- **No setting turns `spec`, `security`, `code` or `interface` off or lowers what it blocks.** A project's exceptions go in its own rules file (`qa.rules_from`), which the `spec` reviewer already reads. Every rule of that file is a requirement unless its line (or the heading above it) is marked `[advice]`; a finding that cites a requirement as `Rule: <file>:<line> "<its words>"` blocks, whichever reviewer wrote it. A finding that cites an `[advice]` line is a note only when its text names that advice; a real problem found by `spec`, `security` or `code` that carries an advice line on the side still blocks.
- **The `bugs` reviewer has a mode of its own.** It looks for defects that have a concrete failing input, state or actor, and it labels each finding `CONFIRMED` (it shows the input and the line) or `PLAUSIBLE` (a fact outside the diff decides it). With the default `qa.bugs: advisory` its findings reach you as notes in the hand-off and never change the result of a run, so a build that passed before still passes. `blocking` lets a `CONFIRMED` finding send the work back to the developer; `off` removes the reviewer and its cost. It is not blocking by default until an evaluation on seeded defects supports it ([lens evaluation](lens-evaluation.md)).
- **With Antigravity**, Gemini 4 defaults apply: `agents.main` defaults to `gemini-4-neon` with `effort: high` (`medium` under `depth: prototype`), the `auto` ladder is `[flash_lite, flash, pro, inherit]`, and `dev` plus all five QA lenses default to `inherit` (with QA `auto` floor `inherit`). Put Claude- and Antigravity-specific overrides under `agents.claude` and `agents.antigravity` so both tools coexist cleanly. `/relevo:doctor` and `/relevo:init` warn specifically on fields Antigravity does not apply (per-subagent `effort`, custom subagent model IDs outside the native `invoke_subagent` tiers, or `agents.main` effort-suffix conflicts) while confirming that `agents.main` and valid subagent tiers are active.

### Choosing the model for each issue: `auto`

A role can be `auto` instead of a model name. A script (`scripts/model-plan.mjs`, which `go` runs once before the first launch) then picks its model from the issue, between a floor and a ceiling; nothing is decided by the main agent.

```yaml
agents:
  ladder: [haiku, sonnet, opus]     # the order of the models, lowest to highest (this is the default)
  dev:
    model: auto
    ceiling: sonnet                  # optional: the highest model auto may use for this role
    floor: haiku                     # optional: the lowest model it may pick by size
  qa:
    spec:
      model: auto
```

- **The ladder** is only an order. Relevo does not check the names against a list of models; a new model is a new line in `agents.ladder`.
- **The range.** Without `ceiling` it is the default model of the role (developer `sonnet`, spec and security `opus`, code, interface and bugs `sonnet`), and without `floor` it is one step below. A QA lens is never below `sonnet` by default (the lens evaluation did not pass `haiku` for `code` and `interface`, `docs/lens-evaluation.md`); write a `floor` to go lower. So `auto` cannot cost more than the defaults unless you raise a ceiling.
- **The score.** The size of the change (pending tasks plus scenarios of the issue: up to 6 takes the floor, up to 14 the middle, more the ceiling), raised one step when the issue allows a dependency file in `Allow-paths:` or names a security-sensitive area (authentication, credential, token, password, payment, permission, secret, encryption). The security lens goes to its ceiling in both cases. With no tasks and no scenarios to score, the default model of the role is used. The effort is not scored: it stays the configured one.
- **The issue can ask.** A line `Model: <name>` (developer) or `QA-model: <name>` (every lens) is read only for a role on `auto`. It can choose any model inside the range of the role, between its `floor` and its `ceiling`: a name above the ceiling is lowered to it and a name below the floor is raised to it, and the plan says so (each QA lens by its own range); a name that is not in the ladder is ignored, and with `trust: public` the lines are ignored. The lines are part of the text of the issue, so the hash of the issue covers them. `/relevo:issue` may propose one, with its reason, and writes it only if you confirm.
- **A role that is not `auto`** keeps the model written, whatever the issue says. `limits.run_max_cost` stays the hard stop in every case.
- **The replicas of a replicated build follow the developer.** A replica runs one name below the planned model of the developer, never below its `floor`, and only when the developer is on `auto` (see [Replicated builds](execution.md#replicated-builds)). The developer is written, `sonnet`, by default, so every replica then runs on `sonnet` and replication saves nothing: set `agents.dev.model: auto` to get the cheaper replicas. A small change is planned on the floor already, and then a replica has nothing cheaper either.
- **The comment says what was used.** The usage comment of a run lists, for each role, the model, the effort, whether it came from the configuration, from `auto` or from the issue, and why. If the plan cannot be made, `go` uses the configuration and says so.
- **A retry goes one level up.** When the gate is red or QA rejects the work and the developer runs again in fix mode, a developer on `auto` goes one name up `agents.ladder` (`haiku` to `sonnet`, then `opus`) and never past its `ceiling`. A developer whose model is written in `relevo.yml` stays on it, and the lenses are not raised. With the default ceiling (`sonnet`) a retry never costs more than the defaults; raise `agents.dev.ceiling` to allow a retry on `opus`. The comment says each step.

## What the limits mean

- `limits.run_max_cost` is required when `agent.build` is `claude`, and `limits.run_max_tokens` is required when `agent.build` is `antigravity`. Both may coexist in one `relevo.yml` (the inactive one is validated when present, so a Claude repository can set `limits.run_max_tokens` for `/relevo:go <n> --local --agent antigravity`). With an Anthropic API key, `run_max_cost` is a real ceiling on spending per run; with a subscription token the reported cost is notional, so it is a safety net against a runaway run.
- With `agent.build: antigravity`, `limits.run_max_tokens` is enforced by Relevo's run guard because Antigravity has no cost limit of its own, and the quota and budget of the Google Cloud project that owns `GEMINI_API_KEY` are the ceiling that really holds. `trust: public` is not accepted with it yet.
- `limits.run_max_turns` is the main control with a subscription, together with a low `limits.concurrent_agents`: the quota is shared by every run and by the interactive use of the account.
- **Turning the turn and cost limits off.** A build that is going well can be stopped by its turn or cost limit and then costs more to resume. `limits.run_max_turns: none` and `limits.run_max_cost: none` (the word, nothing else: an empty value keeps the default, and `0` or any other word is refused) turn them off, together or one by one, with any credential. A run is then started without `--max-turns` and `--max-budget-usd`, the guard of the subagents does not stop on turns, and with Antigravity the run guard does not stop on steps; the time limit `limits.run_max_minutes`, `limits.run_max_tokens` and the quota of the account still stop a run, and neither accepts `none`. The defaults do not change: `/relevo:init --full` asks one question, with limits or without limit, and suggests without limit for a subscription token and with limits for an API key; the quick setup (`/relevo:init`) does not ask and applies that suggestion (100 turns and 5 USD with an API key, `none` and `concurrent_agents: 1` with a subscription token). With an API key and `limits.run_max_cost: none` a run has no ceiling on spending, and `/relevo:doctor` warns about it. The cloud workflow reads both limits from `relevo.yml`; a go workflow installed by an earlier version keeps the numbers written in it until `/relevo:init` updates it.
- **Two caps for turns, not a sum.** The runner counts only the turns of the main agent against `--max-turns`. Relevo counts the subagents itself: when each one finishes, `go` records its tool calls from the usage block that ends its report (its turns are the calls plus one), and before it launches the next agent (the developer again, or the next QA lens) it asks `run-budget.mjs`. When the turns of the subagents together reach `limits.run_max_turns`, or the run has lasted `limits.run_max_minutes`, no other agent starts and the run takes the failure path with the reason `run limit reached`, naming the agents that did not run. The guard stops a run only on a figure it can read; one agent that is already running is not stopped in the middle. The comment about the run still says when the total of turns went past the limit.
- **The work is not lost at a limit.** When `go` stops at a limit it commits the work as `wip: stopped by limit (#N)` and pushes it to the branch of the issue, and `/relevo:go <n> --resume` continues from it. When the runner cuts the agent (the turn or cost limit of the runner) or the job is cancelled or times out, a step of the go workflow that always runs does the same for the working tree that is left, through the same scans as any commit (protected paths, restricted files, markers, credentials); it never forces a push and overwrites nothing: it pushes only a fast-forward of what the remote has, and leaves alone a remote branch with commits this run does not have.
- A run that reaches a turn, minute or cost limit stops and the issue becomes `build-failed` with the reason, and the comment says whether the work was kept. [Where `go` runs](execution.md) has the rest.
