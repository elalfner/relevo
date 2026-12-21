# Relevo website

Rules of the documentation site in this folder (Astro and Starlight). The common rules of the repository are in the `CLAUDE.md` at the root; QA reads both files.

## Content

- Write in clear, plain English, and keep every page of the site available in Spanish when the site is bilingual; the two languages stay in step.
- Documentation pages describe what Relevo does today. Do not describe a command, option or file that does not exist in the plugin.
- Do not name a person, a customer or a private project in a page, an example or an image.
- Never put a secret, a token or a private address in a page, an example or a configuration file.

## Build

- The site is static: `npm run build` in `website/` must pass, and `astro check` must report no error.
- Keep dependencies few. Add one only when the issue allows it, and commit the lock file with it.
- Do not commit `dist/`, `.astro/` or `node_modules/`.

## Interface

- Every image has a text alternative, every page has one `h1`, and headings do not skip levels.
- The pages work at phone width and in light and dark colour schemes, and the text keeps a readable contrast.
- Internal links are relative to the site and are checked by the build; an external link names its destination.

## Pull requests

- No attribution in commits or pull requests (see the root `CLAUDE.md`).
