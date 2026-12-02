# Spec Delta

## ADDED Requirements

### Requirement: A new worktree of a local build gets the dependencies of its platform
Before the developer runs in the new worktree of a local build (an interactive `go`, or `go --local`), Relevo SHALL install the dependencies of the platform of the issue when a path that the profile of its stack lists as `installed` is missing. It SHALL say that it installs, install from the lock file with its frozen command and install scripts disabled where the tool has them, and leave the main working tree unchanged.

#### Scenario: A path of the platform is missing
- **WHEN** Relevo creates the worktree of a build, the profile of the stack lists `node_modules` and the folder has none
- **THEN** Relevo says that it installs, runs the frozen install of the lock file with scripts disabled, and only then does the build go on to the developer

#### Scenario: The dependencies are already there
- **WHEN** every installed path of the platform exists in the new worktree
- **THEN** nothing is installed

#### Scenario: A stack with no installed path
- **WHEN** the profile of the stack lists no installed path, or the platform of the issue cannot be resolved
- **THEN** nothing is installed and the build goes on

#### Scenario: Several platforms
- **WHEN** the repository has several platforms
- **THEN** only the dependencies of the platform of the issue are installed, in the folder of that platform

#### Scenario: A Flutter lock made with another SDK
- **WHEN** the platform is Flutter and its `pubspec.lock` was made with another SDK than the one of the machine
- **THEN** the install keeps the versions of the lock that the SDK allows and does not stop for the packages that the SDK pins, and the message does not claim that scripts are disabled

#### Scenario: A link to the main checkout
- **WHEN** an installed path of the worktree is a link to the main checkout
- **THEN** the link is replaced by an installation of its own, and the files of the main checkout are unchanged

### Requirement: A build whose dependencies cannot be installed stops before the developer
When the dependencies of a new worktree cannot be installed, the build SHALL stop before any developer launch, spend no model and change no label or comment of the issue. Relevo SHALL show the error of the tool or what is missing, install nothing without a lock file, and tell how to build the issue again.

#### Scenario: The installation fails
- **WHEN** the install command exits with an error
- **THEN** the build stops before the developer, the error of the tool is shown, the worktree is removed, and the message gives the command that builds the issue again (with `--retry` when it is `build-failed`)

#### Scenario: No lock file
- **WHEN** the folder of the platform has a missing installed path and no lock file
- **THEN** the build stops before the developer, the message says that the lock file is missing, and nothing is installed

#### Scenario: The tool is not installed
- **WHEN** the package manager of the lock file does not run on the machine
- **THEN** the build stops before the developer and names the tool; Relevo does not install it

#### Scenario: Cloud builds and other commands
- **WHEN** the build runs in the cloud, or the command is `fix` or `review`
- **THEN** this installation does not run
