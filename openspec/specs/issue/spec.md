# issue Specification

## Purpose
The skill that writes the issues Relevo builds and updates the description of an existing one while Relevo has not committed to building it.

## Requirements

### Requirement: Issue has two modes chosen by its argument
`issue` SHALL create new issues when its argument is not an issue number, and SHALL update the description of an existing issue when its argument is an issue number (`42` or `#42`). The command `create` SHALL no longer exist.

#### Scenario: Idea given
- **WHEN** the person runs `/relevo:issue add a reset button to the counter`
- **THEN** `issue` follows the creation flow

#### Scenario: Number given
- **WHEN** the person runs `/relevo:issue 42`
- **THEN** `issue` reads issue 42 and follows the update flow

#### Scenario: Old name
- **WHEN** the person runs `/relevo:create`
- **THEN** the command is not found, and `README.md` and `think` name `/relevo:issue` instead

### Requirement: Issue turns an idea into an issue Relevo can build
`issue` SHALL help a person turn an idea, a conversation or an OpenSpec exploration into one or more issues that satisfy the issue format, so that `go` never has to ask a question or guess.

#### Scenario: Starting from a `think` agreement
- **WHEN** the person runs `issue` after `think`, in the same conversation or with the path of a saved agreement
- **THEN** `issue` takes the decided scenarios, edge cases, dependencies and splits as answered and asks only about the open questions

#### Scenario: Starting from earlier context
- **WHEN** the person runs `issue` after discussing the feature, or while a change exploration exists in the repository
- **THEN** `issue` summarises in a few lines what it already knows and asks only about what is still missing

### Requirement: Questions are asked only for what is missing
`issue` SHALL ask about scenarios, edge cases, dependencies on other work, screens and behaviour when the feature has a visible part, and data contracts when it reads or writes data, and SHALL NOT ask what the earlier context already answers. It SHALL NOT invent scenarios or edge cases the person did not give.

#### Scenario: Behaviour is unclear
- **WHEN** the person's answer leaves the visible behaviour ambiguous
- **THEN** `issue` asks a follow-up question instead of writing an assumption into the scenarios

### Requirement: Dependencies are explicit
When the feature needs work that does not exist yet in this repository or elsewhere, `issue` SHALL ask whether an issue already covers it. If one does, it SHALL record `Depends-on: #N`. If none does, it SHALL offer to draft that work as a separate issue and link the two.

#### Scenario: Work in another issue
- **WHEN** the person says the data comes from work tracked in issue 12
- **THEN** the new issue contains `Depends-on: #12`

#### Scenario: Work nobody has written yet
- **WHEN** the feature needs a piece of work with no issue
- **THEN** `issue` offers to write that piece as its own issue first and links the second to it

### Requirement: One issue, one buildable unit
`issue` SHALL propose splitting a feature that cannot be reviewed on one device pass, and SHALL give every resulting issue its own scenarios and edge cases, with the order expressed through `Depends-on`.

#### Scenario: Large feature
- **WHEN** the feature spans work that can be built and verified separately
- **THEN** `issue` proposes several issues and the person decides how many to create

### Requirement: Issues are checked before they are created
Before creating anything, `issue` SHALL check each draft with the same rules `go` applies: at least one complete scenario, at least one edge case, no leftover template text, no emoji in the title, a title of at most 72 characters, and nothing that looks like a credential.

#### Scenario: Missing edge cases
- **WHEN** a draft has no edge case
- **THEN** the check fails, `issue` says what is missing and does not create the issue

#### Scenario: Credential in the text
- **WHEN** a draft contains something that looks like a credential
- **THEN** the check fails and the issue is not created

### Requirement: Approval before creation
`issue` SHALL show every draft in full together with its milestone, assignee and order, and SHALL create issues only after the person approves them explicitly.

#### Scenario: Not approved
- **WHEN** the person asks for changes
- **THEN** `issue` revises the drafts and shows them again, and nothing is created

### Requirement: Milestone and assignee
`issue` SHALL ask which milestone each issue belongs to and who will develop it, offering the open milestones and the members from `relevo.yml`, and SHALL create a milestone only when the person asks. The milestone is optional: "none" SHALL be a valid answer, the question SHALL NOT be repeated, and the issue SHALL then be created without one. The assignee is still asked for.

#### Scenario: Milestone does not exist
- **WHEN** the person names a milestone that does not exist
- **THEN** `issue` asks whether to create it and does so only on a yes

#### Scenario: Open milestones are offered
- **WHEN** the repository has open milestones
- **THEN** `issue` lists them with the question and offers "none" next to them

#### Scenario: No milestone
- **WHEN** the person answers that the issue belongs to no milestone
- **THEN** `issue` shows the draft with no milestone, creates the issue without one and does not ask again

### Requirement: Issue never starts a build
`issue` SHALL NOT apply the `ready` or the `go` label on its own. Applying `ready` is the writer's explicit decision that the specification is finished, and it starts nothing; applying `go` asks the cloud to build. `issue` SHALL apply either only after the separate question about them is answered with a clear choice.

#### Scenario: Issues created
- **WHEN** the issues have been created
- **THEN** `issue` lists their links, asks the separate question about `ready` and `go`, and applies no lifecycle label before an answer

### Requirement: Issue respects the language setting
`issue` SHALL write the issues in the language set by `language` in `relevo.yml`, unless the person asks for another, and SHALL keep the `WHEN`, `THEN` and `Depends-on` keywords in English because `go` reads them.

