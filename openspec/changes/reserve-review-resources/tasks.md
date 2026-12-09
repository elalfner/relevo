# Tasks

## 1. Reservations library and script

- [x] 1.1 Add `scripts/lib/reservations.mjs` and `scripts/reservations.mjs` (`check`, `reserve`, `release`, `take`) on top of the open reviews of the clone; verify with unit tests for held, free, ended review, missing folder, unreadable state (exit 3) and different devices with no conflict, using made-up project names
- [x] 1.2 Record `reservations` and the `retest` mark in `review-state.mjs`/its library; `take` returns confirmed lines to pending and discards the audit, `reopen` and `show` print the mark; verify with tests that a take without the explicit flag changes nothing and that the mark clears when the lines pass again

## 2. Review skill

- [x] 2.1 Update `skills/review/SKILL.md` preflight and step 2: check and reserve the device before install, launch or `logcat -c`, check ports before `extra-server.mjs start`, check the instance for a backend review, ask on a held one, run `take` only after a yes, say the retest mark on resume and on each message, release at `end`/`--close`; verify with the skill-text tests the repository uses for its skills and by reading the order of the steps
- [x] 2.2 Document it in the review reference/docs, with made-up names only; verify the documented commands run as written

## 3. Go and glossary

- [x] 3.1 Make `go` check the instance without stopping and add the "instance was in use" line to the build report; verify with a test of the report text
- [x] 3.2 Add the **Reservation** entry to `GLOSSARY.md` exactly as written in the issue, under its heading after the existing ones; verify with `git diff GLOSSARY.md` showing only that entry

## 4. Integration

- [ ] 4.1 Run the repository's test suite and `openspec validate reserve-review-resources --strict`; with one emulator start two app reviews and confirm that the second stops before clearing the log
