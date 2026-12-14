# Spec Delta

## MODIFIED Requirements

### Requirement: Required external tools
Relevo SHALL declare its external dependencies: the OpenSpec command-line tool (Node.js 20.19 or newer), `git`, the platform toolchain, and for `review` the device bridge. It SHALL also declare the skills that `think` invokes: `openspec-explore`, `grilling` and `domain-modeling`. `doctor` SHALL detect each one — checking `.claude/skills`, `.agents/skills`, `~/.claude/skills`, `~/.agents/skills`, and `~/.gemini/config/skills` — and show the exact install command for what is missing. For `openspec-explore` the text that shows the command SHALL also say where each OpenSpec version writes the skill: the project's `.claude/skills` on OpenSpec 1.x, and `~/.agents/skills`, for every project on the machine, on OpenSpec 2.x, where `--scope project` keeps it in the repository. For each skill found as a folder, `doctor` SHALL also read its frontmatter and, when it sets `disable-model-invocation`, report that the person must launch it by hand; this is a notice, not a failure.

#### Scenario: Skill missing
- **WHEN** a skill that `think` invokes, such as `domain-modeling`, is not installed
- **THEN** `doctor` fails that check and shows the install command

#### Scenario: Skill reserved for the person
- **WHEN** `grilling` is installed and its frontmatter sets `disable-model-invocation`
- **THEN** `doctor` passes that check with a notice that `/grilling` must be run by hand, and does not fail

#### Scenario: The old skill is not required
- **WHEN** `grill-with-docs` is not installed
- **THEN** `doctor` does not report it and `init` does not offer to install it

#### Scenario: Skill installed in Antigravity global folder
- **WHEN** a required skill such as `grilling` or `domain-modeling` exists in `~/.agents/skills` or `~/.gemini/config/skills`
- **THEN** `doctor` detects it as installed and reads its frontmatter for `disable-model-invocation`

#### Scenario: OpenSpec missing
- **WHEN** the OpenSpec tool is not installed
- **THEN** `doctor` fails that check and shows the install command and the Node.js requirement

#### Scenario: The OpenSpec skill is missing
- **WHEN** `openspec-explore` is not installed
- **THEN** `doctor` fails that check and its fix names `openspec init`, says that OpenSpec 2.x writes the skill into `~/.agents/skills` for every project on the machine and that `--scope project` keeps it in the repository
