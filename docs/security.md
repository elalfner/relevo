# Security model

English · [Español](security.es.md)

Relevo lets an AI agent write and run code in your repository, unattended. This page says what it does to keep that safe, and what it does not do. It reduces the risk; it does not remove it, and the human review of the pull request is the last barrier.

## What Relevo protects and how

| Threat | Measure | Enforced by |
|---|---|---|
| The agent pushes to the base or release branch | a ruleset that lets the agent create only `feature/*` branches; `/relevo:init` creates it and `/relevo:doctor` warns when it is missing | the platform |
| The agent or the automation approves or merges | approval and merge are explicit human acts: `/relevo:ship` asks for a written confirmation, the ship workflow merges only when a person applied `relevo:ship` (a label from a bot ships nothing), and the author cannot approve their own pull request | the platform, and `ship` |
| A pull request makes its author eligible to ship it | the ship workflow reads `relevo.yml` from the base branch and its scripts from the published package, and runs nothing from the branch (git runs without hooks) | the runner, and a script |
| Text in an issue, comment or log is taken as an instruction | text is treated as data, and the agent has a closed list of tools with no web access (`WebFetch`, `WebSearch`, `curl` and `wget` are refused) | the runner |
| Someone without the right skips the review capacity of the team | `relevo:urgent` counts only when the person who applied it could mark the issue `ready` (maintainer when `trust` is `public`); any other label is removed with a comment, and it never skips the specification, the dependencies or `limits.concurrent_agents` | a script |
| The issue is edited after someone labelled it `ready` | before an issue is claimed, in the cloud or on a machine, the last edit of its title (the `renamed` events of its timeline) and of its body (`lastEditedAt`) is compared with the moment `ready` was last applied: a later edit, by anyone, withdraws the approval and nothing is built; when the last edit cannot be read nothing is built either. Before that, the `withdraw` job of `relevo-queue.yml` withdraws the approval of a `ready`, `queued` or `blocked` issue the moment its title or body is edited, with the token of its run and no secret (the labels leave and a comment names the editor and the approver) Between the claim and the build the text is hashed and `go` refuses to build a different one (`issue-hash.mjs`) | a script |
| Someone without the right asks for a build | the `go` label counts only when the person who applied it has the permission of `ready`, and the approver must have it too; a local build needs it from the person who runs it | a script |
| A run changes the files that control the workflow | workflows, `relevo.yml`, `.relevo/`, the folders of skills and the project rules file are protected paths; a commit that touches them is refused (`commit-change.mjs`) | a script |
| An agent or a script reads a file that holds a secret, or publishes it | a list of restricted files (environment files, private keys, credential files, mobile service configuration, `secrets/` and `restricted_paths` of `relevo.yml`) that the agents are told not to read, that a worktree never holds, and that no script of Relevo opens or publishes; one in a diff, or versioned, ends the run in `build-failed` with the reason "restricted file in the diff" ([Restricted files](#restricted-files)) | the runner, and a script |
| A run adds a dependency that runs code when installed | dependency files are protected unless the issue lists them in `Allow-paths:`, dependencies are installed without package scripts, and QA rejects a dependency the design does not justify | a script, and QA |
| A pull request changes the skills the agent follows | the extra skills are read from the base branch, never from the branch under work, and a skill with scripts runs only if `skills.allow_scripts` lists it | a script |
| A repository weakens the checks of a stack | a repository profile can add to the plugin's profile but cannot replace a command; only `platforms.<name>.checks` does, in the open | a script |
| A secret or a temporary marker reaches a commit | the diff is scanned before every commit and push (`scan-diff.mjs`) and the commit is aborted on a match; a name such as `token` or `password` assigned a quoted value of 16 or more characters, or an unquoted value that looks generated (letters mixed with digits, or base64-like), is a match, while a variable, a call or a member access is not | a script |
| A run spends without limit | every run has turn, minute and cost limits (`limits.run_max_turns`, `limits.run_max_minutes`, `limits.run_max_cost`), and a run that reaches one stops: the runner counts the main agent and the cost, and the budget guard of `go` the subagents and the minutes. What is already running is cut at the hard stop, by the script of the long commands and by a hook of the plugin that only ever refuses a call, says nothing outside a build and lets the call through when it cannot read the state. It is a safeguard against overruns, not a boundary: an agent with a shell can edit that state | the runner, a script and a hook |
| Text from a linked repository carries instructions | it is read as data, with a read-only token (`RELEVO_LINKS_TOKEN`: issues, pull requests and contents) that the agent never holds: only the gate, the queue and the step that fetches the references before the agent get it | the runner, and a closed list of repositories |
| A picture in an issue shows customer data to the model, or a download goes somewhere it should not | pasted pictures are downloaded only when `design.images` is on; a script, not the agent, downloads them, from the GitHub attachment domains and linked repositories only, in a step before the agent in the cloud, with size and type limits and the token sent only to GitHub; the files stay out of git | a script |
| A driven review reaches a site it should not | the agent's browser is clean and can reach only `localhost`, the page under review and `review.allowed_origins`, and test credentials are passed by variable name and redacted | a script |
| A driven review shows a screenshot to the model, writes files, or runs without the person's say | the review script takes screenshots only through `capture(name, check)`, which saves them and gives nothing back; it cannot screenshot itself, pass a file path to the browser or print to the agent; the agent itself opens the saved captures of the shot list only with `review.autopilot` `precheck` or `verify` and the confirmation that the data is not production, and on a physical Android phone only the image of the Flutter driver: these are instructions to the agent, not code; the runner starts only with the person's confirmation of the data, before the agreement, and with the exact script `qa` passed | a script, and QA |
| A driven review breaks the person's dev server | extra servers are started and stopped only by `extra-server.mjs`, which never touches a server it did not start, and the review does not switch branches under a server that runs from the working tree | a script |
| A command of the project changes or deletes local data without the person's say | `review.prepare` is shown whole and runs only after a yes for that exact text, which the agent records (an instruction to the agent, not code); the script refuses a text with no recorded yes; remote targets are refused; `go` and `check` never run it | a script |
| The runner runs a different version of Relevo than the one you read | the workflows install the published package at a pinned version (`RELEVO_VERSION`), published from a tag with provenance, and stop if a script is missing; the cloud agent loads its plugin from that same package (`--plugin-dir`), not from a marketplace that would give it the latest version | the runner |
| A job leaves tools, settings or files on a runner that keeps them between jobs | each job installs its tools under its own temporary folder at a pinned version, the Antigravity run uses a home folder of the job, and a last step removes what the job added to the workspace; `/relevo:doctor` states that a self-hosted runner is assumed to persist | the workflow; whether the machine is a sandbox is the runner's |

## What it does not protect

- **The checks before the agent are not a security control.** They stop a run that is plainly missing something, to save a build, and they can be wrong. Every rule they apply is applied again by the guard that already enforces it (the commit script, the scan of restricted files, QA), and those stay in force. A defect in the checks costs a build or a late rejection; it cannot let a protected change through.
- **Prompt injection has no complete defence.** A hidden instruction in a README, a comment or a package can still steer the agent. Relevo shrinks what a steered agent can do (no web, a closed tool list, protected paths, limits), not whether it can be steered.
- **Code the agent writes runs in the runner.** The tests and the build run with the runner's network and permissions. The closed list restricts the agent's tools, not the operating system, so malicious code that the agent was led to write would run there until QA and the review stop it.
- **On iOS the limits of the agent are an instruction, not code.** In an iOS review with the autopilot on, the agent drives the simulator through the `control` tool of Claude Desktop. That it uses only the allowed actions, passes the UDID of the review on every call and acts only in the app under review is an instruction to the agent that no script of Relevo enforces. The notice "Claude is using this device" belongs to that tool, not to Relevo. What stays in code: `review-state.mjs` refuses `precheck` and `auto` until you confirm that the data is not production, and you confirm every line.
- **A self-hosted runner is not a sandbox.** Relevo assumes it keeps its files between jobs, cleans what its own steps add, and cannot tell whether the machine is ephemeral. The agent's code runs with the permissions of the runner's user and the network of the machine, which on your own hardware can reach internal services and the credentials of other jobs. An ephemeral runner (created for one job) or a container is the real barrier; keep the repository private, and do not share the runner with projects you do not control. Runners registered under one user of the machine share what the agent of any of them can read, including the workspaces of the others, so give each runner its own user or a container ([Several runners on one machine](execution.md#several-runners-on-one-machine)). `runner.labels` in `relevo.yml` only chooses where the workflows run ([Where `go` runs](execution.md#self-hosted-runners)).
- **Local mode runs with your credentials.** `/relevo:go <n> --local` and the review run on your machine, with your tools and your accounts. Read what you are asked to run.
- **Branch protection may be unavailable.** On a private repository of a free GitHub plan the platform refuses the rules above; then approval and merge are enforced only by the written confirmation of `ship`.
- **The review script of a driven review is not a sandbox.** The runner refuses a script that reaches the file system or the process, but that is a tripwire; `qa` reads the script first and you should read one that touches anything sensitive.
- **A person is still the last barrier.** QA and the audit catch what they are written to catch. A pull request that looks right can still be wrong; `review.mode` of `peer` or `roles` puts a second person on it.

## Which agent builds

`agent.build` in `relevo.yml` chooses the agent of the cloud build: `claude` (the default) or `antigravity`. Everything in the first table that a script or the platform enforces is the same for both. What belongs to the agent's own runner is not, and this table says how it differs. "Partial" means the control exists but is weaker than it sounds.

| Control | Claude Code | Antigravity CLI |
|---|---|---|
| Closed tool list, no web | enforced by the runner | **partial**: `permissions.allow` and `permissions.deny` in a per-session `--settings` file written outside the repository (with `--mode auto` so allowed commands work in worktrees while `permissions.deny` stays enforced; verified on `agy 1.5.19`). It is a list of command prefixes: `node` can run any script, as Bash can for Claude |
| Turn limit | enforced by the runner | enforced by Relevo's run guard, which reads the event stream and stops the agent; the tool has no limit of its own |
| Cost limit | enforced by the runner (a real ceiling with an API key) | **does not exist.** `limits.run_max_tokens` (enforced by the guard) and the quota and budget of the Google Cloud project that owns the key are the ceiling; a budget alert is not a cap, so use a key made only for Relevo in its own project with a quota |
| Skills that only a person may start | `disable-model-invocation` | the same key is honoured (seen on CLI 1.4.4) |
| Credential | `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` | `GEMINI_API_KEY` |
| The agent itself | the action at `@v1` | the binary, pinned by version and sha512 in the workflow |
| `trust: public` | allowed | refused until a later change lifts it |

What the table does not say, for Antigravity:

- **The key is readable by the agent's commands.** `GEMINI_API_KEY` is an environment variable of the run, so the agent can read it. A key limited to the Gemini API, in a project with a quota, makes that harmless in the worst case.
- **A refused tool does not fail the tool.** Antigravity exits 0 when a tool is refused. The guard reads the refusal from the event stream and fails the run, and says which tool.
- **The guard counts what the tool reports.** A turn is a model response, of the main agent or of a subagent. Tokens are input plus output as the tool reports them; tokens read from the cache are not counted, so the limit is more lenient than the work the model did.
- **A prefix list is not an operating-system boundary.** The closed list restricts which commands the agent may start, not what an allowed command does. This is the same limit as the one above for Claude.
- **Not tried:** that the quality of the adversarial QA holds with a Gemini model; a full code-producing cloud build completing on a real runner (on `agy 1.5.19`, the runner setup, verified binary download, per-session settings, guard launch, usage comment and quota-limit requeue were verified live, while the build itself stopped on test `GEMINI_API_KEY` quota; see `docs/pilot-findings.md`); whether the CLI can update itself during a run.

## The gate, the QA reviewers and their settings

QA is a script (the gate) and five reviewers (`spec`, `security`, `code`, `interface`, `bugs`), each with its own model and effort. This table says, for each control, what holds with each agent, what holds in part and what does not exist. "Not verified" means that Relevo does not claim it: it has not been tried on a real run.

| Control | Claude Code | Antigravity CLI |
|---|---|---|
| The gate runs the checks and no agent can skip it | enforced: `validation-gate.mjs` is a script that `go`, `fix` and `review` run | the same script |
| A reviewer starts only on a diff whose checks ran | enforced by `receipt-check.mjs` before each reviewer, which recomputes the hash of the diff | the same script |
| A reviewer cannot write or edit a file | enforced by the runner: the agent files of the lenses set `disallowedTools: Write, Edit, NotebookEdit` | **partial**: the lens agents are rendered with a tool list that has no write or edit tool, but it keeps the command tool, so a command can still change a file; the prefix list of the workflow is the limit |
| The result is decided by a script that fails closed | enforced: `qa-aggregate.mjs`; a report without a valid first line is never read as a pass | the same script |
| The reviewers are launched in the foreground and the run waits for all of them | the procedure says so and the skill launches the read-only lenses together, in one turn, after the receipt check of the batch | **partial**: Antigravity launches the active lenses in parallel in one turn with a `schedule` batch watchdog (verified live on `agy 1.5.19` with all five lenses), by skill instruction rather than runner enforcement |
| The model of each role | given when the agent is launched | **partial**: `agents.main.model` (`--model`) and native `invoke_subagent` tiers (`flash_lite`, `flash`, `pro`, `inherit`) apply (verified live on `agy 1.5.19`); custom subagent model IDs do not apply and `/relevo:doctor` and `/relevo:init` warn on them |
| The effort of each role | given when the agent is launched (measured: an effort given at launch changes the reasoning of a subagent) | **partial**: `agents.main.effort` (`--effort`) applies for base slugs; per-subagent `effort` does not exist and `/relevo:doctor` and `/relevo:init` warn on it |
| The turn and cost limits count the subagents | **in part**: the cost of a subagent is counted; its turns are not, so Relevo adds them from the log and the comment about the run says when the total went past the limit (it does not stop the run) | **enforced by the guard**: `agent-guard.mjs` counts turns and tokens of both the main agent and subagents from the event stream and subagent transcripts (verified in tests and on live local builds with `agy 1.5.19`) |

Two things the table does not say:

- **The receipt is not a security boundary.** It guards against an omission or a mistake: a reviewer cannot start on code whose checks did not run. It does not defend against an agent that writes a false file, because it lives in the working folder. The guards of the commit (the protected paths, the restricted files, the scan of what is staged) remain the enforcement, and they run whatever any receipt says. The same holds for the record of results that the gate reuses (`.relevo-receipt/checks.json`, written only after a command ran, with no option to record a result without running it): an agent that can write files could forge it, and the CI of the pull request runs the checks again.
- **A setting never turns a reviewer off.** There is no key to disable `spec`, `security` or `code`, or to lower what they block. The one reviewer with a mode is `bugs`: `qa.bugs` is `advisory` by default (its findings are notes), and a finding that cites a hard rule of the project blocks in every mode. A project's exceptions go in its own rules file, which the `spec` reviewer reads.

## What the QA record holds

The comment that ends a build or a fix carries a hidden marker, `<!-- relevo:qa-record -->`: hidden on the page, but readable by anyone who can read the issue, in its source and through the API. It holds the command, whether QA passed, and for each attempt whether the gate was red, the reviewer and class of each blocking finding, its text and the number of notes. Scripts write it from what the gate and `qa-aggregate.mjs` decided; no agent types it.

- A text is one line of at most 160 characters, with known secret shapes redacted, and at most 20 texts are kept; the rest are counted. A finding quotes code, and the redactor can miss a secret in a shape it does not know.
- With `trust: public` there is no text, only counts, reviewers and classes. There is none either when `relevo.yml` cannot be read.
- `relevo qa-report` and the digest count a record only from a comment of a bot or of a person with a role in the repository (owner, member or collaborator), with exactly one valid marker. This is wider than the usage record, which counts bots only, because a local build is posted by a person. So anyone with a role can type a record: the figures are information, not a control.

## Reviewed false positives of the credential scan

A person can mark a line that the scan flags as reviewed, in `.relevo/scan-exceptions.json`:

```json
{ "exceptions": [{ "path": "src/forms/login.ts", "pattern": "password: z.string", "reason": "form validation schema, no value" }] }
```

An exception excuses a **credential** finding when the file matches `path` (one file or a glob of files, such as `src/forms/*.ts`) and `pattern`, as plain text, is on the text that the finding matched (the pattern holds the credential, as in `KEY=<the key>`, or lies inside the matched text). The pattern must describe the credential: another credential on the same line, one that the pattern does not touch, is reported and the line is not excused, and so is a second key of the same kind. The line number never matters, so the exception survives a moved line. A line that is not listed is refused as before, and a temporary marker is never excused. Each entry needs a reason; an entry that names a folder, uses `**`, covers every file of a folder (`*`), has a pattern shorter than 8 characters or has no reason is refused and never applied (the report names it). A list that is not valid JSON excuses nothing.

The list is read from the last commit (`HEAD` for a commit, the base branch for the validation gate), never from the working tree, and `.relevo/` is a protected path, so an unattended run cannot add an exception: a person commits the file, and a pull request shows the change. The commit script and the receipt of the gate say how many exceptions were applied, with their path and reason, and the comment of the run repeats them.

## Pinned actions and caches

The workflows pin the actions they use by full commit, so a tag that moves cannot change what a run executes (`claude-code-action` is the exception and stays on its major version). Caches follow one rule: a tool that the build downloads (Bun, OpenSpec) is restored first and saved by its own step right after the install and **before the agent starts**, under a key that holds the pinned version, and a restored Bun must report the pinned version before the agent uses it. Nothing is saved when the job ends, because the agent has a shell and could have changed the files that a later run would restore; for the same reason every `setup-node` step sets `package-manager-cache: false`, since that action would otherwise cache npm by itself after the agent when the `package.json` of the project names npm. A restored tool is trusted as far as the cache of the repository and that version check go: a different binary that reports the same version would pass. The commented Vue example of the go workflow caches the npm downloads when the job ends; enable it only if you accept that. The light `decide` job has `actions: read`, to read the duration of recent builds; `actions: write` stays with the jobs that start the queue.

## Restricted files

Some files should be read by no agent and by no script of Relevo: environment files, private keys, credential stores. The list is the base list below plus `restricted_paths` in `relevo.yml`, which only adds (a profile cannot weaken it, and `relevo.yml` cannot take an entry away). It is separate from the protected paths, which are about what a diff may write.

**The base list.** `.env` and `.env.*` at any depth, except the example files `.env.example`, `.env.sample`, `.env.template` and `.env.dist` (the skills and the stacks read them for the names of the variables); private keys and certificates (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.p8`, `*.ppk`, `*.keystore`, `*.jks`, `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519`); credential files of package managers and of the shell (`.npmrc`, `.netrc`, `.pypirc`, `.git-credentials`, `.pgpass`, `.htpasswd`); the service configuration of mobile apps (`google-services.json`, `GoogleService-Info.plist`, `key.properties`); a Firebase service account (`*-adminsdk-*.json`, which holds a private key and cannot be exempted); and a `secrets/` folder at the root and at the root of each platform. The match is by path name, and a name you did not expect (`key.json`) is not on it: add it to `restricted_paths`. This includes a service account renamed to something that does not match `*-adminsdk-*.json` (`key.json`, `service-account.json`): Relevo never opens a restricted file, so it cannot detect one by its content.

**What the tool denials cover of `.env.*`.** The rules of Claude Code cannot say "except `.env.example`", so the denials of the cloud workflow and of `/relevo:init` list the common variants (`.env.local`, `.env.development`, `.env.production`, `.env.staging`, `.env.test`, `.env.testing`, `.env.dev`, `.env.prod`, `.env.qa`, `.env.ci`, `.env.preview` and `.env.*.local`), not every `.env.*`. A variant outside that list (`.env.docker`, `.env.backup`, `.env.old`, `.env.stage`) is restricted for Relevo's own scripts and is not in the worktree, but no agent tool denies it: add such names to `restricted_paths`, which does write a denial for each entry. The four example files are the only exempt names.

**A versioned mobile configuration file fails every run, unless you exempt it.** A repository that deliberately versions `google-services.json` or `GoogleService-Info.plist` (Firebase documents that they hold client identifiers, not secrets) has a restricted file versioned, so `go` stops with the reason "restricted file in the diff" and `/relevo:doctor` fails. Either untrack the file and keep it out of git, or list its name in `restricted_paths_allow` in the `relevo.yml` of the repository: `restricted_paths_allow: [google-services.json]`. The exemption is by name, from a closed set of exactly those two names, and it applies at any depth (`android/app/google-services.json`, `ios/Runner/GoogleService-Info.plist`). An exempted name leaves the whole list: no failure in `doctor`, no stop of `go`, and **no read denial for the agent**, in its settings and in the block of `relevo-go.yml` between the `# relevo:restricted` markers. Everything else stays restricted, `*-adminsdk-*.json` included, and any other value in `restricted_paths_allow` fails validation. The location still counts: `android/secrets/google-services.json` stays restricted because the `secrets/` folder is restricted as a whole. A profile of a stack or platform cannot exempt a name, and if `relevo.yml` does not validate, no exemption applies. While an exemption is active `/relevo:doctor` prints a `[note]` that names the exempted files. After you change it, run `/relevo:init` to rewrite the block of `relevo-go.yml` (`doctor` warns `restricted.workflow` until you do).

**The check is by name.** The path is resolved against the working folder before it is compared, so `a/./b`, `a//b` and `a/../a/b` are the same name, but a symbolic link to a restricted file is not followed: a link with an ordinary name is not recognised.

### Three levels of hiding

| Level | What the agent sees | Where it holds |
|---|---|---|
| **Not in the tree** | "no such file": the file is not there | the tree Relevo builds. `go` builds in a git worktree, which holds only versioned files, and no script copies or links a restricted file into it (a `.worktreeinclude` file is a feature of Claude Code that does, and Relevo's worktree does not process it). A restricted file that is versioned is a failure, not something to hide: `go` stops on it and `/relevo:doctor` fails |
| **Read denied** | the read is blocked and the agent is told so; a directory listing still shows the name | the settings of the agent, below. A name exempted with `restricted_paths_allow` has none of the three levels: it is versioned, in the tree and readable |
| **Shell sandboxed** | the process that opens the file is refused by the operating system | Claude Code, where a person enables its sandbox (the cloud workflow does not); not Antigravity |

The first level is the only one that answers "no such file". At the second and the third the agent learns that something is blocked.

### What each agent enforces

| | Claude Code | Antigravity CLI |
|---|---|---|
| The file tools of the agent | **enforced**: `Read(...)` rules in `permissions.deny`, written by `/relevo:init` between the `# relevo:restricted begin` and `# relevo:restricted end` lines of the cloud workflow, in the `settings` input of the action, which the action merges into the user-level settings of the runner, outside the repository | **enforced** for the exact paths listed: one `read_file(...)` rule for each restricted file that exists in the tree, written outside the repository when the run starts. The tool documents no globs, and a bare name matches only at the root, so a file created after the run starts is not covered |
| The scripts of Relevo | **enforced**: they refuse to open or publish a restricted file, and the safe commit refuses one in the diff | **enforced**, the same |
| A file command in a shell (`cat .env`) | **enforced** for the commands Claude Code recognizes (`cat`, `head`, `tail`, `sed`, redirections), by the `Read` rules | **not covered**: the denial does not reach a command (tried), and the commands in the allow list can read the file |
| A process that opens the file itself (a script, `node -e`) | **not covered in the cloud**: the workflow writes `sandbox.filesystem.denyRead` but does not enable the sandbox, because it has not been shown that the build still fetches, comments, labels and pushes with it on. Where a person enables the sandbox of Claude Code (a local run), the denial refuses the process | **not covered** |
| A command that reads without naming the file (`grep -r`) | **partial**: no `Read` rule covers it by name; in the cloud it is not covered, and where a person enables the sandbox the denial does | **not covered** |
| The content that already reached a transcript or a log | **not covered** | **not covered** |
| A restricted file committed by mistake | **not covered**: it is in the history. `go` and `/relevo:doctor` report it, and the secret must be rotated | **not covered**, the same |

On a person's machine Relevo proposes and checks, and never enforces: `/relevo:init` shows the entries and writes them to your settings only after a yes to that item, and `/relevo:doctor` warns, by path name and without opening any file, for each restricted file that exists in the working folder and that no denial covers.

**No ignore file is a control.** A `.gitignore` entry keeps a file out of git, not out of an agent's reach; `.claudeignore` has no effect according to the documentation of Claude Code, and `.claudecode.json` is not documented as a control. Relevo writes only settings that the documentation of the tool lists as denying a read, and offers none of these files as protection.

## Seeing what the agent did

To find out why a long run stopped you need the output of the agent, and the action's own `show_full_output` prints every tool result to the log as it happens, with no way to redact it, so the workflow template never sets it. Relevo has its own option instead.

- **Turn it on.** For a repository, set `run.full_output: true` in `relevo.yml`. For one run, start `relevo-go` by hand (the Actions tab, "Run workflow") and tick `full_output`; a run started by a label can only use the setting of the repository.
- **What it prints.** After the agent step ends, the log of the run has a group "Agent output (redacted)" with the commands of the agent and the first characters of each result. It appears when the agent step ends, not while it runs.
- **What it saves.** When a run is cancelled, times out or ends without an outcome, the last commands of the agent (at most 200 entries and 200 KB) are written to the summary of the run page (readable by anyone with read access to the repository, and kept as long as the log of the run), and the comment on the issue says where. The workflow uses no action after the agent, so it is the summary and not an artifact upload that holds it. With the option off the transcript holds the commands only, never a result; with it on it also holds the first 300 characters of each result. A run that ends with an outcome saves nothing.
- **Redaction.** Before anything is printed or saved, the text passes a redactor that replaces known secret shapes (provider and cloud keys, tokens, private key blocks, credentials in URLs, the value of an assignment whose name says it is a credential) and the exact values of the model credential and of the workflow token. It works on text and opens no file.
- **It can miss a secret.** A credential in a shape the redactor does not know passes, and a command line can hold one. That is why the option is off by default and why the transcript keeps no results unless you turn it on. The redactor is not a control: the closed tool list, the restricted-file denials and the absence of web access are what keep secrets from the agent, and they stay in force.
- **`trust: public` refuses it.** Validation fails when `run.full_output` is set with `trust: public`, the `full_output` input of a manual start is ignored with a notice, and no transcript is saved, because the run page of a public repository is readable by anyone.

## On a public repository

- Set `trust: public`. Only an issue a maintainer approved with `ready`, and whose build a maintainer requested with `go` or started with `/relevo:go`, is built, nothing runs on content from forks, and `review.mode` cannot be `none`.
- Read an issue written by a stranger before you apply `ready`: what you read is what is built. An edit after `ready` withdraws the approval, and the hash covers the time between the claim and the build.
- Restrict the outbound network of the runner if your platform allows it; Relevo does not do it for you.
- Keep a secret scanner with push blocking enabled in the repository.

## Secrets

- Secrets live only in the secret store of the repository: `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` (or `GEMINI_API_KEY` with `agent.build: antigravity`) for the model, `RELEVO_LINKS_TOKEN` for the repositories in `links`, and `RELEVO_SHIP_APP_ID` and `RELEVO_SHIP_APP_KEY` for the GitHub App of the ship workflow, when the base branch requires checks.
- They never go in `relevo.yml`, in an issue or in a commit, and `/relevo:doctor` shows only whether a secret exists, never its value.
- Workflows do not expose secrets to code that comes from forks.