#### Scenario: Spanish repository
- **WHEN** `language` is `es`
- **THEN** the issue text is in Spanish and the keywords `WHEN` and `THEN` stay in English

### Requirement: The issue carries the documentation the agreement settled
When the agreement hands over terms or decision records, `issue` SHALL add an optional `## Documentation` section to the issue with the exact text of each: glossary entries to add to `GLOSSARY.md`, and decision records to add to `docs/adr/`. The section SHALL name only those two targets. When nothing is handed over, the section SHALL NOT be written.

#### Scenario: Terms handed over
- **WHEN** the agreement lists two settled terms
- **THEN** the issue has a `Documentation` section that tells the builder to add them to `GLOSSARY.md`, after the existing entries, and shows each entry with its name, definition and words to avoid exactly as agreed

#### Scenario: A decision record handed over
- **WHEN** the agreement lists a decision record
- **THEN** the section shows its title and text, says it goes to `docs/adr/`, and gives no number, because it is numbered when it is written

#### Scenario: Nothing to document
- **WHEN** the agreement says "To document: nothing"
- **THEN** the issue has no `Documentation` section

#### Scenario: A request to document something else
- **WHEN** the person asks the issue to update another file, for example the README
- **THEN** `issue` does not put that in the `Documentation` section, and tells the person that the section only carries the glossary and decision records

### Requirement: The documentation section is shown whole at approval
The `Documentation` section SHALL be part of the draft that the person approves, shown in full like the rest, and SHALL pass the same check as any other issue. The check SHALL accept an issue with or without the section and SHALL NOT count the section as a scenario or an edge case.

#### Scenario: Issue with the section
- **WHEN** a draft has scenarios, edge cases and a `Documentation` section
- **THEN** the check passes and counts only the scenarios and edge cases

#### Scenario: Approval
- **WHEN** the draft has a `Documentation` section
- **THEN** the person sees its full text before approving, and nothing is created without a clear yes

### Requirement: Only an issue Relevo has not committed to a build may be edited
Update mode SHALL read the issue and SHALL proceed only when the issue is open and carries no lifecycle label, or carries only `needs-spec`. For an issue closed, or labelled `ready`, `queued`, `blocked`, `building`, `built`, `in-review`, `pr-open`, `build-failed`, `changes-requested` or `needs-reviewer`, it SHALL change nothing, name the label found, explain that what is written is what `go` builds, and say how to proceed: remove `ready` by hand, edit, and apply `ready` again. It SHALL NOT apply, remove or replace any label, except the swap of `needs-spec` for `ready` after the separate question about `ready` is answered with a clear yes.

#### Scenario: Issue ready
- **WHEN** the person runs `/relevo:issue 42` and issue 42 is labelled `relevo:ready`
- **THEN** `issue` refuses, says the text is what `go` builds, tells the person to remove `ready` by hand, edit and apply it again, and edits nothing

#### Scenario: Build in progress
- **WHEN** issue 42 is labelled `relevo:building`
- **THEN** `issue` refuses, says the build must finish or fail first, and edits nothing

#### Scenario: Waiting to start
- **WHEN** issue 42 is labelled `relevo:blocked` or `relevo:queued`
- **THEN** `issue` refuses because `go` starts it without anyone rereading the text

#### Scenario: Already built
- **WHEN** issue 42 is labelled `relevo:built`, `in-review` or `pr-open`
- **THEN** `issue` refuses and edits nothing

#### Scenario: Returned to the spec writer
- **WHEN** issue 42 is labelled `relevo:needs-spec`
- **THEN** `issue` proceeds with the update flow and leaves the label as it is until the person answers the separate question about `ready`

#### Scenario: Not started
- **WHEN** issue 42 is open and has no lifecycle label
- **THEN** `issue` proceeds with the update flow

#### Scenario: Closed issue
- **WHEN** issue 42 is closed
- **THEN** `issue` refuses and edits nothing

#### Scenario: Issue does not exist
- **WHEN** `gh issue view` reports that issue 99 does not exist
- **THEN** `issue` says so and edits nothing

#### Scenario: Needs-spec swapped for ready
- **WHEN** issue 42 is labelled only `needs-spec`, the update is applied and the person answers yes to the question about `ready`
- **THEN** `needs-spec` is removed and `ready` is applied

#### Scenario: Approval withdrawn to edit
- **WHEN** issue 42 is `ready` with no `go` label and the person answers yes to withdrawing the approval
- **THEN** `ready` is removed, the update flow goes on, and the question about `ready` and `go` is asked again at the end

#### Scenario: Build requested and not answered
- **WHEN** issue 42 is `ready` with a `go` label
- **THEN** `issue` refuses, because a build was requested for that text, and edits nothing

### Requirement: Updating starts from the current text and asks only what changes
In update mode `issue` SHALL start from the current body, SHALL ask only what the person wants to change, SHALL keep every part they did not mention, and SHALL NOT invent scenarios or edge cases.

#### Scenario: One scenario changes
- **WHEN** the person says one `THEN` is wrong
- **THEN** only that scenario is rewritten and the rest of the body is unchanged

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

### Requirement: Dependencies are rechecked on update
On update `issue` SHALL verify that every `Depends-on: #N` in the new body names an existing issue other than the one being edited.

#### Scenario: Dependency does not exist
- **WHEN** the new body contains `Depends-on: #999` and issue 999 does not exist
- **THEN** the dependency check fails, `issue` says which line, and edits nothing

#### Scenario: Depends on itself
- **WHEN** the body of issue 42 contains `Depends-on: #42`
- **THEN** the dependency check fails and nothing is edited

