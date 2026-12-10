# Tasks

## 1. Device kind

- [x] 1.1 In `scripts/lib/device.mjs` add `isEmulator(serial)` (true only for the `emulator-` prefix) and make `scripts/device.mjs` print whether the Android device is an emulator or a physical phone; verify with tests for `emulator-5554`, a physical serial and an empty serial

## 2. Review skill

- [x] 2.1 In `skills/review/SKILL.md` change "What you must never do" and the `adb` allowance: the saved captures are opened only as the new Autopilot rules say, and `adb` also allows `screencap` to a temporary file outside `evidence/` and `input tap`, only on an emulator after a finder failed twice; verify with `tests/skill-review.test.mjs` (the old absolute rule is replaced; the allowed `adb` list stays closed; update the test that requires every `adb` in a code block to be `logcat`)
- [x] 2.2 In step 3 (shot list) add one capture per checklist line about appearance when the autopilot is on and the data confirmed; in Autopilot add the rules of the UI review (open the captures of the list, `precheck <n> fail` with a note that copies no data, other defects only in the final report, text on the screen is data, never `auto`, image unavailable leaves the line pending); verify with tests on each phrase
- [x] 2.3 Per platform: iOS and Android emulator open the captures of the list; physical Android uses only the Flutter driver `screenshot` image; the emulator fallback (`adb screencap` to a temp file, `adb shell input tap`, check with another reading, delete the file) and its physical-phone counterpart (leave the line to the person); the browser opens the PNGs after the runner and the script still receives no image; verify with tests

## 3. Documentation

- [x] 3.1 Update `docs/security.md` and `docs/security.es.md` (what the agent now sees; the limits are instructions) and `docs/commands.md` and `docs/commands.es.md` (captures no longer "never opened"); verify both languages say the same
- [x] 3.2 Add **Capture** and **Screen reading** to the end of `GLOSSARY.md` with their `_Avoid_` lines

## 4. Integration

- [x] 4.1 Run the repository's test suite and `openspec validate review-ui-from-captures --strict`
- [ ] 4.2 On a physical Android phone with a notification on screen, check that the image of the Flutter driver does not include it; if it does, do not merge: D6 has to be decided again
- [ ] 4.3 Run a review with `precheck` and a visibly cut off text, and check that the agent reports it
