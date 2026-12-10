// Is this checkout occupied for an issue? Implements "An occupied checkout stops the review" and "What occupies a checkout"
// of the review specification. Everything it reads comes through `deps`, so the rules are tested without git or a disk:
//   deps.git(args) -> stdout     deps.readState() -> { state, mtime } | null     deps.images() -> string[] (paths of the images waiting)
// Read-only: it changes nothing.
import { parseWorktrees } from './branch-worktree.mjs';

/** Exit codes of `checkout-check.mjs`. `occupied` is an answer, not a failure: the skill reads it as "stop, changing nothing". */
export const EXIT = { free: 0, occupied: 1, usage: 2 };

/** The entries of `git status --porcelain=v1 -z`: { code, path }. A rename or a copy carries its origin as a second path, which is skipped. Pure. */
export function parseStatus(raw) {
  const parts = String(raw).split('\0');
  const entries = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part.length < 4) continue;
    const code = part.slice(0, 2);
    entries.push({ code, path: part.slice(3) });
    if (code[0] === 'R' || code[0] === 'C' || code[1] === 'R' || code[1] === 'C') i += 1;
  }
  return entries;
}

/** The number of the issue a change belongs to (`42-add-cart` is 42), or null. Pure. */
export const issueOfChange = (change) => /^(\d+)-/.exec(String(change ?? ''))?.[1] ?? null;

const inside = (path, folder) => folder === '.' || folder === '' || path === folder || path.startsWith(`${folder.replace(/\/$/, '')}/`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items, max = 8) => `${items.slice(0, max).join(', ')}${items.length > max ? ` and ${items.length - max} more` : ''}`;

/**
 * What occupies the checkout for `issue`. `platformPaths` are the folders of the platforms (`.` for the root). Returns
 * { occupied, reasons, openReview } where `reasons` are plain sentences and `openReview` is the open review of another issue, if any.
 */
export function occupation({ issue, current, entries, platformPaths, state, mtime = null, images = [] }) {
  const onBranch = typeof current === 'string' && current.startsWith(`feature/${issue}-`);
  const reasons = [];
  let openReview = null;

  if (state) {
    const other = issueOfChange(state.change);
    const since = state.openedAt ?? mtime;
    if (!state.ended && !(other === String(issue))) {
      if (other) {
        openReview = { issue: other, since };
        reasons.push(`it holds the open review of issue #${other}, started ${since ?? 'at an unknown time'}; \`/relevo:review ${other} --close\` closes it, and nothing is deleted`);
      } else if (!onBranch) {
        openReview = { issue: null, since };
        reasons.push('it holds an open review that records no issue (evidence/review-state.json); remove that file yourself if that review is over');
      }
    } else if (state.ended?.how === 'pr' && other && other !== String(issue) && images.length > 0) {
      reasons.push(`the pull request of issue #${other} is open and ${plural(images.length, 'image is', 'images are')} still in evidence/ to attach (${list(images)}); attach them to it, then delete them`);
    }
  }

  if (!onBranch) {
    const tracked = entries.filter((e) => e.code !== '??' && e.path !== 'relevo.yml').map((e) => e.path);
    if (tracked.length > 0) reasons.push(`${plural(tracked.length, 'tracked file has', 'tracked files have')} uncommitted changes: ${list(tracked)}`);
    const folders = ['openspec', ...platformPaths];
    const added = entries.filter((e) => e.code === '??' && e.path !== 'relevo.yml' && folders.some((f) => inside(e.path, f))).map((e) => e.path);
    if (added.length > 0) reasons.push(`${plural(added.length, 'new file is', 'new files are')} not in git inside a platform folder or openspec/: ${list(added)}`);
  }
  return { occupied: reasons.length > 0, reasons, openReview };
}

/**
 * The whole check. `holder` is the path of another worktree that already holds `branch`. `command` is what to run to review elsewhere.
 * { status, occupied, reasons, holder, command, messages }
 */
export function checkCheckout({ issue, branch, platformPaths, deps }) {
  if (!/^\d+$/.test(String(issue ?? '')) || !branch) return { status: EXIT.usage, occupied: false, reasons: [], holder: null, command: null, messages: ['usage: checkout-check.mjs --issue <n> --branch <name>'] };
  let here;
  let current;
  let entries;
  let worktrees;
  try {
    here = deps.git(['rev-parse', '--show-toplevel']).trim();
    current = deps.git(['branch', '--show-current']).trim();
    entries = parseStatus(deps.git(['status', '--porcelain=v1', '-z', '--untracked-files=all']));
    worktrees = parseWorktrees(deps.git(['worktree', 'list', '--porcelain']));
  } catch {
    return { status: EXIT.usage, occupied: false, reasons: [], holder: null, command: null, messages: ['not inside a git repository'] };
  }
  const read = deps.readState();
  const found = occupation({ issue, current, entries, platformPaths, state: read?.state ?? null, mtime: read?.mtime ?? null, images: deps.images() });
  if (!found.occupied) return { status: EXIT.free, occupied: false, reasons: [], holder: null, command: null, messages: [] };

  const holder = worktrees.find((w) => w.branch === branch && w.path !== here)?.path ?? null;
  const command = holder ? null : `git worktree add "${here}-${issue}" ${branch}`;
  const messages = [`this checkout is occupied, so review of issue #${issue} did not start and nothing was changed:`, ...found.reasons.map((r) => `  - ${r}`)];
  messages.push(holder ? `the branch ${branch} is already checked out in ${holder}: review there` : `to review it in another folder run: ${command}`);
  return { status: EXIT.occupied, occupied: true, reasons: found.reasons, holder, command, openReview: found.openReview, messages };
}

/**
 * The open reviews of `issue` in every worktree of the clone. `deps.worktrees()` -> porcelain, `deps.stateAt(path)` -> { state, mtime } | null,
 * `deps.hasServers(path)` -> boolean. Pure but for those reads.
 */
export function openReviewsOf({ issue, deps }) {
  return parseWorktrees(deps.worktrees())
    .map((w) => ({ path: w.path, read: deps.stateAt(w.path) }))
    .filter(({ read }) => read && !read.state.ended && issueOfChange(read.state.change) === String(issue))
    .map(({ path, read }) => ({
      path,
      change: read.state.change,
      since: read.state.openedAt ?? read.mtime ?? null,
      startedStack: Boolean(read.state.started_stack ?? read.state.startedStack),
      servers: deps.hasServers(path),
    }));
}