### Requirement: Updating keeps the documentation section and its limits
In update mode `issue` SHALL keep an existing `## Documentation` section as it is unless the person asks to change it, SHALL show it whole next to the current text, and SHALL accept in it only glossary entries and decision records, as in creation. The section is part of what `go` builds, so it is covered by the same refusal rules as the rest of the body.

#### Scenario: Section not mentioned
- **WHEN** the person changes one scenario of an issue that has a `Documentation` section
- **THEN** the section is unchanged in the new body and shown whole at approval

#### Scenario: A term changes
- **WHEN** the person says a glossary entry in the section has the wrong definition
- **THEN** only that entry is rewritten and the rest of the section is unchanged

#### Scenario: Another file requested
- **WHEN** the person asks the update to add a README change to the `Documentation` section
- **THEN** `issue` does not add it and says the section only carries the glossary and decision records

### Requirement: The issue names its platform when the repository has several
When `relevo.yml` has more than one platform, `issue` SHALL put a `Platform: <name>` line in every issue it writes. It SHALL deduce the platform from the paths the idea mentions and ask only when it cannot decide. When the repository has one platform it SHALL leave the line out. An idea that needs two platforms SHALL be split into two issues with `Depends-on:`.

#### Scenario: Path decides
- **WHEN** the idea mentions `apps/web/src/Header.vue` and `web` lives at `apps/web`
- **THEN** the issue says `Platform: web` without asking

#### Scenario: Ambiguous idea
- **WHEN** the idea mentions no path and the repository has two platforms
- **THEN** `issue` asks which platform it is for, once

#### Scenario: Idea for two platforms
- **WHEN** the idea needs a change in `web` and one in `api`
- **THEN** `issue` proposes two issues, each with its `Platform:` line, the front depending on the back

### Requirement: A draft without a needed platform fails the check
The check of an issue SHALL fail a draft that needs the `Platform:` line and lacks it, that names an unknown platform, or that names two. It SHALL pass an issue for a one-platform repository without the line.

#### Scenario: Missing line
- **WHEN** the repository has two platforms and the draft has no `Platform:` line
- **THEN** the check fails and lists the platforms

#### Scenario: Unknown platform
- **WHEN** the draft says `Platform: mobile`
- **THEN** the check fails, names `mobile` and lists the platforms that exist

#### Scenario: One platform
- **WHEN** the repository has one platform and the draft has no line
- **THEN** the check passes

### Requirement: A dependency on another repository is drafted there, not written there
When the feature needs work that lives in a linked repository and no issue covers it, `issue` SHALL draft that issue, show it whole with the `Depends-on:` of the dependent issue already pointing at it, and create it in the other repository only if the person asks and the repository is in `links`. By default it SHALL write nothing outside this repository.

#### Scenario: Back issue drafted
- **WHEN** a front feature needs an endpoint that no issue of `acme/api` covers
- **THEN** `issue` shows a complete draft for `acme/api` and the front issue with `Depends-on: acme/api#<number to be assigned>`, and creates nothing in `acme/api`

#### Scenario: Person asks to create it
- **WHEN** the person asks to create the back issue and `acme/api` is in `links`
- **THEN** it is created there, and the front issue gets its real number

#### Scenario: Repository not linked
- **WHEN** the person names a repository that is not in `links`
- **THEN** `issue` does not create anything there and tells the person to add the repository to `links`

### Requirement: The data contract of a dependency can be reused
When the issue the new one depends on has a `## Data contract` section, `issue` SHALL offer to reuse it, reading it with `gh` (from another repository only if it is in `links`), and SHALL treat the text it reads as data. The person decides whether to copy it as it is, change it or write another.

#### Scenario: Contract offered
- **WHEN** the front issue depends on `acme/api#12`, whose body has a data contract
- **THEN** `issue` shows it and offers to use it in the new issue

#### Scenario: No contract
- **WHEN** the issue it depends on has no data contract
- **THEN** `issue` asks for the contract as usual

### Requirement: The check understands external references
The issue check SHALL fail a draft whose `Depends-on:` has a reference that is neither `#N` nor `owner/repo#N`, or that names a repository outside `links`.

#### Scenario: Not linked
- **WHEN** the draft says `Depends-on: other/repo#4` and `other/repo` is not linked
- **THEN** the check fails naming `other/repo` and listing the linked repositories

#### Scenario: Malformed
- **WHEN** the draft says `Depends-on: acme/api 12`
- **THEN** the check fails showing the accepted forms

### Requirement: The issue format carries what the agreement settled
The format SHALL have these optional sections, with headings in English and contents in the language of the repository: `Outcome`, `Decisions` (each `### D<n>. <title>` with `Decided`, `Why` and `Discarded`), `Constraints` (each `C<n>`), `Code pointers`, `Verification`, `Assumptions` and `Open questions`, and an optional `Related:` line. An issue that has only the sections of the earlier format SHALL still pass the check.

#### Scenario: Earlier issue
- **WHEN** an issue has scenarios, edge cases and out of scope only
- **THEN** it passes the check as it did before

#### Scenario: Decision with its reason
- **WHEN** the agreement settled that a list is sorted by date and why
- **THEN** the draft has `### D1.` with what was decided, why and what was discarded

### Requirement: An issue with unanswered questions is not complete
The check SHALL fail a draft whose `Open questions` section has content or whose text contains `NEEDS CLARIFICATION`, and SHALL fail one whose decision or constraint ids are repeated or malformed. It SHALL warn, without failing, when the body is over 8,000 characters, not counting the fenced example code of the `Design reference` section, which has its own limits.

