# Pilot findings: solo repository (task 3.6)

Date: 2026-10-14. Repository: a private sandbox with a minimal Flutter app, `review.mode: none`, one person. The agent ran in GitHub Actions through `anthropics/claude-code-action@v1`; the review ran on a physical Android 14 device.

This is the first time the code that talks to GitHub ran against the real API. Until now it had only been tested with simulated clients.

## Verdict

The cycle `go` → `review` → `ship` completed for one issue:

1. `relevo:ready` started the workflow. The issue moved `ready` → `building` → `built`, the branch `feature/1-add-a-reset-button-to-the-counter` was pushed, and the hand-off comment was correct.
2. `review` ran on the device: three captures, four checklist lines confirmed, `REVIEW PASSED`, pull request opened against `dev` and the issue moved to `pr-open`.
3. `ship` ran with the written confirmation: the specification was archived into `openspec/specs/` and `openspec/changes/archive/`, the pull request was squash-merged, the branch deleted, the issue closed as completed and its labels removed.

`fix` was not needed: the review found no defect, so that command was not exercised.

## What worked against the real API

| Area | Result |
|---|---|
| `go-plan.mjs` gates and `--claim` | Correct decision and labels for every path below |
| Milestone missing | Not started; comment names the missing milestone |
| Assignee missing | Not started; comment names the missing assignee |
| Incomplete specification | `needs-spec`, comment lists "edge cases"; no build |
| Dependency not merged (`Depends-on: #1`) | `blocked`, comment names #1 |
| Dependency merged | Issue built on top of the merged work |
| Capacity (`built_unreviewed_per_person: 1`, one built issue waiting) | `queued`, no branch, no build |
| `render-message.mjs` (`built`, `needs_spec`, no-milestone, no-assignee, blocked) | Text is clear and carries the right next step |
| `check-issue.mjs` | Flagged a missing "Edge cases" section and an empty title |
| `ship-check.mjs` | Correct against a real pull request, including "GitHub has not finished checking whether the pull request can be merged" right after a push (it resolved on retry) |
| `scan-diff.mjs`, `check-archive.mjs`, `stage.mjs`, `label-change.mjs` | No problems |
| `device.mjs`, `capture.mjs`, `review-state.mjs` | Worked on a real device; `audit` returned `REVIEW PASSED` |

## What failed, with the exact error

### F1. The runner cannot install the plugin from a private repository (blocking)

```
✘ Failed to add marketplace: Failed to clone marketplace repository: Cloning into '...'
fatal: unable to get password from user
##[error]Action failed with error: Failed to add marketplace 'https://github.com/<owner>/relevo.git' (exit code: 1)
```

The template uses a plain URL for `plugin_marketplaces`. That works only when the plugin repository is public. Workaround used: a read-only fine-grained token stored as a secret and put in the URL (`https://x-access-token:<token>@github.com/<owner>/relevo.git`). The marketplace and `relevo@relevo` then installed without trouble.

### F2. An unattended run can end before its subagent finishes (blocking, intermittent)

The agent started the `relevo:dev` subagent in the background and the headless session ended:

```
"subtype": "background_tasks_changed" ... "subtype": "task_started"
"result": "The dev agent is building; I'll wait for its report."
```

The run finished green after 39 s, the issue stayed on `building`, and no comment or branch appeared. It happened in both attempts on issue 2 before the fix; the build of issue 1, which ran the subagent in the foreground, worked. Fix that held: the environment variable `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1'` on the action step. The next run of the same issue built correctly. Fixed in this repository (template and skill, with tests).

### F3. Authentication failed with a subscription token that was pasted wrongly

```
"result": "Not logged in · Please run /login"
```

`claude setup-token` prints the token over two lines. Pasting it as shown broke it. Stripping whitespace (`pbpaste | tr -d '[:space:]' | gh secret set ...`) fixed it. Not a defect of Relevo, but anyone setting up the secret will meet it; the future `init` and the documentation should say so.

### F4. A failed run with `is_error` only says why when full output is on

Without `show_full_output: true` the log says only `Claude result reported subtype success with is_error:true`. With it, the actual message appears. Useful while piloting; not meant for production, since it prints the whole conversation to the log.

### F5. Preflight failure left the issue untouched and silent

`openspec list --json` reported `no_openspec_root`, because `openspec init` creates empty folders (`openspec/specs`, `openspec/changes/archive`) and git does not store empty folders. The agent stopped correctly and changed nothing, but nobody was told: the issue stayed `relevo:ready` with no comment. The same silence happens for any failure before `go-plan` (F1, F3).

### F6. The workflow has no toolchain step

The template installs Node and OpenSpec only. QA runs `flutter analyze` and `flutter test`, so a Flutter project needs a Flutter step. Added as a commented example in the template.

## Parameters of `claude-code-action` that differ from the template (task 6.4)

| Parameter | Template | Used in the pilot | Why |
|---|---|---|---|
| `anthropic_api_key` | `${{ secrets.ANTHROPIC_API_KEY }}` | not used | A subscription token was used instead |
| `claude_code_oauth_token` | not present | `${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}` | Run on a subscription. Accepted together with `--max-budget-usd` and `--max-turns` |
| `plugin_marketplaces` | plain URL | URL with a read-only token | F1 |
| `show_full_output` | not present | `true` | F4, only while piloting |
| step `env: CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` | not present | `'1'` | F2 |
| extra step `subosito/flutter-action@v2` | not present | stable channel, cached | F6 |

Confirmed against the real run, no change needed: `plugins: relevo@relevo`, `prompt: /relevo:go <n>`, `claude_args` with `--max-turns`, `--max-budget-usd` and `--allowedTools "Bash,Read,Write,Edit,Glob,Grep,Task"`, `github_token`, and the `permissions` block. The `id-token: write` permission was not exercised by anything seen in the log. The issue `labeled` event runs the workflow file from the **default branch**, not from the base branch, so workflow changes must reach `main` to take effect.

## `id-token: write` is not needed (task 6.2 of `harden-go-and-agents`)

The build job of `relevo-go.yml` was run in the sandbox repository without `id-token: write`, from `main`. Issue #20 (a small change to the counter screen) went from `ready` to `relevo:built` in about 3 min 30 s, with the hand-off comment posted, QA passed, and every step of the `build` job green, including `claude-code-action`. The template passes `github_token`, so the action does not need the OIDC exchange. The permission was removed from the template.

## `go` with `platforms` and the stack profile (task 6.4 of `platform-registry`)

With `platforms` (one `flutter` entry, target `android`) in the `relevo.yml` of the sandbox repository, and the plugin of `main` with the generic agents, issue #23 (a small change to the counter screen) went from `ready` to `relevo:built` with the hand-off comment, 2 of 2 tasks done and QA passed. The comment quotes the hash of the issue text (`Built from the issue text: de609816`), which shows the `go` of the hardened version was the one that ran.

The first run did not build: the planner queued the issue because the same person already had one built issue waiting (`built_unreviewed_per_person` is 1 in the sandbox). Closing that issue started the queued one on the next queue evaluation, a few seconds later, as designed.

Not seen directly: the log lines of `stack-profile.mjs` and `role-skills.mjs` in the build job; the result is what shows they ran without failing (a failed profile ends the run in `qa-failed` with the reason `profile not resolved`).

## `Platform:` line with one platform (task 5.4 of `platform-line`)

Issue #24 of the sandbox repository says `Platform: app`, the only platform of its `relevo.yml`. With the plugin of `main` (the `Platform:` line, the platform in the decision, `commit-change.mjs --within`) it went from `ready` to `relevo:built` with the hand-off comment: 4 of 4 tasks done, QA passed, and the hash of the issue text in the message (`f4339f71`). The build started at once because the previous built issue had been closed, so the per-person limit did not queue it.

What this shows: the parser reads the line, the planner resolves it, the platform folder `.` leaves the commit scope unrestricted, and nothing in the cloud run broke. What it does not show: the refusal of a file outside a platform folder, or a second platform; those are covered by the tests with throwaway repositories, not by a run.

## Dependencies between repositories (task 5.3 of `cross-repo-dependencies`)

The sandbox repository lists `elalfner/relevo` in `links`, and its secret `RELEVO_LINKS_TOKEN` is a read-only fine-grained token for that private repository. Two test issues were created in `elalfner/relevo` (one closed as completed, one left open) and two in the sandbox that depend on them.

- Issue #28 says `Depends-on: elalfner/relevo#13` (open). It went to `relevo:blocked` within seconds, and the comment names the reference: "Waiting for elalfner/relevo#13 to be merged". The comment does not say the issue could not be read, so the token read the private repository.
- Issue #29 says `Depends-on: elalfner/relevo#12` (closed as completed). It went from `ready` to `relevo:built` with the hand-off comment: 4 of 4 tasks done, QA passed.

Not run in the cloud: a dependency that cannot be read (no token), a repository outside `links`, and the wake-up of a blocked issue when the other repository finishes. The first two are covered by the tests; the wake-up is the queue's scheduled run, which was not waited for. Setting up this check also needed three changes in the sandbox that were not obvious: the secret mapped in two workflow steps, `links` in its `relevo.yml`, and a merge of `main` into `dev` because the squash-merged promotions had left the two branches with different history.

## Execution modes: pause and consumption (task 6.4 of `execution-modes`)

- With the repository variable `RELEVO_CLOUD_GO` set to `off`, the `go` run for a `relevo:ready` issue ended `skipped` in 1 second. The issue stayed `ready`, with no comment and no `building` label.
- After deleting the variable, `ready` had to be applied again (remove the label and add it back) for the build to start: the event that was skipped is not replayed. It then built to `relevo:built` in about 7 minutes.
- The agent runner's `execution_file` is a list of events whose `result` entry carries the turns, the cost and a `usage` object. The comment read "14 turns, about $0.43 (notional: a subscription is not billed per run), 5,207 tokens". The token count excludes tokens served from the prompt cache, which are reported apart.
- **A false usage limit**: the `execution_file` carries `rate_limit_event` entries all through a healthy run (`rate_limit_info.status` `allowed`, a utilization of 1 to 2 percent). A run whose agent stopped after its shell failed (final result with `is_error: false`) got the usage-limit comment because the detector matched the event name. It now reads only a final `result` that is an error (or ends with a failed exit code) and a rate-limit event whose status is not `allowed`.
- Not seen: a real usage-limit failure, the no-credential comment in the cloud, and a real `/relevo:go --local` run.

## `fix` and `ship` checks (task 3.3 of `fix-and-ship-hardening`)

- `fix-stash.mjs` on the sandbox repository: with a modified tracked file and an untracked one, `save` left the tree clean, `find` returned the stash of the issue and `pop` brought both files back.
- `archive-state.mjs` on the sandbox: a change archived in an earlier pilot reported `archived`; a change that does not exist reported `missing` with exit 1.
- Not tried: `ship-check.mjs` against a real pull request. The GitHub command line was not logged in in this environment, so it is not confirmed that `gh pr view --json reviews` returns the commit of each review as `commit.oid`; the code treats a review without it as not stale and adds the warning `review-commit-unknown`. Also not tried: the conflict after the archive (a real merge conflict was simulated in tests only) and a second approver.

## Issue format v2 (task 4.3 of `issue-format-v2`)

