# Tasks

## 1. The record of the approved text

- [ ] 1.1 Library and script that build the record comment from a `labeled` event and read a trusted record from the comments of an issue, with tests (trust rules, earlier approval, text edited before the job)
- [ ] 1.2 Job in `templates/workflows/relevo-queue.yml` for `ready` applied (renamed labels included, as `init` writes them), the script in the published package, messages en and es, with tests

## 2. The check on the web

- [ ] 2.1 `go-plan` and the GitHub client give the planner whether the record matches; `planGo` follows the scenarios of the remote session, with one test per scenario
- [ ] 2.2 `skills/go/SKILL.md`: the question for `approval.edited` `unknown`, and a stop that changes nothing

## 3. The issue with no assignee

- [ ] 3.1 The planner assigns whoever asks for the build, or removes only `go`; `gather` reads whether they can be assigned; messages en and es; the run says it; a files project unchanged; tests per scenario

## 4. Documentation

- [ ] 4.1 Update the pages under `docs/` (English and Spanish) that describe the approval on the web and the issue with no assignee, and add the change to `CHANGELOG.md` as its other unreleased entries are written
