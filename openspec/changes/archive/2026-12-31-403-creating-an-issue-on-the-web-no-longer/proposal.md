# Proposal

## Why

A session of Claude Code on the web signs the issues it creates. With a milestone in the creating call, the signature arrives later as an edit of the body and withdraws an approval given in between, although nobody changed the text.

## What Changes

- In a web session the issue is created without its milestone and a second call sets it; a failure of that call does not fail the creation.
- The withdrawal at edit time ignores the signature at the end of the body.

Outcome: an issue created from the web can be approved at once and keeps its approval. Any other edit of its text withdraws it as today.

Out of scope: waiting before `ready` is applied; the check of the approval that `/relevo:go` makes; the signature on pull requests and comments, and a signature with another text.

## Capabilities

### New Capabilities

### Modified Capabilities
- `web-sessions`: the milestone of a new issue is set by a second request
- `go`: the withdrawal at edit time ignores the signature

## Impact

`scripts/lib/gh-web.mjs`, `scripts/lib/edit-withdrawal.mjs` and their tests.
