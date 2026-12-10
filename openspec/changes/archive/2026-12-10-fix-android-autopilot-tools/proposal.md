# Proposal

## Why

Two defects of `/relevo:review` (issue #274). The Android autopilot step names tools that the Dart and Flutter MCP server does not offer by default (`launch_app`, `connect_dart_tooling_daemon`, `flutter_driver`, `get_app_logs`), so it cannot run as written. And the brief says in `verify` that the person confirms every line, when in `verify` the person confirms only the lines that no proof marked automatically.

## What Changes

- Autopilot step 3 of `skills/review/SKILL.md` (Flutter on Android): the agent asks the person to start the app with `lib/main_driver.dart`, ends its turn, and connects to the running app with `dtd` once the person says it is up. It drives with `flutter_driver_command`, `get_runtime_errors` and `hot_reload`, and never calls `launch_app`, even when the server offers it.
- The audit of an Android autopilot review reads `adb logcat`, the same source as a manual review, instead of the log of the MCP server.
- The `autopilot` note of `scripts/lib/review-brief.mjs` depends on the mode, in both languages: `precheck` keeps "you confirm every line"; `verify` says the agent walks the lines first, marks one automatically only when something proved it, the person confirms the rest, and lines about appearance are never marked automatically. The note of an `api` review is unchanged.
- `docs/commands.md` and `docs/commands.es.md` describe driving a Flutter app on Android in the new way.
- The rule that `timeout` is never passed to the driver command stays.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `review`: how an Android autopilot review reaches the app and its log, and what the brief note says in each autopilot mode.

## Impact

- `skills/review/SKILL.md` (Autopilot, step 3), `scripts/lib/review-brief.mjs`, `docs/commands.md`, `docs/commands.es.md`.
- Tests: `tests/review-brief.test.mjs`, `tests/skill-review.test.mjs`.
- No change with `review.autopilot` `off`, for iOS, web or `api` reviews.

## Out of scope

Letting the agent read captures or the screen, and tapping by coordinates on Android.
