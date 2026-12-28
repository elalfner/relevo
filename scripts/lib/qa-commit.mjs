// The last commit that passed QA, kept in a hidden marker of a comment of the issue so that any machine can read it.
// Implements "The last commit that passed QA travels with the issue" of openspec/specs/qa-record/spec.md.
//
// The marker holds the commit identifier and nothing else: no code, findings or personal data. A comment counts only when it
// comes from a bot (the automation of Relevo) or from a person with write access, and holds exactly one valid marker.

const MARKER_RE = /^<!-- relevo:qa-commit (\{.*\}) -->[ \t\r]*$/gm;
const SHA_RE = /^[0-9a-f]{40}$/;
const ROLES = ['OWNER', 'MEMBER', 'COLLABORATOR'];

/** A record counts from a bot or a person with a role (local builds are posted by people). */
export const trusted = (comment) => comment?.user?.type === 'Bot' || ROLES.includes(comment?.author_association);

/** The hidden marker for a commit, or '' when the value is not a full commit identifier. */
export function commitMarker(commit) {
  const sha = String(commit ?? '').trim().toLowerCase();
  return SHA_RE.test(sha) ? `<!-- relevo:qa-commit ${JSON.stringify({ v: 1, commit: sha })} -->` : '';
}

/** The commit of one comment as the REST API gives it, or null. */
export function parseCommit(comment) {
  if (!trusted(comment)) return null;
  const found = [...String(comment.body ?? '').matchAll(MARKER_RE)];
  if (found.length !== 1) return null;
  try {
    const data = JSON.parse(found[0][1]);
    return data?.v === 1 && typeof data.commit === 'string' && SHA_RE.test(data.commit) ? data.commit : null;
  } catch {
    return null;
  }
}

/** The commit of the most recent valid record among the comments of an issue, or null when there is none. */
export function lastApprovedCommit(comments) {
  const valid = (Array.isArray(comments) ? comments : [])
    .map((c, i) => ({ commit: parseCommit(c), at: Date.parse(c?.created_at ?? '') || 0, i }))
    .filter((c) => c.commit);
  valid.sort((a, b) => a.at - b.at || a.i - b.i);
  return valid.length ? valid[valid.length - 1].commit : null;
}
