# Proposal

## Why

The plugin was written and its workflows pinned against OpenSpec 1.14.x; OpenSpec is now 2.2.0 after a major release (2.0.0). The naming failure found in the field (a change name must start with a letter) may be the first symptom of wider drift, and nobody knows what else breaks. The pin of the workflows cannot be decided without that list (#241).

## What Changes

- Audit every OpenSpec command and output the plugin relies on (`new change`, `status --json`, `instructions --json`, `validate`, `list --json`, `archive`, `show`, the paths and `artifactPaths`) against 2.2.0, by running them in a scratch directory.
- Post the report as a comment on #241: one row per command or output, marked compatible, changed (with the field that moved) or broken (with the replacing command, if any).
- Name the OpenSpec release that introduced the rule "a change name must start with a letter".

No code, spec or workflow file changes.

Out of scope: changing any code; changing the pin `OPENSPEC_VERSION: '1.14.3'` in `templates/workflows/relevo-go.yml` and `relevo-ship.yml` (decided after the report); the naming fix (`change_id` with a letter prefix), which is its own issue; one issue per breakage, which the person opens from the report.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. The audit changes no requirement, so the change sets `skip_specs: true`.

## Impact

No file of the repository changes except this change's own artifacts. The result is a comment on #241. The workflows keep `OPENSPEC_VERSION: '1.14.3'` while the issue is open.
