## MODIFIED Requirements

### Requirement: A build whose dependencies cannot be installed stops before the developer
When the dependencies of a new worktree cannot be installed, the build SHALL stop before any developer launch, spend no model and change no label or comment of the issue. Relevo SHALL show the error of the tool or what is missing, install nothing without a lock file, and tell how to build the issue again.

#### Scenario: The installation fails
- **WHEN** the install command exits with an error
- **THEN** the build stops before the developer, the error of the tool is shown, the worktree is removed, and the message gives `/relevo:go <n>`, which with no flag chooses how a failed build continues

#### Scenario: No lock file
- **WHEN** the folder of the platform has a missing installed path and no lock file
- **THEN** the build stops before the developer, the message says that the lock file is missing, and nothing is installed

#### Scenario: The tool is not installed
- **WHEN** the package manager of the lock file does not run on the machine
- **THEN** the build stops before the developer and names the tool; Relevo does not install it

#### Scenario: Cloud builds and other commands
- **WHEN** the build runs in the cloud, or the command is `fix` or `review`
- **THEN** this installation does not run
