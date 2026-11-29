# Design

## Context

See proposal.md - Why. The table in `scripts/lib/next-step.mjs` gives `command`, `who` and a hint per state; `needs-spec`, `build-failed`, `building` and `in-review` have variants. Three existing tests constrain the shape of the cover:

- `tests/cover.test.mjs` takes the text after the last `<details>` as the section about the logo.
- `tests/readme-sync.test.mjs` compares, per section, the count of table rows, list items and links in both languages.
- The same file reads any table row whose second cell is a `/relevo:` command as a row of the command table.

## Goals / Non-Goals

**Goals:** a short closed block whose commands cannot drift from the table.

**Non-Goals:** generating the README from the code; changing the table, the guide or the WHO words.

## Decisions

**Place and form.** A `<details>` (without `open`) between the `</table>` of the cards and the next `##` heading, with no heading of its own. A bullet list, not a table: it cannot be mistaken for the command table by the parity test, and it does not look like a copy of the guide's table.

**Line format.** `` - `<state>`[, condition]: `<command>` · <who> `` and, for `needs-reviewer`, words saying there is no command in place of the command. The command is the only `/relevo:` code span of the line, written with `<n>`. Titles: "What comes next at each step" and "Qué sigue en cada paso". Order: the order of the guide's table.

**Which variant a line shows.** The default one, which is what `nextStep()` returns with no reason: `build-failed` shows `/relevo:fix <n>` (the line says "when QA rejected the work"), `in-review` shows `/relevo:review <n>` ("to continue"), `needs-spec` shows `/relevo:issue <n>`. Listing every variant was discarded: it repeats the guide and breaks one line per hand-off.

**Which states are hand-offs.** The states where a person acts. The four waits get no line, as the issue says. `closed`, the marks `urgent`, `go` and `local`, and the variant of `building` for a lost runner get no line either: the first four ask nothing of anyone, and the issue lists `building` among the waits.

**Who.** The words of the table (`WHO`), so `pr-open` says "whoever merges" / "quien fusiona" and its line adds that someone other than the author approves first. The guide says "the approver" for that row; aligning the two is outside this change.

**Other shortcuts of the table.** `ready` also allows the label `relevo:go`, and `draft` suggests `/relevo:think` for a vague idea. The lines keep to the command; the guide has the rest.

**Test.** In `tests/docs-claims.test.mjs`, next to the check of the guide: cut each cover between the cards' `</table>` and the next `## `, require a `<details>`, and parse the list. Keep the list of hand-off states in the test, and derive command and role from `nextStep({ state, issue: 7 })`, replacing `7` with `<n>`; the role is the words in parentheses of `line`, so `WHO` needs no export. Also require that every state of `NEXT_STEP_STATES` is either in the hand-off list or in an explicit list of those with no line, so a new state cannot pass unnoticed.

## Risks / Trade-offs

- [The `build-failed` line shows one of several commands] → it states its case and the guide link covers the rest.
- [The condition words of a line can drift from the table's hints] → only command and role are tested; the wording stays free, as in the other cover tests.
