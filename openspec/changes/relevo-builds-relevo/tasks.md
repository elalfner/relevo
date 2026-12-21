# Tasks

## 1. Profiles

- [x] 1.1 Create `stacks/node.md` with the sections of `vue.md`
- [x] 1.2 Create `stacks/astro.md`, minimal, `interface: web`

## 2. Configuration

- [x] 2.1 Create `website/CLAUDE.md` with the common rules of the site
- [x] 2.2 Create `relevo.yml` from the template; validate it with `validate-config.mjs`

## 3. Tests and docs

- [x] 3.1 Cover both profiles in `stack-profile.test.mjs` and `stack-profiles-shipped.test.mjs`, and the repository `relevo.yml`
- [x] 3.2 List the profiles in `docs/stacks.md` and `docs/stacks.es.md` (and other places that list them)
- [x] 3.3 Add the `[Unreleased]` entry to `CHANGELOG.md`

## 4. Verify

- [x] 4.1 Run `npm test` and `openspec validate relevo-builds-relevo --strict`