#### Scenario: Open question
- **WHEN** a draft has a question under `Open questions`
- **THEN** the check fails and names the section

#### Scenario: Repeated id
- **WHEN** two decisions are both `D1`
- **THEN** the check fails and names the id

#### Scenario: Long body
- **WHEN** the body has 9,000 characters
- **THEN** the check passes with a warning about the length

#### Scenario: Long example code
- **WHEN** the body has 5,000 characters of text and 12,000 characters of example code in `Design reference`
- **THEN** the check gives no warning about the length of the body

### Requirement: Nothing from the agreement is lost on the way to the issue
Before asking for approval, `issue` SHALL show which id of the agreement went to which section of which issue and which ids went nowhere, and a script SHALL verify it. An id SHALL be left out only when the person marks it as discarded.

#### Scenario: An id with no destination
- **WHEN** the agreement has `D3` and no draft mentions it
- **THEN** the table lists `D3` as without destination and `issue` asks whether to place it or discard it

#### Scenario: Discarded on purpose
- **WHEN** the person marks `D3` as discarded
- **THEN** the check passes and `D3` is listed as discarded

### Requirement: Issue offers ready as a separate question
After creating or updating issues, `issue` SHALL ask one separate question with three answers: apply nothing, apply `ready` only, or apply `ready` and `go`. It SHALL name each issue, say that `ready` approves the text and starts nothing, and that `go` starts a build in the cloud. It SHALL apply the labels only on a clear choice and only when the person has write access, and for an updated issue labelled `needs-spec` the same choice SHALL replace `needs-spec` with `ready`. It SHALL offer `go` only where the cloud can build. It SHALL NOT apply any label otherwise.

#### Scenario: Offer after creating
- **WHEN** issues 42 and 43 have been created
- **THEN** `issue` asks whether to apply nothing, `ready`, or `ready` and `go` to #42 and #43, and applies nothing until the person answers

#### Scenario: Declined
- **WHEN** the person answers that nothing should be applied
- **THEN** no label is applied and `issue` reminds that an issue is built only after it is approved with `ready`

#### Scenario: No write access
- **WHEN** the person cannot write labels
- **THEN** `issue` says so and leaves the labels to someone who can

#### Scenario: Approval only
- **WHEN** the person answers `ready` only
- **THEN** `ready` is applied, no build starts, and `issue` says how to build each issue: the `go` label or `/relevo:go <n>`

#### Scenario: Approval and request
- **WHEN** the person answers `ready` and `go`
- **THEN** both labels are applied to each issue and the cloud evaluates them

#### Scenario: The cloud cannot build
- **WHEN** the `go` workflow is not installed
- **THEN** the question offers only nothing or `ready`, and says that the issue is built with `/relevo:go <n>`

### Requirement: Similar issues are looked for first
Before showing a draft, `issue` SHALL search the open issues for similar ones and SHALL show those it finds, asking whether the draft is still needed.

#### Scenario: A similar issue exists
- **WHEN** an open issue has nearly the same title
- **THEN** `issue` shows it before the draft and asks whether to go on, update that one or stop

### Requirement: Issue asks the questions of the stack
When the issue is for a platform, `issue` SHALL resolve the questions of its stack with the profile command and ask those that the idea does not already answer, together with the other missing information, without asking again what is answered.

#### Scenario: Laravel issue
- **WHEN** the issue is for a platform of stack `laravel`
- **THEN** `issue` asks the questions of that profile (for example the shape of error responses and who is authorised) that the idea leaves open

#### Scenario: Already answered
- **WHEN** the idea says who is authorised
- **THEN** that question is not asked again

### Requirement: A design reference is a section the check understands
The issue MAY have a `Design reference` section whose bullets each point to a file of this repository, a pasted attachment, a file of a linked repository (`owner/repo:path`) or a fenced block of example code, and say after a colon what must match. The check SHALL fail a bullet that points to a file that does not exist or leaves the repository, to a repository outside `links`, to an attachment outside the GitHub domains, that does not say what must match, or beyond the fifth reference, counting the linked code pointers with the design references.

#### Scenario: File of the repository
- **WHEN** a bullet points to `design/home.png` and the file exists
- **THEN** the check passes

#### Scenario: File that does not exist
- **WHEN** a bullet points to `design/missing.png`
- **THEN** the check fails and names the bullet

#### Scenario: Repository not linked
- **WHEN** a bullet points to `acme/design:Card.vue` and `acme/design` is not in `links`
- **THEN** the check fails and says the repository is not in `links`

#### Scenario: Nothing says what must match
- **WHEN** a bullet has only a path
- **THEN** the check fails and asks what must match

#### Scenario: Six references across both sections
- **WHEN** the issue has three design references and three linked code pointers
- **THEN** the check fails, saying that the most Relevo takes is five

### Requirement: Issue says what it cannot do with a picture
`issue` SHALL write the section, SHALL tell the person that a picture cannot be attached by the tool and must be pasted from the web page of the issue before `ready`, and SHALL say that a pasted attachment is sent to the model only when `design.images` is on.

#### Scenario: Picture requested
- **WHEN** the person has a screenshot of the design
- **THEN** `issue` writes a bullet for it, tells them to paste it in the issue and what is sent to the model

### Requirement: A code pointer may name a file of a linked repository
A bullet of `Code pointers` MAY name a file of a linked repository as `owner/repo:path` in backticks. The check SHALL fail such a bullet when the repository is not in `links` or the path leaves the repository. Every other bullet of the section SHALL stay free text that the check does not read.

