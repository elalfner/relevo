// What ship reads from GitHub besides the pull request: the commits since the approved head, the checks of that
// head, the workflow runs held for approval, and whether the base branch requires checks. The client is injected (`gh(args) -> stdout`) for the tests.
// Implements "Checks of the approved head count for the archive commit" and "Repositories that require checks ship
// with an App" of openspec/specs/ship/spec.md.

const SPECS_DIR = 'openspec/';
// The compare API lists at most 300 files; a longer list cannot be proven to stay inside the specifications.
const COMPARE_FILE_LIMIT = 300;

const ROLLUP_QUERY = `query($owner: String!, $name: String!, $oid: GitObjectID!) {
  repository(owner: $owner, name: $name) {
    object(oid: $oid) {
      ... on Commit {
        statusCheckRollup {
          contexts(first: 100) {
            nodes {
              __typename
              ... on CheckRun { name status conclusion }
              ... on StatusContext { context state }
            }
          }
        }
      }
    }
  }
}`;

// The fields shipDecision reads.
export const PR_FIELDS = 'number,state,isDraft,mergeable,title,author,reviews,statusCheckRollup,headRefName,headRefOid,baseRefName';

/** The open pull request of `branch` (or its latest one), as `gh pr view --json` gives it, or null when none exists. */
export function loadPr(gh, repo, branch) {
  const found = JSON.parse(gh(['pr', 'list', '--repo', repo, '--head', branch, '--state', 'all', '--json', 'number,state', '--limit', '5']));
  const open = found.find((p) => p.state === 'OPEN') ?? found[0];
  return open ? JSON.parse(gh(['pr', 'view', String(open.number), '--repo', repo, '--json', PR_FIELDS])) : null;
}

const errorText = (err) => `${err?.stderr ?? ''}\n${err?.message ?? err}`;

/**
 * True when GitHub refuses a branch-rules call because of the plan or the visibility of the repository (a private
 * repository on the free plan has no rulesets and no protection), not because of the token or a fault of its own.
 */
export function planRefusal(err) {
  const text = errorText(err);
  return /HTTP 403/.test(text) && /Upgrade to GitHub|make this repository public/i.test(text);
}

/** True when every file that changed from `baseline` to `head` is under `openspec/`, and something changed. */
export function changedOnlySpecs(gh, repo, baseline, head) {
  if (!baseline || !head || baseline === head) return false;
  const data = JSON.parse(gh(['api', `repos/${repo}/compare/${baseline}...${head}`]));
  const files = data.files ?? [];
  if (files.length === 0 || files.length >= COMPARE_FILE_LIMIT) return false;
  return files.every((f) => f.filename.startsWith(SPECS_DIR) && (!f.previous_filename || f.previous_filename.startsWith(SPECS_DIR)));
}

/** The status check rollup of one commit, in the shape `gh pr view --json statusCheckRollup` gives. */
export function commitRollup(gh, repo, oid) {
  const [owner, name] = repo.split('/');
  const data = JSON.parse(gh(['api', 'graphql', '-f', `query=${ROLLUP_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-f', `oid=${oid}`]));
  return data.data?.repository?.object?.statusCheckRollup?.contexts?.nodes ?? [];
}

/** The workflow runs of one commit that GitHub holds until a person approves them: they have no check runs yet. */
export function heldRuns(gh, repo, sha) {
  const data = JSON.parse(gh(['api', `repos/${repo}/actions/runs?head_sha=${sha}&per_page=100`]));
  return (data.workflow_runs ?? []).filter((r) => r.status === 'action_required' || r.conclusion === 'action_required');
}

/** The input of shipDecision's `baselineChecks`, or undefined when there is no baseline to compare. */
export function baselineChecks(gh, repo, baseline, head) {
  if (!baseline || !head || baseline === head) return undefined;
  const archiveOnly = changedOnlySpecs(gh, repo, baseline, head);
  return { archiveOnly, rollup: archiveOnly ? commitRollup(gh, repo, baseline) : [], oid: baseline };
}

/**
 * Whether merging into `branch` requires status checks, by a ruleset or by classic branch protection.
 * Returns { required: boolean, contexts: [names] }. A branch without protection requires none, and neither does one
 * whose rules the plan of the repository does not offer (that plan offers no classic protection either, so it is not
 * read). The classic protection comes from the summary on the branch itself, which the workflow token can read;
 * `branches/<b>/protection` needs an administration permission that token can never have. Any other failure to read
 * them is thrown: checks that exist must not be skipped because they could not be read.
 */
export function requiredChecks(gh, repo, branch) {
  const contexts = new Set();
  let required = false;
  try {
    const rules = JSON.parse(gh(['api', `repos/${repo}/rules/branches/${encodeURIComponent(branch)}`]));
    (Array.isArray(rules) ? rules : []).filter((r) => r.type === 'required_status_checks').forEach((r) => {
      required = true;
      (r.parameters?.required_status_checks ?? []).forEach((c) => contexts.add(c.context));
    });
  } catch (err) {
    if (!planRefusal(err)) throw err;
    return { required: false, contexts: [] };
  }
  const summary = JSON.parse(gh(['api', `repos/${repo}/branches/${encodeURIComponent(branch)}`]));
  const classic = summary.protection?.required_status_checks;
  if (classic?.enforcement_level && classic.enforcement_level !== 'off') {
    required = true;
    (classic.contexts ?? []).forEach((c) => contexts.add(c));
    (classic.checks ?? []).forEach((c) => contexts.add(c.context));
  }
  return { required, contexts: [...contexts] };
}
