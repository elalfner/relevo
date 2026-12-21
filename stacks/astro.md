---
stack: astro
commands:
  analyze: npx --no-install astro check
  test: npm run build
generated: ['dist/**', '.astro/**']
tools: [node, npm]
installed: [node_modules]
requires_skills: []
skills:
  dev: []
  qa: []
  issue: []
  review: []
interface: web
---

# Astro

## Verification

Run the commands of this profile from the folder of the platform (`website/` in this repository): `analyze` is `astro check`, and `test` is `npm run build`, which builds the static site and fails on a broken page, content entry or import. They use the versions pinned in the project (`npx --no-install`), so the dependencies must be installed; if they are not, say so instead of installing anything new. If the folder of the platform does not exist yet, there is nothing to run: say so.

Do not claim the site type-checks or builds unless you ran the commands and saw the result. Both are read-only apart from the `dist/` folder of the build, which is generated and is left out of the review.
