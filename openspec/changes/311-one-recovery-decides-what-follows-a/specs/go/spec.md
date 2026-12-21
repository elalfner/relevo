## REMOVED Requirements

### Requirement: A retry is refused when there is something to fix instead
**Reason**: a retry is a request to start over: with a branch it now asks a confirmation and deletes it (`recovery`).
**Migration**: a retry of an issue that is not `build-failed` is still refused.

### Requirement: A refused retry says how to recover from a specification-only branch
**Reason**: a retry no longer refuses because of a branch.
**Migration**: `/relevo:go <n> --retry` asks and deletes it.

### Requirement: A refused retry on a branch with checkpoints says to use fix
**Reason**: a retry no longer refuses because of a branch, and unfinished work is a resume, not a fix.
**Migration**: `/relevo:go <n>` resumes it.
