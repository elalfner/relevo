# Design

## Context

`checkOpenspec` in `preflight.mjs` looks only at the exit status of `openspec --version`; `doctor.mjs` only at whether it printed something. In the published packages `taskTrackingConfigured`, which `schema-guard` requires, is absent from 1.13.1 and present in 1.13.2.

## Goals / Non-Goals

**Goals:** one minimum, in one place, read the same way by both checks.

**Non-Goals:** detecting each capability; a maximum version.

## Decisions

- **Compare the version number, not the capability.** `taskTrackingConfigured` can only be asked about an existing change, and the preflight runs before there is one.
- **A new module `scripts/lib/openspec-version.mjs`** holds the minimum and the reading of the output, used by both checks.
- **A pre-release counts as its number** (`1.13.2-beta.1` passes), as the issue asks only for the number to be read.
- **An unreadable output passes**, so that a change of format of OpenSpec does not stop every build.

## Risks / Trade-offs

- [1.13.2 satisfies this field but was not exercised end to end] → the workflows pin and test 1.14.3; the message recommends installing the latest.