- An issue written in the earlier format (the sandbox's #33, pasted from GitHub) still passes `check-issue` and reads as four sections with `issue-sections.mjs`.
- Two v2 drafts for the sandbox, written from the real counter app: one with `Decisions`, `Constraints`, `Code pointers`, `Verification` and `Assumptions` passed; the same draft with a question under `Open questions` failed with the question quoted. `issue-sections.mjs --copy` printed the five sections unchanged, and `issue-coverage.mjs` listed an id of the agreement that no draft held as `WITHOUT DESTINATION`.
- Writing the draft showed why `Code pointers` say "check before trusting": the pointer I first wrote (`lib/screens/counter_screen.dart`) does not exist in the sandbox; the parity text is built in `lib/main.dart`.
- Not tried: a cloud build of a v2 issue, which needs this change on `main` (label events run the workflows of the default branch, and the plugin is installed from it); `QA` rejecting a broken decision by id; `think` in two moments and `think #n` and the `ready` offer, which are skill behaviour that needs a live conversation.

## `review` hardening (task 3.3 of `review-hardening`)

- Run through `review-state.mjs` on logcat-format samples (both `threadtime` lines and a process start line): an empty log, a log of another app only and a log of the app with no error gave `REVIEW INCONCLUSIVE`, `REVIEW INCONCLUSIVE` and `REVIEW PASSED`; an app log with an unhandled exception and a layout overflow gave `REVIEW REJECTED` with the findings numbered; waiving one then both with a reason gave `REVIEW REJECTED` and then `REVIEW PASSED (with waivers)`, and `decide` accepted it; `waived` printed the section for the pull request body and `sync` cleared the waivers.
- Before this change the same empty log gave `REVIEW PASSED` and a log without the app's process was audited as a whole, which is what R1 found by running `auditLog('')`.
- Not tried: the circular buffer of a real device (so it is not known how many lines a long review loses without `drain`), `adb` itself (none here), and a real pull request found or reused by the lookup. `review-who.mjs` was tried against the real login of `gh api user --jq .login` and recognised it, whatever the case of the assignee. In this cloud session `gh pr view --json` and `gh pr list --json` fail (they use GraphQL, which this environment blocks; only `gh api` REST calls work), so `ship-check.mjs` and the pull request lookup of `review` could not be run against a real pull request here, as in the pilot of `fix-and-ship-hardening`; they run on a person's machine, where `gh` is not restricted.

## Browser review and the autopilot (task 5.3 of `review-autopilot`)

- Run for real in this environment's Chromium: a small counter page (plain HTML, no Vue) served locally, a Playwright script written the way the agent would (two lines checked, one scenario about appearance left out), `review-state.mjs init --autopilot verify`, `confirm-env`, `web-review.mjs`, then `auto` for the two lines the runner reported `auto-ok`, `audit --package web` on `evidence/web-log.txt` and `decide`. `auto` was refused before `confirm-env`; the audit passed; `decide` refused until the third line (appearance) was confirmed by the person and the person agreed; the checklist showed the two automatic lines marked, and `auto-list` printed the section for the pull request body.
- In the tests the same runner blocked a request to another origin and recorded it, redacted a secret that the page echoed in the console, refused a script that imported `node:fs` before starting a browser, and wrote an empty log (so the audit is inconclusive) when the script never loaded a page.
- One thing found by running it: the browser also logs "Failed to load resource" for every blocked or failed request, which repeated what the request and response events already said and made a duplicate finding; the runner now skips that message.
- Another: a run with no page loaded had a log with only the header line and would have passed the audit; the runner now writes an empty log in that case.
- Not tried: the Flutter driver flow (no Flutter, no `adb`, no device and no Dart MCP server here), `precheck` and `verify` against a real app, a real Vue project (the page was plain HTML), iOS, and a review script written by a model rather than by hand. The default stays `off` for that reason.

## Profiles for Vue and Laravel (tasks 3.1 to 4.3 of `laravel-vue-profiles`)

Run on two projects created for this: a Vue project from `npm create vue@latest` (TypeScript, Vitest, ESLint, Prettier; Vue 3.5, Node 22) and a Laravel project from `composer create-project laravel/laravel` (Laravel 13, PHP 8.3), in one folder with a `relevo.yml` of two platforms. `stack-profile.mjs`, `platform-of.mjs`, `review-adapter.mjs` and `doctor` resolved both (doctor: profile = default of the plugin, node, npm, php and composer found, the web target needing no extra tool).

- **Fresh projects**: the three commands of each profile exit 0, and no tracked file is modified by `analyze` or `test` (only ignored files: `.eslintcache`, `node_modules`, `.phpunit.result.cache`).
- **Vue, caught** (non-zero exit): a type error, a `v-for` without `:key`, `v-if` with `v-for` on the same element (as a type error), an unused variable, an explicit `any`, a single-word component name, a failing test. **Not caught**: `v-html`, props copied out of reactivity (`const { count } = props`), a listener and a timer never removed, the index used as the key. The body of the profile now says so and asks the auditor to look for exactly those.
- **Laravel, caught**: a style problem (`pint --test` exits 1, naming the file and the fixers) and a failing test (`php artisan test` exits 1, naming the test, file and line). **Not caught**: a controller with `User::create($request->all())` and a loop that queries a relation (mass assignment and an N+1) passed both. The body says so.
- **Found by running them**: the `lint` script generated by `create-vue` runs `oxlint --fix` and `eslint --fix`, which rewrite files, so `npm run lint` cannot be a QA check; `npm install` of the template failed on npm 10.9.4 with `Cannot read properties of null (reading 'edgesOut')` and worked with `--legacy-peer-deps`; Laravel 13 prints the result of Pint and PHPUnit as JSON when the run is not interactive; the first Laravel install took minutes because the downloads from GitHub were refused and Composer fell back to cloning.
- **Tried**: the questions for the issue writer come out of `stack-profile.mjs --role issue` for the Laravel platform and are not in the output for `dev` and `qa`.
- **Not tried**: a cloud build of an issue for either stack (the workflow template has the install steps commented out; trying them needs this change on `main`), a model-written change on either project, a Laravel review (there is no adapter), Playwright against the Vue project, and `pnpm`, `yarn`, `oxlint` or PHPStan variants.

## Reading the guide against the sandbox (task 3.2 of `documentation-guide`)

The commands the guide and the commands page name were run from the sandbox clone: `go-local.mjs 33 --dry-run` printed the worktree and the `claude -p` line with the limits and the closed tool lists that `docs/execution.md` describes; `next-step.mjs` printed the line for a `qa-failed` issue whose branch has only the specification, as the guide says; `stack-profile.mjs`, `platform-of.mjs`, `review-adapter.mjs`, `archive-state.mjs` and `doctor` had been run in the earlier passes.

- **Corrected**: `review-state.mjs` printed a usage line that listed seven of its commands, so a person who typed it without arguments could not learn `waive`, `precheck` or `drain`; it lists all of them now.
- **Seen, and fixed later by `status-says-what-it-could-not-read`**: `status.mjs --repo owner/name` printed "Nothing is waiting on you." right after `gh` refused one of its reads (HTTP 403 on the Actions path, which this cloud session blocks). The message is true for the issues it could read, but it does not say that part of the data is missing. A person would want to be told; left as a follow-up.
- **Not tried**: a person new to Relevo following the guide from the start; the guide was read against the code, not used by someone who did not write it.

## Design reference (task 5.3 of `design-reference`)

Run in a throwaway repository with a `relevo.yml` that links `elalfner/relevo`, a file `design/home.png` and a draft issue whose `Design reference` pointed to that file, to `elalfner/relevo:docs/security.md` and to a file that does not exist.

- `check-issue.mjs` failed the draft naming `design/missing.png` ("does not exist in the repository") and passed it once that bullet was removed.
- `design-fetch.mjs --body-file` reported the repository file as available where it is, and downloaded the file of the linked repository with the real `gh api repos/.../contents/...` (5,142 bytes of text, decoded correctly), wrote `manifest.json`, added `/.relevo-design/` to `.git/info/exclude`, and `git status` did not show the folder.
- In the tests the fetcher refused another domain without making a request, stopped a redirect to another host (and did not send the token there), cut an image at the 5 MB cap while it streamed, refused a file named `.png` whose bytes were not an image and refused an SVG, and sent the token to `github.com` and not to the host that serves the file.
- **Not tried**: the download of a real pasted attachment. No issue of the sandbox or of this repository has one, and GitHub has no API to create one, so the redirect from `github.com/user-attachments/assets/<id>` to the signed host, and whether the token of the workflow can read an attachment of a private repository, are unverified. The fetcher reports a refusal with "the token may not read it" on a 403 or 404, and the way out is to commit the picture to the repository. To try it, a person pastes a small screenshot into an issue of the sandbox, turns on `design.images` and runs `design-fetch.mjs --issue <n>`.
- **Not tried either**: a build that reads the image with `Read` inside `go`, and `qa` judging an image; both are behaviour of the agents that needs a live run.

## Reading Get started as a newcomer (task 3.2 of `get-started`)

The page was followed as written as far as a cloud session allows, against a fresh shallow clone of the sandbox and an empty repository whose remote is the sandbox: `/relevo:doctor` (the script) and `/relevo:init` in plan mode, with an answers file for a one-person Flutter repository.

- **Corrected**: the page said the doctor prints `[pass]` and `[FAIL]` lines; it also prints `[warn]` lines (for example that `adb` is missing), which a newcomer will see, so it says so. The page said the plan "lists `relevo.yml`, the labels and the workflows"; the real plan has one line per change, tagged `[will do]` (what `init` does itself: install the missing skills, create the labels, the branch `dev`, two rulesets, secret scanning, five workflows, the `.gitignore` line) or `[by hand]` (what only the person can do: create the secret of the model, commit and push the new files to the default branch, and, in an empty project, run `openspec init`), and the step now describes exactly that. The `openspec init` case is in its "If not". The quoted tags are checked against the code by a test.
- **Confirmed**: the plan ends by telling the person to commit and push the new files to the default branch because a workflow only runs from there, and to create the API key and store it as the secret `ANTHROPIC_API_KEY` by hand, which is what steps 3 and 4 say.
- **Not followed here**: installing the plugin (`claude plugin ...`), creating the secret, the cloud build, the review on a device and `ship`; they are the parts of the page that no test or run in this environment has exercised. The expected build time ("a few minutes") comes from the first pilot.

## First cloud build of an issue in format v2 (sandbox #34)

Issue "Show a message when the counter is nineteen" with Outcome, Decisions D1, Constraints C1, Code pointers, Verification, Assumptions and a Design reference (`lib/main.dart`), created with `relevo:ready` and milestone Pilot 1.

- The build finished in about 3 minutes: `built` label, 3 of 3 tasks, QA passed, no pull request (as designed, `ship` opens it).
- `design.md` on the branch has the builder's own Context, Decisions and Assumptions, followed by "From the issue: Decisions / Constraints / Code pointers / Design reference / Verification / Assumptions", copied verbatim.
- The `built` comment lists 5 scenarios, the last one "Matches the reference lib/main.dart", so the Design reference became a checkable scenario.
- The run comment says 14 turns, about $0.49 notional.
- Not seen from this session: the QA report text and the citations of D1/C1 (no access to the run log); the branch has no review evidence yet.
- Not exercised: the repo-file and pasted-image paths of `design-fetch` (the reference was a file of the repository itself).

## Lean installation from the real registry (task 6.1 of `lean-install`)

Package `@elalfner/relevo@0.3.0`, published by the release workflow with provenance (139 files, 565 kB unpacked). In an empty project with a clean Claude Code home, on Claude Code 2.1.305: `claude plugin marketplace add elalfner/relevo#dev --scope project --sparse .claude-plugin` and `claude plugin install relevo@relevo --scope project` both finished without an error. The catalogue on disk was 388 KB; the plugin cache held 944 KB (the plugin folders, `LICENSE`, `NOTICE`, the two READMEs and `package.json`) and no `docs/`, `tests/` or `openspec/`. The project's `.claude/settings.json` declared the marketplace with `sparsePaths` and enabled `relevo@relevo`.

Not yet seen: a build in the sandbox with the new templates (task 6.2), because the templates must reach the default branch of the sandbox first and the marketplace entry must reach `main` of this repository.

## First cloud build with the 0.3.0 workflows (sandbox #37, task 6.2 of `lean-install`)

What worked: the label started the run; the `decide` job unpacked `@elalfner/relevo@0.3.0`, passed its guard and claimed the issue; the model action installed the plugin and ran `/relevo:go` and QA (14 turns, about $0.49 notional). So the plugin does install from the `npm` entry of the marketplace in a real run.

What failed, and was my mistake: QA rejected the build with "Flutter SDK is not installed in the QA environment". I replaced the sandbox workflows with the 0.3.0 templates (the sandbox ones were several versions old) and lost the one line the sandbox had added by hand, the Flutter setup step. In the template, the toolchain of each stack is a commented example that the project must uncomment. Restored in the sandbox with a one-block change (`flutter-action` when the stack is `flutter`).

Second attempt, after the Flutter step reached `main` and the branch with only the specification was deleted: `relevo:built` in about 5 minutes, 2 of 2 tasks, QA passed, 13 turns and about $0.49 notional. That is the cloud build of an issue in format v2 with the lean installation: the scripts from `@elalfner/relevo@0.3.0`, the plugin from the `npm` entry. The failed attempt left only the specification on the branch because the implementation is committed only after QA passes; a rejected cloud build loses its code, so `go` should commit it before it takes the failure path (proposed, not done).

Built later as `build-toolchain`: the template now ships the Flutter and Laravel steps active, guarded by the stack, and `doctor` fails when a Flutter or Laravel platform has no active step. Task 4.1 is covered by the second build of #37, whose build job carries the same active, guarded Flutter block as the template (the sandbox file is not otherwise identical to the template) and which reached `relevo:built` with QA passed; the template itself was not copied into the sandbox again.

The same trap waits for anyone who follows Get started: nothing there, nor in `/relevo:init` or `/relevo:doctor`, says that the build job needs the toolchain step enabled, and the first symptom is a QA failure after a paid run. Proposed: `doctor` should fail when the go workflow has no active toolchain step for a configured stack, and `init` should say so in its plan. Not done here.

## A rejected cloud build keeps its work (sandbox #40, task 5.1 of `keep-rejected-work`)

To see a rejection on purpose without touching the default branch of the sandbox, a branch `experiment/kept-test` carried the 0.3.1 go workflow with the Flutter step commented out (the failure of the first build of #37), and `relevo-go` was started by hand on that branch for #40, a small issue in format v2. A manual run reads the workflow file and `relevo.yml` of the branch it is started on. The first run was skipped in 14 seconds: #37 was built and unreviewed, and the limit of one per person kept #40 queued; the branch raised the limit to 2 and the second run built.

Result, in about 3 minutes and 14 turns (about $0.50 notional): `relevo:qa-failed`; the branch `feature/40-...` holds the specification commit and a second commit `wip: rejected by QA (#40)` with the code; the comment says "holds the work that QA did not approve (2 of 2 tasks done); it was kept as work in progress so nothing is lost", repeats the finding (flutter and dart are not installed, so analyze and test could not run) and gives `/relevo:fix 40` with `/relevo:think` and `/relevo:issue 40` as the other way. So the commit inside the runner works, through the safe commit, with the files the developer reported.

Not seen: `/relevo:fix 40` on a person's machine taking the finding from the comment and running the checks.

## Declaring the plugin in the project (task 5.1 of `declare-plugin-in-project`)

On a fresh clone of the sandbox with the plugin installed for the machine only, the `init` plan had the line "Declare the Relevo plugin in the project ... (claude plugin marketplace add ... --scope project ... && claude plugin install relevo@relevo --scope project)". After running those two commands the plan said the repository declares it, and `.claude/settings.json` was the only new file. The doctor warned before and passed after. Running it in a clone without `gh auth` showed that the check was inside the part that needs a GitHub sign-in, so it was moved to the local checks.

Not seen: `/relevo:init` inside a Claude Code session asking the person to confirm that command.

## `status` says what it could not read (task 4.1 of `status-says-what-it-could-not-read`)

Run from this cloud session against the sandbox, where the proxy refuses the Actions paths: the report listed what waits (#37 to review, #40 to fix), the milestone line, and then "Could not read, so this report may be incomplete: the variable RELEVO_CLOUD_GO (... HTTP 403): the issues you could build by hand may be missing". Before the change it printed the same list with no warning, which for a person with nothing waiting would have been "Nothing is waiting on you.". The reason line repeats the text that `gh` printed, so it is long when `gh` wraps the proxy's message.

## `relevo install` in a real terminal (task 5.1 of `interactive-install`)

Run in a pseudo-terminal with a fake `claude` on the path, four cases: in a git repository, Enter on the preselected project installed with `--scope project` and said where the settings went; in the same repository, the down arrow and Enter installed with `--scope user`; in a plain folder the list marked the project as "[not a git repository]", preselected the machine, and Enter installed with `--scope user`; Esc printed "Cancelled: nothing was installed." and exited 130 with no `claude plugin` command run. Seen on the way: the command calls `claude --version` twice before it starts (once in the main flow and once in `execute`), which is harmless and left as it is.

Not tried: a real terminal emulator that sends other key sequences, and a real Claude Code (the commands were a fake).

## The toolchain check before the agent (sandbox #41, task 5.1 of `toolchain-preflight`)

With `@elalfner/relevo@0.4.0` published, `relevo-go` was started by hand on the experiment branch (the 0.4.0 workflow with the Flutter step commented out) for #41, a small issue in format v2. The build job stopped at "Check the toolchain": within about 30 seconds of the start the issue was `relevo:qa-failed` with the comment "was not built: the runner has no flutter ... Nothing was built and no model turns were spent", and the next step pointing to `relevo-go.yml` and `/relevo:doctor`. There was no "This run used N turns" comment and no feature branch with code, so no model turn was spent, against about 14 turns and $0.50 notional for the same mistake in #37 and #40.

Seen: the description of the label `relevo:qa-failed` says "QA still rejected after the retries; branch is pushed", which is not true for this case (nothing was built, no branch); the comment is clear, the label text is not. Also seen: the release workflow reported success 21 seconds after the tag, and npm showed the version about 100 seconds later ("may take a few minutes").

## Times and costs per run

`total_cost_usd` comes from the action's own result. With a subscription token this is the notional price, not a charge.

| Run | Outcome | Time | Turns | Cost (USD) |
|---|---|---|---|---|
| Issue 1, plugin clone fails (F1) | failure | 39 s | 0 | 0 |
| Issue 1, not logged in (F3), twice | failure | 38 s, 48 s | 1 | 0 |
| Issue 1, no OpenSpec root (F5) | stopped at preflight | 49 s | 2 | 0.050 |
| Issue 1, build | `built` | 4 min 1 s | 14 | 0.368 |
| Issue 2, subagent in background (F2), twice | stuck on `building` | 2 min 43 s, 4 min 27 s | 12, 9 | 0.158, 0.103 |
| Issue 2, after the fix | `built` | 4 min 21 s | 15 | 0.397 |
| Four exit-path runs (`blocked`, `needs-spec`, no milestone, no assignee), plus `queued` | no build | 2 min 9 s to 2 min 30 s | 3 | 0.047 to 0.049 |

A built issue costs about 0.4 USD and takes about 4 minutes of agent time for a very small change. An issue that is rejected at the gate costs about 0.05 USD and 2 minutes, almost all of it installing Flutter, OpenSpec and the plugin before the agent starts. The review on the device took the person a few minutes; the log audit and the pull request took seconds. Every label change also starts a run that the job `if` skips immediately (two skipped runs appeared); harmless, but visible in the Actions list.

## Not tested, and why

- **Branch protection on the base branch.** GitHub refused it on a private repository of a free account: `Upgrade to GitHub Pro or make this repository public to enable this feature.` (HTTP 403). So "approving and merging are human acts, enforced by the platform" could not be checked. In this pilot it was enforced only by the written confirmation in `ship`.
- **`relevo-queue.yml`, `status`, the SLA reminder, the review-event workflow, the digest.** They do not exist yet: tasks 4.2 to 4.7 are open in `tasks.md`. `templates/workflows/` holds only `relevo-go.yml` and `scripts/` has no `status.mjs`. `blocked` and `queued` issues therefore do not start by themselves; the pilot relabelled issue 2 by hand.
- **`fix`.** The review found nothing to fix.
- **`peer` and `roles` modes, reviewer selection.** Out of scope for a solo repository.

## Smaller observations

- The `queued` decision changes the label but posts no comment, so the person sees only a label. The `blocked` comment says "It starts automatically when they are", which is false until task 4.2 exists.
- `review` requires `evidence/` to be ignored by git. The sandbox had no such line; it was added to `.git/info/exclude` for the pilot. This belongs in `init` (task 5.1).
- The log audit reads the whole `logcat`. Another Flutter app was running on the device and wrote to the same log (including a notification registration token). No false rejection happened this time, but the audit should read only the process of the app under review (`--pid` or the package name), and the review should warn that the log may hold other apps' data.
- A pull request body with `Closes #<n>` does not close the issue when the base branch is not the default branch; `ship` already closes it explicitly, as designed.
- After `ship`, `dev` and `main` diverge (the squash-merge lives only on `dev`). The release pull request handles it, as documented, but a `main`-only fix (such as a workflow file) cannot be fast-forwarded into `dev`.
- Commits made by the agent are authored by the action's bot account, not by the assignee. Fine, but worth saying in the documentation.

## Proposed changes (not done here)

1. **Report workflow failures on the issue.** Add a final step with `if: always()` (or `failure()`) that checks whether the issue is still `building` or still `ready` and, if so, moves it to `qa-failed` with a comment and the run link. This removes the silent failures of F1, F2, F3 and F5.
2. **Add the private-repository path and the subscription token to the template** as selectable options, and document them in the future `init`.
3. **`init` must create the tracked OpenSpec root** (`openspec/config.yaml` and `.gitkeep` files), add `evidence/` to `.gitignore`, and offer the toolchain step for the chosen platform (tasks 5.1 and 5.4).
4. **`doctor` should check** the secret names, that the plugin repository can be cloned by the runner, that approvals are not dismissed on new commits, and warn when branch protection is unavailable (task 5.2).
5. **Post a comment when an issue is queued**, and change the `blocked` text until the re-evaluation workflow (4.2) exists.
6. **Filter the log audit by process** of the app under review.
7. **Add a guard against the subagent problem in `go`'s own gates**: if the dev agent report is missing when the skill is about to end, take the failure path (the skill now says so; a script check would make it testable).
8. Decide how to enforce human approval on repositories where rulesets are unavailable (task 5.3), since this pilot ran without them.

---

# Second pilot: the full cycle with the queue, one person (task 4.8, partial)

Date: 2026-10-14 and 2026-10-15. Repository: the same sandbox, now public, with `review.mode: none`, one person, `built_unreviewed_per_person: 1`, a milestone with a due date. The plugin was installed the way another person would install it (`claude plugin marketplace add`, `claude plugin install`). Setup was done with `init` and checked with `doctor`.

## Verdict

Four issues went from `ready` to merged, two of them started by the queue and not by a person: #2 was reviewed and shipped; #4 sat `queued` while #2 was waiting, started by itself once #2 merged (after the fixes below), was built, reviewed and shipped; #3 came back `needs-spec`, was corrected, queued, started by the queue, built, reviewed and shipped. #5 was not started because it has no assignee, and said so in a comment. Two `dev` → `main` promotions were done with merge commits. `status` showed "Nothing is waiting on you" at the end.

Not tested, because it needs a second person: approval and merge by someone other than the author, `peer` and `roles` modes, the review reminder and escalation, the review-event workflow, reviewer selection and `needs-reviewer`. They are covered by unit tests only. Task 4.8 was closed on 2026-10-15 with this one-person pilot so that `relevo-v1` can be archived; whatever a team finds in those parts is corrected in a follow-up change.

## What `init` and `doctor` found and did on a real repository

- `doctor` run against the sandbox listed exactly what was missing (three skills, the workflows, `evidence/` in `.gitignore`, the model secret, a CI workflow) and went "All green" after the setup.
- `init apply` created labels, workflows and the ignore line, and two rulesets after the files were pushed.
- A second `init plan` still offered to turn on secret scanning and to ask for the credential although both existed: fixed, `init` now recognises them.
- Rulesets stop everyone, the owner included, from pushing to the base and release branches. A workflow only runs from the default branch. So the files must be pushed first and the rules applied after: `init apply --skip protection,push-scope`, then `init apply` again.
- Secret scanning was reported as set by `init` but read back as disabled once; repeating the same call enabled it. Cause unknown (possibly a delay). `doctor` now reads it back.

## What failed, with the exact error

### G1. The queue, review, SLA and digest workflows could not clone the plugin (blocking)

```
remote: Repository not found.
fatal: repository 'https://github.com/<owner>/relevo/' not found
```

Those four workflows check out the plugin repository for its scripts with the default token, which cannot read another private repository. This is F1 of the first pilot again, in four more files. Fixed: they pass `token: ${{ secrets.RELEVO_PLUGIN_TOKEN || github.token }}`. `doctor` now fails when a workflow checks out a private plugin repository without a token.

### G2. The agent runner refuses a build started by the queue (blocking)

```
Action failed with error: Workflow initiated by non-human actor: github-actions (type: Bot).
Add bot to allowed_bots list or use '*' to allow all bots.
```

The queue starts builds with `gh workflow run`, so the actor is the Actions bot. The build failed after 44 seconds, before it claimed the issue, so the issue stayed `queued` and the queue would have dispatched it again every 30 minutes. Fixed: `allowed_bots: github-actions` (that bot only, never `*`), and the final report step also moves an issue left `queued` by a failed job to `qa-failed`.

### G3. Which branch a workflow runs from

Workflows started by `issues` events, schedules and `workflow_dispatch` run the file on the **default branch**; workflows started by `pull_request` run the file on the **pull request's base branch**. A fix merged only into `dev` repaired `relevo-review` but not the queue. Every workflow change has to reach `main` and `dev`; with squash merges `dev` and `main` diverge, so promotions use merge commits.

### G4. `doctor` reported a false failure

Once, `doctor` said `dev` and `main` did not require a pull request while both rulesets were active; a second run passed. A failed read of the rulesets was being treated as "not protected". Fixed: a failed read is a warning. It also confused a `plugin_marketplaces` URL that carries a token with an unreachable one. Open: `doctor` reads the workflows in the working copy, not the ones on the default branch, so it did not notice that `main` still had the old files.

### G5. Two builds were dispatched for the same issue (open)

When #3 was relabelled, two queue runs started (one per label event), 15 seconds apart. Both decided `{"start":[3]}` and each dispatched `relevo-go` for #3. The queue only decides; the issue becomes `building` several minutes later, when the build job has installed Flutter and OpenSpec and reaches `go-plan --claim`. The second queue run therefore still saw #3 as `queued`. The per-issue concurrency group made the second build wait for the first and then finish quickly (it found the issue already built), so nothing was built twice, but it cost a runner start and about a minute of Actions time. Options: the queue marks the issue `building` when it dispatches (then `go` must accept a dispatched issue that is already `building`), or the queue checks for a `relevo-go` run already queued or in progress. Not done.

### G6. A comment was posted twice (fixed)

After the gates moved to the light `decide` job, labelling #5 `relevo:ready` (no assignee) produced the same comment twice, one second apart. The label event started `relevo-go` and `relevo-queue` together, and both evaluated the same ready issue and applied the same decision. The queue could also have dispatched a build for an issue whose own `go` run was already starting. Fixed: the queue acts only on issues already `queued` or `blocked`; a freshly ready issue belongs to the `go` run its label started. The light job took 23 seconds in total for this outcome (19 seconds in `decide`, `build` skipped, no Flutter install).

## Times

| Run | Outcome | Time |
|---|---|---|
| Queue evaluation | decision and dispatch | about 15 seconds |
| Build of #4, started by the queue | `built` | about 4 min 40 s |
| Build of #3, started by the queue | `built` | about 3 min 40 s |
| Duplicate build of #3 (G5) | ended quickly, issue already built | about 1 min of work after waiting 3 min |
| Run that does not build (label change, no `ready`) | skipped | 1 to 3 seconds |
| `ready` on an issue with nothing to build, after the two-job split (G6) | `decide` only, `build` skipped | 23 seconds |
| `go` run that did not start a build after the setup steps | no build | about 1 min |

Every label change starts two queue runs (the label is removed and another is added); both finish in seconds. No cost per run was read from the logs this time.

## Smaller observations

- The runner's setup (Flutter, OpenSpec, plugin) dominates the time of a run that does not build. A light first job that only decides, and a heavy second job that builds only on `start`, would remove that cost; not done.
- A queue run triggered by a closed issue or a label change evaluates all candidates, so one build can follow another label event within seconds.
- `relevo-go` `skipped` runs are expected: the job `if` rejects every label that is not `relevo:ready`.
- The `evidence/` folder stays on the person's machine with the `attach_to_pr` policy; the person decides whether to drag the screenshots into the pull request.
- Promoting `dev` to `main` is a separate pull request, as designed; `ship` does not do it.
- A repository that has rulesets and is public makes `trust: public` the right setting, but that requires a review mode other than `none`, so a one-person pilot keeps `trust: private-team` and is only safe while one person has write access.

## Proposed changes (not done here)

1. Make `doctor` read the workflow files from the default branch on GitHub.
2. Remove the duplicate dispatch (G5). Reduced by task 3.12 (claiming happens in the light job, within seconds); not removed entirely.
3. Split `relevo-go.yml` into a light job that runs the gates and a heavy job that builds only when the decision is `start`. Done in task 3.12, not yet seen running on GitHub.
4. Re-run this pilot with a second person to cover the untested parts.

# Antigravity CLI, checked before building the adapter (change `antigravity-adapter`, group 1)

Date: 2026-10-21. Antigravity CLI `agy` 1.4.4, macOS arm64, using the cached login of the Antigravity IDE (no API key). Everything below was observed with `agy -p` in scratch folders; nothing was run against a runner yet (task 1.5 is open).

## What holds

| Question | Observed |
|---|---|
| Headless output | `agy -p "<prompt>" --output-format json` returns `status`, `response`, `num_turns` (user turns, not model steps), `usage`; it did not hang without a terminal at 1.4.4 (the reports of the hang were on 1.2.x) |
| `--print-timeout` | The default is `0s` (waits for the turn), not 5 minutes as the documentation says: always pass it, and wrap the call in an outer timeout |
| `stream-json` | One event per step (`init`, `step_update` with `step_type`, `tool_name`, `tool_info`, per-step `usage`, then `result`); steps and tokens can be counted while it runs |
| Skills in `.agents/skills/<name>/` | Run as `/<name> <args>` in print mode; `$ARGUMENTS` expands to the arguments |
| `disable-model-invocation: true` | Honoured: such a skill is not offered to the model and still runs when typed |
| Global skills of the IDE (`~/.gemini/config/skills/`) | The CLI sees them |
| `disable-model-invocation` in a skill of a project plugin | Honoured as well: the skill is not offered to the model |
| Deny rule `command(curl)` in `~/.gemini/antigravity-cli/settings.json` | Blocks the call: the tool step ends in `ERROR`, the run ends `SUCCESS`, exit 0 |
| A command that no rule allows, headless | Auto-denied; exit 0; the JSON has `denied_actions` and stderr says so; the model sees a failed tool |
| Subagent call | Does not block: the main agent says it is waiting and the result arrives later as a system message inside the same run |
| `tools: [run_command, view_file]` (YAML list) in an agent | Honoured, plus a fixed base (`manage_task`, `send_message`, `list_resources`, `read_resource`, `call_mcp_tool`) |
| `agy plugin install <folder>` of a Claude Code plugin | Converts it (skills and agents copied, a `plugin.json` written); `agy plugin validate` says so |
| Plugin namespace | A plugin `relevo` with a skill `go` is `/relevo:go`, as in Claude Code |
| Project plugin | A plugin folder in `<project>/.agents/plugins/<name>/` is read by the CLI |

## What does not hold, or differs from Claude Code

- **`${CLAUDE_PLUGIN_ROOT}` and `${PLUGIN_ROOT}` are not set and not substituted in a skill.** The model improvised a lookup (`find`) instead, which is fragile and defeats a command allow rule. The installed path has to be written into the text.
- **A converted Claude agent has no command tool.** `disallowedTools` is ignored, `model: sonnet` makes a native agent fail to load, `tools: A, B` as a string makes it fail to load (it must be a YAML list), and with no `tools` it gets only reading tools: it could not run the project's tests.
- Agent tool names are the tool's own: `run_command`, `view_file`, `read_file`, `write_to_file`, `replace_file_content`, `multi_replace_file_content`, `sed_file`, `grep_search`, `find_by_name`, `list_dir`, `search_web`, `read_url_content`, `invoke_subagent`. Permission rules use other action names (`command`, `read_file`, `write_file`, `read_url`, `execute_url`).
- In a native plugin, agents declared in `agents.json` use `{"entries":[{"path":"..."}]}`; an agent's name is the one in its frontmatter, without the plugin prefix.
- **Command rules apply to each command of a chain.** With only `command(node)` and `command(git)` allowed, `git status --short && node -v` and `cd /tmp && node -v` ran (`cd` needs no rule), and `node -v | cat` was denied because `cat` is not allowed. The allow list must name every program a skill pipes into.
- **A subagent inherits the parent's allow rules and the default `commandExecutionPolicy` is enough.** A subagent with `tools: [run_command, view_file, write_to_file]` ran `node -v`, `git status --short`, `npm view left-pad version` (network) and a file write in the workspace, both with the default policy and with `commandExecutionPolicy: auto`.
- **A subagent's result reaches the run via Reactive Wakeup.** The main agent states that it is waiting for the report and ends its turn without tool calls; the result arrives as a system message and the main agent is reactivated. Polling with `manage_subagents` must be forbidden in the skill prompt, as telling the agent "never end your turn" causes busy-wait loops.
- **`command_status` is not in Antigravity's tool registry.** Mapping Claude's `Bash` tool to `['run_command', 'command_status']` breaks subagent executor creation (`failed to construct executor: unknown component: tool "command_status" not found`). It must map to `run_command` only.
- **Not yet checked:** a keyless login on a runner, a real key on a runner.

## Checks before the upgrade path (2026-10-26)

Local checks of the change `upgrade-path` (tasks 1.2 to 1.4), made with the published packages 0.5.0 and 0.8.0 from `npm pack @elalfner/relevo@<version>` unpacked into a temporary folder. Claude Code and `git` as installed on the maintainer's machine. Task 1.1 (that `claude-code-action` forwards `--plugin-dir`) needs a run on GitHub and is not done.

### `--plugin-dir` keeps the names of the commands (task 1.2)

- `claude plugin validate <unpacked 0.8.0 package>` printed `Validation passed`.
- `claude --plugin-dir <unpacked 0.8.0 package> -p x --output-format stream-json --verbose`, reading only the first event (`system`, `init`) and stopping the process, so no model turn is spent. The event lists the plugin as `relevo` with source `relevo@inline` and version `0.8.0`, the nine commands `relevo:doctor`, `relevo:fix`, `relevo:go`, `relevo:init`, `relevo:issue`, `relevo:review`, `relevo:ship`, `relevo:status` and `relevo:think`, and the agents `relevo:dev` and `relevo:qa`. The names are the ones the marketplace route gives (`relevo@relevo`), so `/relevo:go <n>` and the agents the skill launches resolve the same way.
- Not checked: that the action passes the option on (task 1.1).

### `git merge-file` on the real case (task 1.3)

Files: the five workflows of a project that uses Relevo, as they are in its working copy (text of the 0.5.0 templates, pin raised by hand to `0.7.0`, runner `[self-hosted, linux-build]`, its own credential line) as "yours"; the 0.5.0 templates as the base; the 0.8.0 templates as "theirs". Command: `git merge-file -p <yours> <base> <theirs>`.

- **Raw, all five files conflict, on one line each:** `RELEVO_VERSION` is `0.7.0` in yours, `0.5.0` in the base and `0.8.0` in theirs. Nothing else conflicts.
- **With the pin of yours set to the pin of the base first (`0.5.0`), all five merge cleanly** (exit 0, no markers), and then setting the pin to `0.8.0` gives the result.
- The merged `relevo-go.yml` equals the 0.8.0 template plus exactly the project's own choices: `runs-on: [self-hosted, linux-build]` on both jobs, the token line active and the API key line commented out. It has the new text (`OPENSPEC_VERSION`, the cleanup step). `diff` against the 0.8.0 template shows only those four lines.

So the pin has to be set outside the merge, as the design says, and also normalised in "yours" before it. The same holds for the stamp line once templates carry it.

### A conflict is reported as one (task 1.4)

Same files, with a line of `relevo-go.yml` that both sides changed (`npm install --global @fission-ai/openspec`, which 0.8.0 replaced, edited in yours too).

- `git merge-file -p` exits with `1`, the number of conflicts, and the output holds one block between `<<<<<<<` and `>>>>>>>` with both versions. The file given as "yours" is not touched, because `-p` writes to the standard output.
- A usage error (a missing file) exits with `255`. A caller must therefore read an exit status from 1 to 127 as "that many conflicts" and anything else as an error, and write nothing in either case.

### `--plugin-dir` through `claude-code-action` (task 1.1)

Made on 2026-10-27 in a private project that uses Relevo, on its self-hosted Linux runner (user `ubuntu`), with a temporary workflow on a temporary branch, which was deleted afterwards. The step unpacks `@elalfner/relevo@0.8.0` into `$RUNNER_TEMP/relevo` as the go workflow does, and runs the action with `claude_code_oauth_token`, `--max-turns 3` and `--plugin-dir ${{ runner.temp }}/relevo` in `claude_args`, with no `plugin_marketplaces` and no `plugins`. A later step reads the first event (`system`, `init`) of the action's `execution_file`, which is a list of events, so what is reported is what was loaded and not what the model said.

- **The action forwards the option.** Two runs, the same result: the plugin `relevo`, source `relevo@inline`, version `0.8.0`, path `<runner>/_work/_temp/relevo`; the nine commands `relevo:doctor`, `relevo:fix`, `relevo:go`, `relevo:init`, `relevo:issue`, `relevo:review`, `relevo:ship`, `relevo:status`, `relevo:think`; the agents `relevo:dev` and `relevo:qa`. Design D1 of `upgrade-path` holds, and the fallback (the marketplace pinned by tag) is not needed.
- **The action refuses the `push` event** (`Unsupported event type: push`), so a check that has to live on a branch runs from a pull request. It accepted `pull_request`.
- **Even with no `plugins` input the action installed its own default plugin**, `code-review@claude-code-plugins` 1.0.0, into `~/.claude/plugins/cache` of the runner's user.

### What a Claude build leaves on a persistent runner (the follow-up of `runner-selection`)

Same runs. Names of files only, never contents.

- **`$RUNNER_TEMP` is emptied between jobs.** At the start of the second run, a minute after the first, it held only that job's own files; the tarball, the unpacked package, the marker, `claude-execution-output.js` and `claude-prompts/` of the first run were gone. The assumption of design D3 of `runner-selection` holds on this runner.
- **The action leaves a lot in the home of the runner's user, and nothing removes it:** under `~/.claude`, `settings.json`, `backups/`, `policy-limits*.json`, `remote-settings*.json`, `sessions/`, `projects/` (28 MB of session transcripts in this runner, across the runs it has done), `plugins/` (the default plugin and the built-in store) and `downloads/`; plus `~/.claude.json`, `~/.local/state/claude/locks`, the npm cache and logs in `~/.npm`, and the logs of the runner in `_diag`.
- **The marketplace route leaves more, and it accumulates.** The runner still had `~/.claude/plugins/marketplaces/relevo/`, a full clone of the Relevo repository with its tests, and `~/.claude/plugins/cache/relevo/relevo/0.6.0`, from earlier cloud runs of that project. A pinned `--plugin-dir` leaves nothing of the plugin: it lives in `$RUNNER_TEMP`.
- **No token was written in the files of the action.** A search for `sk-ant` in `~/.claude` and `~/.claude.json` found it only in the Relevo source and test fixtures of the marketplace clone and of the 0.6.0 cache (the patterns of the secret scanner and fake keys), and in none of the files of the action's own state. The token reached the action as an environment variable. Only that string was searched, and only in those places.
- **The tools the workflows assume are there:** `git`, `gh` and `jq` in `/usr/bin`; `node` and `npm` from the tool cache of the runner (`_work/_tool`), which persists.
- **What this means for a persistent runner:** the session transcripts stay on disk for as long as someone does not clean them, and they hold what the agent read and wrote (issue text, code). Relevo does not remove them.

## First cloud build with the progress comment and the usage marker (sandbox #41, task 6.1 of `live-run-progress`)

2026-10-28. The scripts were those of the commit `d3bb60b` of this repository, which the sandbox workflows fetched instead of a published version. The runner was `ubuntu-latest` with Node 22, and the credential was a subscription token.

- **Fetching the package from git: `npm pack` of a git spec fails on npm 10.** The first run stopped in the job `decide` at "Install the Relevo scripts" with exit code 1 and no message, because the step is silent. Reproduced with npm 10.9.2: `GitFetcher requires an Arborist constructor to pack a tarball`. It worked on the maintainer's machine (npm 11), so it only showed on the runner. The test workflows now clone the commit and pack the folder (`npm pack <folder>`), which works with npm 10. The published-version route (`npm pack @elalfner/relevo@<version>`) is not affected.
- **The failure path of a run without an outcome worked.** That same first run left the issue `relevo:qa-failed` with the comment "The run failed before it could decide what to do", and nothing was built.
- **The progress comment worked on the second run (run succeeded in 8 min, 16 turns).** One comment, created when the agent started and edited in place: specification, development with `Tasks: 0 of 2`, then `QA (attempt 1 of 2)` with `Tasks: 2 of 2` from minute 2, then delivery, then the closed line "The Relevo build ended after 8 min. The result is in the latest comment of this issue." with the link to the run. The minutes grew about once a minute and the text did not change in between. The issue got three comments from the run: the progress comment (closed), the hand-off and the usage comment.
- **`RELEVO_PROGRESS_DIR` reaches the tools of the agent.** The attempt number can only come from the announcement of the `go` skill, and it appeared. So a variable set through `$GITHUB_ENV` in an earlier step is in the environment of the Bash tool of `claude-code-action`.
- **The usage comment carried the marker** with the figures of the sentence: `<!-- relevo:usage {"turns":16,"cost":0.62,"tokens":6348,"cached":700441,"notional":true} -->`. The sentence said the cost is notional, as with every subscription run.
- **A wrong phase at the start, found and fixed.** The first text read "delivery" at 0 minutes. The job starts on the default branch, which in the sandbox is four commits ahead of the base branch, and the deduction took any commit above the base for a delivery. A commit now counts only when the checkout is on the branch of the issue.

Not seen: the planning phase (it was hidden by the wrong "delivery"), a QA rejection with the second attempt of development, a cancelled job, the daily digest line (the `relevo.yml` of the sandbox has no `digest.issue`), and a run with Antigravity.

## The published 0.10.0 in the sandbox (issues #40 and #45)

2026-10-28. The sandbox workflows were the templates of 0.10.0, which fetch the package with `npm pack @elalfner/relevo@0.10.0` (no test copy), with the subscription token and the Flutter step of that repository.

- **#40 stopped after 1 minute for a reason of the sandbox, not of the code.** The branch of an earlier attempt, with its specification and a `wip: rejected by QA` commit, still existed on the remote. `go` does not touch an existing branch, so it took the failure path with `branch already exists` and left the issue `relevo:qa-failed` with `/relevo:fix 40` as the next step. The progress comment worked through it: `planning` at 0 minutes (the wrong `delivery` of the first run is gone), then `specification`, then a closing line that points to the result. The usage comment carried its marker.
- **#45 (a copy of #41 with another number) went from `ready` to `relevo:built` in 5 minutes, 13 turns, about $0.53 notional.** The progress comment showed `planning`, `development` with `Tasks: 0 of 2`, then `QA (attempt 1 of 2)` with `Tasks: 2 of 2` from minute 2, and was closed with "The Relevo build ended after 5 min. The result is in the latest comment of this issue." The issue got three comments from the run: the progress comment (closed), the hand-off and the usage comment, whose marker was `<!-- relevo:usage {"turns":13,"cost":0.53,"tokens":5925,"cached":627195,"notional":true} -->`. The `delivery` phase lasted seconds and fell between two reads of a script that looked every 12 to 14 seconds; the first run did show it.
- **Both runs started the progress comment about 1 to 1.5 minutes after the label**, which is the time the light `decide` job and the toolchain check take before the agent starts; nothing is shown before that.

Still not seen: a QA rejection with the second attempt of development, a cancelled job, the daily digest line (the `relevo.yml` of the sandbox has no `digest.issue`), and a run with Antigravity.

## The stage times of the digest on the real events of the sandbox (task 5.1 of `stage-times-in-digest`)

2026-10-28. `scripts/digest.mjs --dry-run` against the sandbox, with the code of the change and the real events of GitHub (nothing was posted). It printed:

```text
@elalfner: #45 (built), #40 (qa-failed)

Usage, last 7 days: 3 runs, 35 turns, about $1.30 (notional), 14,803 tokens.
Stages, last 7 days (median): gate 14 s (3), build 7 min (2).
```

- **The numbers were recomputed apart**, with a script that does not use the library, from the `labeled` events of #40, #41 and #45: the gates were 30 s (#40), 14 s (#41) and 14 s (#45), a median of 14 s with 3 samples; the builds were 8 min 38 s (#41) and 5 min 48 s (#45), a median of 7 min 13 s, shown as 7 min, with 2 samples.
- **What stayed out is what the specification leaves out.** The two `building` that ended in `qa-failed` (#40 twice, #41 once) are not builds, and the attempts of 21 October ended before the week began. The usage line agreed too: 16, 6 and 13 turns make the 35 of the line.
- **Stages with no sample are not in the line.** The sandbox has no review in this week, so waiting for the person, the device review and the peer review are left out, as designed.
- **The `unlabeled` event is no use for the times.** In #34 the `labeled relevo:building` came a second before the `unlabeled relevo:ready`, which is why the stages are paired from the `labeled` events only.

Not seen: a week with a review, so the last three stages have not been seen on real data; the reading of a stage that began before the week (covered by a test); and the cap of pages or of issues.

## What a Laravel test run leaves behind (tasks 1.1 to 1.3 of `laravel-review-adapter`)

Run on a project from `composer create-project laravel/laravel` (Laravel 13, PHP 8.4), with a test class added that has two passing tests, a failing one and one that calls `Log::error`.

- **A passing run writes nothing to `storage/logs`**: after `php artisan test` on the fresh project the folder held only its `.gitignore`. A review whose audit needs lines in the log would therefore never pass for a clean backend, which is why the `api` audit takes a recorded test run as the evidence of life.
- **A test can write to the log**: `Log::error('probe boom')` in a test created `storage/logs/laravel.log` with `[2026-10-29 03:20:50] testing.ERROR: probe boom`. The line has the date, the environment and the level.
- **The result is JSON when the run is not interactive**: `{"tool":"phpunit","result":"passed","tests":1,"passed":1,...}`. A failing run adds `failed` and `failures` with the test, the file, the line and the message. The exit code is 1 on a failure.
- **`--filter`**: a name that matches one test reports `tests: 1`; one that matches two reports `tests: 2`; one that matches none reports `result: "failed"`, `tests: 0` and `raw: ["No tests found."]`, with exit code 1. A filter that matches nothing is therefore a failed run, and the count of tests is what tells a real proof from an empty one.
- **`phpunit.xml`** declares `DB_CONNECTION` `sqlite` and `DB_DATABASE` `:memory:` in `<env>` entries. The `daily` channel of `config/logging.php` writes `laravel.log` with the date added to the name, so a glob such as `storage/logs/*.log` covers both channels.

## The api review run by hand on a Laravel project (task 6.1 of `laravel-review-adapter`, local part)

Run from this branch on the same project as above, with a `relevo.yml` of one platform (`stack: laravel`) and a one-scenario change folder; the scripts were called in the order the skill gives, with `review.autopilot` `verify`.

- **Resolved**: `review-adapter.mjs` printed the `api` adapter (exit 0, `needs_autopilot: false`), `api-preflight.mjs` exited 0 (PHP and Composer found, `vendor/` matching the lock file, in-memory SQLite) and `stack-profile.mjs --role review` printed the defaults and the notes with no warning.
- **A clean run, a quiet log**: `init` recorded 0 log files, the agent's run of one test (`--filter`, exit 0, 1 test) let `auto 1` mark the line, and the audit printed `REVIEW PASSED` with an empty slice.
- **An error in the slice**: after a test that calls `Log::error`, the audit printed `REVIEW REJECTED` with the entry, and `decide` refused the pull request with "the log audit found problems", even with the person's agreement.
- **Not tried**: the run from the sandbox with `npm pack github:elalfner/relevo#dev` (the branch is not on `dev`), a model-written review (the skill was followed by hand), `review.autopilot` `off` with a person, a `serve` block, and a database other than in-memory SQLite. Task 6.1 stays open for those.

## Antigravity subagents: model and effort (spike S2 of `specialist-review-lenses`, documentation only)

Read on 2026-11-02 from the Antigravity documentation; nothing was run, because no Antigravity is installed in the session.

- **Model**: a custom subagent's frontmatter has `model` with the values `inherit` (default), `flash` or `pro`. It is a tier, not a model name.
- **Effort**: no property in the frontmatter. `/effort` changes the effort of the active model for the whole session.
- **Tools**: `tools` lists the tools of the subagent. The documentation warns that a misspelled name can make the subagent hang.
- **Execution**: subagents run asynchronously in the background and inherit the permissions of the parent.
- **Not tried**: launching a subagent with a model tier, and what the installed version does with an unknown frontmatter key.

## What a Supabase test run leaves in the logs (task 1 of `supabase-review-adapter`)

Date: 2026-11-03. Captured on a machine with Docker: Supabase CLI 2.122.0, Postgres 17.11, a fresh `supabase init` project with a table, two RLS policies and pgTAP files. The fixtures in `tests/fixtures/supabase/` are these captures (the README lists them). Tasks 1.2 and 1.3 are covered below; task 6.1 is the section below.

- **Denials do not reach the log**: a `throws_ok` that provokes a permission or row-level-security error is caught inside the test, and the container log at the default level shows no `ERROR` for it. A passing run writes only `create extension if not exists pgtap` and `drop extension if exists pgtap`. The design's first risk applies: the audit cannot tell, from the log, that a policy denied anything; the recorded run is the only evidence.
- **Errors outside `throws_ok` do reach the log**: an uncaught statement writes `ERROR:` and `STATEMENT:`. A failing assertion writes nothing (it is a result, not an error). A migration with a syntax error writes `ERROR:  syntax error at or near ...` and `STATEMENT:` (from `supabase db reset`, which also writes a thousand lines of startup, among them a `FATAL: role "postgres" does not exist`).
- **Line format**: `<client ip> <timestamp> UTC [pid] <user>@<db> LOG|ERROR|STATEMENT:  ...`. Entries of the server itself have no client or user prefix.
- **`supabase test db` output**: stdout carries the TAP summary, stderr carries `Connecting to local database...`, psql errors and `error running container: exit N`. A pass prints no `ok N` line, only `Files=F, Tests=N` and `Result: PASS`. A failure prints `# Failed test N: "name"` and `Failed K/M subtests`.
- **Exit codes of `supabase test db`**: all files 1 when any fails; one file 0 when it passes; a file that does not exist 1 (`Cannot detect source`, a Perl trace); no files in `supabase/tests` 1 (`no pgTAP tests found`); a file with `plan(0)` or no assertion 1 (`No tests run!`, `skipped`); an incomplete plan 1 (`Bad plan`).
- **Clock**: the host and the container agree to the second (`date -u` on both, same machine); `docker logs --since <ISO timestamp>` filtered as expected. Not tried: a host whose clock drifts from a remote Docker daemon.
- **Container name and status**: `project_id = "<folder name>"` in `config.toml` gives `supabase_db_<project_id>`. `supabase status` exits 0 with the stack running and 1 with it stopped (`StatusDbInspectError: No such container: supabase_db_<project_id>`); its output is JSON.
- **Port clash**: a second Supabase project on the machine makes `supabase start` fail on ports 54321-54324; `config.toml` ports must be changed. The preflight cannot tell this from "stack not running".
- **Not tried**: `supabase start` with every default service (the capture excluded studio, realtime, storage, vector, edge-runtime and others, so the `realtime.schema_migrations` error at startup is an artifact).

### Task 6.1: the review run by hand with `review.autopilot` `verify`

Date: 2026-11-03. A project outside the repository with `relevo.yml` (one Supabase platform), the pgTAP file of the capture above and a change with three scenarios (an anonymous insert, the policies present, an empty list with no pgTAP file). The scripts were called in the order of the skill; no model drove the skill, so what a model does with it is still the follow-up of the workflow section.

- **Worked as designed**: `review-adapter.mjs` and `stack-profile.mjs --role review` printed the Supabase defaults and notes; `api-preflight.mjs --stack supabase` exited 7 with the stack stopped and 0 running; `init` resolved the container `supabase_db_sbtest` from `config.toml`; `precheck` was refused with no run of the agent, and `precheck` and `auto` passed after a run with 4 assertions; the whole suite was recorded; `supabase-command.mjs` refused `--linked`; `git status --porcelain` showed no change from the runs; the audit gave `REVIEW PASSED` with a quiet log; `decide` refused the third line (no pgTAP file) until the person confirms it.
- **Caught**: a migration with a syntax error applied by `supabase db reset` (`database-error`, with its statement), and a policy dropped so that the covering test failed (`test-failure` naming the failing assertion). A finding can be waived with a reason.
- **Noise**: `supabase db reset` inside the slice writes `FATAL: role "postgres" does not exist` while it recreates the database, so the audit rejected with a `fatal` that the person had to waive; the change `supabase-audit-reset-noise` lists that one entry as an expected startup entry. The capture also excluded the realtime service, which logs a `realtime.schema_migrations` error at startup; with the default stack that line may not appear.
- **Not caught**: `auto` trusted that the pgTAP file asserts the `THEN` of the line; the script only checked that the run exited 0 with at least one assertion. The change `supabase-auto-asserts-then` makes the agent name the covering assertions (`--covers`) and refuses a name that is not in the file or that failed; it still cannot tell whether a real name asserts the `THEN`.
- **Order**: `started-stack` is refused until `confirm-env` has been recorded; the skill lists them in the other order.
- **Not tried**: a model following the skill, a stack the review did not start itself being left running, and a remote Docker daemon.

- **Existing failure, not from this change**: `playwrightFacts resolves Playwright from the folder of the platform, not from where the command runs` fails in `tests/doctor.test.mjs` before and after this change.

## The approval check: what `lastEditedAt` and the timeline say (tasks 1.1–1.3 of `split-ready-and-go`)

Date: 2026-11-17. Repository: the sandbox (`elalfner/relevo-sandbox`). The workflow `spike-last-edited.yml` ran on a push to its own branch `feature/spike-last-edited` (run 44120874668), with the token of the run (`github.token`, `permissions: issues: write, contents: read`). It created two issues (#156, #157), changed them with `gh issue edit`, `gh issue comment` and `gh api -X PATCH`, read `lastEditedAt` after each step and closed them. The query, the same one `readLastEdited` sends:

```bash
gh api graphql -f query='query($o:String!,$n:String!,$i:Int!){repository(owner:$o,name:$n){issue(number:$i){lastEditedAt updatedAt}}}' -F o=elalfner -F n=relevo-sandbox -F i=<n>
```

| Step | `lastEditedAt` | `updatedAt` |
|---|---|---|
| issue just created | `null` | 16:00:56 |
| body edited | 16:01:00 | 16:01:00 |
| label, comment and milestone added | 16:01:00 (unchanged) | 16:01:09 |
| title changed | 16:01:00 (unchanged) | 16:01:15 |

The REST timeline of #156 had `labeled` at 16:01:07, `milestoned` at 16:01:09 and `renamed` (`from`, `to`) at 16:01:15.

Results, against `design.md` D6:

1. **The token of a workflow run reads `lastEditedAt`**: `null` for an issue never edited, the time of the edit after a body edit. As assumed.
2. **A label, a comment and a milestone do not move it, and neither does a title change**; a title change adds a `renamed` event with its time to the REST timeline. As assumed: the title is read from that event, the body from `lastEditedAt`. `updatedAt` moves on everything and is not usable.
3. **A failure is told apart from "not edited"**: an issue that does not exist answers `issue: null` with a `NOT_FOUND` error and `gh` exits 1. `readLastEdited` returns a failure for both.

One boundary the design did not state: **`gh issue edit <n> --body ... --add-label ...` in one command (#157) gives a `lastEditedAt` and a `labeled` time in the same second** (16:01:26 both). The planner compares with "later than", so that edit is not taken for an edit after the approval; a test now fixes that. Done as two commands, body then label, the label comes after the edit (16:01:33 and 16:01:34), which is what `issue` does.

The same query with a person's `gh` (the local build), run on 2026-11-17 against `elalfner/relevo-sandbox` issue #158 (created, edited, labeled, commented and closed as not planned), with `gh api graphql -f query='query($o:String!,$n:String!,$i:Int!){repository(owner:$o,name:$n){issue(number:$i){lastEditedAt updatedAt}}}' -F o=elalfner -F n=relevo-sandbox -F i=158`:

- Never edited: `{"lastEditedAt":null,"updatedAt":"2026-11-17T16:10:24Z"}`.
- After `gh issue edit 158 --body "version 2"`: `{"lastEditedAt":"2026-11-17T16:10:30Z","updatedAt":"2026-11-17T16:10:31Z"}`.
- After adding the label `spike-test` and a comment: `{"lastEditedAt":"2026-11-17T16:10:30Z","updatedAt":"2026-11-17T16:10:38Z"}`. `updatedAt` moved, `lastEditedAt` did not.
- Issue 999999: `gh` exited with code 1, the response had `"issue":null` and an error of type `NOT_FOUND` ("Could not resolve to an Issue with the number of 999999."), so a failure is told apart from a never-edited issue (`null` without an error).

All four match what D6 assumes: a person's `gh` behaves like the token of a workflow run.

## Integration of split-ready-and-go (tasks 12.2–12.4)

Run on 2026-11-17 in `elalfner/relevo-sandbox`, with the workflows of PR #159 (sandbox) and the published `@elalfner/relevo@0.16.0-rc.1` (tag `next`). The local part used `claude --plugin-dir` on a clone of the branch, because the sandbox had 0.14.4 installed. `limits.concurrent_agents` is 3 and `limits.built_unreviewed_per_person` is 2. Four issues, each a one-line text change, with the milestone "Pilot 1" and assigned to the person running the test: A (#160), B (#161), C (#162), D (#163). They were checked with `check-issue` and created with `gh issue create`, not through `/relevo:issue`, which asks questions and cannot be driven from a script.

### Task 12.2

| Step | Expected | Result |
|---|---|---|
| `ready` on A | no run builds A | one `issues` run of `relevo-go` (44130316083), `skipped`. As expected. |
| `go` on A | a run starts, A goes `building`, ends `built`, `go` is gone | run 44130752802 built it in 5m23s; the last labels were `relevo:built`, with no `go`. As expected. |
| local build of B (`ready`, then `/relevo:go 161 --local`) | `building` and `local`, no run for B | B was `building` from 16:54:15 and ended `built`; the only runs for B (44130936334, 44131032460) were `skipped`. **Not shown: B never carried `relevo:local`, but the build ran with the installed 0.14.4, not the branch (see below).** |
| `go` on C while B builds | C is not queued behind B | **Not shown.** C (run 44131754563) became `relevo:queued`, but because it names `lib/main.dart`, which #160 also names and had not been merged ("shared-wait"), not because of a limit. A had also finished by then, so nothing was running in the cloud. |

The timeline of #161 has `ready` (16:53:43), then `building` and the removal of `ready` (16:54:15), and no `local` at any time. The cause is in the test, not in the branch: the session that `go-local.mjs` starts is a new `claude -p` that does not inherit the `--plugin-dir` of the session that launched it, so it used the Relevo installed in the sandbox (0.14.4, see the paths of its transcript). That version claims with `go-plan.mjs --only 161 --apply --claim`, without `--place local`, and takes the claim of a cloud build; the 0.16 skill and `scripts/lib/plan.mjs` add `local` for `place` `local`, but they never ran. So 12.2c is **not shown** for the branch, and has to be repeated with the branch plugin in the inner session as well (for example a `claude` wrapper on the `PATH` that adds `--plugin-dir`, or the installed plugin at 0.16.0-rc.1).

12.2d is not shown, and should be repeated with issues that name different files, with the cloud build of one issue still running while the local build is on.

### Task 12.2 again, with the branch in the local build too (issues #164–#167)

The first local build (B) used the Relevo installed in the sandbox, so 12.2c and 12.2d were repeated the same day with a `claude` wrapper on the `PATH` that adds `--plugin-dir` for the clone of the branch: the session of `go-local.mjs` then ran the scripts of the branch (its transcript has no 0.14.4 path and the claim was `go-plan.mjs --only 166 --place local --apply --claim`). The cloud used `RELEVO_VERSION: '0.16.0-rc.1'` of the workflow. Four issues that name four different files, so nothing waits for a shared file: P (#164, `test/greeting_test.dart`), Q (#165, `test/build_number_test.dart`), R (#166, `test/widget_test.dart`) and S (#167, a new `test/tooltip_test.dart`).

- **Local build carries `building` and `local`, and starts no run:** R (#166) had `ready` at 17:36:29, then at 17:37:24 `building` and `local` in the same second, and at 17:40:32 `built` with both removed. The runs for R (44138858246, 44139030675, 44139031760, 44139584949) were all `skipped`; none built it. As expected.
- **A third issue is not queued behind the local build:** with P and Q building in the cloud (runs 44138911689 and 44138916876) and R building in local, `ready` then `go` on S at 17:38:51 started run 44139285146 at once (`building`, no `queued`, no comment of the queue). With `limits.concurrent_agents` at 3, a local build counted as a cloud one would have made 3 of 3 and queued S. So the local build takes no place. As expected. (The case was not "queued behind a cloud build", which would need `concurrent_agents` at 1.)

| Issue | Where | Turns | Cost |
|---|---|---|---|
| P #164 | cloud, run 44138911689 | 31 | $1.02 |
| Q #165 | cloud, run 44138916876 | 29 | $0.85 |
| R #166 | local | 27 | $1.56 |
| S #167 | cloud, run 44139285146 | 28 | $0.89 |

The repeat cost $4.32. With it, 12.2 behaves as expected in the four steps; the first local build (B above) does not count for 12.2c.

### Task 12.3

The first text of D named `lib/main.dart` like the others, so it was rewritten before the test to change only `test/greeting_test.dart` (no overlap).

- **Edited after `ready`:** `ready` on D at 17:02:36, body edited at 17:03:44, `go` at 17:03:50. Run 44132800351 finished in 22 s without a build. D had no lifecycle label, and at 17:04:10 the comment said "was not built: its body changed after it was approved, so the approval was withdrawn and the issue is a draft again", with "Approved by: @elalfner" and the next step. As expected.
- **Paused:** with `RELEVO_CLOUD_GO` at `off` (17:05), `ready` and then `go` gave runs 44132969597 and 44133037064, both `skipped`. D kept `relevo:ready` and `relevo:go`, with no comment. As expected.
- **Resumed:** the variable was deleted at 17:06:36 and, once the `go` was older than 15 minutes, `relevo-queue.yml` was started by hand at 17:20:23 (run 44135883744). The queue took the request with nothing applied again: at 17:20:40 it removed `ready` and `go` and put `queued`. **D was not built then**: `elalfner` had 2 built issues waiting for review (#160, #161; the limit is 2), as the comment of the queue says. That is the capacity of the person filled by the test itself.
- **After the capacity was freed:** #160 and #161 were closed as not planned at about 17:23. The queue ran twice (44136524072, 44136529690) and started two builds without any label from a person: run 44136561471 for C (#162) and run 44136750882 for D (#163), both `built`. A third run (44136799876) decided there was nothing to build.

So the queue serves a request kept during a pause with nothing applied again, and the gate of the capacity of the person holds as designed. The request was served in two steps because of the capacity.

### Cost of each build

| Issue | Where | Turns | Cost |
|---|---|---|---|
| A #160 | cloud, run 44130752802 | 30 | $1.04 |
| B #161 | local | 25 | $1.67 |
| C #162 | cloud, run 44136561471 | 30 | $1.12 |
| D #163 | cloud, run 44136750882 | 30 | $0.89 |

Total $4.72, against a budget of $5 per run (`run_max_cost`).

### Result

12.2 behaves as expected once the local build runs the branch (the repeat above); the first attempt did not test it. 12.3 behaved as expected, with the extra step for the capacity of the person. 12.2, 12.3 and 12.4 are marked in `tasks.md`. 12.3 is marked although 12.3c needed the capacity of the person freed first (#160 and #161 closed); that came from the test, not from the branch, and the case with the limit free from the start was not repeated.

## The iOS review on a real simulator (tasks 1.1 to 1.4, 3.3 and 7.1 of `ios-review-adapter`)

Date: 2026-11-19. A Mac with Xcode 27.2 and an iPhone 17e simulator on iOS 27.0, booted with `simctl boot`. The app was a throwaway SwiftUI app built with `swiftc` (a title, a view that changes its state inside `body` with `--runtime-issue`, and `fatalError` with `--crash`), installed with `simctl install` and started by `simctl launch`, outside the repository.

- **1.1 Screenshot**: `xcrun simctl io <udid> screenshot <file>` writes a valid PNG with and without `--type=png`. The form `-` writes nothing to stdout. `captureIos` already uses the file form, so it did not change.
- **1.2 Crash**: the process log of a `fatalError` holds one `Default` line (`Fatal error: ...`), not a `Fault`, so a crash is not a finding of the log audit. The evidence is a `.ips` file in `~/Library/Logs/DiagnosticReports/`, named `<executable>-<YYYY-MM-DD-HHMMSS>.ips` (the time is when the report was written). The first line is a JSON header (`bundleID`, `app_name`) and the rest a JSON body with `captureTime` (when the app crashed, with the offset of the host), `procPath` (it holds the UDID of the simulator), `exception` and `termination`. It appeared within 3 to 12 seconds of the crash. Fixture: `tests/fixtures/ios-log/crash-report.ips`.
- **1.3 SwiftUI runtime issue**: changing `@State` inside `body` writes one entry of type `Fault`, subsystem `com.apple.runtime-issues`, category `SwiftUI`, message `Modifying state during view update, this will cause undefined behavior.` Fixture: `tests/fixtures/ios-log/swiftui-runtime-issue.ndjson`. `auditIosLog` needed no change.
- **1.4 Process name**: `xcrun simctl get_app_container <udid> <bundle id> app` and `PlistBuddy -c 'Print :CFBundleExecutable'` gave `ProbeExec`, and `process == "ProbeExec"` read only the entries of the app.
- **3.3 Crash reports as findings**: `findCrashReports` lists the reports of the executable whose `captureTime` is after the start time and whose `procPath` holds the UDID, and the audit is `REVIEW REJECTED` with a `crash` finding even with an empty log. A report from before the start is not read.
- **7.1 The review by hand**, with the scripts in the order of the skill: `device.mjs --target ios` printed the UDID; `review-state.mjs init ... --target ios --process ProbeExec` recorded the simulator; `capture.mjs 01_initial --target ios` saved a PNG; `audit` after a clean launch was `REVIEW PASSED`; after `--runtime-issue` it was `REVIEW REJECTED` with the `fault` and `2 Apple system error(s) ignored`; after `reset-log` and `--crash` it was `REVIEW REJECTED` with the `crash` finding.
- **Not tried**: a model following the skill, a Flutter app (`flutter run -d <udid>`), a physical iPhone (out of scope), and the crash of an app that is killed by the system without a report.

## The group in the progress comment of a cloud build (task 9.3 of `go-visibility`)

Date: 2026-11-24. A sandbox issue that asked for four new test files, which the specification split into 5 tasks in 2 groups. The workflows of the sandbox ran the scripts of a pinned commit of `dev` (a clone plus a pack of the folder) instead of a published version. The build ended in 4 minutes, `relevo:built`, 5 of 5 tasks, QA passed, 53 turns and about $1.35 notional.

- **The progress comment shows the group.** One comment, edited in place, read in turn: `planning`; `development`, `Tasks: 0 of 5`, `Group 1 of 2`; `Tasks: 4 of 5`, `Group 1 of 2`; `Tasks: 4 of 5`, `Group 2 of 2`; `QA (attempt 1 of 2)`, `Tasks: 5 of 5`. It was closed with the usual line and the link to the run once the build ended; the closing came a few seconds after the label, as before.
- **The count still moves by group, not by task.** The four tasks of group 1 were marked together at the end of that group, so the count went from 0 to 4. With one group it would stay at 0 until QA; the group in progress is what shows that the build advances. Marking each task as it finishes was not added.
- **The usage comment tells the launches of the developer apart.** Its line by agent listed `relevo:dev [build 1/2: 1.1, 1.2, 1.3, 1.4]` and `relevo:dev [build 2/2: 2.1]`, each with its model, effort, turns, minutes and cost, next to the four QA lenses and the main agent.
- **Not tried**: a build with one group, and the lines of a local build (task 9.2).

## The progress comment when a runner is lost (task 3.1 of `close-progress-on-lost-runner`)

Date: 2026-11-25. The workflows of the sandbox ran the scripts of a pinned commit of `dev` (a clone plus a pack of the folder). A runner cannot be stopped on a hosted runner, so a temporary step of the build job, active only for an issue whose title asked for it, killed the runner process 90 seconds after the progress report started, which ends the job without running any later step. That step was removed after the test.

- **The comment ends closed.** The build job ended as `failure`, its own closing step (`Close the progress comment`) was `skipped`, and the `requeue` job replaced the open progress comment by the line that the runner stopped answering, with the link of the run and both markers. The issue kept `relevo:building`, and the number of comments did not grow beyond the one the new run opened.
- **A cancelled run is closed the same way.** A run cancelled by hand while the build waited ended with the `requeue` job in `success` and the same line in the comment, and the issue went to `build-failed` with the usual message that tells how to build it again.
- **A build with no failure is untouched.** A run of a plain issue on the same pin ended with the comment closed by the build job itself and the issue `built`; the closing step of `requeue` did nothing.
- **Not tried**: a real runner that stops answering by itself (no network), which GitHub reports after a longer time than the kill used here.

## A cut build resumed from its branch (task 7.2 of `resume-a-cut-build`)

Date: 2026-11-25. The go workflow of the sandbox ran the scripts of a pinned commit of `dev` (a clone plus a pack of the folder). An issue with five tasks in two groups was built; the run was cancelled by hand while the second group was in progress, and the `go` label was applied again to the `build-failed` issue.

- **The cut says `--resume`.** The run ended `cancelled`, the issue went to `build-failed`, and the comment said that the work was kept on the branch, to run `/relevo:go <n> --resume` (in the cloud, apply `relevo:go`), that it would resume from the last checkpoint (1 saved) and build only the pending tasks, and how to start over (`--retry`). It did not mention `/relevo:fix`.
- **The label resumed it.** The `decide` job, with no checkout, found the branch through the API, the resume check accepted it, and the issue went from `build-failed` to `building` with no `ready`. The progress comment began at `Tasks: 4 of 5`, `Group 1 of 1`, and the usage comment listed one launch of the developer, `build 1/1: 2.1`, so only the open task was built, then the five lenses ran and the issue was `built`. The branch held the specification, `wip: checkpoint 1/2`, `wip: checkpoint 1/1` and the `feat:` commit.
- **The cut left no commit of its own.** The group in progress had changed nothing yet, so the rescue step had nothing to commit; the tip was the checkpoint of the first group, which the check accepts.
- **The plan on a machine accepts the same branch.** A second issue was cut the same way (two groups of five saved), and `go-plan.mjs --resume --place local` run from the clone, with no `--apply` or `--claim`, asked the API about the branch and answered `start` with the claim `building` and `local` replacing `build-failed`.
- **A changed text is refused with the step.** After the text of that issue was edited, the same command exited without a plan and said that the text of the issue changed since the build stopped, to run `/relevo:issue <n>`, and, if the work no longer fits, the command that deletes the branch followed by `--retry`. The branch was untouched.
- **An edit counts even when it is undone.** With the text restored word for word, the planner answered `unapproved` ("the body was edited after ready was applied"): the approval gate compares the time of the last edit with the time of `ready`, as it does for a retry, so the issue needs `ready` again before it is resumed.
- **A closed issue frees the limit of built issues.** The second issue waited in the queue because two issues of the same person were `built`; closing the first test issue and starting the queue let it run.
- **Not tried**: `/relevo:go <n> --resume` building on a machine (only its plan was run), a cut that stops at a limit of the run (the guard) and not by hand, a resume that finishes no task (the marker and the refusal), and a QA rejection pointing to `/relevo:fix`. The unit tests cover them; no live run did. The first two need a lower limit in the `relevo.yml` of the sandbox, and the last a build that QA rejects.

## The developer marks each task as it finishes it (task 3.2 of `dev-marks-each-task`)

Date: 2026-11-25. A sandbox issue that asked for three new test files, which the specification turned into 4 tasks in one section, so one group. The workflows of the sandbox ran the scripts and the skills of a pinned commit of `dev` (`46c99ba`, a clone plus a pack of the folder), the one with the new rule in `agents/dev.md`. The build ended in about 4 minutes, `relevo:built`, 4 of 4 tasks, QA passed, 55 turns (23 by subagents) and about $1.28 notional.

- **The count rose inside one group.** One comment, edited in place, read every 10 seconds: `planning`; `specification`; `development`, `Tasks: 0 of 4`, `Group 1 of 1`; `Tasks: 3 of 4`, `Group 1 of 1`; `Tasks: 4 of 4`, `Group 1 of 1`, still in development; then `QA (attempt 1 of 2)`, `Tasks: 4 of 4`. Before the change the same shape of build showed `0 of N` for the whole development and the full count only at QA (the two builds recorded above).
- **The developer was cheap.** Its single launch, `build 1/1: 1.1, 1.2, 1.3, 1.4`, used 6 turns and about 1 minute. The edits for the marks did not show as a cost at this size.
- **The first attempt did not build, and that was my error.** The issue said the version label reads `v1.0.0`, which is what `main` of the sandbox shows; the base branch `dev` shows `v1.0.1`. The build stopped at planning, in about 3 minutes and 11 turns, with `relevo:needs-spec` and a comment that named the mismatch and what to decide. After the text was corrected and approved again, the same issue built.
- **Not tried**: a baseline build of the same issue with the old rule, to compare the counts under the same conditions; a build with several groups; the fix and replica modes marking each task; and the effect on a build with many tasks, where the extra edits could weigh more.

---

# A plugin hook inside the cloud action (measured 2026-11-26)

Task 1.1 of `bound-run-time` (#220): does a `PreToolUse` hook shipped by the plugin run when `claude-code-action` loads it with `--plugin-dir`? One cloud build of a four-task issue in the sandbox, from a throwaway branch whose hook logged every call and refused the first call of a subagent, once ([run](https://github.com/elalfner/relevo-sandbox/actions/runs/45931462232)).

- **The hook runs.** 73 calls were logged: 39 of the orchestrator and 34 of the developer and the five QA lenses.
- **Subagent calls are told apart.** They carry `agent_id` and `agent_type` (`relevo:dev`, `relevo:qa-*`); the orchestrator's calls carry neither.
- **A launch is visible.** The nine launches appear as the tool `Agent` with `subagent_type`.
- **The hook sees `RELEVO_PROGRESS_DIR`**, so it can find the state of the build.
- **A refusal reaches the subagent.** The refused developer call came back as `PreToolUse:Bash hook error: <reason>`, the developer made four more calls and the build ended `built`.
- **Not tried**: refusing every later call of a subagent, refusing an `Agent` launch, and the time the hook adds to a call.

---

# The hard stop in a cloud build (measured 2026-11-26)

Task 6.2 of `bound-run-time` (#220): one cloud build in the sandbox with the plugin of `23f75d6`, its go workflow, `limits.run_max_minutes: 5` and a temporary test that sleeps 20 minutes ([run](https://github.com/elalfner/relevo-sandbox/actions/runs/45934291810)). The hard stop was therefore 15 minutes after the run entered `planning`.

- **The suite was cut.** The developer of the last group started the full test run; `long-run.mjs wait` answered `cut by the time limit of the run after 380s`.
- **The developer was made to end.** Its next call was refused by the hook with the time limit as the reason.
- **The run stopped where expected.** The guard said `stop`, with `hard_stop_passed`, at 15.1 minutes. The job took 16.5 minutes in all, where the suite alone would have taken 20.
- **The work was kept.** The branch holds the specification, two checkpoints and `wip: stopped by limit`, and the issue is `build-failed` with `--resume` as the next step.
- **The comment says what was cut** (the developer of group 3, in the full test run) and the task left. It did not name the gate and the lenses as not run, which the specification of `go` asks for.
- **The usage comment was posted**, with 13.4 minutes for the cut developer.
- **The job deadline was recorded**: 55 minutes after the start of a job with `timeout-minutes: 60`. It was not reached, so the cap itself cut nothing.
- **Not tried**: a cut validation gate, a refused agent launch, and the comment of a run with no usage figures. The unit tests cover them.

---

# Use on real projects (measured 2026-11-25)

Four private repositories, with Vue and Flutter projects (one of them a Flutter plugin). The work measured goes from 2026-10-23 to 2026-11-25. The figures come from the pull requests and comments on GitHub and from a line count of the working copies. The repositories are private, so a reader cannot check them.

## Figures

- **Merged pull requests: 102.** Counted: merged pull requests from a `feature/` or `fix/` branch whose description names Relevo or one of its review results. Not counted: promotions, chores and other branches. 88 of them are in one repository.
- **Largest repository: about 120,000 hand-written lines**, generated files excluded, of which about 75,000 are tests and stories. It narrowed the `test` check to the folders that a change touches, raised the turn limit to 200 and builds on its own runner.

## Working with more than one person

- In the largest repository, 75 of its 88 pull requests were approved by someone other than the author, and 9 review reminders were posted. The review mode was set to `none` on 2026-11-12 and approvals went on.
- Two or three people per repository at most. Larger teams were not observed.
- No escalation was seen. Reviewer selection was not verified.

## Where it hurt

- **Cloud builds without a result:** of 70 closed progress comments in three of the repositories, 15 ended without a result. Their causes were not all classified.
- **Refused merges:** 30 "not merged" notices in the largest repository, among them conflicts, a base branch that moved, checks that GitHub had not finished and a specification that could not be archived.

## The record of what QA stopped (sandbox #205 and #206, task 4.2 of `record-qa-findings`)

The sandbox workflow was pinned to `82ecee3` of `dev` (sandbox PR 204). #205, a small issue about the header of the to-do list, was built in the cloud and then corrected with `/relevo:fix` on a machine, from a clone with the plugin of that commit.

- **`go`:** `built` in about 4 minutes, 2 of 2 tasks, QA passed on the first attempt, 62 turns, about $1.34 notional. The comment carries `<!-- relevo:qa-record -->` with one round: green gate, no blocking finding, 4 notes.
- **`fix`:** the correction asked for the widget test that a project rule requires. The comment says `Kind of correction: a defect` and carries the record with `"kind":"defect"`: green gate, no blocking finding, 2 notes.
- **`relevo qa-report --list`**, against the real comments of the sandbox: 2 runs recorded (1 of `go`, 1 of `fix`), 0 in which QA stopped something, corrections by kind `defect 1`, and one line for each run.
- **QA passed #205 with no test for the new behaviour**, although a rule of the project asks for a widget test for every user-visible behaviour. The issue left the tests to a later one, and no reviewer cited the rule. The record cannot show this: it counts what was blocked, not what was let through.
- **#206 did not reach QA.** It was written to be rejected, with a limit of lines that its own scope did not allow to meet. The build saw the contradiction at the specification and returned it to `needs-spec` after 1 minute, so nothing was recorded.
- Not seen: a rejection by the reviewers or a red gate, so no finding text has gone through a real comment or the list (only the tests cover it); the digest line (the sandbox has no `digest.issue`); `trust: public`; and a person correcting the kind that `fix` named.

---

# Antigravity `agy 1.5.18` empirical spike (measured 2026-11-27)

Tasks 1.1–1.2 of `antigravity-adapter-parity` (#231): live probes against local authenticated Antigravity CLI `1.5.18` (`agy --version` → `1.5.18`) before changing any adapter tool mapping, hook payload contract, or assumption (Constraint C3).

## `init.tools` registry and `RELEVO_AGY_CHECK=1` (A2)

- `RELEVO_AGY_CHECK=1 node --test tests/adapter-antigravity.test.mjs` passed 18/18 against `agy 1.5.18`: both `agy plugin validate` and the live `init.tools` check succeeded.
- `agy -p "Reply with the word ok." --output-format stream-json` emitted `init.tools` containing the existing table names: `view_file`, `list_dir`, `write_to_file`, `replace_file_content`, `multi_replace_file_content`, `run_command`, `grep_search`, and `find_by_name` (plus `notebook_edit`, `sed_file`, `invoke_subagent`, `manage_subagents`, `manage_task`, `schedule`, `send_message`, `run_workflow`, `command_status`, `send_command_input`, `ask_question`, `search_web`, `read_url_content`, and browser/MCP tools).
- Note on naming split: agent frontmatter and `init.tools` use `view_file`/`write_to_file`/`replace_file_content`, whereas runtime `PreToolUse` `toolCall.name` emits function-call names such as `read_file`, `invoke_subagent`, `run_command`, and `send_message`. `ANTIGRAVITY_TOOLS` in `scripts/lib/adapters/tools.mjs` must therefore keep the `init.tools` names.

## `invoke_subagent` model tiers under `gemini-4-neon-high` (A1)

- Launching parallel `research` subagents from a `gemini-4-neon-high` orchestrator (`--model gemini-4-neon-high --dangerously-skip-permissions --output-format stream-json`) and inspecting `modelName` in `PreToolUse` hook payloads showed:
  - Orchestrator: `gemini-4-neon-high`
  - `Model: "pro"`: `gemini-4-hydrogen-tiered-xhigh`
  - `Model: "flash"`: `gemini-4-hydrogen-tiered-high`
- Follow-up probe on custom agent frontmatter `model:` (`agy plugin validate` + live `invoke_subagent`):
  - Exact model IDs (e.g., `model: gemini-3.8-flash-high`) are **rejected** by `agy plugin validate` (`Invalid model tier gemini-3.8-flash-high. The loader skips this agent`); only tier names (`inherit`, `flash_lite`, `flash`, `pro`) are valid.
  - `model: inherit` (the default when `Model` is omitted) ran on the parent's exact model: **`gemini-4-neon-high`**, avoiding the downgrade to `gemini-4-hydrogen-tiered-*`.

## `--model` + `--effort` interaction and `--settings` (A3)

- **Conflicting effort suffix fails**: `agy -p "Reply ok." --model gemini-4-neon-high --effort low --output-format stream-json` exited `1` with `error: invalid model selection (--model "gemini-4-neon-high" --effort "low"): --model gemini-4-neon-high conflicts with --effort=low`.
- **Base model + `--effort` succeeds**: `agy -p "Reply ok." --model gemini-4-neon --effort low --output-format stream-json` exited `0` (`init.model`: `"gemini-4-neon"`).
- **`--settings` with cached subscription login**: `agy -p "Reply ok." --settings '{"permissions":{"deny":["search_web"]}}' --output-format stream-json` exited `0` using the cached subscription login without `modelProvider`.

## `--sandbox` with `git` and `gh`

- Inside `agy --sandbox --dangerously-skip-permissions`:
  - `git status -sb`: exited `0` (workspace read/write works).
  - `gh auth status`: exited `1` with `open ~/.config/gh/config.yml: operation not permitted` (the sandbox blocks reads outside the workspace and network access, so `gh` cannot run inside `--sandbox`).

## `stream-json` events (A4)

- Confirmed on `agy 1.5.18`:
  - `init` carries `conversation_id` and `init.tools`.
  - Subagent launches emit `step_update` with `step_type: "subagent"`, `tool_name: "invoke_subagent"`, and on `DONE` populate `subagent_info.subagents[].conversation_id`, `log_uri`, and `workspace_uris`.
  - Each `agent_response` step and the final `result` emit `usage` (`input_tokens`, `output_tokens`, `thinking_tokens`, `cache_read_tokens`, `total_tokens`).

## Native `PreToolUse` hook contract and subagent discrimination

- **Allow vs deny stdout**:
  - Empty stdout (exit `0`) **allows** the tool call.
  - Printing `{}` (empty JSON object without `decision`) **denies** the tool call (`tool call denied by pre-tool hook:`). Hooks that allow a call must print nothing.
  - Printing `{"decision":"deny","reason":"<msg>"}` **denies** the tool call and surfaces `tool call denied by pre-tool hook: <msg>` to the agent.
- **Payload shape (camelCase)**: `conversationId`, `cwd`, `hookEventName: "PreToolUse"`, `lastUserInput`, `modelName`, `stepIdx`, `toolCall: { id, name, args }`, `transcriptPath`, `artifactDirectoryPath`, `workspacePaths`.
- **Orchestrator vs subagent**:
  - `agy 1.5.18` emits no `agent_id`, `agentId`, `parentConversationId`, or `isSubagent` field in `PreToolUse`.
  - The orchestrator carries its non-empty `lastUserInput` on every tool call (both before launching subagents and after reactive wakeup).
  - Subagents carry `lastUserInput: ""` and a distinct `conversationId`.
  - Subagents deliver their final report to the parent via `toolCall.name === "send_message"`, so `time-guard.mjs` must never deny `send_message` at the hard stop (otherwise a cut subagent cannot return its final report).
  - To also support interactive `Workspace: 'share'` builds (where the inner `relevo-builder` is itself a subagent with `lastUserInput: ""`), `time-guard.mjs` can record the `conversationId` that launches `relevo-*` subagents as the orchestrator inside the progress directory so its own cleanup calls stay allowed after the hard stop.

## Live `/relevo:go` end-to-end verification on `agy 1.5.18` (measured 2026-11-28)

Task 6.2 of `antigravity-adapter-parity` (#231): rendered the Antigravity plugin from the branch into a throwaway local `tracker: files` repository (`/tmp/relevo-live-qa-verify/.agents/plugins/relevo/`, with root `hooks.json`) and ran `agy -p "/relevo:go 1" --model gemini-4-neon-high --dangerously-skip-permissions --output-format stream-json` for a small Node issue (`Add farewell helper`).

- **Synced interactive `go` & isolation**: the outer session printed `next-step.mjs --build-warning --issue 1`, launched `invoke_subagent` (`TypeName: "self"`, `Role: "relevo-builder"`, `Workspace: 'share'`) with a `schedule` (`DurationSeconds: 1200`) watchdog, waited reactively without polling, terminated `relevo-builder` via `manage_subagents` (`Action: "kill"`), left the repository root clean on `main`, and closed with `next-step.mjs --state built --issue 1 --conversation`.
- **Developer & parallel QA lenses**: inside `relevo-builder`, `relevo-dev` ran (`step 50`) and was killed on completion (`step 54`); after the validation gate passed (`node --check index.mjs`, `node --test`), `step 61` issued **5 parallel tool calls in one turn**: `invoke_subagent` for `relevo-qa-spec`, `relevo-qa-security`, `relevo-qa-code`, and `relevo-qa-bugs`, plus `schedule` (`DurationSeconds: 900`) as the batch watchdog (`interface` was `SKIPPED` for `interface: none`).
- **Reactive cleanup**: finished lens subagents were killed via `manage_subagents` (`Action: "kill"`) as reports arrived (`steps 69, 75, 81`), and the watchdog was cancelled via `manage_task` (`Action: "kill"`) on `step 81`.
- **Outcome & root `hooks.json`**: root `hooks.json` loaded and ran without blocking healthy calls; issue `#1` reached `relevo:built` (`QA PASSED`, commits `docs: specification for #1`, `wip: checkpoint 1/1 (#1)`, `feat: Add farewell helper (#1)` on `feature/1-add-farewell-helper`) in ~8 minutes (`480.7s`).
- **Not exercised in this live run**: forced hard-stop refusal in a live build (covered by `tests/time-guard.test.mjs` and the `PreToolUse` deny probe above) and single-lens watchdog timeout retry (all four lenses passed on the first attempt).

## Live local & cloud Antigravity E2E verification on `agy 1.5.19` (measured 2026-11-28/29, issue #233)

Task 6.2 of `dual-tool-install-init-doctor-docs` (#233) against the private Flutter sandbox repository with `agent.build: antigravity`, coexisting `limits.run_max_cost: 5` and `limits.run_max_tokens: 2000000`, and Gemini 4 defaults (`agents.main`: `gemini-4-neon` + `high`; `dev` and all five QA lenses: `inherit`).

- **Finding — `--mode auto` required for `agy 1.5.19` print mode on macOS**: the first local attempt on sandbox #210 without `--mode auto` started `agy -p` in `permission_mode: "request-review"`, where `run_command` ran inside the macOS Seatbelt sandbox (blocking `gh`, `openspec`, and worktree `.git` resolution) and rejected `BypassSandbox: true` retries with `tool call denied by pre-tool hook`. A live probe on `agy 1.5.19` confirmed that passing `--mode auto` in `buildAgyArgs` (`scripts/lib/agent-guard.mjs`) allows `BypassSandbox: true` for commands in `permissions.allow` (`gh auth status` exited 0) while still enforcing `permissions.deny` (`curl` failed with `Permission denied for command(curl ...). Matches user-configured deny rule.`).
- **Full local build (sandbox #210 via `go-local.mjs 210 --agent antigravity`, `GEMINI_API_KEY` unset)**:
  - **Outcome**: issue #210 (`Add taskChecklistLine helper`) reached `relevo:built` (`QA PASSED`, 2/2 tasks done, `flutter analyze` and `flutter test` green, branch `feature/210-add-taskchecklistline-helper-antigravity` pushed at `7c5a802`, hand-off comment posted with issue hash `0b1f083c` and 3-scenario checklist, temporary worktree removed).
  - **Turns, tokens & duration**: `107 turns`, `449,692 tokens` (plus `5,612,187` cached), `1,150s` (~19 min), `exit 0`.
  - **Parallel QA lenses**: all five lenses (`spec`, `security`, `code`, `interface`, `bugs`) started within 3.7s of each other in a single turn with a `schedule` batch watchdog and completed in parallel in ~102s (`security` 75s, `interface` 73s, `code` 87s, `bugs` 86s, `spec` 102s), with reactive `manage_subagents` cleanup and `manage_task` watchdog cancellation.
  - **Time-guard hook & user settings isolation**: the native `PreToolUse` hook (`time-guard.mjs`) ran throughout and recorded `orchestrator-id.txt` (`7e2bc66e-3dfa-438d-a216-4204f30286e7`) without blocking healthy calls. `~/.gemini/antigravity-cli/settings.json` remained byte-for-byte untouched (identical SHA-256 before and after).
- **GitHub Actions cloud run (sandbox #209, run `46221284639`)**:
  - **Verified on a real `ubuntu-latest` runner**: `Install the Antigravity CLI` downloaded `agy 1.5.19` and passed `sha512sum --check --strict`; `Set up the Antigravity run` rendered and installed the plugin into `$RUNNER_TEMP/home/.gemini/config/plugins/relevo` and wrote `$RUNNER_TEMP/relevo-agy-settings.json`; `agent-guard.mjs run` started with `--settings` and `GEMINI_API_KEY`; when `agy` returned a Gemini API quota/credit error at 1s, `usage-limit.mjs` detected it, posted the usage comment (`This run used 0 turns, 0 tokens.`), and automatically returned #209 to `relevo:queued` (`retry 1 of 3`).
  - **Not exercised in the cloud**: a full code-producing build completing on a GitHub Actions runner (blocked at 1s by quota/billing on the test `GEMINI_API_KEY`), and adversarial QA defect-catching quality with Gemini models.

---

# The starting context of each agent (measured 2026-11-29)

Issue #228: what an agent of Relevo carries before it reads anything of the change. Nothing was changed.

## Environment and method

- Claude Code 2.1.332 on macOS, headless (`claude -p`), a subscription sign-in. The models are the default of each agent: `dev`, `qa-code`, `qa-interface` and `qa-bugs` on Sonnet 5.5, `qa-spec` and `qa-security` on Opus 5.5.
- A new configuration folder with no memory, no MCP server (`--strict-mcp-config`) and the sync of skills, plugins and connectors from the account turned off. The plugin was a copy of the one of `dev`, loaded with `--plugin-dir`. The project was made up: one committed `CLAUDE.md` of four lines, one source file and a `package.json`. It has to be outside the scratch folder of a session, because Claude Code does not load a `CLAUDE.md` from there.
- One session launched the six agents, each with the prompt "Reply with the word ok and call no tool.". The figure of an agent is `input_tokens + cache_creation_input_tokens + cache_read_input_tokens` of its first message.
- A part was measured by removing it and measuring again: skills (the `Skill` tool disallowed), tools (`tools: Read` plus `disallowedTools: Read`), the instructions of the agent (its body replaced by one line), the project file (removed), git (`CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS=1`) and the commit attribution reminder (set to empty). The request that Claude Code records for a subagent was read to confirm what each variation took out.
- Every measurement was taken twice and every pair was identical, so any difference is larger than the spread.

## What an agent starts with

Tokens. The parts were removed one on top of the other, in the order of the rows, so each column adds up to its total.

| Part | `dev` | `qa-spec` | `qa-security` | `qa-code` | `qa-interface` | `qa-bugs` |
|---|---|---|---|---|---|---|
| Skills (the `Skill` tool and the list of skills) | 3,680 | 3,680 | 3,680 | 3,680 | 3,680 | 3,680 |
| Other tools | 6,933 | 6,339 | 6,339 | 6,341 | 6,341 | 6,341 |
| Instructions of the agent | 4,706 | 2,494 | 1,884 | 2,179 | 1,922 | 2,689 |
| Project files | 149 | 149 | 149 | 149 | 149 | 149 |
| Git status of the project | 197 | 197 | 197 | 197 | 197 | 197 |
| Unexplained | 870 | 867 | 867 | 870 | 870 | 870 |
| **Total** | **16,535** | **13,726** | **13,116** | **13,416** | **13,159** | **13,926** |

- **Other tools** holds the definitions of the built-in tools, the names of the deferred ones and what comes with them: the git instructions of the command tool and the commit attribution reminder go away with the tools.
- **Unexplained** is what was left after every removal. It could not be separated, and no cause is given for it.
- **The parts overlap.** Removed one at a time from the full context, git saves 710 tokens (708 on Opus) and the attribution reminder 210 (208). The git switch also takes the reminder out, and so do the tools, so those single savings add up to 723 more than the table holds. They are not rescaled.
- **The project file** was four lines. A real one costs what it holds.

### What a machine with more installed adds

On top of the totals, the same for every agent:

- 20 made-up skills, each with a description of about 270 characters: 1,540 tokens (about 77 each).
- Three made-up MCP servers with 20 tools each: 1,340 tokens (about 22 each; the tools are deferred, so at the start they are mostly names).

## In a cloud build (measured 2026-11-30)

One build of a very small issue in the sandbox: Claude Code 2.1.332 on a GitHub-hosted Ubuntu runner, with a plugin commit whose agent files are identical to the ones measured above, started from a throwaway branch with a step that printed only the input figures of the first message of each agent. It ended `built`. The totals are of the real launch of each agent, in one run.

| Agent | `dev` | `qa-spec` | `qa-security` | `qa-code` | `qa-interface` | `qa-bugs` |
|---|---|---|---|---|---|---|
| Cloud build | 19,622 | 16,422 | 15,761 | 16,137 | 15,855 | 16,582 |
| Controlled run | 16,535 | 13,726 | 13,116 | 13,416 | 13,159 | 13,926 |
| Difference | 3,087 | 2,696 | 2,645 | 2,721 | 2,696 | 2,656 |

The difference was **not broken down**. The two runs differ in more than one thing at once: the launch prompt (a real task here, one line there), the project, the system, and what the runner offers (its main session listed 25 tools, 37 skills and no MCP server). The parts of the table above were measured only in the controlled run.

## The 55,000 of the issue

Not reproduced for any agent: they start with 13,100 to 16,500 tokens in the controlled run and 15,800 to 19,600 in the cloud build. The only first message near that figure in the cloud build was the one of the **main agent**, with 51,440, which is outside what was measured here. Whether the figure of the issue came from it is not known.

## Candidates to be reduced

| Candidate | Saving measured per agent | What could stop working |
|---|---|---|
| Disallow `Skill` | 3,680 | An agent is no longer offered any installed skill. The extra skills of a role reach the agents as file paths, which they read, so those should keep working. A project that counts on an agent using a skill by itself would lose that |
| Disallow `Agent`, `ListAgents`, `ReportFindings`, `NotebookEdit`, `SendMessage`, `Monitor`, `TaskStop`, `WebSearch`, `WebFetch`, `PushNotification`, `RemoteTrigger`, `DesignSync` and the `Cron` and `Worktree` tools | 3,658 (`dev`), 3,650 (each lens) | An agent could not start another agent, watch or stop a background command, edit a notebook or look something up on the web (the cloud workflow already refuses the web) |
| Both lists together | 7,338 (`dev`), 7,330 (each lens) | The two rows above |
| A closed list instead (`tools: Bash, Read`, and `Edit, Write` for `dev`) | The same 7,338 and 7,330. With the three made-up servers it saves 1,950 more than the two lists | Everything above, and every MCP tool: the optional Dart and Flutter server of the `flutter` profile, and any server a project relies on. `Glob` and `Grep` were not offered in this run; where a runner does offer them, a closed list without them removes them |
| Turn off the git instructions | 710 | The setting is for the whole session, the main agent included, and takes the branch and status snapshot and the attribution reminder away |

Closing tools does save: it is not one of those cases where nothing is measured. None of these rows was tried on a build, so what could stop working is read from the agent files and the stack profiles, not observed. Antigravity names its tools differently, and whether the adapter would carry a list over was not checked.

The instructions of the agent and the project files are not candidates here: they are what the agent works from, and shortening them could change what it finds.

## What is worth changing

- **Worth trying, in its own issue:** the two disallow lists. About 7,300 tokens at the start of each agent, 44 % of `dev` and 53 % to 56 % of a lens, and MCP servers keep working. Those savings come from the controlled run, and the cloud workflow already refuses some of those tools, so what a build saves there is not known. Before adopting it: a cloud build and the lens evaluation, to see that no build or finding is lost.
- **Not worth it:** a closed list, which gains nothing over the two lists unless a machine has MCP servers, and there it gains by taking them away.
- **Not worth it for now:** the git switch, which is small and reaches the main agent.

## Not tried

The parts and the savings in the cloud; a build or a review with any list applied; Antigravity; the main agent; how the context grows during a run; a second cloud build; a project with a large rules file or with memory.

# The tool lists of the agents (tried and applied 2026-12-01)

Issue #239, after "The starting context of each agent": the six agents now disallow the tools that none of them uses. **All the tools of the list were left in and applied**, none had to be taken out: `Skill`, `Agent`, `ListAgents`, `ReportFindings`, `NotebookEdit`, `SendMessage`, `Monitor`, `TaskStop`, `WebSearch`, `WebFetch`, `PushNotification`, `RemoteTrigger`, `DesignSync`, `CronCreate`, `CronDelete`, `CronList`, `EnterWorktree` and `ExitWorktree`. The lenses keep disallowing `Write` and `Edit`; `dev` keeps both.

## What an agent starts with in the cloud

Two builds in the sandbox on the same day, of two issues with the same text (a very small change in a Flutter app): one with the plugin of `dev` and one with the same plugin plus the lists. Claude Code 2.1.333 on a GitHub-hosted runner, from two throwaway branches that differ only in the plugin commit, with a step that printed only the input figures of the first message of each agent. Both ended `built` with all six agents launched.

| Agent | `dev` | `qa-spec` | `qa-security` | `qa-code` | `qa-interface` | `qa-bugs` |
|---|---|---|---|---|---|---|
| Without the lists | 19,561 | 16,416 | 15,737 | 16,083 | 15,841 | 16,559 |
| With the lists | 11,610 | 8,343 | 7,654 | 7,993 | 7,712 | 8,451 |
| Saved | 7,951 | 8,073 | 8,083 | 8,090 | 8,129 | 8,108 |

Each agent starts with 41 % (`dev`) to 51 % less. The saving is larger than the 7,300 of the controlled run; why was not looked into. The main agent is not changed by the lists: 51,808 and 52,427.

## What is offered

A local run of `dev` and `qa-code` with an invented MCP server: neither was offered a tool of its list, and both were offered the tool of the server. `dev` was offered `Bash`, `Edit`, `Read`, `ToolSearch` and `Write`; `qa-code`, `Bash`, `Read` and `ToolSearch`. `Glob` and `Grep` were not offered in that run.

The render for Antigravity finishes and gives each agent the same tools as before (checked by the tests, not by a real build).

## The lens evaluation

Every case, once, with each lens running without the tools its agent disallows (`docs/lens-evaluation.md`).

| Lens | Defects found | Good variants flagged |
|---|---|---|
| `spec` | 4/4 | 0/4 |
| `security` | 3/3 | 0/3 |
| `code` | 1/1 | 0/1 |
| `interface` | 3/3 | 0/3 |
| `bugs` | 4/4 | 1/4 |

- **The flagged good variant is not counted as a loss.** The case of the sensitive action without an audit row was run again with the list the lens had before, and its good variant was flagged too. The lens points at another function of the fixture, in both variants, that records a change even when no row was changed.
- **The times of this pass say nothing.** Several shell commands of the `spec` lens waited about two minutes for an approval that nobody gave and were refused: the permission settings of the machine that ran it.

## What an agent loses

An agent is no longer offered a skill installed in the project or on the machine. The extra skills of a role still reach the agents as paths that they read. An agent also cannot start another agent, watch or stop a background command, edit a notebook or search the web.

## Not tried

A build with an MCP server connected, an extra skill of a role or a stack other than `flutter`; more than one build of each kind or more than one pass of the evaluation; a real build on Antigravity; the lenses as real subagents in the evaluation, where each one is the main session of its own call.
