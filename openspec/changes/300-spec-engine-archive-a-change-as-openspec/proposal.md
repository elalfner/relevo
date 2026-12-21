# Proposal

## Why

Relevo needs the OpenSpec command-line tool to build and ship. This is the first part of a spec engine of Relevo's own, and the riskiest one: folding the deltas of a change into the main specifications exactly as OpenSpec 2.4.1 does.

## What Changes

- `node scripts/spec.mjs archive <change> -y` leaves `openspec/specs/` and `openspec/changes/archive/` exactly as `openspec archive <change> -y` of OpenSpec 2.4.1 does, for every archived change of this repository, and the contract test proves it.
- Out of scope: `new change`, `status`, `instructions`, `list`, `show` and `validate` of the engine; `ship` and other commands switching to it; removing OpenSpec from this repository's CI. Nothing in Relevo uses the engine yet.

## Capabilities

### New Capabilities
- `spec-engine`: archiving an OpenSpec change without the OpenSpec command-line tool.

### Modified Capabilities

## Impact

New `scripts/spec.mjs` and libraries under `scripts/lib/`, tests under `tests/`, `NOTICE`. No new dependency. The CI workflow already runs what is needed and is not changed.
