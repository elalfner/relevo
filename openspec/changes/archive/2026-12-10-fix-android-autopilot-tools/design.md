# Design

## Context

With the default configuration of the Dart and Flutter MCP server (checked with server 1.2.2, Dart 3.14.0) `launch_app` and `get_app_logs` are not offered, and `connect_dart_tooling_daemon` and `flutter_driver` are not tool names. The tools that exist are `dtd` (list and connect), `flutter_driver_command`, `get_runtime_errors` and `hot_reload`. The brief note is one fixed string per language for every device or browser review.

## Decisions

### D4. These fixes ship apart from the screen reading change
They are defects today, whatever happens with the rule on captures. Discarded: one issue for both.

### D9. The note of the brief depends on the autopilot mode
In `verify` the person confirms only the lines that were not marked automatically, as the specification of `review` says. Discarded: keeping one fixed note for both modes. Implementation: replace the `autopilot` label with `autopilotPrecheck` (today's text) and `autopilotVerify`; `reviewBrief` picks by mode for non-`api` kinds. The `api` labels do not change.

### D13. The person starts the app on Android, and the audit reads `adb logcat`
It works with the default configuration of the server and leaves one source for the log, as on iOS. Discarded: asking each project to enable `launch_app` and `get_app_logs`.

## Constraints

- C5: `timeout` is never passed to the driver command.

## Risks

- `dtd` finds no running app: the agent asks the person to start it and drives nothing; it never launches the app itself.
- The audit step already pipes `adb logcat -d` into `review-state.mjs audit`; step 3 only stops naming another source.
