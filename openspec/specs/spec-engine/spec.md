# spec-engine Specification

## Purpose

Relevo's own spec engine, the first part of working without OpenSpec installed. It archives a change with the same result as OpenSpec 2.4.1, stays inside the `openspec/` folder, reports a failed archive truthfully and needs only Node 20.19.

## Requirements

### Requirement: The archive gives the result of OpenSpec 2.4.1
`node scripts/spec.mjs archive <change> -y` SHALL leave `openspec/specs/` and `openspec/changes/archive/` byte for byte as `openspec archive <change> -y` of OpenSpec 2.4.1 does, or refuse the change where OpenSpec does.

#### Scenario: Every archived change is replayed
- **WHEN** the archived changes of this repository are replayed in date order from empty specifications, once through the engine and once through OpenSpec 2.4.1
- **THEN** after each change the two `openspec/` folders are identical byte for byte, or both refuse the change

#### Scenario: Operations apply in order
- **WHEN** a delta renames, removes, modifies and adds requirements
- **THEN** the engine applies them in the order rename, remove, modify, add and the main specification equals OpenSpec's result

#### Scenario: A clash is refused
- **WHEN** a delta modifies or removes a requirement that does not exist, or adds one that already exists
- **THEN** the engine refuses, names every clash and changes no file, where OpenSpec also stops

#### Scenario: A new capability
- **WHEN** a delta is for a capability that has no main specification yet
- **THEN** the engine creates `openspec/specs/<capability>/spec.md` with the same content OpenSpec writes

#### Scenario: The change folder is archived
- **WHEN** the archive finishes
- **THEN** the change folder is at `openspec/changes/archive/<YYYY-MM-DD>-<change>` with today's date, as OpenSpec leaves it

#### Scenario: CRLF line endings
- **WHEN** a specification has CRLF line endings
- **THEN** the result equals OpenSpec's

#### Scenario: A heading inside a fence or a comment
- **WHEN** a requirement heading is inside a fenced code block or an HTML comment
- **THEN** it is not a requirement, as in OpenSpec

#### Scenario: Names that differ only in case or spacing
- **WHEN** two requirement names differ only in case or spacing
- **THEN** the engine treats them as OpenSpec treats them

#### Scenario: Every requirement is removed
- **WHEN** a delta removes every requirement of a capability
- **THEN** the specification is retired as OpenSpec 2.4.1 retires it

#### Scenario: No change to archive
- **WHEN** the change does not exist, or is already archived
- **THEN** the engine refuses and changes nothing

#### Scenario: Ordinary metadata is read as OpenSpec reads it
- **WHEN** `.openspec.yaml` holds valid YAML that OpenSpec accepts, such as an unquoted text with punctuation or non-ASCII letters, a multi-line text, a comment that names a marker or an unknown `x-` key
- **THEN** the engine honors `skip_specs` and `retire_capabilities` as OpenSpec does

#### Scenario: Metadata that OpenSpec rejects
- **WHEN** `.openspec.yaml` sets a marker and also holds a value OpenSpec rejects, such as an empty `affected_areas:` or a list item that is not a text
- **THEN** the engine refuses where OpenSpec refuses and retires no specification

#### Scenario: Another archive runs at the same time
- **WHEN** a specification changes between the moment the engine reads it and the moment it takes the archive lock
- **THEN** no requirement is lost: the engine applies its change on the current content or refuses and changes nothing

#### Scenario: A defect of OpenSpec
- **WHEN** the contract test finds a difference that is a defect of OpenSpec
- **THEN** the engine still matches OpenSpec's output, and the defect is reported to OpenSpec

### Requirement: The engine stays inside the openspec folder
The engine SHALL never read or write outside `openspec/`, with symbolic links resolved, and SHALL respect restricted files.

#### Scenario: A path leads outside
- **WHEN** a path in the change, or a symbolic link, leads outside `openspec/`
- **THEN** the engine refuses and writes nothing

#### Scenario: A retirement through a link
- **WHEN** a specification to retire, or any folder that holds it, is reached through a symbolic link that leaves `openspec/`, even if the file links back inside
- **THEN** the engine refuses and writes and deletes nothing

#### Scenario: A restricted target
- **WHEN** a file the engine would read, write or delete is restricted, by its name or by where it resolves, including when `openspec/` itself is a link
- **THEN** the engine refuses before changing any file

### Requirement: A failed archive is reported truthfully
The engine SHALL leave `openspec/` as it was when an archive fails, or say what was changed and what is left to do.

#### Scenario: Copying the change fails
- **WHEN** the change folder cannot be renamed and the copy to the archive fails
- **THEN** the partial copy is removed, the specifications are as before and the archive can be run again

#### Scenario: Cleaning up fails after the change is archived
- **WHEN** the change has been copied or moved to the archive and removing the source or an emptied folder fails
- **THEN** the specifications and the archive are kept and the message says what is left to remove, not that nothing was archived

### Requirement: The engine needs only Node 20.19
The engine SHALL run on Node 20.19 with no npm dependency and without OpenSpec installed.

#### Scenario: Tests without OpenSpec
- **WHEN** the tests run on Node 20.19 without OpenSpec installed
- **THEN** the tests of the engine pass and the contract test is skipped with a message that says why
