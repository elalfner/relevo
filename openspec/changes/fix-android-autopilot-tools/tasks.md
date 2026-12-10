# Tasks

## 1. Brief note by mode

- [x] 1.1 In `scripts/lib/review-brief.mjs` split the `autopilot` label into a `precheck` text (today's) and a `verify` text, in English and Spanish, and choose by mode for non-`api` kinds; leave the `api` notes and `off` untouched; verify with tests in `tests/review-brief.test.mjs` for `precheck`, `verify`, `off` and an `api` review in `verify`, in both languages

## 2. Review skill

- [x] 2.1 Rewrite Autopilot step 3 of `skills/review/SKILL.md`: ask the person to start the app with `lib/main_driver.dart` and end the turn, connect with `dtd` after they say it is up, drive with `flutter_driver_command`, `get_runtime_errors` and `hot_reload`, never call `launch_app`, drive nothing when `dtd` finds no app, keep the rule that `timeout` is never passed, and name `adb logcat` as the source of the audit; verify with `tests/skill-review.test.mjs` (the old tool names are gone, the new ones and the `timeout` rule are present)

## 3. Documentation

- [x] 3.1 Update the "Where it works" bullet in `docs/commands.md` and `docs/commands.es.md` to say the person starts the app and the agent connects and drives it with `flutter_driver_command`; verify that both files say the same

## 4. Integration

- [x] 4.1 Run the repository's test suite and `openspec validate fix-android-autopilot-tools --strict`
- [ ] 4.2 On an Android device or emulator with a Flutter app, run a review with `precheck` and check that the agent connects to and drives the app that you started
