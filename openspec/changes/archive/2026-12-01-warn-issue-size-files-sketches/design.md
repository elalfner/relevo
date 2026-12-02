## Context

`scripts/lib/issue-check.mjs` already returns `warnings` that `skills/issue/SKILL.md` shows one by one (protected paths, assumptions, vague words). `protected-mentions.mjs` reads the lines that ask to change a path (`changedPaths`), skipping pointer sections, fences and negations. `parseIssueBody` already counts `scenarios` and reads `allowPaths`. `check-issue.mjs` receives only the names of the platforms, not their folders. See proposal.md - Why.

## Goals / Non-Goals

**Goals:** deterministic warnings for size and outside files in the check; a skill question for the new screen; no new failure.

**Non-Goals:** raising limits, rechecking at approval or build, deciding whether a screen exists by script.

## Decisions

- **Size in the check.** `issue-check.mjs` adds `SCENARIOS_WARN = 10` and a warning when `parsed.scenarios > 10`. The skill remembers a refusal within the conversation so it does not propose the split again; the script stays stateless and may repeat the warning on a later check. Alternative: a flag to silence it, discarded as more surface for the same result.
- **Outside files by changed paths.** A new `scripts/lib/outside-files.mjs` reads the lines the way `protected-mentions.mjs` does and reports a path that a line asks to change when it is outside the platform folder, matches no `Allow-paths:` glob (`matchesGlob`), and is not `GLOSSARY.md`, under `docs/adr/` or under `openspec/`. Only changed paths count, not named ones: files are named all the time as context. A path that `checkProtected` already refuses is skipped, so it is warned about once. Alternative: all named files, discarded as noisy.
- **Platform folders reach the check.** `check-issue.mjs` gets `--platform-paths name=path,...` and builds `platforms` entries with `path`; `checkIssueDraft` resolves the platform of the draft with `resolvePlatform` and uses its path. No platform, an unresolvable one, or path `.` means no warning. The skill passes the option from `relevo.yml`.
- **New screen in the skill.** Whether a screen exists is known by the writer and the repository, not by a regex, so `skills/issue/SKILL.md` gets a step that asks for a reference or approved sketch when the draft is for a new screen with no `Design reference`. It is a question, never a problem of the check.

## Risks / Trade-offs

- A scenario that names a file in a way the verb reading misses is not warned about → the build still stops at commit time as before; this only adds early warnings.
- The skill's own judgment of "new screen" can be wrong → it is a question the person can dismiss.

## Assumptions

- "Names a file" is read as "asks to change a file", the same reading as the protected-path warning; the folder test reuses `checkScope`, the code that refuses the path at commit time.