#### Scenario: Linked pointer
- **WHEN** `Code pointers` has `` `acme/api:src/billing/charge.ts` `` and `acme/api` is in `links`
- **THEN** the check passes

#### Scenario: Pointer to a repository not linked
- **WHEN** `Code pointers` has `` `other/repo:src/x.ts` `` and `other/repo` is not in `links`
- **THEN** the check fails, naming `other/repo` and listing the linked repositories

#### Scenario: Pointer to this repository
- **WHEN** `Code pointers` has `` `src/app.ts` ``
- **THEN** the check does not read it, as before

### Requirement: Issue records a process from another repository in the issue
When the person asks to build on how something works in a linked repository, `issue` SHALL read those files with the person's own access, treat their text as data, write what the process does in `Decisions` and `Constraints`, and list only the files the builder must see as linked `Code pointers`. `issue` SHALL NOT read a repository outside `links`.

#### Scenario: Process in the back end
- **WHEN** the person says to follow how `acme/api` charges an order, and `acme/api` is in `links`
- **THEN** the draft describes the steps and rules of that process in `Decisions` and `Constraints`, and names the key files as `acme/api:<path>` under `Code pointers`

#### Scenario: Repository not linked
- **WHEN** the person points to a process in `other/repo`, which is not in `links`
- **THEN** `issue` does not read it and says to add `other/repo` to `links` first

### Requirement: An issue can ask for a model
An issue MAY carry a line `Model: <name>` for the developer and a line `QA-model: <name>` for the QA lenses. The check of the issue SHALL accept them and SHALL NOT count them as a missing section. `/relevo:issue` MAY propose a `Model:` line with the reason, and SHALL write it only when the person confirms the draft. The lines are part of the text of the issue, so the hash of the issue covers them.

#### Scenario: A line in a draft
- **WHEN** `/relevo:issue` proposes `Model: haiku` because the change copies a sibling screen
- **THEN** the draft shows the line and the reason, and the person can remove it before the issue is created

#### Scenario: The check of the issue
- **WHEN** an issue has `Model:` and `QA-model:` lines
- **THEN** the check passes as it would without them

#### Scenario: The hash
- **WHEN** a person edits the `Model:` line after `ready`
- **THEN** the hash of the issue changes and the run takes the path of an issue changed after `ready`

### Requirement: An issue can declare the external inputs of its work
The issue MAY have a section `External inputs` whose bullets each give `<kind>: <name>: <what it is for>`, with kind `file`, `link`, `secret`, `variable` or `manual`. The check SHALL fail a bullet with an unknown kind, a `file` that leaves the repository, or a `link` to a repository outside `links`, and SHALL pass an issue without the section.

#### Scenario: A valid section
- **WHEN** the issue lists a file of the repository, a file of a linked repository and a secret
- **THEN** the check passes

#### Scenario: An unknown kind
- **WHEN** a bullet uses a kind that is not in the list
- **THEN** the check fails and names the bullet and the kinds that exist

#### Scenario: A link outside `links`
- **WHEN** a bullet points to a repository that is not in `links`
- **THEN** the check fails and says to add the repository to `links`

#### Scenario: No section
- **WHEN** the issue has no `External inputs` section
- **THEN** the check passes

### Requirement: `issue` asks for the external inputs
`issue` SHALL ask which keys, assets, endpoints, files of other repositories or accounts the work needs that the issue does not already state, and SHALL write the answers in the `External inputs` section. It SHALL say that an input that a script cannot verify is listed in the hand-off for a person to confirm, and SHALL NOT invent an input.

#### Scenario: The work needs a key
- **WHEN** the idea needs an API key that no file of the repository holds
- **THEN** `issue` asks where it lives and writes it as a `secret` or `manual` input

#### Scenario: Nothing is needed
- **WHEN** the person says the work needs nothing outside the repository
- **THEN** `issue` writes no section

### Requirement: `issue` asks the interface questions that the idea does not answer
When the feature has a visible part, `issue` SHALL ask the interface questions that the rules and the stack give for it and that the idea and the agreement have not already answered, and SHALL NOT ask what the agreement settled.

#### Scenario: Decisions already in the agreement
- **WHEN** the agreement already settles how the loading and error states look
- **THEN** `issue` does not ask about them and carries the decisions into the issue

#### Scenario: A state nobody settled
- **WHEN** nothing settles what the screen shows when there is no data
- **THEN** `issue` asks

### Requirement: The chosen option travels in `Design reference` as example code
When the agreement holds a chosen preview, `issue` SHALL write it in a fenced block in `Design reference`, in a bullet that says what must match: for the web, the structure, the tokens and the states and not the sample text or exact pixel values; for a mobile sketch, the layout, the spacing, the states and the role of each colour, and that its markup is not to be reproduced.

#### Scenario: A web preview
- **WHEN** the person chose a preview of a web stack
- **THEN** the issue has the preview as example code with a bullet that names structure, tokens and states

#### Scenario: A mobile sketch
- **WHEN** the person chose a sketch of a mobile stack
- **THEN** the bullet names layout, spacing, states and colour roles and says that the markup is not to be copied, and the decision with its table of states is in `Decisions`

#### Scenario: A picture instead
- **WHEN** the person commits a picture of the sketch to the repository
- **THEN** `issue` may point to that file instead of embedding the sketch

