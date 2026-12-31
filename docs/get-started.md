# Get started

English · [Español](get-started.es.md)

This page takes you from nothing to your first merged pull request, working alone on a repository. Expect about twenty minutes of your own time, plus the build, which takes a few minutes and varies. For a team, read the [Guide](guide.md) and [Configuration](configuration.md) afterwards.

## Before you start

- **Claude Code**, installed and signed in.
- **A GitHub repository** that you administer, with a project in Flutter, Vue, Laravel or Supabase.
- **The GitHub CLI** signed in (`gh auth status`), and `git`.
- **Node.js 20.19 or newer**, which the OpenSpec tool needs.
- **A model credential** for the cloud builds: an API key from the Anthropic Console, or a Claude subscription.
- **For a Flutter app on Android**, a phone or an emulator, to test on.

## 1. Install the plugin

Relevo is a Claude Code plugin. Open a terminal **in your project folder** and run:

```bash
claude plugin marketplace add elalfner/relevo --scope project --sparse .claude-plugin
claude plugin install relevo@relevo --scope project
```

`--scope project` installs it for this repository and records it in `.claude/settings.json`, so your team gets it too. To install it for every project of your machine instead, leave the two `--scope project` out. Only the plugin is installed (scripts, skills, agents, stack profiles and templates); the documentation is online.

- **You should see**: both commands finish without an error and `claude plugin list` shows `relevo@relevo`. After you restart Claude Code in your project, typing `/relevo:` lists the ten commands.
- **If not**: restart Claude Code in the project folder; if the plugin does not install, update Claude Code and try again. More in [Install](install.md).

## 2. Check your setup

In Claude Code, in your project:

```text
/relevo:doctor
```

- **You should see**: a short report. First what failed (`FAILURES`): each `[FAIL]` line is followed by `fix:` and the command that solves it. Then what is worth reading (`WARNINGS`, `[warn]`), which does not stop you, and any `NOTES` (`[note]`), which ask nothing of you. At the end it counts the checks that passed; run `/relevo:doctor --all` to list them too, each starting `[pass]`. A new repository has several failures, which is normal.
- **If not**: run the fix that each line gives and run `/relevo:doctor` again. Step 3 also offers to install what is missing.

## 3. Set the repository up

```text
/relevo:init
```

It detects the stack of the project and asks you to confirm it ("This project is Flutter, is that right?"). Everything else takes a default: nobody is listed, the review mode is `none`, the language is the one you write in, the agent is `claude`, and the limits follow your credential (100 turns and 5 USD with an API key, none with a subscription token). It shows one short summary of what it will do (the files, the installs with their commands, the commit and the push to the default branch, the branch rules) and you answer one yes. Then it prints one line per stage, commits and pushes the files it created, applies the branch rules, runs the doctor, fixes what it can, and ends with the values it assumed and what is left to you. You do not run it twice. To answer every question yourself (roles, review mode, language, limits, where `go` builds, runners, linked repositories, the agent), run `/relevo:init --full`.

- **You should see**: "Configuring your project, wait a moment" and one line per stage ("1/6 Detecting... done"), then a short list of what is left to you (always the model secret of step 4) and the block "Assumed values". With `--full` you also see the full plan, with one line per change: `[will do]` is something `init` does itself (it creates `relevo.yml`, the labels, the rulesets (rules that GitHub applies to a branch, for example that a pull request is required) and the workflows); `[by hand]` is something only you can do, such as creating the secret (a value that GitHub keeps hidden and hands to the workflows) of step 4. If the push to the default branch is refused (no permission or a protected branch), `init` tells you what to commit and push by hand and then applies the branch rules on the next run.
- **If not**: the table at the end covers the usual cases (no OpenSpec root, no repository found, branch protection refused). See [Configuration](configuration.md) and [Stacks and platforms](stacks.md).

## 4. Add the model credential

The cloud build needs a credential for the model. You create it yourself in the secrets of the repository: Relevo never reads it, and the value never goes in a file or in the conversation.

```bash
gh secret set ANTHROPIC_API_KEY
gh secret list
```

