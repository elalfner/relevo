## ADDED Requirements

### Requirement: The preflight of go and fix judges GitHub access over REST in a remote session
In a remote session the preflight of `go` and `fix` SHALL decide whether GitHub can be reached by reading the repository over the REST API, and SHALL NOT use `gh auth status`. Outside a remote session it SHALL keep the current check.

#### Scenario: The sign-in status fails but the token reads the repository
- **WHEN** the preflight of `go` or `fix` runs in a remote session whose token can read the repository and `gh auth status` fails
- **THEN** the GitHub access check passes

#### Scenario: A terminal
- **WHEN** the preflight runs outside a remote session
- **THEN** it runs `gh auth status` as before

### Requirement: Every GitHub step of go and fix works without GraphQL in a remote session
In a remote session the claim, the comments, the changes of state, the read of the last edit of an issue and the check of merged pull requests before a worktree is removed SHALL be answered over REST. A failure SHALL be reported with its reason and never taken as "nothing found".

#### Scenario: Cleaning the worktree of a merged issue
- **WHEN** the worktree of an issue is checked for removal in a remote session
- **THEN** the merged pull requests of its branch are read over REST and no GraphQL request is made

### Requirement: A repeated build in a remote session needs a new approval or an unchanged text
In a remote session, `--resume` SHALL compare the text of the issue with the hash the branch carries and continue only when they are equal. `--retry` SHALL be refused with a message that says to apply `ready` again and run `go` without `--retry`.

#### Scenario: Resume with the same text
- **WHEN** a build is continued with `--resume` and the text of the issue equals the hash on the branch
- **THEN** the build goes on

#### Scenario: Resume with a changed text
- **WHEN** a build is continued with `--resume` and the text differs from the hash on the branch
- **THEN** it stops and says the text changed

#### Scenario: Retry
- **WHEN** a build is repeated with `--retry`
- **THEN** it is refused and the message says to apply `ready` again and run `go` without `--retry`

### Requirement: A branch is deleted from GitHub, not from the session
In a remote session, a message that tells the person to delete a branch SHALL give the branches page of the repository on GitHub, and SHALL NOT give a `git push --delete` command. Outside a remote session the message is unchanged.

#### Scenario: Branch left by a failed build
- **WHEN** a refusal tells the person to delete the branch of an issue in a remote session
- **THEN** it names the branches page of the repository