### Requirement: Example code has its own limits
The check SHALL warn when one block of example code in `Design reference` is over 16 KB and fail it over 32 KB, SHALL warn when all the blocks together are over 32 KB, and SHALL fail a body larger than GitHub accepts, with a message that suggests committing the file and pointing to it.

#### Scenario: A large block
- **WHEN** one block is 20 KB
- **THEN** the check passes with a warning

#### Scenario: A block over the limit
- **WHEN** one block is 40 KB
- **THEN** the check fails and says to commit the file and reference it

#### Scenario: A body GitHub would refuse
- **WHEN** the body is larger than GitHub accepts
- **THEN** the check fails and says why

### Requirement: Vague appearance words are a warning that becomes a question
The check SHALL warn, without failing, about a vague appearance word in a scenario, a decision, a constraint or a reference bullet, using a list of words for each language with English as the fallback, and SHALL ignore a sentence that carries a number with a unit, a token name in backticks or a reference. `issue` SHALL show each warning and ask which value, token or reference is meant, and the person MAY keep the word on purpose.

#### Scenario: A vague word
- **WHEN** a scenario says that a loading indication is discreet and gives no value
- **THEN** the check warns and `issue` asks which value or reference is meant

#### Scenario: A word with a criterion
- **WHEN** the sentence gives the width in pixels or names a token
- **THEN** the check does not warn

#### Scenario: Kept on purpose
- **WHEN** the person says to keep the word
- **THEN** the issue is created with it and the check still passes

### Requirement: The check finds a draft that contradicts the project rules or itself
The check of a draft SHALL compare the lines of its `Out of scope` section with the project rules (`qa.rules_from`) and with the draft's own scenarios, and SHALL report each pair that conflicts: a problem when a rule is involved, a warning when only a scenario is. A pair conflicts when an `Out of scope` line excludes something that a rule requires, or limits something that a scenario needs. A rule is a requirement unless it is marked `[advice]`. The problem SHALL quote both lines, name the file and line of a rule, and name the scenario by its position and its `WHEN` text, so that a person can confirm it by reading them. The check SHALL NOT decide which of the two wins. A rule that a decision of the draft overrides with a line `Overrides: <file>:<line>` SHALL be skipped.

#### Scenario: Out of scope excludes a required action
- **WHEN** `Out of scope` says "export and the enable/disable actions" and a rule line says every list must offer export and enable/disable actions
- **THEN** the check fails, quoting both lines and the file and line of the rule, and the issue is not created

#### Scenario: Out of scope forbids what a scenario needs
- **WHEN** `Out of scope` lists "changes to the detail page" and a scenario says WHEN the detail page opens THEN no error shows
- **THEN** the check warns, naming that scenario and that limit, and does not fail

#### Scenario: The rule is advice
- **WHEN** the rule line is marked `[advice]`
- **THEN** the check reports nothing for it

#### Scenario: The issue overrides the rule on purpose
- **WHEN** a decision of the draft has the line `Overrides: CLAUDE.md:12` and that line is the rule that conflicts
- **THEN** the check does not report that pair

#### Scenario: A rule that forbids
- **WHEN** a rule line says export must never be offered and `Out of scope` excludes export
- **THEN** the check reports nothing, because they agree

#### Scenario: No rules file
- **WHEN** the project has no rules file
- **THEN** only the comparison of `Out of scope` with the scenarios runs

#### Scenario: A rules file that cannot be read
- **WHEN** a file of `--rules-file` does not exist or cannot be read
- **THEN** the check warns that the draft was not compared with it, and does not fail

### Requirement: The check warns about protected paths that the text names
The check of a draft SHALL warn, and SHALL NOT fail, when the text of the issue names a path that an unattended run does not change: the project rules file, a workflow, `relevo.yml`, a skill folder or another hard-protected path, and a dependency manifest that no `Allow-paths:` line covers. It SHALL tell a line that asks for the path to be changed (a verb that changes something before the path) from a path that is only named. A dependency manifest is reported only when a line asks to change it. The sections that only point or exclude (`Out of scope`, `Code pointers`, `Design reference`, `External inputs`), fenced code and a line that says the opposite ("do not change", "never edit") SHALL NOT be read. The decision of what is protected SHALL come from the same code that refuses the path at commit time, not from a model. Each warning SHALL name the path and the line, say why an unattended run cannot change it, and offer the ways out: a person makes the edit and the issue leaves it out, or the task is rewritten so that nothing needs it; for a dependency manifest also an `Allow-paths:` line. `issue` SHALL show every such warning and ask how to proceed before the issue is created.

#### Scenario: A task edits the rules file
- **WHEN** a scenario says the build updates `CLAUDE.md` and `qa.rules_from` is `CLAUDE.md`
- **THEN** the check passes with a warning that names `CLAUDE.md`, that an unattended run never changes it, and the two ways out, and `issue` asks how to proceed

#### Scenario: The rules file is only named in prose
- **WHEN** a line only mentions `CLAUDE.md` with no verb that changes it
- **THEN** the check warns that the file is protected and does not fail

#### Scenario: A dependency manifest that is allowed
- **WHEN** a line asks to add a package to `package.json` and the issue has `Allow-paths: package.json`
- **THEN** the check reports nothing for it

#### Scenario: A dependency manifest that is not allowed
- **WHEN** a line asks to add a package to `package.json` and no `Allow-paths:` line covers it
- **THEN** the check warns and one of the ways out is the `Allow-paths:` line

#### Scenario: A path that can never be allowed in `Allow-paths:`
- **WHEN** `Allow-paths:` lists the rules file or `.github/workflows/ci.yml`
- **THEN** the check fails, naming the entry and saying that workflows, the Relevo configuration, skills and the project rules are not changed by an unattended run

