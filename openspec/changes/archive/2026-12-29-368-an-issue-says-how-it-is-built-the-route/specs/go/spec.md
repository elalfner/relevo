## ADDED Requirements

### Requirement: The route of a build
`go` SHALL build an issue with `Route: direct` as a Direct build and any other issue as a Pipeline build, which is the build unchanged. A Direct build SHALL build all the pending tasks in one developer launch, run the validation gate and each active lens once, and start no retry by itself. A rejection SHALL end as a failed QA with its findings and the next step `/relevo:fix <n>`. A limit of the run SHALL stop it as it stops any build. No lens SHALL be turned off.

#### Scenario: A Direct build in the cloud
- **WHEN** the body of an approved issue has `Route: direct` and the cloud builds it
- **THEN** one developer launch builds all the tasks, the gate runs, each active lens runs once, and no retry starts by itself

#### Scenario: No route line
- **WHEN** the body has no `Route:` line
- **THEN** the build is a Pipeline build

#### Scenario: A lens rejects a Direct build
- **WHEN** a lens rejects a Direct build
- **THEN** the build ends as a failed QA with its findings and the next step `/relevo:fix <n>`

#### Scenario: A Direct build reaches a limit before QA
- **WHEN** a Direct build reaches a limit of the run before QA
- **THEN** it stops as any build does, with the same message

#### Scenario: A build on a machine follows the line
- **WHEN** a person runs `/relevo:go <n>` on a machine for an issue with `Route: direct`
- **THEN** the build follows the line and says so before it starts

#### Scenario: The route line changes after approval
- **WHEN** the line `Route:` is added, changed or removed in an approved issue
- **THEN** the approval is withdrawn, as for any edit of the text

### Requirement: A run can override the route
On a machine `/relevo:go <n> --route pipeline|direct` SHALL use that route for that run only, without changing the text of the issue or its approval. Any other value SHALL be refused before anything is planned, naming the two accepted values. A cloud build SHALL NOT take the flag.

#### Scenario: Override for one run
- **WHEN** a person runs `/relevo:go <n> --route pipeline` or `--route direct`
- **THEN** that run uses that route, the text of the issue does not change and the approval stays

#### Scenario: A value that is not a route
- **WHEN** `--route` has a value other than `pipeline` or `direct`
- **THEN** `go` refuses before it plans anything and names the two accepted values
