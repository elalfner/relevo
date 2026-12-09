# Proposal

## Why

`review` runs `git switch` without looking at what the folder holds, so it can carry uncommitted changes to another branch or move the branch under a review that is still open (issue #271). This is the first of three deliveries (this correction, then one folder per issue, then reservations).

## What Changes

- Before it changes anything, `review` checks whether the checkout is occupied and stops when it is, saying what occupies it and how to review elsewhere (`git worktree add`) or close the other review.
- A review has an explicit end: its pull request is opened, its result is recorded (`tracker: files`) or the person closes it. It never expires by time.
- New `/relevo:review <n> --close`: ends an open review in any checkout of the clone, moves the issue from `in-review` to `built`, and deletes nothing.
- A review that is over no longer blocks the next one in the same folder: its evidence is moved to `evidence/previous/<change>/` instead of asking the person to remove it.
- `GLOSSARY.md` defines **Occupied checkout** and **Open review**, with the exact text of the issue.

Out of scope: choosing or creating the folder of an issue automatically; reservations of devices, ports and local instances.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `review`: the checkout is checked before switching; a review is open until it ends or is closed; closing it; evidence of a review that is over is kept apart.

## Impact

- `skills/review/SKILL.md`: preflight, new close section, steps 2, 7, 8 and the files-project rules.
- `scripts/review-state.mjs`, `scripts/lib/review-state.mjs`: end and reopen, moving aside, `owner` for an ended state.
- New `scripts/checkout-check.mjs` and `scripts/lib/checkout-check.mjs`, with tests.
- `docs/commands.md`, `docs/commands.es.md`, `GLOSSARY.md`, `CHANGELOG.md`.
- No new configuration key and no new dependency.
