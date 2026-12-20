# Tasks

## 1. The decision and the comment

- [x] 1.1 `scripts/lib/edit-withdrawal.mjs`: pure decision from the payload and the live labels (none or withdraw, labels, what was edited, editor); the labels removed are shared with `plan.mjs`. Test every case of the "Editing an approved issue withdraws the approval" scenarios in `tests/edit-withdrawal.test.mjs`.
- [x] 1.2 `scripts/lib/messages.mjs`: `approval_withdrawn_on_edit` in English and Spanish, with the render values. Test the text in both languages and the missing approver in `tests/messages.test.mjs`.

## 2. The workflow

- [x] 2.1 `scripts/withdraw-on-edit.mjs`: reads the event file, the live issue and the approver over REST, removes the labels, posts the comment, and exits non-zero when either fails. Test it with a fake `gh` (changed body, same body, label change only, `building`, `needs-spec`, failing call, approver unreadable).
- [x] 2.2 `templates/workflows/relevo-queue.yml`: `issues: edited`, the `withdraw` job (`issues: write`, no secret, no `RELEVO_CLOUD_GO` condition, per-issue concurrency), `requeue` skips `edited`, the package check names the new script. Test in `tests/agent-workflow.test.mjs`.

## 3. The tracker

- [x] 3.1 `scripts/lib/tracker/edit-body.mjs` and `scripts/tracker.mjs`: `issue-edit-body` with `--withdraw-approval`, for both backends. Test each scenario of the issue and local-tracker specs.

## 4. Go

- [x] 4.1 `scripts/lib/plan.mjs`, `scripts/go-plan.mjs`: `--can-ask` and the `approve_edited` report. Test: asks when the person may approve, withdraws when they may not, withdraws without `--can-ask`, never asks on the web.
- [x] 4.2 `skills/go/SKILL.md`, `skills/issue/SKILL.md`, `skills/issue/references/update.md`: the question and the two answers; the guard and the option. Test the skill text with the documentation tests.

## 5. Status

- [x] 5.1 `scripts/lib/status-data.mjs`, `scripts/lib/status.mjs`, `scripts/lib/status-files.mjs`: approved issues whose text changed go to "Waiting on you"; an unreadable edit goes to what could not be read. Test every scenario of the status spec, a files project and a web session.

## 6. Documentation and sandbox check

- [x] 6.1 `docs/` (English and Spanish) and `CHANGELOG.md`: describe the withdrawal at edit time, `--withdraw-approval`, the question of `go` and the new `status` line; `npm test` is green.
- [x] 6.2 On `elalfner/relevo-sandbox`: the tracker verbs, the withdrawal script on a real issue and `status`, with every issue closed afterwards. Note what the workflow itself could not be tried on. Tried on 2026-12-20 from a web session on throwaway issue #230 (closed): `issue-edit-body` refused a `ready` issue without the option and changed nothing, withdrew `ready` and wrote the text with `--withdraw-approval`, changed nothing for the text it already had, and refused `queued`; `withdraw-on-edit.mjs` with the event of a real edit removed `queued` and `go`, kept `urgent`, found the approver in the timeline and posted the comment; `status` in the web session listed the edited `ready` issue under what could not be read, not as approved, and `go-plan --place local --can-ask` there withdrew with the rule of the web and asked nothing. The workflow itself was tried afterwards in real Actions, with a test copy of the `withdraw` job in the sandbox (its pull request #231, merged, with the scripts taken from this branch because the published package lacks them): editing the body of a `ready` issue with `go` removed both labels and posted the comment within 30 seconds; a `queued` issue renamed lost `queued`; a save with the same text started no run; a `building` issue edited kept its label and got no comment. The issues (#232 to #236) were closed. The event of a title-only edit carried a body change too, because the proxy of the session rewrites the body on its first write; the code was right. Not tried: the template as it is (it needs the next release), the GraphQL read of the last edit (blocked on the web), and the question of an interactive `go` in a real session.
