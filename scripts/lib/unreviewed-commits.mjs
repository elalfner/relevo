// Which commits of a branch never passed QA. Implements "Synchronise with the base branch first" of openspec/specs/review/spec.md.
//
// Every commit after the recorded one counts, whatever its content, except a merge of the base that git alone would have made
// (or whose only difference from it is in generated files). A merge resolved by hand counts. Git is injected so the rules are
// testable in a throwaway repository.

import { matchesGlob } from './protected-paths.mjs';

const lines = (r) => String(r.stdout ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

/**
 * run        (...args) => { status, stdout } for git; must not throw on a non-zero exit
 * base       ref of the base branch, e.g. `origin/dev`
 * approved   the recorded commit, or null
 * generated  globs of generated files (`integration.generated`)
 *
 * Returns { run, reason, commits }. `run` is true when the gate and the lenses must run before the person tests:
 *   reason `no-record`   there is no usable record: none, or it names a commit that is not in the history of the branch
 *   reason `unreviewed`  `commits` lists the commits after the record that count
 *   reason `none`        nothing counts, so no QA agent is launched
 */
export function unreviewedCommits({ run, base, approved, generated = [] }) {
  const sha = String(approved ?? '').trim();
  const usable = /^[0-9a-f]{40}$/.test(sha)
    && run('cat-file', '-e', `${sha}^{commit}`).status === 0
    && run('merge-base', '--is-ancestor', sha, 'HEAD').status === 0;
  if (!usable) return { run: true, reason: 'no-record', commits: [] };
  // Only the line of the branch itself: what a merge brought in from the other side is judged through the merge commit.
  const commits = lines(run('rev-list', '--first-parent', '--reverse', `${sha}..HEAD`));
  const counted = commits.filter((c) => !isBaseMerge({ run, base, commit: c, generated }));
  return { run: counted.length > 0, reason: counted.length > 0 ? 'unreviewed' : 'none', commits: counted };
}

/** Is it a merge of the base that is clean, or differs from the clean one only in generated files? Anything unsure is false. */
function isBaseMerge({ run, base, commit, generated }) {
  const parents = lines(run('rev-list', '--parents', '-n', '1', commit))[0]?.split(' ').slice(1) ?? [];
  if (parents.length !== 2) return false;
  if (run('merge-base', '--is-ancestor', parents[1], base).status !== 0) return false;
  const merged = run('merge-tree', '--write-tree', parents[0], parents[1]);
  const tree = lines(merged)[0];
  if (!/^[0-9a-f]{40,64}$/.test(tree ?? '')) return false;
  const own = lines(run('rev-parse', `${commit}^{tree}`))[0];
  if (own === tree) return true;
  const changed = run('diff-tree', '-r', '--name-only', tree, own);
  if (changed.status !== 0) return false;
  return lines(changed).every((f) => generated.some((g) => matchesGlob(f, g)));
}
