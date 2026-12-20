## 1. Trial in a web session (D27)

- [x] 1.1 In this web session, add `elalfner/relevo-sandbox`, make a worktree with `go-worktree.mjs create`, enter it, push a new branch, and run `go-plan.mjs --only <issue> --place local --apply --claim` against a sandbox issue to see that the claim works over REST; record what held. If an assumption is false, stop and report.

## 2. The mode of `go` in a web session

- [x] 2.1 `scripts/lib/go-where.mjs`: `whereGoRuns` takes `here` and `local` and adds `mode` (`build_here`, `offer`, `refuse_local`, `machine`), `note` and `message` (English and Spanish); keep `remote` and `cloud`
- [x] 2.2 `scripts/go-where.mjs`: accept `--here`, `--local` and `--language`, usage line, exit codes unchanged
- [x] 2.3 `tests/go-where.test.mjs`: a web session with and without `--here`, with `--local` and with both, outside the web with `--here` (note) and without, the cloud unable to build (the message still names `--here` and the person's machine), Spanish messages

## 3. The notice and the tools

- [x] 3.1 `scripts/lib/next-step.mjs` and `scripts/next-step.mjs`: `--here-notice` prints the notice of the five facts, silent in an unattended run, English and Spanish
- [x] 3.2 `scripts/lib/install-deps.mjs`: in a web session the stop message of the install names the `go` label and the person's own machine; nothing changes elsewhere
- [x] 3.3 Tests of 3.1 and 3.2 (`tests/new-conversation.test.mjs`, the install-deps test)

## 4. The skill

- [x] 4.1 `skills/go/SKILL.md`: argument hint with `--here`; "A session on the web" runs `go-where.mjs` with the flags of `$ARGUMENTS` and acts on `mode`; `build_here` prints the notice once, skips the `--build-warning`, and goes on as an interactive build; `refuse_local` and `offer` print their messages; the note outside the web is printed once
- [x] 4.2 `tests/skill-go.test.mjs` and `tests/new-conversation.test.mjs`: what the skill must say for each scenario, including that `--here` is never offered by the skill and that `--resume`/`--retry` combine; update the test of the scenario "Local flag"
- [x] 4.3 Check the adapters and the other places that quote the section (`scripts/lib/adapters`, commands, `skills/*`) and keep them coherent

## 5. Documentation

- [x] 5.1 `docs/execution.md`, `docs/commands.md`, `docs/install.md` and their `.es.md` versions: the option, the notice, the refusals, `--here` with `--resume`/`--retry`, losing the container and the recovery
- [x] 5.2 `GLOSSARY.md`: add **Session build** exactly as the issue gives it, after the existing entries
- [x] 5.3 `CHANGELOG.md`: an entry as for other issues
- [x] 5.4 Check the docs tests (English and Spanish stay in step)

## 6. Check and hand-off

- [x] 6.1 Try the recovery of an issue left in `building` on the sandbox (labels, then the resume plan); close the issues created for tests and note the branches left
- [x] 6.2 `npm test` green (but the known test that fails in a web session), `openspec validate go-here-web-session`
- [ ] 6.3 Push `claude/issue-293-go-here-<timestamp>`, open a draft pull request against `dev` with a plain description, wait for the CI
