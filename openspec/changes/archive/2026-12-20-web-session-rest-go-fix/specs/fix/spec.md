## ADDED Requirements

### Requirement: Fix works in a remote session with no option
`/relevo:fix <n> <what is wrong>` SHALL run from start to end in a remote session on a built issue, with no extra option and no GraphQL request: it corrects the specification and the code, passes the gate and QA, pushes and comments on the issue. Outside a remote session it behaves as before.

#### Scenario: Correcting a built issue on the web
- **WHEN** `/relevo:fix <n> <what is wrong>` runs in a remote session on a built issue
- **THEN** the specification and the code are corrected, the gate and QA pass, the branch is pushed and the issue is commented
