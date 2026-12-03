## MODIFIED Requirements

### Requirement: The specification is checked before the developer agent runs
After the specification is complete and before the developer agent runs, `go` SHALL check the task lines of `tasks.md` for a protected path and for a dependency manifest that the issue does not allow with `Allow-paths:`. A path of the soft tier and any other path SHALL count as changed only when it follows a verb that changes something. A hard-protected path SHALL count as changed whenever a task line names it, whatever the verb, unless the path sits inside a phrase that only points to a source (for example `as`, `per`, `según`, `como`). When it finds one it SHALL end in `needs-spec` with the reason `policy` and SHALL name the task and the path. A hard-protected path is never allowed: when `Allow-paths:` lists it, the check SHALL still block and the comment SHALL say that a person makes that edit and the task leaves it out.

#### Scenario: A task edits a protected file
- **WHEN** a task line says to change a file that no unattended run may change
- **THEN** the developer agent does not run, the issue goes to `needs-spec` with the reason `policy`, and the comment quotes the task and names the path

#### Scenario: A hard-protected path with a verb outside the list
- **WHEN** a task line names a hard-protected path and its verb is not in the verb list (for example "Declarar archivo_invalido en review.expected_errors de .relevo/stacks/nhost.md")
- **THEN** the developer agent does not run, the issue goes to `needs-spec` with the reason `policy`, and the comment quotes the task and names the path

#### Scenario: A hard-protected path after a verb of the list
- **WHEN** a task line names a hard-protected path after a verb of the list
- **THEN** the result is `needs-spec` with the reason `policy`, as before

#### Scenario: A hard-protected path as a source
- **WHEN** a task line names a hard-protected path inside a phrase that only points to a source (for example "según .relevo/stacks/nhost.md" or "as in .relevo/stacks/nhost.md")
- **THEN** the check does not block the build

#### Scenario: A dependency the issue allowed
- **WHEN** a task adds a dependency and the issue lists the manifest in `Allow-paths:`
- **THEN** the check passes

#### Scenario: A path only mentioned
- **WHEN** a protected path appears in the design, or inside a source phrase of a task line, but no task line changes it or names it as a hard-protected path
- **THEN** the check does not block the build

#### Scenario: A hard-protected path in Allow-paths
- **WHEN** the issue lists a hard-protected path in `Allow-paths:` and a task line names it
- **THEN** the check still blocks, and the comment says that a person makes that edit and the task leaves it out

#### Scenario: Another path with a verb outside the list
- **WHEN** a task line names a path that is not hard-protected and its verb is not in the verb list
- **THEN** the check behaves as before: only the verb list decides

#### Scenario: A line with several paths
- **WHEN** a task line names several paths and only one is hard-protected
- **THEN** the finding names that path only

#### Scenario: A line with no path
- **WHEN** a task line has no path-like token
- **THEN** nothing changes