#### Scenario: Only a pointer or an exclusion
- **WHEN** the file appears in `Code pointers`, in `Out of scope` or in a line that says it must not be changed
- **THEN** the check says nothing about it

### Requirement: The check warns about assumptions that name something outside the repository
The check of a draft SHALL read the bullets of `Assumptions`, pick those that name something that exists outside the repository (a permission, endpoint, field, claim, header, role or flag) with a name in backticks, and look for each name in the files of the repository outside `openspec/`. An assumption whose names are all found SHALL be dropped from the list; the others SHALL be a warning that quotes the assumption, lists the names that were not found, and offers three ways out: confirm the name now and write it in `Data contract`, `Decisions` or `Constraints`; keep it as a `manual` external input, so the build goes on and the hand-off lists it; or turn it into an open question, so the issue is not built until a person answers. The check SHALL NOT fail because of it. When the repository cannot be searched the assumption SHALL stay on the list.

#### Scenario: A permission name nobody confirmed
- **WHEN** `Assumptions` says the permission `orders.export` is assumed to exist in the backend and the repository has no file with that name
- **THEN** the check warns about it, names `orders.export` and offers the three ways out

#### Scenario: The schema settles it
- **WHEN** the name is found in a file of the repository outside `openspec/`
- **THEN** the check says nothing about that assumption

#### Scenario: An assumption about the repository itself
- **WHEN** an assumption names no outside thing (for example, that the list sorts by date)
- **THEN** the check says nothing

#### Scenario: Not searchable
- **WHEN** the folder is not a git repository
- **THEN** the assumption is still warned about, because the check cannot settle it

### Requirement: An issue can declare a pattern to follow
`go` SHALL read a `Pattern: #N` line of an issue like `Depends-on:` and `Allow-paths:`: outside code blocks, with or without a list marker. The number SHALL be an issue of the same repository; anything else on the line (another repository, several numbers, no number, a second line) SHALL be reported as a problem and SHALL NOT be used, and `pattern-check.mjs` SHALL report a pattern that is the issue itself. The line SHALL NOT block the issue by itself: it only names where the template comes from.

#### Scenario: A valid pattern
- **WHEN** the body has `Pattern: #12`
- **THEN** the parsed issue has the pattern 12 and no problem

#### Scenario: A pattern that cannot be used
- **WHEN** the line is `Pattern: acme/api#12` or `Pattern: #12, #13`
- **THEN** the parsed issue has no pattern and names the problem

### Requirement: The pattern change is found before building
When the issue has a pattern, the build preflight SHALL look for the merged change of that issue and SHALL report, before any agent runs, a pattern that does not exist or whose change is not merged into the base branch, with the reason `inputs`. A lookup that cannot be made (no network, no access) SHALL NOT block the build; it SHALL be listed as unverified.

#### Scenario: The pattern is merged
- **WHEN** issue #12 was closed by a pull request merged into the base branch
- **THEN** the preflight passes and the files of that change are the template

#### Scenario: The pattern is not merged
- **WHEN** the pull request of #12 is open, or #12 has none
- **THEN** the issue goes to `needs-spec` with the reason `inputs` and the comment names #12 and says that its change is not merged

#### Scenario: The pattern does not exist
- **WHEN** #12 is not an issue of the repository
- **THEN** the same, saying that it does not exist

#### Scenario: The lookup fails
- **WHEN** GitHub cannot be read
- **THEN** the build goes on and the hand-off lists the pattern as not verified

### Requirement: The issue skill writes a file when the tracker is files
With `tracker: files`, `/relevo:issue` SHALL draft, check and show the issue as it does today, and after approval SHALL write `.relevo/issues/<n>.md` and commit it, instead of creating a GitHub issue. It SHALL NOT ask for a milestone, an assignee or a repository. Its separate question about `ready` SHALL remain, and applying `ready` SHALL record the hash of the text.

#### Scenario: Approved draft
- **WHEN** the person approves a draft and answers `ready`
- **THEN** the file exists and is committed, the issue is `ready` and its text hash is stored

#### Scenario: No milestone question
- **WHEN** the project is a files project
- **THEN** the skill does not ask for a milestone or an assignee

### Requirement: Updating an issue file is allowed until it is built
`/relevo:issue <n>` SHALL update the text of an issue file that is not `building`, `built`, `in-review` or shipped, and SHALL withdraw `ready` when it changes the text, after telling the person.

#### Scenario: Edit a ready issue
- **WHEN** the person updates the text of a `ready` issue
- **THEN** `ready` is withdrawn and the person is asked whether to approve it again

#### Scenario: Issue being built
- **WHEN** the issue is `building`
- **THEN** the skill refuses to edit it

### Requirement: The check warns about an issue too large for a run
The check of a draft SHALL warn, and SHALL NOT fail, when the draft has more than 10 complete `WHEN` / `THEN` scenarios. The warning SHALL say how many scenarios the draft has. Edge cases SHALL NOT count towards the 10. `issue` SHALL show the warning and propose how to split the draft into issues that can be built and checked separately; the person decides. When the person decides not to split, `issue` SHALL create the issue as it is and SHALL NOT propose the split again. The limits of a run SHALL NOT change.

#### Scenario: More than 10 scenarios
- **WHEN** a draft has 12 scenarios
- **THEN** the check warns that it has 12 and `issue` proposes how to split it

