# Proposal

## Why

An OpenSpec that is too old passes every check of Relevo and then stops a build halfway (#246): `go` and `doctor` only ask whether `openspec --version` runs.

## What Changes

- The preflight of `go` fails when OpenSpec is older than 1.13.2, naming the installed version, the minimum and the install command, before anything is claimed or written.
- `/relevo:doctor` fails `tools.openspec` for the same versions.

Out of scope: a maximum version, the audit against OpenSpec 2.x (#241), the `OPENSPEC_VERSION` pin of the workflows, and a version check in the skills that do not run this preflight (`ship`, `review`, `fix`).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `go`: the environment check refuses an OpenSpec below the minimum.
- `init-doctor`: doctor refuses it too.

## Impact

`scripts/lib/preflight.mjs`, `scripts/lib/doctor.mjs`, their tests, `docs/install.md` and `docs/install.es.md`, `CHANGELOG.md`. A repository on an older OpenSpec, which could not build anyway, is now told at the start.
