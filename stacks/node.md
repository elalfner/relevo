---
stack: node
commands:
  test: npm test
generated: ['coverage/**']
tools: [node, npm]
installed: []
requires_skills: []
skills:
  dev: []
  qa: []
  issue: []
  review: []
interface: none
---

# Node

## Verification

Run `test` from the folder of the platform. It is the `test` script of `package.json`, which for a project that uses the built-in runner is `node --test`. The profile has no `analyze` command: a project that lints or type-checks adds `analyze` in its own `.relevo/stacks/node.md`.

Do not claim the code works or passes tests unless you ran the command and saw the result. The command is read-only on purpose: do not use `--test-update-snapshots` or a script that rewrites files as a check. A project with dependencies must have them installed; if they are not, say so instead of installing anything new.

## Hygiene for the developer

- Write the tests with `node:test` and `node:assert/strict`, one test per scenario, named after it. A test that needs the file system or git uses a temporary folder and removes it.
- Keep a script a thin command line over a function in a library that a test can import; read the arguments, call the function, print the result and set the exit code.
- Never build a shell command from text that comes from outside the code: use `spawnSync` or `execFile` with an array of arguments, not a string for a shell.
- Do not read or write a path outside the project folder that an argument or a file named: resolve it and check that it stays inside.
- Never write a secret, a token or a personal address in code, a test or a fixture. Do not print an environment variable that may hold one.
- Do not leave a timer, a listener or an open handle that keeps the process alive after the work is done; close what you open.
- Fail with a message that names what is wrong and a non-zero exit code; do not swallow an error with an empty `catch`.
- Do not depend on the order of the tests, on the current folder, on the clock or on the machine's language: pass them in.
- Add a dependency only when the issue allows it; the scripts of this kind of project use the standard library.

## What the auditor looks for in the diff

`test` fails on a test that fails. It does **not** fail on the items below, so they are for the auditor to find by reading the diff:

- **Tests**: a scenario of the specification with no test, a test with no assertion, an assertion that is always true, a test that passes whatever the code does, a bug fix that adds no test.
- **Shell**: a command line built by joining strings with outside text; `shell: true` with an argument that comes from outside.
- **Paths**: a path from an argument or a file used without checking that it stays inside the project; a restricted file read.
- **Errors**: an empty `catch`; an exit code of 0 after a failure; an error message that hides the cause.
- **Handles**: a timer, a listener or a child process that is never closed.
- **Secrets**: a token, a key or a private address in code, a fixture or a message.
- **Dependencies**: a package added that the issue does not allow, or an install script run.
