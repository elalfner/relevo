## MODIFIED Requirements

### Requirement: Think hands off to issue
When the exploration and the grilling end, `think` SHALL point to `/relevo:issue` as the next step, whatever next step the invoked skills suggest on their own. When the grilling skill is launched by the person, `think` SHALL give this pointer, and the note that the settled terms stay in "To document" and that nothing was written to the repository, in the message that asks the person to launch it, because `think` may not regain control when that skill ends; that message SHALL also say that when the interview ends they are offered to save the agreement and continue with `/relevo:issue <path>` in a new conversation. It SHALL write the agreement to a file only after the person says yes or asks to keep it.

#### Scenario: Invoked skill suggests another next step
- **WHEN** `openspec-explore` suggests `/opsx:propose` as the next step
- **THEN** `think` points to `/relevo:issue` instead

#### Scenario: Keeping the agreement
- **WHEN** the person asks to keep the agreement, or says yes to the offer
- **THEN** `think` writes the file, says it is not committed, and gives `/relevo:issue <path>` in a new conversation as the next step

#### Scenario: Hand-off when the person launches the skill
- **WHEN** `think` asks the person to run a reserved grilling skill
- **THEN** the same message says that when the interview ends they are offered to save the agreement and continue with `/relevo:issue <path>` in a new conversation, and that nothing was written to the repository

## REMOVED Requirements

### Requirement: A long session can be continued in a clean chat
**Reason**: There is no reliable way to tell how long a conversation is, so the offer no longer depends on it.
**Migration**: Replaced by "The agreement can always be continued in a new conversation".

## ADDED Requirements

### Requirement: The agreement can always be continued in a new conversation
When the interview ends, whether the session is long or short, the closing message of `think` SHALL offer to save the agreement in a file outside the repository and SHALL ask a direct yes/no question that names the file. It SHALL write the file only after a direct yes. When the person says no or does not answer, it SHALL write nothing, SHALL give `/relevo:issue` in this same conversation as the next step, SHALL NOT insist and SHALL NOT recommend a new conversation.

#### Scenario: Offer in a short session
- **WHEN** the interview ends after a few turns
- **THEN** `think` offers to save the agreement, names the file and writes nothing before a yes

#### Scenario: Yes
- **WHEN** the person says yes
- **THEN** the file is written, the message says it is not committed, and the next step is `/relevo:issue <path>` in a new conversation

#### Scenario: No or no answer
- **WHEN** the person says no, or goes on without answering
- **THEN** nothing is written and the next step is `/relevo:issue` in this same conversation, with no second offer