#### Scenario: The person does not split
- **WHEN** the person decides not to split a draft that was warned about
- **THEN** the issue is created as it is and the split is not proposed again

#### Scenario: Exactly 10 scenarios
- **WHEN** a draft has exactly 10 scenarios
- **THEN** the check gives no size warning

#### Scenario: Edge cases do not count
- **WHEN** a draft has 10 scenarios and 6 edge cases
- **THEN** the check gives no size warning

### Requirement: The check warns about files outside the platform
The check of a draft SHALL warn, and SHALL NOT fail, when a line of the draft asks to change a file outside the folder of the platform of the issue and no `Allow-paths:` line covers it. The warning SHALL name the file and the line and propose the `Allow-paths:` line that would cover it. `issue` SHALL write that line only when the person accepts it. The sections that only point or exclude (`Out of scope`, `Code pointers`, `Design reference`, `External inputs`), fenced code and a line that says the opposite SHALL NOT be read. The check SHALL say nothing when the platform is the root of the repository or the repository declares no platforms, and SHALL NOT report `GLOSSARY.md`, a file under `docs/adr/` or a file under `openspec/`. A path that can never be allowed (a protected path) keeps its own warning and SHALL NOT also get this one.

#### Scenario: A file outside the folder
- **WHEN** the platform `api` has the path `api/` and a scenario says the build changes `web/src/app.ts`
- **THEN** the check warns about `web/src/app.ts` and proposes `Allow-paths: web/src/app.ts`, and `issue` writes it only if the person accepts

#### Scenario: The line covers it
- **WHEN** the same draft has `Allow-paths: web/src/**`
- **THEN** the check reports nothing for that file

#### Scenario: A file inside the folder
- **WHEN** the file is under the path of the platform of the issue
- **THEN** the check reports nothing for it

#### Scenario: The platform is the root
- **WHEN** the platform has the path `.`, or the repository declares no platforms
- **THEN** the check gives no warning about outside files

#### Scenario: Documentation and the specification
- **WHEN** a line asks to change `GLOSSARY.md`, a file under `docs/adr/` or a file of `openspec/changes/`
- **THEN** the check reports nothing for it

#### Scenario: The person declines the line
- **WHEN** the person does not accept the `Allow-paths:` line
- **THEN** the issue is created without it

### Requirement: A new screen asks for a reference
`issue` SHALL ask for a reference or an approved sketch, as a warning and not as a block, when the draft is for a screen that does not exist yet and has no `Design reference` section. `issue` SHALL NOT ask when the draft changes a screen that already exists. The person may answer with a reference, with a sketch they approve, or decide to go on without one, and the issue is created in every case.

#### Scenario: A new screen with no reference
- **WHEN** a draft is for a screen that does not exist yet and has no `Design reference` section
- **THEN** `issue` asks for a reference or an approved sketch before the draft is approved

#### Scenario: The person goes on without one
- **WHEN** the person decides to go on with no reference
- **THEN** the issue is created and the question is not asked again

#### Scenario: A screen that exists
- **WHEN** the draft changes a screen that already exists
- **THEN** `issue` does not ask for a reference

#### Scenario: A reference is there
- **WHEN** the draft for a new screen has a `Design reference` section
- **THEN** `issue` does not ask for a reference

### Requirement: The tracker refuses to edit an approved issue unless told to withdraw the approval
`tracker.mjs issue-edit-body` SHALL apply the rules of `can-edit-issue`: it edits an editable issue, refuses a `ready` issue with no `go` unless `--withdraw-approval` is given, which removes `ready` before it writes, and changes nothing for any other refusal or for a body equal to the current one.

#### Scenario: A ready issue without the option
- **WHEN** `issue-edit-body` is asked to edit an issue that is `ready` with no `go`, without `--withdraw-approval`
- **THEN** it changes nothing, exits with a non-zero code and says that the issue is approved, that editing it withdraws the approval, and that the person must be asked before passing `--withdraw-approval`

#### Scenario: A ready issue with the option
- **WHEN** `issue-edit-body --withdraw-approval` edits an issue that is `ready` with no `go`
- **THEN** it removes `ready`, then writes the new body, and prints that the approval was withdrawn and that the issue is built only after it is approved again with `ready`, which the person is offered next

#### Scenario: Any other refusal
- **WHEN** `issue-edit-body` is asked to edit an issue that `can-edit-issue` refuses (`queued`, `blocked`, `go`, `building` or later), with or without `--withdraw-approval`
- **THEN** it changes nothing and names the label and the reason `can-edit-issue` gives

#### Scenario: The same text
- **WHEN** the body given to `issue-edit-body` equals the current one
- **THEN** nothing is written and no label is removed, with or without `--withdraw-approval`

#### Scenario: An editable issue
- **WHEN** `issue-edit-body` is asked to edit an issue with no lifecycle label or with `needs-spec`
- **THEN** it writes the body as before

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

### Requirement: An issue can say its route
An issue MAY carry one line `Route: direct` or `Route: pipeline`, outside fenced code. The check of the issue SHALL fail on any other value, naming the two accepted values, and on more than one `Route:` line, naming both lines. The line SHALL NOT interfere with a `Model:` line.

#### Scenario: A value that is not a route
- **WHEN** the body has `Route: fast`
- **THEN** the check of the issue fails and names `pipeline` and `direct`

#### Scenario: Two route lines
- **WHEN** the body has two `Route:` lines
- **THEN** the check of the issue fails and names both lines

#### Scenario: Route and model lines together
- **WHEN** the body has a `Route:` line and a `Model:` line
- **THEN** both apply
