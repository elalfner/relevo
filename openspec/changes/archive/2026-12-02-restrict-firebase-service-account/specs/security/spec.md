## MODIFIED Requirements

### Requirement: The base list of restricted files
The base list SHALL cover environment files (`.env` and `.env.*`), private keys and certificates, credential files of package managers and of the shell, the service configuration files of mobile apps, Firebase service account files (`*-adminsdk-*.json`), and a `secrets/` folder. The example files `.env.example`, `.env.sample`, `.env.template` and `.env.dist` SHALL NOT be on it, because they hold the names of the variables and the skills and the stacks read them. No setting of `relevo.yml` or of a profile SHALL exempt `*-adminsdk-*.json`. The check is by name: a service account renamed to a name that does not match is not detected, and the documentation SHALL say so.

#### Scenario: The example file stays readable
- **WHEN** a skill reads `.env.example` for the names of the variables
- **THEN** the read is allowed

#### Scenario: The other example files stay readable
- **WHEN** a skill or a script meets `.env.sample`, `.env.template` or `.env.dist`
- **THEN** it is not restricted and a versioned one does not fail a run

#### Scenario: A variant of the environment file
- **WHEN** an agent tries to read `.env.production`
- **THEN** the read is refused

#### Scenario: A versioned service account fails doctor
- **WHEN** a file named `my-app-firebase-adminsdk-abc12-0123456789.json` is versioned, at any depth
- **THEN** `/relevo:doctor` reports `[FAIL]` for it under `restricted.versioned`

#### Scenario: A service account in the diff
- **WHEN** a diff adds a file whose name matches `*-adminsdk-*.json`
- **THEN** `go` stops with the reason "restricted file in the diff"

#### Scenario: Denials for the service account
- **WHEN** the denials of the agent settings and of the `relevo:restricted` block of `relevo-go.yml` are generated
- **THEN** they include a read denial for `**/*-adminsdk-*.json`

#### Scenario: A project that keeps it out of git
- **WHEN** a project keeps `*-adminsdk-*.json` out of git and out of the tree
- **THEN** nothing changes for it, except that the denial exists
