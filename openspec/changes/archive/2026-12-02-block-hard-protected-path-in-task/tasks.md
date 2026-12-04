# Tasks

## 1. Logic

- [x] 1.1 In `scripts/lib/build-preflight.mjs`, add `hardNamedPaths(line, { rulesFile, platformPaths })`: cut the line at the first `REFERENCE_PHRASE`, take the path-like tokens before the cut and keep those that `hardRule` flags; verify with the tests of group 3.
- [x] 1.2 In `checkSpecStage`, pass `unique([...changedPaths(task), ...hardNamedPaths(task, ...)])` to `checkProtected`, and keep `changedPaths(task)` for the restricted check and the dependency logic.
- [x] 1.3 Mark a hard finding `allowed: true` when `hardPathsInAllow(allow, ...)` covers its path, and make `missingText` add that a person makes that edit and the task leaves it out.

## 2. Documentation

- [x] 2.1 Add the entry to `CHANGELOG.md` (#256) and set the version as `RELEASING.md` says.

## 3. Tests

- [x] 3.1 In `tests/build-preflight.test.mjs`: "Declarar archivo_invalido en review.expected_errors de .relevo/stacks/nhost.md" gives `needs-spec` / `policy` with the task and the path; a verb of the list still does; "según .relevo/stacks/nhost.md" and "as in .relevo/stacks/nhost.md" pass; a path only in the design passes; run `node --test tests/build-preflight.test.mjs`.
- [x] 3.2 Same file: a hard path in `Allow-paths:` still blocks and the message says a person makes the edit; a non-hard path with a verb outside the list still passes; a line with several paths names only the hard one; a code span and plain text both count; a line with no path changes nothing.

## 4. Verification

- [x] 4.1 Run the full test suite and `openspec validate block-hard-protected-path-in-task`; both pass.
