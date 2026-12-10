## ADDED Requirements

### Requirement: An Android autopilot review drives the app the person started
With `review.autopilot` `precheck` or `verify` in a Flutter review on Android, the agent SHALL ask the person to start the app with `lib/main_driver.dart`, end its turn, and connect to the running app with `dtd` once the person says it is up. It SHALL drive the app with `flutter_driver_command` and use `get_runtime_errors` and `hot_reload`, SHALL never pass `timeout` to the driver command, and SHALL never launch the app itself, not even when `launch_app` is enabled in the server. It SHALL audit the log from `adb logcat`, the same source as a manual review.

#### Scenario: The person starts the app
- **WHEN** a Flutter review on Android runs with `review.autopilot` `precheck` or `verify`
- **THEN** the agent asks the person to start the app with `lib/main_driver.dart`, ends its turn, and connects with `dtd` once the person says it is up

#### Scenario: Driving the app
- **WHEN** the agent drives that app
- **THEN** it uses `flutter_driver_command` for the driver commands, and `get_runtime_errors` and `hot_reload` as before

#### Scenario: Auditing the log
- **WHEN** that review audits the log
- **THEN** it reads `adb logcat`

#### Scenario: No running app
- **WHEN** `dtd` finds no running app
- **THEN** the agent asks the person to start it and drives nothing

#### Scenario: launch_app enabled
- **WHEN** `launch_app` is enabled in the server of the person
- **THEN** the agent still does not call it

## MODIFIED Requirements

### Requirement: The brief proposes the automatic walk
When `review.autopilot` is `precheck` or `verify`, the brief SHALL say, before the person tests, which checklist lines the agent walks itself and how: a browser assertion, a project command, reading code, CI or docs, or a run against a server with another configuration. Its note, in the language of `relevo.yml`, SHALL depend on the mode. With `precheck` it SHALL say that the person confirms every line and that lines about appearance are never marked automatically. With `verify` it SHALL say that the agent walks the lines first, that it marks a line automatically only when something proved it, that the person confirms the rest, and that lines about appearance are never marked automatically. The note of an `api` review does not change: there the person confirms every line.

#### Scenario: Plan shown up front
- **WHEN** a browser review with `review.autopilot` `precheck` starts
- **THEN** the brief lists each line the agent will walk with its method, and the lines left to the person

#### Scenario: Note with verify
- **WHEN** the brief of a device or browser review is shown with `verify`
- **THEN** its note says that the agent walks the lines first, that it marks a line automatically only when something proved it, that the person confirms the rest, and that lines about appearance are never marked automatically

#### Scenario: Note with precheck
- **WHEN** the same brief is shown with `precheck`
- **THEN** its note still says that the person confirms every line

#### Scenario: An api review with verify
- **WHEN** the brief of an `api` review is shown with `verify`
- **THEN** its note is unchanged and says that the person confirms every line
