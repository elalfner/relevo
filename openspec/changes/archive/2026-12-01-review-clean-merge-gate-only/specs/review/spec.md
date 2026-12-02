## MODIFIED Requirements

### Requirement: Synchronise with the base branch first
`review` SHALL bring in the remote copy of the feature branch with a fast-forward pull, then merge the current base branch into it before the person tests, and SHALL run the validation gate on the result. It SHALL run the QA lenses only when the developer agent wrote at least one file in the synchronisation, so a clean merge, a conflict only in generated files and a pull alone run the gate alone and say so in one line. A conflict inside the folder of the platform or the change folder SHALL go to the developer agent, then to the gate and the lenses, before the person tests.

#### Scenario: Base moved
- **WHEN** the base branch has new commits since the build and merges into the feature branch with no conflict, even in files the branch also touches
- **THEN** only the validation gate runs, no lens is launched, and one line says the base was merged, the gate is green and the lenses were not run again

#### Scenario: Only generated files conflict
- **WHEN** the only conflicted files are lock files or generated files, rebuilt with the tool of the project
- **THEN** only the validation gate runs and no lens is launched

#### Scenario: Branch pushed from another machine
- **WHEN** the remote branch has commits the local one does not
- **THEN** they are brought in before the base is merged, so the person tests the current code, and when the base did not move only the validation gate runs

#### Scenario: The agent resolves a conflict
- **WHEN** the merge conflicts in files inside the folder of the platform and the developer agent writes at least one file to resolve it
- **THEN** the developer agent receives the conflicted files and the scenarios of the issue, keeps the behaviour of both sides and adds a test that fails if either side is lost where the platform allows, the gate and the active lenses run, and the review goes on

#### Scenario: Generated and written files conflict together
- **WHEN** some conflicted files are generated and the developer agent resolves others
- **THEN** the gate and the active lenses run

#### Scenario: Gate red after a clean merge
- **WHEN** the gate is red after a clean merge or a pull
- **THEN** no lens runs, `review` tells the person to run `/relevo:fix`, and the issue stays `built`

#### Scenario: Gate red on generated files, then the agent writes files
- **WHEN** the gate is red after a conflict only in generated files and the developer agent then writes files in a retry
- **THEN** the gate and the active lenses run on the result, with the retries of `qa.retries`

#### Scenario: Nothing brought in
- **WHEN** neither the pull nor the merge brings anything
- **THEN** `review` behaves as it did before this requirement changed

#### Scenario: The conflict cannot be resolved
- **WHEN** the developer agent cannot resolve the conflict, or QA still rejects after the retries
- **THEN** `review` aborts the merge, leaves the branch as it was and stops with a clear message that names the conflicted files

#### Scenario: A conflict outside the folder of the platform
- **WHEN** a conflicted file is outside the folder of the platform and the change folder
- **THEN** `review` does not hand it to the developer agent, aborts the merge and stops with a clear message

#### Scenario: Micro-fix after a failed log audit
- **WHEN** the audit of the log fails and the person accepts a micro-fix
- **THEN** the gate and the active lenses run on the fix

#### Scenario: Project with tracker files
- **WHEN** the project has `tracker: files` and the local base merges cleanly
- **THEN** only the gate runs and its green result is recorded so that `ship` accepts the branch
