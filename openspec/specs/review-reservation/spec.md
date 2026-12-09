# review-reservation Specification

## Purpose

Keeps two open reviews of the same clone from disturbing each other through what the machine cannot share: a device, a port or a local instance of a backend. A reservation is the claim an open review has on such a thing.

## Requirements

### Requirement: An open review reserves what it uses
An open review SHALL reserve the device it tests on, the port of each server it starts and the local instance it relies on. Reservations SHALL be read from every worktree of the clone, and SHALL need no configuration.

#### Scenario: A reservation is visible from another worktree
- **WHEN** a review of issue A is open in one worktree and a review of issue B starts in another worktree of the same clone
- **THEN** the review of B sees what the review of A reserved

### Requirement: A reserved device is never taken without a yes
When a review needs a device that an open review of another issue holds, it SHALL stop before installing, launching or clearing anything, SHALL say which issue holds it and since when, and SHALL offer to use another device or to take this one.

#### Scenario: The device is held
- **WHEN** a review needs a device that an open review of another issue holds
- **THEN** it stops before installing, launching or clearing the log, names the issue and since when, and offers another device or taking this one

#### Scenario: Different devices
- **WHEN** two open reviews need different devices and no local instance
- **THEN** neither is stopped

### Requirement: Taking a reservation marks the other review
When the person answers yes to taking a device or a local instance, the review that held it SHALL be marked to be tested again, and SHALL say so the next time it is resumed or receives a message. Its confirmed lines SHALL go back to pending and its audit SHALL be discarded.

#### Scenario: The person takes the device
- **WHEN** the person answers yes to taking the device
- **THEN** the other review is marked to be tested again

#### Scenario: The marked review is resumed
- **WHEN** a review marked to be tested again is resumed or receives a message
- **THEN** it says that its device or instance was taken, its confirmed lines are pending and its audit is discarded

#### Scenario: Nothing without a yes
- **WHEN** the person does not answer yes
- **THEN** nothing of the other review is discarded

### Requirement: A held port is never taken
When a review needs a port that an open review holds, it SHALL say which issue holds it and ask for another port. A port SHALL never be taken from another review, and a server that this review did not start SHALL never be stopped.

#### Scenario: The port is held
- **WHEN** a review needs a port that an open review holds
- **THEN** it says which issue holds it and asks for another port, and stops no server

### Requirement: A held local instance stops a backend review
When a backend review needs the local instance that an open review holds, it SHALL stop, say which issue holds it and since when, and ask. Relevo SHALL know nothing specific to one backend.

#### Scenario: The instance is held
- **WHEN** a backend review needs the local instance that an open review holds
- **THEN** it stops, says which issue holds it and since when, and asks

### Requirement: A reservation is free when its review stops being open
What a review reserved SHALL be free as soon as the review stops being open, and when the folder of the review no longer exists. A review whose session ended without closing it SHALL keep its reservation, and the message SHALL show since when and how to close it.

#### Scenario: The review ends
- **WHEN** a review stops being open
- **THEN** what it had reserved is free

#### Scenario: The folder is gone
- **WHEN** the folder of the review that holds a reservation no longer exists
- **THEN** the reservation is free

#### Scenario: The session ended without closing
- **WHEN** the session of the review that holds something ended without closing it
- **THEN** it stays reserved, and the message shows since when and how to close it

### Requirement: Unreadable reservations are never assumed free
When the reservations cannot be read, the review SHALL say so and ask before touching a device, a port or an instance.

#### Scenario: Reservations cannot be read
- **WHEN** the reservations cannot be read
- **THEN** the review says so and asks before touching a device, a port or an instance
