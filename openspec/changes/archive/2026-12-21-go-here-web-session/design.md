# Design

## Context

#292 made the planner, the claim, the preflight, the comments and the worktree cleanup of `go` work over REST in a web session. What remains is the first branch of `skills/go/SKILL.md` ("A session on the web"), which stops every `go` there, and `go-where.mjs`, which only says whether the session is remote and whether the cloud can build. The interactive path of the skill (worktree, `--place local --apply --claim`, budget guard, gate, QA lenses, hand-off) already builds in the session of a terminal and claims with `building` and `local`; the build in a web session reuses it as it is.

## Goals / Non-Goals

**Goals:** an explicit `--here` that builds in the container of a web session; one notice; clear refusals that name the ways out; nothing changes outside a web session except one note.

**Non-Goals** (the issue's out of scope): running `go-local.mjs` inside the container, a new check of the project tools before the worktree is made, a mechanism to survive the loss of the container, and `review`/`ship` on the web. No GraphQL call is added to anything that runs in a web session. `/relevo:go` never offers or detects `--here`.

## Decisions

1. **The mode is decided by a script, not by the skill (D5, D8, D9, D12, C4).** `go-where.mjs` gets `--here` and `--local` (and `--language`). `whereGoRuns` adds `mode` and a `message` to its answer:
   - web, `--local` (with or without `--here`): `refuse_local`, nothing is built; the message says that `--local` does not work on the web and names `--here`, the `go` label and a session on the person's own machine.
   - web, `--here`: `build_here`; the skill goes on with the steps.
   - web, neither: `offer`, as today (the question about the `go` label), the message now names the three ways out.
   - not web: `machine`; with `--here` it adds `note: here_not_needed` and the line "--here was not needed here: the session builds as it does without it". `--local` outside the web is unchanged.
   The output keeps `remote` and `cloud` so existing readers keep working. The cloud facts are still read (REST only) because the `offer` and the refusals use `cloud.reason`; in `build_here` they are ignored.
2. **The reason of the refusal changes (D10).** The message no longer says the container has no toolchain; it says there are no hard limits of turns or cost, the build would use the model and context of the conversation, and tools of the project may be missing. Texts in English and Spanish live in `lib/go-where.mjs`, as `lib/next-step.mjs` keeps its own.
3. **One notice, no question (D6, D7).** `next-step.mjs --here-notice` prints it (with `--language`), once; it prints nothing in an unattended run, as `--build-warning` does. The skill calls it right after the mode is `build_here` and before the worktree. The notice states the five facts of D7. In `build_here` the interactive "warning about the conversation" (`--build-warning`) is not printed as well: one notice only.
4. **The build is the interactive path (D14).** In `build_here` the skill goes on with "Untrusted content" and the steps as an interactive session without `--local` does: worktree with `go-worktree.mjs create`, `--can-ask`, `go-plan.mjs --only <issue> --place local --apply --claim`, which gives `building` and `local`. `--resume` and `--retry` are passed to the same commands; `go-plan.mjs` already refuses `--retry` and compares the hash for `--resume` in a web session (D13), so no new rule is written.
5. **No new check of the tools (D11).** `go-where.mjs` does not look for them. `go-worktree.mjs create` stops with exit 5 before anything is claimed; `lib/install-deps.mjs` ends its message with "build it again with /relevo:go …". In a web session that line now names the `go` label and the person's own machine instead (selected by `isRemote`).
6. **Losing the container (D15).** No new mechanism: each group of tasks is pushed by its checkpoint. The issue stays in `building` and `local`, and `--resume` only continues a `build-failed` issue, so the documented recovery is: on GitHub remove `building` and `local` and add `build-failed`, then in a session run `/relevo:go <n> --here --resume` (the hash on the branch must equal the text of the issue) or, to start again, delete the branch on the branches page of the repository, apply `ready` again and run `/relevo:go <n> --here`. This is tried on the sandbox repository for the label and resume part (see Risks).
7. **Documents.** `skills/go/SKILL.md` changes its argument hint, the section "A session on the web" and one paragraph of "Where it runs"; `docs/execution.md`, `docs/commands.md`, `docs/install.md` and their Spanish versions describe the option, the notice and the recovery; `GLOSSARY.md` gets the entry **Session build** exactly as the issue gives it; the CHANGELOG gets an entry.
8. **The requirement of #292 is changed (C3).** The delta replaces "Go does not build in a remote session" and its scenario "Local flag"; the other requirements of `web-sessions` stay.

## Risks / Trade-offs

- A build in a web session has no limit for the main agent and runs on the person's own usage, and it dies with the container. The notice says so and the guard of the subagents still applies; nothing here bypasses `run-budget.mjs check`.
- **Not verified by tests:** a full build of an issue from `ready` to `built` in a real web session (D27, Verification) and the cut build with its recovery. The tests cover the script, the messages and the text of the skill; the trial in a web session covers the worktree, the push of a new branch, the claim over REST and the label part of the recovery on `elalfner/relevo-sandbox`. What the end-to-end run adds is reported, not claimed.
- A web session cannot delete a remote branch: every message that asks for it gives the branches page.
- The test `the script prints the context through a fake gh, and a failed read still prints a result` fails in a web session and passes in the CI; it is not touched.
