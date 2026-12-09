# Proposal

## Why

Separate folders (#272) do not separate the machine. Two open reviews of different issues can share one emulator, one port or one local backend instance: one clears the log of the device the other is testing, or changes the local database under it. A review must reserve what cannot be shared. See issue #273.

## What Changes

- An open review reserves the device it uses, the ports of the servers it started and the local instance it relies on, in a place that every worktree of the clone reads.
- A second review that needs a reserved device stops before installing, launching or clearing anything, names the issue and since when, and offers another device or taking this one; a yes marks the other review to be tested again, and it says so the next time it is resumed or receives a message.
- A review that needs a held port asks for another port; a backend review that needs a held local instance stops, names the issue and asks.
- `go` that builds for a platform whose local instance an open review holds goes on and says so in its report.
- A review that stops being open frees what it reserved; a reservation whose folder no longer exists, or that cannot be read, never blocks silently.
- `GLOSSARY.md` gains the term **Reservation**.

## Capabilities

### New Capabilities
- `review-reservation`: what an open review reserves (device, port, local instance), what a second review does when it meets a reservation, and when a reservation is free.

### Modified Capabilities
- `go`: a build for a platform whose local instance an open review holds goes on and reports it.

## Impact

- `skills/review/SKILL.md` (preflight and step 2: check before the log is cleared, a port is chosen or an instance is used; on resume, say the review must be tested again).
- New `scripts/reservations.mjs` with its library, built on `checkout-check.mjs --open` (open reviews of every worktree of the clone) and `evidence/review-state.json`.
- `scripts/review-state.mjs` and its library: record the reservations, and a `retest` mark that returns confirmed lines to pending and discards the audit.
- `skills/go/SKILL.md` build report line; `GLOSSARY.md`; tests and documentation.
- No new configuration, no new dependency. Out of scope: a separate backend instance per issue, reservations across clones or machines, queuing a review.
