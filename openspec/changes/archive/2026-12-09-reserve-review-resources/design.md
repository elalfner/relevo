# Design

## Context

`checkout-check.mjs --open` already lists the open reviews of every worktree of the clone (`path`, `change`, `since`, `startedStack`, `servers`), reading `evidence/review-state.json` and `git worktree list`. `device.mjs` picks a device (`ANDROID_SERIAL`, `IOS_SIMULATOR`), `extra-server.mjs` records the servers a review started in `evidence/servers.json`, and `review-state.mjs` keeps the state, with `sync`, `reopen` and `end`. Step 2 of the review skill clears the device log. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** one deterministic answer to "who holds this device, port or instance?", read from every worktree; a take-over that marks the other review; no configuration.

**Non-Goals:** a separate instance per issue, reservations across clones or machines, queuing (all out of scope in the issue).

## Decisions

### Reservations live in the state of each review
Each open review records `reservations: [{ kind: device|port|instance, key }]` in its own `evidence/review-state.json`. A reservation is held while that review is open (`isOpen`) and its folder exists. No shared lock file: the state is already read from every worktree, a closed or deleted folder frees itself, and nothing can go stale on its own. Alternative: a lock file in the git common dir, rejected because it needs cleanup when a session dies and can disagree with the state.

### One script answers
`reservations.mjs check --kind device|port|instance --key <k> --issue <n>` (injected runner, like `checkout-check`) prints `{ free, holder: { issue, path, since, open } }`, exit 1 when held, exit 3 when the states cannot be read. `reservations.mjs reserve|release` writes the own state. The skill only acts on the answer, so the rule cannot vary. The key of an instance is the platform folder of the profile; Relevo knows no backend name (C2).

### Taking is a marked state, never a deletion
`reservations.mjs take --kind … --key … --from <path>` is run only after the person's yes (C3). It sets `retest: { by, kind, at }` in the holder's state, moves its `ok` lines to `pending`, sets `audit: null` and removes the reservation, exactly as `sync` resets a changed review. `review-state.mjs reopen` and the status/`show` output print the mark, so the holder says it on resume or on its next message, and the mark is cleared once the lines pass again.

### The device is checked before anything touches it
In the preflight, after `device.mjs`, the review runs `check` for the serial/UDID and stops before install, launch or `logcat -c`. A port is checked before `extra-server.mjs start`; a held port asks for another and never stops the foreign server. A backend review checks the instance before its preflight starts it (`started-stack`); `go` runs the same check, never stops, and adds a line to its build report.

### Failure modes
Unreadable state of another worktree: `check` exits 3 and the skill asks. A holder whose session ended: still held, the message gives `since` and `/relevo:review <n> --close`.

## Risks / Trade-offs

- A review that never closes keeps its device → the message shows since when and how to close it; no automatic expiry.
- The check is advisory, not a lock: two reviews starting in the same second may both pass → acceptable for a manual workflow; the second `reserve` re-checks and stops.
