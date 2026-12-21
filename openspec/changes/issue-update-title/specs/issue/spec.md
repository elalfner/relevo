## MODIFIED Requirements

### Requirement: An updated issue passes the same check and needs explicit approval
Before applying anything, `issue` SHALL run `check-issue.mjs` on the new body and, when the title changes, on the new title, and SHALL show the person the new text next to the current one and "current title → new title". It SHALL apply the change only after an explicit approval that covers both, SHALL read the issue's labels again immediately before applying, and SHALL change neither the title nor the text if they no longer allow the edit.

#### Scenario: Update fails the check
- **WHEN** the edited body has no edge case
- **THEN** `issue` says what is missing, asks for it and edits nothing

#### Scenario: Not approved
- **WHEN** the person asks for further changes
- **THEN** `issue` revises the draft, checks it, shows it again and edits nothing

#### Scenario: Approved
- **WHEN** the person approves a draft that passes the check
- **THEN** `issue` replaces the body of the issue, leaves its labels, milestone and assignee as they were, changes the title only if the approved draft changed it, and prints its link

#### Scenario: Labels changed meanwhile
- **WHEN** issue 42 gained `relevo:ready` after the person started editing
- **THEN** `issue` applies neither the title nor the text and explains the refusal as above

## ADDED Requirements

### Requirement: Update mode can change the title under the rules of the text
When the issue may be edited, `issue` SHALL change its title if the person asks for it, or if the new text no longer matches the current title, in which case `issue` SHALL propose a new one next to the changes of the text. It SHALL NOT change the title without a clear yes, and SHALL NOT change the milestone or the assignee.

#### Scenario: Person asks for another title
- **WHEN** the person asks `/relevo:issue 42` for another title and the issue may be edited
- **THEN** `issue` shows "current title → new title" and changes the title only after a clear yes

#### Scenario: The text no longer fits the title
- **WHEN** the person changes the text and the current title no longer describes it
- **THEN** `issue` proposes a new title next to the changes of the text and one yes approves both

#### Scenario: Text approved, title not
- **WHEN** the person approves the text and not the proposed title
- **THEN** the text is applied and the title stays as it was

#### Scenario: Only the title
- **WHEN** the person wants to change only the title
- **THEN** the text of the issue stays exactly as it was

#### Scenario: Approved issue
- **WHEN** the issue is `ready` with no `go` label
- **THEN** `issue` asks to withdraw the approval first, as it does for the text, and offers `ready` again at the end

#### Scenario: Same title
- **WHEN** the new title is the same as the current one
- **THEN** no title change is shown or applied

### Requirement: A new title passes the check of a created issue
A new title SHALL pass the same check as the title of a new issue: at most 72 characters, no emoji and nothing that looks like a credential. When it fails, `issue` SHALL say why and change neither the title nor the text.

#### Scenario: Title too long, with an emoji or a credential
- **WHEN** the new title has more than 72 characters, an emoji or something that looks like a credential
- **THEN** the check fails, `issue` says why and changes nothing

### Requirement: An issue with a branch keeps its title
When a branch `feature/<n>-*` of the issue exists, `issue` SHALL change the text if asked but SHALL NOT change the title, and SHALL say that the name of the branch comes from the title and that another title would leave two branches. When it cannot be read whether the issue has a branch, it SHALL NOT change the title, SHALL say why, and SHALL still update the text.

#### Scenario: Issue with a branch
- **WHEN** the issue may be edited and a branch `feature/42-*` already exists
- **THEN** `issue` can change the text but not the title, and says that another title would leave two branches

#### Scenario: Branch cannot be read
- **WHEN** it cannot be read whether issue 42 has a branch
- **THEN** the title is not changed, the answer says why, and the text can still be updated

### Requirement: The title is edited only in a state that allows it
The tracker SHALL change a title only for an issue whose text may be edited, and SHALL change neither title nor text for one that is not. It SHALL work the same with `tracker: files` (where the title is the first heading of the issue file) and in a web session.

#### Scenario: State does not allow the edit
- **WHEN** the issue is `building`, `built` or `pr-open`
- **THEN** neither the title nor the text changes and the answer names the label

#### Scenario: Files project
- **WHEN** a project with `tracker: files` changes the title of issue 42
- **THEN** the first heading of its file holds the new title and the rest of the file is unchanged
