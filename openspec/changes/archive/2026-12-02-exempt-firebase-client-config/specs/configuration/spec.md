## MODIFIED Requirements

### Requirement: Restricted paths setting
`relevo.yml` SHALL accept `restricted_paths`, a list of paths or globs that is empty by default. Its entries are added to the base list of restricted files and can never remove one, except through `restricted_paths_allow`. A path in the list SHALL be relative to the repository, and an absolute path or a path that leaves the repository SHALL be rejected.

`relevo.yml` SHALL also accept `restricted_paths_allow`, a list of names that is empty by default and accepts only `google-services.json` and `GoogleService-Info.plist`. A name in it SHALL be taken out of the whole list of restricted files, at any depth. Any other value, including `.env`, private keys and certificates, `key.properties`, credential files and `*-adminsdk-*.json`, SHALL fail validation and the message SHALL name the setting and the entry. Only the `relevo.yml` of the repository SHALL be read for it: a stack or platform profile cannot exempt a name. When `relevo.yml` does not validate, no exemption SHALL apply.

#### Scenario: Default
- **WHEN** the file does not set it
- **THEN** only the base list applies

#### Scenario: A project adds its own
- **WHEN** `restricted_paths` lists `infra/prod.tfvars`
- **THEN** that file is restricted in addition to the base list

#### Scenario: A project tries to lift a base entry
- **WHEN** `restricted_paths` or a profile of the repository names `.env` in a way that would allow it
- **THEN** `.env` stays restricted and validation reports that the base list cannot be reduced

#### Scenario: Invalid value
- **WHEN** an entry is `/etc/passwd` or `../outside`
- **THEN** validation fails and names the setting and the entry

#### Scenario: A project exempts the Firebase client file
- **WHEN** `restricted_paths_allow` is `[google-services.json]`
- **THEN** `google-services.json` is not restricted at any depth and `GoogleService-Info.plist` still is

#### Scenario: Empty or absent exemption
- **WHEN** `restricted_paths_allow` is empty or absent
- **THEN** both names stay restricted

#### Scenario: A value outside the closed set
- **WHEN** `restricted_paths_allow` holds `.env`, `key.properties` or `my-app-firebase-adminsdk-abc12-0123456789.json`
- **THEN** validation fails and names `restricted_paths_allow` and the entry, and nothing is exempted

#### Scenario: relevo.yml does not validate
- **WHEN** `relevo.yml` has an error anywhere and lists `google-services.json` in `restricted_paths_allow`
- **THEN** no exemption applies, and the entries of `restricted_paths` keep applying

#### Scenario: A profile cannot exempt
- **WHEN** a stack or platform profile declares `restricted_paths_allow`
- **THEN** it is ignored

#### Scenario: The location still counts
- **WHEN** the name is exempted and the file is `android/secrets/google-services.json`
- **THEN** it stays restricted, because the `secrets/` folder is restricted as a whole
