# Proposal

## Why

Relevo cannot build its own issues yet: the repository has no `relevo.yml`, and no stack profile covers its Node scripts or the docs site (`website/`, Astro). Issue #331 gives the repository what `/relevo:go <n> --here` needs, so the site (#317) is built by Relevo itself.

## What Changes

- Add the `node` stack profile (`stacks/node.md`): `npm test` as the check, same sections as `vue.md`.
- Add the minimal `astro` stack profile (`stacks/astro.md`): commands and `interface: web`, plus a short Verification section; no hygiene notes (D19 stays open).
- Add `relevo.yml` with two platforms, `relevo` (stack `node`, path `.`) and `website` (stack `astro`, path `website`), `qa.rules_from` listing `CLAUDE.md` and `website/CLAUDE.md`, base branch `dev`.
- Add `website/CLAUDE.md` with the common rules of the site (created by a person, because a rules file is protected from unattended builds).
- Tests for both profiles like the five existing ones; docs in English and Spanish list the new profiles; `CHANGELOG.md` gets an `[Unreleased]` entry.

## Capabilities

### New Capabilities

### Modified Capabilities
- `platforms`: the plugin ships profiles for Node and Astro, and the repository declares its own platforms.

## Impact

- `stacks/`, `relevo.yml`, `website/CLAUDE.md`, `tests/stack-profile.test.mjs`, `tests/stack-profiles-shipped.test.mjs`, `docs/stacks*.md`, `CHANGELOG.md`.
- Out of scope: the site itself (#317 onward), the full Astro stack (D19), publishing workflows, the cloud-build secret, release 0.25.0, protecting `CLAUDE.md` at any depth.
