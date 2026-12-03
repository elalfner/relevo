## MODIFIED Requirements

### Requirement: Restricted files are not read by an agent
A file on the restricted list SHALL NOT be read by an agent that Relevo runs, in the cloud or in a tree Relevo builds. This is separate from "Protected paths", which is about what a diff may write. The list is the base list plus the entries of `restricted_paths` in `relevo.yml`, minus the names the project exempts with `restricted_paths_allow`.

#### Scenario: The agent asks for an environment file
- **WHEN** an agent of a run tries to read `.env`
- **THEN** the read is refused by the file tools of the agent, and the agent is told that the read is blocked

#### Scenario: A restricted file is not in the tree
- **WHEN** an ignored `.env` exists in the working folder of the person and `go` builds in a worktree
- **THEN** the worktree does not contain it, and no script of Relevo copies or links it there

#### Scenario: An exempted name may be read
- **WHEN** `relevo.yml` has `restricted_paths_allow: [google-services.json]` and an agent reads `android/app/google-services.json`
- **THEN** the read is allowed, and the denial for that name is absent from the agent settings

### Requirement: The base list of restricted files
The base list SHALL cover environment files (`.env` and `.env.*`), private keys and certificates, credential files of package managers and of the shell, the service configuration files of mobile apps, Firebase service account files (`*-adminsdk-*.json`), and a `secrets/` folder. The example files `.env.example`, `.env.sample`, `.env.template` and `.env.dist` SHALL NOT be on it, because they hold the names of the variables and the skills and the stacks read them. The only names a project can take out of it are `google-services.json` and `GoogleService-Info.plist`, from the `relevo.yml` of the repository with `restricted_paths_allow`; no setting of `relevo.yml` or of a profile SHALL exempt anything else, `*-adminsdk-*.json` included. An exempted name SHALL leave the whole list: it does not fail `doctor`, does not stop `go`, and has no read denial. `/relevo:doctor` SHALL print a `[note]` that names the exempted files while an exemption is active. The check is by name: a service account renamed to a name that does not match is not detected, and the documentation SHALL say so.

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

#### Scenario: An exempted file is versioned
- **WHEN** `google-services.json` is versioned and `relevo.yml` has `restricted_paths_allow: [google-services.json]`
- **THEN** `/relevo:doctor` gives no `[FAIL]` for that file and `go` does not stop on it

#### Scenario: A service account next to an exempted file
- **WHEN** the same repository also versions a file named `*-adminsdk-*.json`
- **THEN** `/relevo:doctor` still reports `[FAIL]` for it

#### Scenario: Doctor shows the exemption
- **WHEN** `restricted_paths_allow` exempts a name
- **THEN** `/relevo:doctor` prints a `[note]` that names the exempted files

#### Scenario: A stale block
- **WHEN** `relevo-go.yml` has a `relevo:restricted` block written before the exemption
- **THEN** `/relevo:doctor` reports `restricted.workflow` as stale, and `/relevo:init` regenerates the block without the exempted names