`gh` asks for the value without showing it. If you use a Claude subscription instead, run `claude setup-token`, copy the token, and store it with the name `CLAUDE_CODE_OAUTH_TOKEN`. The command prints the token over two lines, and a token stored incomplete fails with the same authentication error as a missing one, so remove all whitespace as you store it:

```bash
pbpaste | tr -d '[:space:]' | gh secret set CLAUDE_CODE_OAUTH_TOKEN
```

- **You should see**: `gh secret list` shows the name of the secret, never its value.
- **If not**: you need admin rights on the repository to create a secret; run the command inside the clone, or add `--repo owner/name`. The difference between the two credentials is in [Where `go` runs](execution.md).

## 5. Write your first issue

Choose something small that you can see on a screen. Tell `/relevo:issue` the idea; it asks only what is missing, checks the draft with the same rules the builder uses, shows it whole and creates it after you approve.

```text
/relevo:issue show the app version under the title on the home screen
```

Title: Show the app version on the home screen

```markdown
## Summary

Show the version of the app under the title of the home screen, so a tester knows which build they have.

## Scenarios

- **WHEN** the home screen is shown
- **THEN** the text "Version 1.2.0" appears under the title

## Edge cases

- the version cannot be read: the line is not shown and the screen still opens

## Out of scope

- Any other change to the home screen.
```

- **You should see**: the draft above, a question about the milestone (a GitHub group of issues; optional, but it tells you which batch or cut an issue belongs to) and the assignee (you), and, after you approve, the issue created in GitHub with its link. Then a separate question with three answers: apply nothing, `ready` (the approval, which starts nothing), or `ready` and `go` (the approval and the request to the cloud). See step 6.
- **If not**: if the check says scenarios or edge cases are missing, answer the questions it asks; do not edit around it. What an issue needs is in [Writing an issue Relevo can build](issue-format.md).

## 6. Let it build

`relevo:ready` approves the issue and starts nothing. To build it in the cloud, apply `relevo:go` too: answer "`ready` and `go`" to the question of step 5, or, from a terminal:

```bash
gh issue edit 1 --add-label relevo:ready
gh issue edit 1 --add-label relevo:go
```

To build it on your machine instead, run `/relevo:go 1` after `ready`: no `go` label is needed.

- **You should see**: within a minute the issue gets `relevo:building`. After a few minutes it has a comment that says the issue is built (in the `language` of your `relevo.yml`), with what happened, the branch, what to test and `Your next step: /relevo:review 1`, and the label is `relevo:built`.
- **If not**: if nothing starts, check that the workflows are on the default branch, that the secret exists and that the issue has an assignee. An issue with none is assigned to whoever applied `go`, and a comment asks for one when that is not possible. A comment saying the cloud is not configured means the secret is missing. If the build ends as `relevo:build-failed` (QA is the second agent, which tries to reject the work before you see it), look first at what the build installs: the toolchain of your stack (Flutter, Laravel; Vue needs only Node), but **not the dependencies of your project**. Flutter needs nothing more. For Vue, enable `npm ci --ignore-scripts` and for Laravel `composer install --no-scripts` in the build job of `relevo-go.yml` (the file has a commented example), or QA cannot run your tests. See [Where `go` runs](execution.md) and the [Guide](guide.md).

## 7. Review it

```text
/relevo:review 1
```

Connect the phone or start the emulator, and start the app (`flutter run`). The agent shows a short brief, the screenshots worth taking and a checklist with one line per scenario. You test the app and write `ok 1`, `fail 2 <what happened>`, `capture <name>` or `done`. When you are done it audits the log, and with your agreement it opens the pull request.

