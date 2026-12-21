# Stacks and platforms

English · [Español](stacks.es.md)

Relevo builds more than one kind of project. What changes from one to another (the commands that check the code, the typical bugs, the tools) lives in a **stack profile**, not in the agents. This page explains how to declare your platforms, what a profile holds and how to add your own rules.

## Declare the platforms

Each platform has a name, a stack, the folder where it lives and, for stacks that have them, targets. `relevo.yml` holds them:

```yaml
platforms:
  app:
    stack: flutter
    path: .
    targets: [android, ios, web]
```

- A repository with one platform uses `path: .`. A monorepo has one entry per platform, each with its folder.
- The older line `platform: flutter-android` still works and means one Flutter platform with the Android target. Do not set both.
- With several platforms, each issue says which one it is for with a line `Platform: web` (the name is a key of `platforms`). With one platform the line is optional. An issue without it, or with a name that does not exist, goes back to the spec writer. A feature that needs two platforms is two issues, the front depending on the back with `Depends-on:`.
- `/relevo:init` asks for all of this and writes it.

## What a stack profile holds

A profile is the file `stacks/<stack>.md` of the plugin. Its header is read by scripts and its text is read by the agents.

- The commands that verify the code: `analyze`, `test` and `format`.
- The generated files that are left out of the diff QA reviews.
- The tools the stack needs, and the tool each target needs (for Flutter: `adb` for Android, `xcrun` for iOS, which runs only on macOS, and nothing for the web). The review of an iOS target runs in a booted iOS Simulator with `xcrun simctl`, observe-only; a SwiftUI stack defined in `.relevo/stacks/swiftui.md` gets the same review.
- The paths that exist once its dependencies are installed (`installed`): Vue lists `node_modules`, Laravel `vendor` and Flutter `.dart_tool/package_config.json`, and Supabase lists none. The build job checks them before the agent starts and stops, without spending a model turn, when one is missing (see [Installing the dependencies](#installing-the-dependencies-before-the-agent)). A profile of your repository adds paths and never removes one.
- The skills it requires and the extra skills for each role.
- A text with the hygiene the developer follows and what QA looks for in the diff.

Relevo ships the `flutter`, `vue`, `laravel`, `supabase`, `nhost`, `node` and `astro` profiles. `/relevo:go` resolves the profile of your platform and hands it to the developer and QA agents.

The header can also say which kind of interface the stack builds with `interface: web`, `interface: mobile` or `interface: none`. Without the key the stack has none, and no interface rule is given to its agents. Flutter is `mobile` (and gets the rules for `web` too when a platform lists the `web` target), Vue and Laravel are `web`, Supabase is `none`. A stack you write yourself under `.relevo/stacks/<stack>.md` declares its own with the same key. The rules and how an agent receives them are under `knowledge/interface/`; a project adds its own rules in `.relevo/interface.json`, which can add rules and examples and never remove or lower one of the plugin (`/relevo:doctor` validates it and reports an attempt).

## The profiles Relevo ships

| Stack | `analyze` | `test` | `format` | Target |
|---|---|---|---|---|
| `flutter` | `flutter analyze --no-pub` | `flutter test --reporter=compact --no-pub` | `dart format` | `android`, `ios`, `web` |
| `vue` | `vue-tsc --build` then `eslint . --cache` | `vitest run` | `prettier --write src/` | `web` |
| `laravel` | `vendor/bin/pint --test` | `php artisan test` | `vendor/bin/pint` | none |
| `supabase` | `supabase db lint` | `supabase test db` | `npx prettier --write supabase/` | none |
| `nhost` | `npm run --silent analyze` | `npm run --silent test` | none | none |
| `node` | none | `npm test` | none | none |
| `astro` | `astro check` | `npm run build` | none | `web` |

- The `node` profile is for scripts tested with `node --test`: it has no `analyze`, and a project that lints adds one in its own `.relevo/stacks/node.md`. The `astro` profile is minimal on purpose: the two commands, `interface: web` and a short Verification section, with no hygiene notes for the developer or the auditor yet; its commands run from the folder of the platform and only where that folder exists.
- The commands QA runs never rewrite your code. This matters for Vue: the `lint` script that `npm create vue` generates uses `--fix`, so the profile calls the tools directly (through `npx --no-install`, with the versions your project pins) and does not use `npm run lint`.
- The `flutter` profile follows the official Flutter documentation (architecture, data and backend, testing, performance, and the Dart MCP server), as read on 2026-10-22. The developer avoids, and QA looks for in the diff, the common layout errors, costly work in `build()`, long lists without a builder, `Opacity` and clipping in animations, heavy parsing on the UI isolate and `dart:html` (it prevents the Wasm build). With the Dart MCP server the agents use only the tools that write nothing (`analyze_files`, `lsp`, `read_package_uris`, `run_tests` when enabled). The profile does not impose an architecture: the agents follow the one your rules declare, and only with none declared does new code use the layers of Flutter's architecture guide. QA reports an architecture finding only against a rule you wrote down. If your project requires Command and Result objects, a state-management package or a layout of folders, write it in your rules (`qa.rules_from`).
- The `supabase` profile implements Database-as-Code for monorepo projects (e.g. `app` in Flutter and `backend` in Supabase):
  - All tests execute hermetically against local Docker containers (`supabase test db` using pgTAP); Relevo agents never connect to remote cloud instances.
  - The profile assigns the official `supabase/agent-skills` (`supabase` and `supabase-postgres-best-practices`) to `dev`, `qa`, and `issue`.
  - The developer maintains test data in `supabase/seed.sql` idempotently (`INSERT ... ON CONFLICT DO NOTHING`).
  - Deployments to the cloud after PR merge are managed via `.github/workflows/deploy-supabase.yml` (automatic push to Staging on `dev` and gated release to Production on `main`).

- Each profile was run on a project created for it (`npm create vue@latest` with TypeScript, Vitest, ESLint and Prettier; `composer create-project laravel/laravel`). The Vue `analyze` fails on a type error, a `v-for` without `:key`, an unused variable, an explicit `any` and a single-word component name, and does not fail on `v-html`, a listener that is never removed or props copied out of reactivity. The Laravel `analyze` and `test` fail on a style problem and on a failing test, and do not fail on a mass-assignment hole, an N+1 query or a missing authorisation. The text of each profile tells QA which of those to look for by reading.
- A project that uses `pnpm` or `yarn`, `oxlint`, or PHPStan replaces the command in `relevo.yml`, for example `checks: { analyze: "vendor/bin/pint --test && vendor/bin/phpstan analyse" }`.
- Only `supabase` requires skills. The `flutter` profile gives two recommended skills to `dev` and `qa`, and `laravel` and `vue` use skills only when they are installed (see below). To give the developer or QA a skill of your own (a Laravel best-practices skill, say), list it in `.relevo/stacks/<stack>.md` under `skills`.
- A profile can have a section `Questions for the issue writer`. `/relevo:issue` asks those the idea leaves open (for a backend: who is authorised and what an error looks like; in every profile: how many items or rows a list, table or collection will hold and whether that number grows); the developer and QA never receive it.
- The `laravel` profile tells the developer to paginate a collection that a caller reads and that can grow, and QA looks in the diff for an endpoint that returns every row of a table or relation with no limit or page. A collection that the issue declares small and fixed is not reported. Its questions for the issue writer include how many rows the collection can hold and whether that number grows; the answer becomes a `Constraints` line that binds the developer and QA.
- The `supabase` profile tells the developer to read related rows in one query (an embedded relation, a view or a function) and not to call the client inside a loop, and to give a query on a table that can grow a limit or a range. QA looks for both in the diff. Its questions for the issue writer ask how many rows each table will hold after a year.

### Using the `flutter` profile with the official skills

The Flutter team publishes skills and a Dart MCP server for coding agents ([Get started with AI](https://docs.flutter.dev/ai/get-started), read on 2026-10-28). The profile gives two of those skills to `dev` and `qa`, `flutter-add-widget-test` and `dart-add-unit-test`, because they cover how to write the tests of a feature, which the text of the profile does not. They are recommended and never required: the profile works without them, `/relevo:doctor` reports a missing one as a note, and `/relevo:init` offers the install as an optional command that you confirm.

| Tool | How to install | Where it lands |
|---|---|---|
| Claude Code, and the cloud runner | `npx skills add flutter/agent-plugins --skill flutter-add-widget-test --skill dart-add-unit-test --agent claude-code --copy --yes`, run from the folder of the platform (`cd app && ...` for `path: app`) | `.claude/skills/` and `skills-lock.json` in that folder, the root for `path: .`: commit both. |
| Antigravity CLI | The same command with `--agent universal` | `.agents/skills/` and `skills-lock.json` in that folder: commit both. The Dart MCP server needs an entry in `.agents/mcp_config.json`: `{ "mcpServers": { "dart": { "command": "dart", "args": ["mcp-server"] } } }`. |
| Antigravity IDE | Settings, Customizations, Build with Google Plugins, Download next to "Dart and Flutter" | Inside the IDE. `/relevo:doctor` cannot see it, so it never says that these skills are missing there. |

- **The cloud runner.** It reads only what is committed to the base branch. Commit the skills folder and `skills-lock.json`. A plugin installed on a machine does not reach the runner, and `/relevo:doctor` does not count it as the skills being installed.
- **What `dev` and `qa` receive.** The skills of the set that are committed: Relevo gives each agent the path of their `SKILL.md`, looking in `.claude/skills/` and `.agents/skills/`, in the folder of the platform first and then at the root, so skills installed for Antigravity count too. A skill of the set that is not committed is left out of the run, and `/relevo:doctor` reports one note with its command. A cloud run with these skills was not tried yet.
- **Switch one off.** List it under `skills.disable` in `.relevo/stacks/flutter.md`, for example `skills: { disable: [flutter-add-widget-test] }`. Only a skill of the plugin's lists can be switched off, never one under `requires_skills`.
- **They are protected.** An unattended run cannot change the skill folders or `skills-lock.json`, inside the folder of each platform as at the root.
- **More skills.** `flutter/agent-plugins` holds 25 (the Dart ones too). Install another with the same command and list it under `skills` in `.relevo/stacks/flutter.md` (see [Extra skills per role](#extra-skills-per-role)); each one you list is read at every run, and `/relevo:doctor` warns when a role passes 20 KB.
- **The plugin, for working on your machine.** `claude plugin marketplace add flutter/agent-plugins`, then `claude plugin install dart-flutter@dart-flutter`, installs all of them and the Dart MCP server in your Claude Code. It is an optional extra that stays on your machine, and Relevo does not count it.
- **Rules.** A plugin does not load rules by itself. If you want the official ones, copy them from the `rules` folder of `flutter/agent-plugins` into the rules file of your project (`qa.rules_from`); `/relevo:init` lists this as a step for you and never writes your rules file.

### Using the `laravel` profile with Laravel Boost

Laravel publishes its guidance for coding agents through [Laravel Boost](https://laravel.com/framework/docs/boost) (read on 2026-10-29), a development dependency that installs skills for the packages your project uses. The profile uses two of them, `laravel-best-practices` and `testing-best-practices`, only when they are installed and committed; when they are not, nothing is reported. Boost is recommended and never required: `/relevo:doctor` reports a note when it is missing, and `/relevo:init` offers the install as optional commands that you confirm one by one.

- **Install.** From the folder of the platform: `composer require laravel/boost --dev`, then `php artisan boost:install --skills --no-interaction`. `--skills` installs the skills and leaves the guidelines (`CLAUDE.md`) and the MCP server alone, and `--no-interaction` installs for the agents it finds on your machine without asking. Boost chooses the skills from `composer.json`: a fresh Laravel 13 project got `laravel-best-practices`, `testing-best-practices`, `tailwindcss-development`, `infer-conventions` and `deploying-to-cloud`.
- **Commit what it wrote.** `.claude/skills/`, `boost.json`, `composer.json` and `composer.lock`. Boost may also write the folders of the other agents it finds (`.agents/`, `.kiro/`), which you commit only if you use them. The Laravel documentation says the generated files can be kept out of git; for the skills that would hide them from the cloud runner, which reads only what is committed, and `/relevo:doctor` warns when a skill folder is ignored by git.
- **Other skills.** The skills for Livewire, Inertia, Flux, Tailwind or Pest apply only when you use the package and cost up to 10 KB each, so the profile does not list them. List the ones you want under `skills` in `.relevo/stacks/laravel.md` (see [Extra skills per role](#extra-skills-per-role)).
- **Switch one off.** `skills: { disable: [testing-best-practices] }` in `.relevo/stacks/laravel.md`.

### Using the `vue` profile with community skills

Vue publishes no skills for coding agents. The closest set is [vuejs-ai/skills](https://github.com/vuejs-ai/skills), a community project (MIT) that calls itself an early experiment whose skills "may be incomplete due to hallucinations". It is not official. `/relevo:init` offers two of its skills, `vue-best-practices` and `vue-testing-best-practices`, as an optional install, and the profile gives them to `dev` and `qa` only when they are installed. `/relevo:doctor` says nothing when they are absent.

- **Install.** `cd <folder of the platform> && npx skills add vuejs-ai/skills --skill vue-best-practices --skill vue-testing-best-practices --agent claude-code --copy --yes`. It writes `.claude/skills/` and `skills-lock.json` in that folder: commit both. The files are plain Markdown with no script (checked on 2026-10-29).
- **What they cost.** `vue-testing-best-practices` is an index of 2 KB whose references are read by symptom. `vue-best-practices` is 10 KB and tells the agent to read four reference files (34 KB) in every Vue task, so it adds about 44 KB of reading to each run of `dev` and of `qa`. Switch it off if that is too much.
- **Switch one off.** `skills: { disable: [vue-best-practices] }` in `.relevo/stacks/vue.md`.
- **The checklist is in the profile, not in a skill.** The text of the profile has the security, performance and testing points of the Vue documentation that can be read in a diff: a template built from user text, `innerHTML`, a shared prop that changes for every item of a list, a snapshot as the only assertion, and others.

### Using the `supabase` profile in a repository

- **Layout.** The commands of the profile run from the folder of the platform, and the Supabase CLI looks for `supabase/config.toml` inside it. A platform `backend` with `path: backend` therefore holds `backend/supabase/` (`config.toml`, `migrations/`, `tests/`, `seed.sql`, and `functions/` if you use edge functions). Keep the app in its own folder (for example `app/`, a Flutter platform with `path: app`): a platform whose folder is `.` is not restricted, so an issue for it could change the database folder, while two folders make Relevo refuse a change outside the platform of the issue.
- **One timeline of migrations.** The CLI applies `supabase/migrations/` in a single order. Group by module with the file name (`<timestamp>_<module>_<change>.sql`) and by folder in `tests/` and in the seed files (`[db.seed] sql_paths` in `config.toml`), not with a set of migrations per module.
- **From an existing remote project.** Run `supabase init` at the root of the platform, `supabase login`, `supabase link --project-ref <id>` and `supabase db pull`. The pull writes `supabase/migrations/<timestamp>_remote_schema.sql` as the baseline and records it as applied in the linked project. Read that file before you commit it: it can contain statements you did not expect, such as dropping an extension that the local stack enables by default. Write `supabase/seed.sql` by hand instead of dumping production data.
- **A second project (staging and production).** The pull marks the baseline as applied only in the project you linked. Before `supabase db push` runs against the other project, apply the baseline there or mark it as applied, or the push will try to create what already exists. `templates/deploy-supabase.yml` pushes to staging from the base branch and to production from the release branch, and does nothing until `supabase/migrations/` changes.
- **The cloud build.** The template of `relevo-go.yml` installs the Supabase CLI for a Supabase platform, and the hosted runner already has Docker. `/relevo:doctor` fails when the workflow has no active Supabase step. Copy `relevo-go.yml` again if your workflow predates it.

This section follows the Supabase documentation (local development workflow and CLI guides) as read on 2026-10-27. It describes the Supabase CLI, not behaviour of Relevo; check the guides if a command differs in your version.

## Adding your own rules

| Layer | Where | What it is for |
|---|---|---|
| 1 | `CLAUDE.md`, or several files in `qa.rules_from` | The conventions of your project. This is the most common one. |
| 2 | `platforms.<name>.checks` in `relevo.yml` | Another command for a check, for example `fvm flutter test`. |
| 3 | `.relevo/stacks/<stack>.md` | More hygiene, tools or skills for a stack. It adds to the plugin's profile and never replaces it. A stack the plugin does not ship is defined only by this file ([how](#your-own-stack)). |

**A profile cannot replace a command.** If `.relevo/stacks/<stack>.md` sets `commands.test` (or `analyze`, or `format`) on a stack the plugin ships, the plugin's command stays, so a repository cannot weaken the gate. You are told without running `/relevo:doctor`: `stack-profile.mjs` lists the ignored key under `warnings`, and a red gate prints, below the command that failed, what the profile asked for and what the plugin kept. To use your own command, set it in `relevo.yml`, for example `platforms.api.checks.test: npm run --silent test:core`; `checks` replaces the plugin's command and then nothing is ignored. (The `test` of the `review` block in the profile is another key, the command the review runs, and it can be replaced there.)

`/relevo:init` can create a commented file for the third layer and leaves it for you to commit. Commit it: the cloud run and your teammates read it from git, so a file that stays only on your machine applies only there. `/relevo:doctor` shows which layers each platform uses, and warns while that file is not tracked by git.

## Tuning how a stack is reviewed

The header of `.relevo/stacks/<stack>.md` can carry a `review` block, and its body a section `## Review`. The plugin's `laravel`, `supabase` and `nhost` profiles set the defaults, so a Laravel or Supabase repository needs neither.

```yaml
review:
  log: storage/logs/*.log        # the files the audit reads (a path or a glob); the default of laravel
  test: php artisan test         # the base command; the agent adds --filter to prove one line
  serve:                         # optional; without it the agent starts no server
    command: php artisan serve --port={port}
    url: http://localhost:{port}
    env:
      APP_ENV: testing
```

- `log` is a path or a glob of files, or `docker:<container>` for the log of a container; in a `docker:` name `{project_id}` stands for the `project_id` of `supabase/config.toml`. The default of `supabase` is `docker:supabase_db_{project_id}` with `test: supabase test db`.
- A key you write replaces the plugin's default for that key (`/relevo:doctor` lists the ones you replaced). It is the one place a repository may replace a value of a profile, because the block says how the review is driven and is not a check of the code: `analyze`, `test` and `format` are still replaced only through `checks`.
- `serve` is started only with `review.autopilot` `precheck` or `verify`, after you confirmed that the data is not production, on a free port of `localhost`, through the script that records and stops it. Its `url` must be on `localhost`, `127.0.0.1` or `[::1]`, and the command is read only from this file on the base branch, never from an issue or a comment.
- The section `## Review` is free text for the agent, read only in a review. It can add steps and ask for more evidence. It cannot change that you confirm every line, that the log is audited, that `decide` gates the pull request, that restricted files (the list in [Security](security.md)) are never read, that no waiver is suggested or that no code is patched in a review: `/relevo:doctor` warns about a line that asks for one of them, and the review ignores it.
- A Laravel review has no device and no browser. With `review.autopilot` `off` you run the project's tests and tell the review (`ran <exit code>`); with `precheck` or `verify` the agent runs the existing test of each line and never writes one. A test run that passes writes nothing to `storage/logs`, so the recorded run, and not the log, is what shows that the code was exercised.
- A Supabase review has no device and no browser either, and it only ever touches the local containers: `review.test` is refused when it names `--linked`, `--db-url`, `link`, `push` or `pull`, and the review never reads `.env` files or `supabase/.temp`, even when the folder is linked to a remote project. Each line is proved by the pgTAP file of its scenario in `supabase/tests/` (`supabase test db <file>`); the log is the database container's, read since the review started. A policy test provokes permission, row-level security and constraint errors on purpose, so the report lists those as expected denials, and a `FATAL`, a deadlock or any other `ERROR` is a finding.

### Preparing the local instance

A backend whose tests use a local instance can turn the gate red only because the instance lacks the migrations of the branch under review. `review.prepare` is the command of your project that brings it up to date:

```yaml
review:
  prepare: supabase db reset     # any stack; no stack of the plugin sets one
```

- `/relevo:review` and `/relevo:fix` show the whole command (`review` before the gate, `fix` before the developer agent), warn that it can change or delete local data, and run it only after you say yes and confirm that the data is not production. One yes covers the run: it runs again, without asking, before a later gate when the diff changed. A change of the command's text asks again.
- **It must be safe to run more than once.**
- It may delete local data, for example to rebuild a database that holds migrations of another branch. It runs from the folder of the platform.
- It is refused like `review.test` when it names a remote target (`--linked`, `--db-url`, `link`, `push`, `pull`; for a declared adapter also an address that is not local). This is a tripwire and does not see every remote target, which is why you are asked about the data.
- The agent still never starts or stops the instance and never reads `.env` files. `go` and `check` never run it.

### The `nhost` profile

A backend on Nhost (Postgres, Hasura, Auth and a functions service in the containers of one Docker Compose project) has its own review adapter, `api`, with no `review` block to write. Its defaults are `log: compose:` (the log of every service of the Compose project in the platform's folder, read since the review started), `test: npm run --silent test` and the tools `docker` and `npm`. It is the same adapter as a declared one: you confirm in writing that the data is not production before the agent runs anything, you start the instance yourself, and the review proves no line one by one because the suite has no filter and runs once.

Replace `log` and `test` in `.relevo/stacks/nhost.md` when your project differs, for example `log: compose:postgres,graphql,auth,functions` (a name the project does not have makes the log unreadable) and `test: npm run --silent test:integration`. `needs` and `adapter` stay the plugin's, and both keys must reach only `localhost`, `127.0.0.1` or `[::1]`. The commands of the gate (`analyze`, `test`) are replaced with `checks` in `relevo.yml`, not in the profile: if you have a full own `nhost` profile from before, `/relevo:doctor` warns about each command it ignores.

Errors that your own rules raise on purpose (a trigger or function with `RAISE EXCEPTION 'code: text'`, provoked by a test tied to a scenario) would each be a `database-error` finding. List the codes in `.relevo/stacks/nhost.md` and the audit reports them as expected instead:

```yaml
review:
  expected_errors: [permiso_denegado, bitacora_inmutable]
```

Each entry is a plain text (3 to 100 characters of letters, digits, space and `_ . : , ' / -`) that the message after `ERROR:` contains, for example `bitacora_inmutable` in `ERROR:  bitacora_inmutable: no se puede modificar`. A matching line is listed in `evidence/review-report.md` with the pattern, its count and a few log lines, while a test run is recorded; it is not a finding. A `FATAL`, a deadlock, an out-of-memory message and an HTTP status of 500 or above stay findings whatever you list, an entry that names one of them (or `ERROR` itself) is invalid, and an `ERROR` that matches no entry is still a finding. The key is read only for a declared adapter (`nhost` or a stack with `adapter: api`); on `supabase` and `laravel` it is ignored and `/relevo:doctor` warns. The plugin's `nhost` profile has no default list, because the codes belong to your project. The list is your declaration, reviewed in the pull request that changes it; the agent never adds a code and never waives a finding, which stays the person's decision.

A `FATAL` your test harness provokes on purpose cannot go in that list. The usual case is a harness that drops its temporary databases with `DROP DATABASE ... WITH (FORCE)`: Postgres ends the autovacuum worker of that database and writes `FATAL:  terminating autovacuum process due to administrator command` (the `LOG:  checkpoint starting: immediate force wait` after it is not a finding). Declare it with its own key:

```yaml
review:
  expected_fatals: [terminating autovacuum process due to administrator command]
```

An entry is the **whole message** after `FATAL:`, compared for equality with the spaces collapsed: `terminating connection due to administrator command`, or the same text with more after it, is still a finding. It has the same alphabet and length as an expected error, it cannot name `PANIC`, a deadlock, out of memory or an HTTP status of 500 or above, and it does not start with `FATAL` (the level is not part of the message). A matching line is listed in `evidence/review-report.md` with the message and its count, while a test run is recorded; with no run recorded it is a finding. The key is read only for a declared adapter, ignored with a warning from `/relevo:doctor` elsewhere, and has no default in the plugin. It is your declaration, reviewed in the pull request that changes it; the agent never adds a message and never waives a finding.

### Declaring a review adapter for your own stack

The plugin has a review adapter for `flutter`, `vue`, `laravel` and `supabase`. A stack you write yourself (see [Your own stack](#your-own-stack)) has none, and `/relevo:review` stops for it with the issue left `built`. A backend with no screen can declare an `api` adapter in the `review` block of its own `.relevo/stacks/<stack>.md`, with no release of the plugin:

```markdown
---
stack: backend-api
commands:
  analyze: npm run --silent analyze
  test: npm run --silent test:integration
tools: [node]
review:
  adapter: api
  log: compose:postgres,api,auth
  test: npm run --silent test:integration
  needs: [node, docker]
---

# Backend API
```

- **What can be declared.** Only `adapter: api`, with a `log` and a `test` (both required) and a `needs` list. A device or a browser needs `adb`, a simulator or Playwright, which stay in the plugin, so `adapter: browser` or `adapter: device` is invalid. A stack that defines `targets` cannot declare one. A profile of a shipped stack cannot change its adapter: `adapter` and `needs` are ignored there, and `/relevo:doctor` warns.
- **`needs`.** Tool names, never paths. The review looks for each one on the `PATH` without running it, and for `docker` it also asks that the daemon answers (`node scripts/api-preflight.mjs --needs node,docker`). A missing tool stops the review before it changes anything, and `/relevo:doctor` warns about it. The preflight also looks at the checkout, by the existence of paths and never by reading a file: with `npm` in `needs` and a `package.json`, it wants `node_modules`; with a `.env.example` or `.env.sample`, it wants a `.env`. A missing one does not stop the review (exit 5): it is named, and the review asks you before it runs any test. With `--compose` it also says where the running Compose project was started from and warns when that is not this checkout, because the tests then exercise the code of that instance, which can be another branch.
- **`log: compose:<services>`.** The log of services of a Docker Compose project, as a comma-separated list of names (every service when none is named). It is read with `docker compose logs --since <start> <service>` from the folder of the platform, one service at a time (the services are listed with `docker compose config --services` when you name none), only what the services wrote since the review started. When one service's log is larger than a read allows (256 MiB), the report names that service and says that `reset-log` starts the window from now at the cost of the runs recorded so far; the verdict is `REVIEW INCONCLUSIVE`. When it cannot be read (no Compose file, Docker stopped, an unknown service) the verdict is `REVIEW INCONCLUSIVE` and cannot be waived. Compose may read a `.env` of that folder by itself, which Relevo never does: when it cannot start without it, the log is unreadable and the review inconclusive, never a false pass. A path, a glob or `docker:<container>` also work.
- **Only what is local.** `review.test` and `review.log` are refused when they name `--linked`, `--db-url`, `link`, `push` or `pull`, or an address `scheme://host` whose host is not `localhost`, `127.0.0.1` or `[::1]` or is a variable. This is a tripwire: it does not see a bare host (`psql -h db.example.com`) or an address that an environment file defines. The guard that matters is the next one.
- **The confirmation.** Before the agent runs anything, the review asks in one message for your written word that the data the tests touch is not production and that the local instance is up. The agent never starts or stops that instance, never writes a test and never reads `.env` files. With `review.autopilot` `off` the agent runs nothing: you run `review.test` in your terminal and tell the review (`ran <exit code>`), and nothing is asked.
- **`{filter}`.** `review.test` may hold the placeholder `{filter}`, such as `npm run test:integration -- {filter}`. With `precheck` or `verify` the agent replaces it with one test name made of letters, digits and `_ . / : # @ -` and proves the line with that test; a line with no such name stays for you. Without the placeholder the agent proves no line: it runs the whole suite once at the end and you confirm every line. That is the right choice for a suite that cannot be filtered or that has a rate limit. `/relevo:doctor` notes it when `review.autopilot` is not `off`.
- **What the audit flags.** The log slice since the review started: `FATAL`, `PANIC`, a deadlock, out of memory, a database `ERROR` that is not a denial and an HTTP status of 500 or more are findings. Permission and constraint errors are listed as expected while a run is recorded. An error without those signals, such as a rejected request that a service logs as `"level":"error"`, is not detected, and the report says so: the recorded run is the proof. An empty slice with no recorded run is `REVIEW INCONCLUSIVE`. So is any slice after `reset-log` until a run is recorded after the reset: a run from before does not prove the new window, though a run that failed still counts until a later run replaces it.

## What each QA reviewer reads of a profile

QA is made of five reviewers (lenses), and each reads only the part of the profile it needs, so none carries the others' context:

| Reviewer | Reads of the profile |
|---|---|
| `spec` | nothing: it compares the code with the specification |
| `security` | the section `## Security review` |
| `code` | `## Architecture` and `## What the auditor looks for in the diff` |
| `interface` | nothing from the profile: its rules come from the interface knowledge |
| `bugs` | nothing: it reads the code and the callers of what changed |

The developer agent keeps receiving the whole body, now including the section `## Security for the developer`, and never the `## Security review`. To see what one reviewer receives: `node scripts/stack-profile.mjs --platform <name> --lens security`.

The two security sections are optional. A stack without them works from the first day: the security reviewer then uses the generic categories of its agent (injection, authentication and authorization, secrets in code, unsafe deserialization, trust of client input, open redirects, new dependencies). Each item of a `## Security review` that Relevo ships names its source and the date it was read (`Source: <address>. Read: <date>.`). Your own profile in `.relevo/stacks/<stack>.md` can have the same sections: its text is added to the plugin's and removes nothing from it.

### What the shipped security sections cover

The four shipped stacks have both sections, and every item names the official page it comes from and the date it was read (2 November 2026): Supabase (row level security, the secret key, views, functions, storage policies), Laravel (mass assignment, policies, raw queries, unescaped output, uploads, CSRF), Vue (untrusted templates, `v-html`, URLs, styles, CSRF) and Flutter (SDK and dependencies, logging, cleartext traffic, deep links, the platform keystore). Where the official documentation of a stack says nothing about a topic, there is no item for it rather than one without a source: for Vue that means where tokens are stored, messages between windows and third-party scripts, and for Flutter the platform channels. The security reviewer still looks at those through its generic categories. Read the pages again before relying on an item: documentation changes.

## Reading the design tokens

For a stack with an interface, `node scripts/design-tokens.mjs` reads the colours, text styles, spacing and radii of your design system from its code and prints each with the file and line it came from. The interface step of `think` shows you that table before it draws anything.

- **It reads only the paths you declared** under `design.system.tokens` in `relevo.yml`, or the ones you confirmed when it listed what it found by convention (a styling tool configuration, a stylesheet with custom properties on the root, a Dart file named after a theme). It never reads the rest of the repository, never opens a restricted file (it says which it skipped), runs none of your code and uses no network.
- **Dart:** colour literals, constants followed to their definition, a colour scheme written with explicit colours, the shades of the standard palette from a fixed table, an opacity on a known colour (marked as derived), classes that extend the theme, text styles, spacing and radius constants, and a dark theme as a second set.
- **Web:** custom properties on the root and in a dark-mode block (a property that refers to another is resolved), and the literal colour, spacing and radius scales of the styling tool configuration.
- **Never guessed:** a colour scheme derived from a seed, a colour that comes from the device or a server, a swatch that is not in the fixed table, and a reference it cannot follow are listed as unresolved with their file and line. `think` asks you for those colours instead of inventing them.
- **Several brands or flavours** are listed as separate sets and never merged: you choose one.

## Design skills that were evaluated

Relevo does not install a design skill and recommends none by default. Four public ones were read on 2 November 2026 to see what each would add; each can be added to a role with the mechanism of [Extra skills per role](#extra-skills-per-role), and `/relevo:init` installs none of them. "Cost" is the size of the file the agent loads when the skill is active, at about four characters per token.

| Skill | Licence it states | What it is for | Fit for a role | Cost when loaded |
|---|---|---|---|---|
| `frontend-design` (the `anthropics/skills` collection) | Apache-2.0 | Art direction for a distinctive web interface | `dev`, for a new page where a look is wanted; it pushes for a strong visual identity, so it can conflict with an existing design system | about 9 KB (2,300 tokens) |
| Taste (`Leonxlnx/taste-skill`) | MIT | Art direction for websites distilled from a study of gallery sites | `dev` for a landing page or marketing site; not for an application with its own system | about 40 KB (10,000 tokens) |
| Hallmark (`Nutlope/hallmark`) | MIT | A design skill for new websites and pages, with redesign and audit modes | `dev` for a new site; it says to avoid an existing design unless named | about 18 KB (4,500 tokens) |
| UI UX Pro Max (`nextlevelbuilder/ui-ux-pro-max-skill`) | MIT | A searchable body of UI and UX guidelines, styles, palettes and stack notes | The source of Relevo's own [interface rules](../knowledge/interface/CURATION.md); the skill itself adds a large data set | a skill file of about 16 KB (4,000 tokens) plus data files of about 3 MB, searched by a script |

What follows from the reading: the three that give a look are for new sites, and a project with a design system wants the opposite (reuse its tokens and components), which is what the interface step does. Relevo's own rules come from the fourth and are loaded by role and budget, not whole. Read the current licence and the file you would add before you do; these are third-party works that change.

## Your own stack

Relevo ships profiles for `flutter`, `vue`, `laravel` and `supabase`. For any other stack (Go, Python, Rust...) you write the profile yourself, and the file is the whole profile:

1. Set `stack: go` (or the name you want) on the platform in `relevo.yml`. `/relevo:init` then proposes `.relevo/stacks/go.md` on its own, with the commands commented out; you can also create it by hand.
2. Write the commands QA runs, from the folder of the platform. `analyze` and `test` must not rewrite your code; only `format` may:

   ```markdown
   ---
   stack: go
   commands:
     analyze: go vet ./...
     test: go test ./...
     format: gofmt -w .
   generated: ['**/*.pb.go']
   tools: [go]
   ---

   # Go

   ## Hygiene for the developer

   - Return errors; do not discard them with `_`. Wrap them with `%w`.
   - Close what you open (`defer`), and pass a `context.Context` to what can block.

   ## What the auditor looks for in the diff

   - An ignored error, a goroutine with no way to stop, a shared map written without a lock.
   ```

   This is an example: adjust the commands to your project. A command is replaced later, without touching the file, with `platforms.<name>.checks` in `relevo.yml` (`analyze`, `test` and `format` are always accepted there).
3. Commit the file. The cloud run and your teammates read it from git; without it they have no profile for the stack.
4. If the cloud builds, add a step for the toolchain to the build job of `.github/workflows/relevo-go.yml`, guarded by the name of the stack, so an issue for another platform does not install it:

   ```yaml
   - if: needs.decide.outputs.stack == 'go'
     uses: actions/setup-go@v5
     with:
       go-version-file: ${{ needs.decide.outputs.path }}/go.mod
   ```

   Install the dependencies in the way your project prefers, from `needs.decide.outputs.path`. If your profile lists `installed:` (the paths that exist afterwards, relative to the folder of the platform), the build stops before the agent when one is missing, and `/relevo:doctor` warns when no step installs the dependencies.

`/relevo:doctor` warns when the profile of such a stack has no `analyze` or no `test`, and when the go workflow has no step guarded by the name of the stack (it does not warn for a stack whose tools are only `node` and `npm`, because the job already installs Node). It also warns while the file is not tracked by git.

## Installing the dependencies before the agent

The agent and QA run the commands of the profile, and they need the dependencies of the project to exist. The template does not install them, because the package manager and the lock file vary: add the step of your stack to the build job of `.github/workflows/relevo-go.yml`, guarded by the name of the stack and run from the folder of the platform. The template shows it, commented out, for each stack:

```yaml
- if: needs.decide.outputs.stack == 'vue'
  working-directory: ${{ needs.decide.outputs.path }}
  run: npm ci --ignore-scripts
```

- Install without the scripts of the packages where the tool allows it (`npm ci --ignore-scripts`, `composer install --no-scripts`). `flutter pub get` runs none.
- The step "Check the toolchain" looks, once the tools are there, for each path that the profile lists under `installed`. When one is missing the issue becomes `relevo:build-failed`, the comment names the path and says to enable the install step, and no model turn is spent.
- `/relevo:doctor` warns, for each platform whose profile lists `installed`, when the go workflow has no active step that installs its dependencies. A commented example, and an install into another folder (the steps that install OpenSpec and the Relevo scripts), do not count.

## Extra skills per role

- A profile can list skills for the roles `dev`, `qa`, `issue` and `review`. `fix` uses those of `dev` and `qa`.
- The agent reads the `SKILL.md` of each one and only the parts that apply. The rules of Relevo and of your project win over any skill.
- A skill is used only if it is on the base branch, if the person has not reserved it for themselves with `disable-model-invocation`, and if it has no scripts. A skill with scripts must be named one by one in `skills.allow_scripts`.
- `/relevo:doctor` lists the skills that were left out and why, and warns when the skills of a role are larger than 20 KB.
- A skill a profile lists under `requires_skills` is required: `/relevo:doctor` fails when it is not installed. A skill under `skills` is given to that role. A stack can use both for the same skill: `supabase` requires `supabase` and `supabase-postgres-best-practices` and gives them to `dev`, `qa` and `issue`. A recommended skill is one that the profile of the plugin gives to a role without requiring it (the two of `flutter`): when it is missing, `/relevo:doctor` reports a note and the run goes on without it.
- To switch a skill of the plugin off, name it under `skills.disable` in `.relevo/stacks/<stack>.md`; a required one cannot be.
- A profile can also list skills under `skills_when_installed`: they are given to the role when their folder is on the base branch, and nothing is reported when it is not. `laravel` and `vue` use it, because the skills they use depend on what the project installed.

## What an unattended run cannot change

- `relevo.yml`, everything under `.relevo/`, the folders of skills and `skills-lock.json` (inside the folder of each platform too), because they decide the checks the work is held to. A run that touches them ends in `build-failed`.
- The files you list in `qa.rules_from`.
- Files outside the folder of the platform of the issue (apart from the change's own specification, `GLOSSARY.md` and `docs/adr/`), unless the issue lists them in `Allow-paths:`.
- The command of a check, from a profile: only `relevo.yml` can replace one.
