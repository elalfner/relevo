# Tasks

## 1. Read the stream of Claude

- [x] 1.1 In `scripts/lib/run-flags.mjs`, make `json: true` return `--output-format stream-json --verbose` (the workflow, which does not pass it, keeps its flags); update the comment. Verify in `tests/run-flags.test.mjs` (flags with and without `json`) and that the test that compares the workflow `claude_args` still passes.
- [x] 1.2 In `readAnswer` (`scripts/lib/go-local.mjs`), for Claude take the text from the `result` of the last `result` entry of the stdout and the usage from `readUsage` of the whole stdout; keep the single-object and plain-text fallbacks and the Antigravity branch. Verify in `tests/go-local.test.mjs`: a stream with rate-limit events and a result (text, usage and `quota` windows), a stream with no rate-limit events (no `quota`), a single JSON object as before, plain text, and the dry-run command line with the new flags.

## 2. Documentation and release

- [x] 2.1 Add the entry to `CHANGELOG.md` (#264) and set the version as `RELEASING.md` says; verify the changelog test passes.

## 3. Integration

- [x] 3.1 Run the full test suite and `openspec validate read-claude-quota-in-local-builds`; both pass.