- **A Laravel backend has no device**: you run `php artisan test` yourself and write `ran <exit code>`, or set `review.autopilot` and the agent runs the test of each line; see [Reviewing a Laravel backend](commands.md#reviewing-a-laravel-backend).
- **A Supabase database has no device either**: you run `supabase test db` yourself and write `ran <exit code>`, or set `review.autopilot` and the agent runs the pgTAP file of each line; it only ever touches the local containers. See [Reviewing a Supabase database](commands.md#reviewing-a-supabase-database).
- **You should see**: the checklist; after `done`, a verdict `REVIEW PASSED`; then your question whether to open the pull request, and the issue ending as `relevo:pr-open`.
- **If not**: no device means it tells you what to connect. If a line fails, write `fail <number> <what happened>`, then run `/relevo:fix 1 <what happened>` and review again. An inconclusive verdict means the log had nothing of your app: start it again and repeat the steps. See [Commands](commands.md) and the [Guide](guide.md).

## 8. Ship it

```text
/relevo:ship 1
```

- **You should see**: a summary of the pull request and what will happen, then a question for a written yes. After your yes it archives the specification, merges the pull request into the integration branch, closes the issue and removes the labels.
- **If not**: if it says checks are running or failing, wait or fix them and run it again; if it says the issue is not ready, run the command it names. Promoting the integration branch to the release branch is a separate pull request. See the [Guide](guide.md).

## Without GitHub: a project of one person

For a prototype you do not need a repository on GitHub. With `tracker: files` and `git_provider: local` in `relevo.yml`, one person works on a local git repository with no remote:

- An issue is a file, `.relevo/issues/<n>.md`, with the same sections as any issue. It is committed once, when you approve it.
- Its state (`ready`, `building`, `built`), its comments and the hash of the approved text stay on this machine, inside the `.git` folder. They are never committed and a change of state creates no commit.
- Nobody else reviews it: there are no roles, assignees, milestones or queue, and an issue can depend only on another issue of the same project.

```
tracker: files
git_provider: local
depth: prototype
```

The state is not shared: another clone of the repository starts with none, and an issue returns to `ready` by approving it again. Everything else works as in the steps above.

## What next

- Work with other people: set `review.mode` to `peer` and list the team in [Configuration](configuration.md); the [Guide](guide.md) says who does what at each state.
- Add a second platform, or a Vue or Laravel one: [Stacks and platforms](stacks.md).
- Build on your own machine, or pause the cloud: [Where `go` runs](execution.md).
- Understand what is protected and what is not before using it on a public repository: [Security model](security.md).
- Every command with its arguments: [Commands](commands.md).

## If something goes wrong

| Symptom | Likely cause | What to do |
|---|---|---|
| `/relevo:` shows no commands | the plugin is not installed, or Claude Code was not restarted | repeat step 1 and restart Claude Code in the project |
| `/relevo:init` cannot find the repository | you are not in a clone with a GitHub remote, or `gh` is not signed in | run `gh auth login` and start Claude Code inside the clone |
| `/relevo:init` says there is no OpenSpec root | the project has no `openspec/` folder, where the specifications live | run `openspec init` in the project (on OpenSpec 2.x it also writes the `openspec-explore` skill into `~/.agents/skills`, for every project on your machine; `--scope project` keeps it in the repository) and run `/relevo:init` again (it never creates those files itself) |
| `/relevo:init` says GitHub refuses branch protection | a free private repository does not offer it | go on: the written confirmation of `ship` is your guard |
| Labelling `ready` starts nothing | that is expected: `ready` is the approval | apply `relevo:go` too, or run `/relevo:go <n>` |
| Applying `go` starts nothing | the workflows are not on the default branch, or `RELEVO_CLOUD_GO` is `off` (the label then waits for the cloud to resume) | merge the files of step 3 and check the repository variable |
| A comment says the cloud is not configured | there is no model secret | create it as in step 4 and apply `go` again |
| The issue went back to `relevo:needs-spec` | it is incomplete or has an open question | read the last comment and run `/relevo:issue 1` |
| The build ended as `relevo:build-failed` | QA still rejected it after the retry, the build job installed no toolchain (the comment says the SDK is not installed), or a Vue or Laravel project's dependencies were not installed | run `/relevo:doctor` and enable the toolchain step of `relevo-go.yml`, enable the install of your dependencies there, or run `/relevo:fix 1` and describe what QA found |
| The review says the verdict is inconclusive | the log had no line of your app | start the app again, repeat the steps and finish again |
| `ship` refuses | the checks are running or failing, or the review has not opened the pull request | wait for the checks, or run `/relevo:review 1` first |
