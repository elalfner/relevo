## MODIFIED Requirements

### Requirement: Required external tools
Relevo SHALL declare its external dependencies: the OpenSpec command-line tool (Node.js 20.19 or newer), `git`, the platform toolchain, and for `review` the device bridge. It SHALL also declare the skills that `think` invokes: `openspec-explore`, `grill-with-docs`, `grilling` and `domain-modeling`. `doctor` SHALL detect each one — checking `.claude/skills`, `.agents/skills`, `~/.claude/skills`, `~/.agents/skills`, and `~/.gemini/config/skills` — and show the exact install command for what is missing. For `openspec-explore` the text that shows the command SHALL also say where each OpenSpec version writes the skill: the project's `.claude/skills` on OpenSpec 1.x, and `~/.agents/skills`, for every project on the machine, on OpenSpec 2.x, where `--scope project` keeps it in the repository. For each skill found as a folder, `doctor` SHALL also read its frontmatter and, when it sets `disable-model-invocation`, report that the person must launch it by hand; this is a notice, not a failure.

#### Scenario: Skill missing
- **WHEN** a skill that `think` invokes, such as `domain-modeling`, is not installed
- **THEN** `doctor` fails that check and shows the install command

#### Scenario: Skill reserved for the person
- **WHEN** `grill-with-docs` is installed and its frontmatter sets `disable-model-invocation`
- **THEN** `doctor` passes that check with a notice that `/grill-with-docs` must be run by hand, and does not fail

#### Scenario: Skill installed in Antigravity global folder
- **WHEN** a required skill such as `grilling` or `domain-modeling` exists in `~/.agents/skills` or `~/.gemini/config/skills`
- **THEN** `doctor` detects it as installed and reads its frontmatter for `disable-model-invocation`

#### Scenario: OpenSpec missing
- **WHEN** the OpenSpec tool is not installed
- **THEN** `doctor` fails that check and shows the install command and the Node.js requirement

#### Scenario: The OpenSpec skill is missing
- **WHEN** `openspec-explore` is not installed
- **THEN** `doctor` fails that check and its fix names `openspec init`, says that OpenSpec 2.x writes the skill into `~/.agents/skills` for every project on the machine and that `--scope project` keeps it in the repository

### Requirement: Installing dependencies is explicit
`init` MAY offer to install a missing dependency, but SHALL do so only after the person confirms the exact command, and SHALL NOT install anything silently. Relevo SHALL NOT bundle or copy third-party tools into its own repository. When the dependency is the `openspec-explore` skill, the offer SHALL say where the command writes it, so that the yes is given knowing that on OpenSpec 2.x it writes outside the repository.

#### Scenario: Offer to install
- **WHEN** `init` finds OpenSpec missing
- **THEN** it shows the command, asks for confirmation, and runs it only on a yes

#### Scenario: Declined
- **WHEN** the person declines
- **THEN** `init` continues, marks the dependency as missing, and `go` and `ship` refuse to run until it is installed

#### Scenario: Offer to install the OpenSpec skill
- **WHEN** `init` or `init --local` finds `openspec-explore` missing
- **THEN** the offer shows `openspec init` and says where the skill will be written, for OpenSpec 1.x and for 2.x, before it asks for the yes
