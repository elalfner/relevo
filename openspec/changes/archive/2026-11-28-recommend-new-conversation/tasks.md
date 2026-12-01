## 1. Script

- [x] 1.1 Add to `scripts/lib/next-step.mjs` the sentence and the warning in `en` and `es`, and the rule of which steps get the sentence, without changing `nextStep().line`; test every state and reason, including none for `nobody` and `approver`
- [x] 1.2 Add `--conversation`, `--note` and `--build-warning` to `scripts/next-step.mjs`, empty with `RELEVO_UNATTENDED` or `GITHUB_ACTIONS`; test with `--state`, `--labels` (printed once), `--after init`, `--json` unchanged and Spanish. Tests set the environment explicitly, since CI sets `GITHUB_ACTIONS`
- [x] 1.3 Set `RELEVO_UNATTENDED=1` in the plan of `scripts/lib/go-local.mjs` for Claude Code and Antigravity, check that the Antigravity guard passes it on, and test it
- [x] 1.4 Test that no posted message carries the sentence

## 2. Skills

- [x] 2.1 `go`: print the warning in an interactive run without `--local` before the worktree; use `--conversation` in the final report and in the report of a `--local` run; nothing in a session on the web
- [x] 2.2 `review`, `fix`, `ship` and `init`: use `--conversation` where the next step is printed, and `--note` where a stop keeps its own instruction to run a command
- [x] 2.3 `issue`, `status` and `doctor`: add `--note` under the conditions of the design
- [x] 2.4 `think`: say in the message that asks for `/grill-with-docs` that saving will be offered; always offer to save at the end, with the yes/no question that names the file; handle yes, no and no answer; use `--note` when an issue only lacks information
- [x] 2.5 Update the skill tests, including the ones of `think` that expect "this conversation" and "a long session"

## 3. Documentation

- [x] 3.1 Add the paragraph word for word to `docs/guide.md` and `docs/commands.md` (next to the comparison) and the Spanish one to `docs/guide.es.md` and `docs/commands.es.md`; test the four pages
- [x] 3.2 Add the entry under `[Unreleased]` in `CHANGELOG.md`

## 4. Verification

- [x] 4.1 Run the whole test suite and `openspec validate recommend-new-conversation`
- [x] 4.2 By hand, by a person: run `think`, `issue` from the saved file in a new conversation, and an interactive `go`, and read what each says
  - Run by the agent instead, headless with Sonnet, and accepted by the maintainer. `go` stopped at entering the worktree (not approvable headless), after its warning. Antigravity was not tried.
