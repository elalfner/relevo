---
status: accepted
---

# The exemption of restricted files is by name and from a closed set

The base list only grows, except that a project can exempt by name `google-services.json` or `GoogleService-Info.plist` from its own `relevo.yml`, with `restricted_paths_allow`. Everything else, including `*-adminsdk-*.json`, cannot be exempted. An exempted name also loses the read denial of the agent.

The two files are Firebase client configuration: they hold identifiers, not secrets, and many Flutter repositories version them, so `/relevo:doctor` failed and every `go` stopped with no way out, because `restricted_paths` can only add. The exemption is opt-in (nothing changes without the key), by name and from a closed set (so `.env`, keys, `key.properties` and service accounts never need a list of exceptions to the exemption), read only from the `relevo.yml` of the repository (a profile cannot relax security), and it fails closed: if `relevo.yml` does not validate, no exemption applies.

## Considered Options

- Remove the two names from the base list: changes behavior for everyone.
- Lower the finding to `[warn]`: `go` stops through the same list, so it would unblock nothing.
- Keep the read denial for an exempted file: it needs two lists in every consumer.
- An open exemption of any base entry: a `!` in disguise.
