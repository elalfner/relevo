# Tasks

## 1. The record of the approved text

- [x] 1.1 Library and script that build the record comment from a `labeled` event and read a trusted record from the comments of an issue, with tests (trust rules, earlier approval, text edited before the job)
- [x] 1.2 Job in `templates/workflows/relevo-queue.yml` for `ready` applied (renamed labels included, as `init` writes them), the script in the published package, messages en and es, with tests

## 2. The check on the web

- [x] 2.1 `go-plan` and the GitHub client give the planner whether the record matches; `planGo` follows the scenarios of the remote session, with one test per scenario
- [x] 2.2 `skills/go/SKILL.md`: the question for `approval.edited` `unknown`, and a stop that changes nothing

## 3. The issue with no assignee

- [x] 3.1 The planner assigns whoever asks for the build, or removes only `go`; `gather` reads whether they can be assigned; messages en and es; the run says it; a files project unchanged; tests per scenario

## 4. Documentation

- [x] 4.1 Update the pages under `docs/` (English and Spanish) that describe the approval on the web and the issue with no assignee, and add the change to `CHANGELOG.md` as its other unreleased entries are written

## 5. Review corrections [Iteration 1]

- [x] 5.1 Integrate origin/dev (the Route line and the Direct build, #368) into the branch and resolve the conflicts in scripts/lib/plan.mjs, skills/go/SKILL.md and tests/plan.test.mjs keeping both behaviours
- [x] 5.2 Test: an approved issue with a Route line and no assignee is assigned and keeps its route

## 6. Review corrections [Iteration 2]

- [x] 6.1 Keep the answer of GitHub (status and message) when the read of a dependency in another repository fails, and say it in the report and in the comment of the blocked issue, in every language
- [x] 6.2 Test: the notice of an unreadable dependency carries the status and message of GitHub, on one bounded line

## 7. Review corrections [Iteration 3]

- [x] 7.1 Test: go-plan resumes a failed build on the web by the hash of its branch: an unchanged text starts although the issue changed after ready, and a changed text is refused
- [x] 7.2 Test: the go skill says that a stop on a failed build runs nothing more, deletes no branch and changes no label

## 8. Review corrections [Iteration 4]

- [x] 8.1 In scripts/lib/plan.mjs, never start in the cloud a queued or blocked issue with no assignee that nobody can be given: keep its labels, post no comment when there is no asker, and remove only go when it is there
- [x] 8.2 Test: in tests/plan.test.mjs, a go refused for the assignee and then evaluated again by the queue builds nothing; correct the two tests that expect a start with no assignee
