// The folder of an issue. Implements "The folder of an issue" and "A new worktree runs the setup command" of the issue-folder specification.
// `resolveFolder` answers where `review`, `fix` and `ship` work; `createIssueFolder` makes the worktree when the answer is `create`.
// Everything that touches the machine is injected:
//   deps.git(args, cwd?) -> stdout (throws when git fails)   deps.stateAt(folder)   deps.hasServers(folder)   deps.images(folder)   deps.exists(path)
import { checkCheckout, openReviewsOf } from './checkout-check.mjs';
import { parseWorktrees } from './branch-worktree.mjs';
import { branchRef, localRefs } from './base-ref.mjs';
import { worktreePath } from './worktree-path.mjs';

/** Exit codes of `issue-folder.mjs`. `exists`, `install` and `setup` are stops that say why. */
export const EXIT = { ok: 0, failed: 1, usage: 2, exists: 3, install: 5, setup: 6 };

const usage = (message) => ({ status: EXIT.usage, folder: null, how: null, messages: [message] });

/**
 * Where does the issue live? { status, folder, how, here, reasons, messages } with `how`:
 *   `current`  this checkout (it holds the branch, or it is free)
 *   `holder`   another folder of the clone that holds the branch or the open review of the issue
 *   `create`   no folder, and this checkout is occupied: `reasons` say by what
 * Read-only.
 */
export function resolveFolder({ issue, branch, platformPaths, deps }) {
  if (!/^\d+$/.test(String(issue ?? '')) || !branch) return usage('usage: issue-folder.mjs resolve --issue <n> --branch <name>');
  let here;
  let porcelain;
  try {
    here = deps.git(['rev-parse', '--show-toplevel']).trim();
    porcelain = deps.git(['worktree', 'list', '--porcelain'], here);
  } catch {
    return usage('not inside a git repository');
  }
  const worktrees = parseWorktrees(porcelain);
  const done = (folder, how, extra = {}) => ({ status: EXIT.ok, folder, how, here, reasons: [], messages: [], ...extra });
  const holder = worktrees.find((w) => w.branch === branch);
  if (holder) return done(holder.path, holder.path === here ? 'current' : 'holder');
  const open = openReviewsOf({ issue, deps: { worktrees: () => porcelain, stateAt: deps.stateAt, hasServers: deps.hasServers } })[0];
  if (open) return done(open.path, open.path === here ? 'current' : 'holder');
  const checked = checkCheckout({
    issue, branch, platformPaths,
    deps: { git: (args) => deps.git(args, here), readState: () => deps.stateAt(here), images: () => deps.images(here) },
  });
  if (checked.status === 2) return usage(checked.messages[0]);
  if (!checked.occupied) return done(here, 'current');
  return done(worktreePath(worktrees[0]?.path ?? here, issue), 'create', { reasons: checked.reasons });
}

const firstLine = (err) => {
  const lines = String(err.stderr ?? err.message).trim().split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^(fatal|error):/.test(l)) ?? lines.at(-1) ?? 'git failed';
};

/**
 * Make the worktree of the issue on its branch, install its dependencies and run the setup command of the project. On any stop the new
 * worktree is removed (nothing was done in it) and no marker is left. `dependencies`, `setup` and `mark` are injected like in go-worktree.mjs.
 * { status, worktree, messages }
 */
export function createIssueFolder({ issue, branch, config, deps }) {
  if (!/^\d+$/.test(String(issue ?? '')) || !branch) return { ...usage('usage: issue-folder.mjs create --issue <n> --branch <name>'), worktree: null };
  let main;
  try {
    main = parseWorktrees(deps.git(['worktree', 'list', '--porcelain']))[0]?.path;
    if (!main) throw new Error('none');
  } catch {
    return { ...usage('not inside a git repository'), worktree: null };
  }
  const worktree = worktreePath(main, issue);
  if (deps.exists(worktree)) {
    return { status: EXIT.exists, worktree, messages: [`${worktree} already exists and does not hold ${branch}: it is not the folder of this issue. Look at what it holds before you remove it (git worktree remove "${worktree}")`] };
  }
  const remove = () => {
    try {
      deps.git(['worktree', 'remove', '--force', worktree], main);
      return null;
    } catch (err) {
      return `could not remove ${worktree}: ${firstLine(err)}; run git worktree remove --force "${worktree}"`;
    }
  };
  try {
    deps.git(['worktree', 'prune'], main);
    const local = localRefs(config);
    if (!local) {
      try {
        deps.git(['fetch', 'origin', branch], main);
      } catch {
        // a branch that is only local is used as it is; one that is nowhere fails below
      }
    }
    let haveLocal = true;
    try {
      deps.git(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], main);
    } catch {
      haveLocal = false;
    }
    deps.git(haveLocal ? ['worktree', 'add', worktree, branch] : ['worktree', 'add', '--track', '-b', branch, worktree, branchRef(config, branch)], main);
  } catch (err) {
    return { status: EXIT.failed, worktree: null, messages: [`could not prepare the worktree for ${branch}: ${firstLine(err)}`] };
  }
  const stop = (status, messages) => {
    const left = remove();
    return { status, worktree: left ? worktree : null, messages: left ? [...messages, left] : messages };
  };
  const installed = deps.dependencies({ issue, worktree });
  if (installed.status === 'stop') return stop(EXIT.install, installed.messages);
  const prepared = deps.setup({ worktree, mainPath: main });
  if (prepared.status === 'stop') return stop(EXIT.setup, prepared.messages);
  try {
    deps.mark({ repoRoot: main, issue, branch, worktree });
  } catch {
    return stop(EXIT.failed, ['could not record that Relevo created this worktree, so it was not kept']);
  }
  return { status: EXIT.ok, worktree, messages: [`#${issue} lives in a new worktree, ${worktree}`, ...installed.messages, ...prepared.messages] };
}
