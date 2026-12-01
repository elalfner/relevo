# Tasks

## 1. Version check

- [x] 1.1 Add `scripts/lib/openspec-version.mjs` with the minimum and the reading of the output; verify with tests for 1.6.0, 1.13.1, 1.13.2, 2.2.0, a pre-release, a longer output and no version
- [x] 1.2 Use it in `checkOpenspec` of `preflight.mjs`; verify that its test shows the failure with both versions and the fix
- [x] 1.3 Use it in `tools.openspec` of `doctor.mjs`; verify with doctor tests below and at the minimum

## 2. Documentation and checks

- [x] 2.1 State the minimum in `docs/install.md` and `docs/install.es.md` and add a `[Unreleased]` entry to `CHANGELOG.md`; verify with the diff
- [x] 2.2 Run `npm test` and `openspec validate openspec-minimum-version --strict`; verify both succeed
