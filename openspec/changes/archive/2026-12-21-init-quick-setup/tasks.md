# Tasks

## 1. Stack detection

- [x] 1.1 Add a pure detection function (shipped stacks, other stacks by `pyproject.toml`, `go.mod`, `Cargo.toml`, `Gemfile`, `pom.xml`, several stacks by folder) and expose it from `scripts/init.mjs`
- [x] 1.2 Tests in `tests/init.test.mjs` for each detection scenario

## 2. Defaults and empty team

- [x] 2.1 Build the answers file with the quick-setup defaults (team empty, `review.mode: none`, language, agent `claude`, limits by credential) and check `relevo.yml` validates
- [x] 2.2 Make `doctor.mjs` and `status.mjs` raise no warning for an empty team with `review.mode: none`; add tests
- [x] 2.3 Update `afterInit` in `scripts/lib/next-step.mjs` if its closing step changes

## 3. The flow

- [x] 3.1 Rewrite `skills/init/SKILL.md`: quick setup (confirmation, one summary, one yes, stage lines, commit of created paths only, push, branch rules, `doctor`, one fix pass, "Assumed values", "what is left to you") and `--full` with today's questions
- [x] 3.2 Make the summary name the installs with commands, `~/.agents/skills`, the commit, the push and the read denials; note that optional skills need `--full`
- [x] 3.3 Push-refused fallback to the manual path

## 4. Docs and records

- [x] 4.1 Update `docs/get-started.md`, `docs/get-started.es.md`, `docs/configuration.md` and `docs/configuration.es.md`
- [x] 4.2 Add the three glossary entries to `GLOSSARY.md` exactly as the issue words them
- [x] 4.3 Add the ADR "`init` finishes on its own" in `docs/adr/`

## 5. Verify

- [x] 5.1 Run the test suite and `openspec validate init-quick-setup`
