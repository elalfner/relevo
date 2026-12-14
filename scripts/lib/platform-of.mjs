// Which platform an issue belongs to. Implements "An issue belongs to one platform" of the platforms specification.
//
// One pure function, used by the planner, the issue check, `platform-of.mjs` and the tests, so that they cannot
// disagree about what an issue says.

import { parseIssueBody } from './issue-parse.mjs';

const names = (platforms) => Object.keys(platforms).join(', ');

/**
 * `platforms` is the validated registry of relevo.yml ({ name: { stack, path, targets } }); `body` is the issue text.
 * Returns { ok: true, name, entry } or { ok: false, reason: 'missing' | 'unknown' | 'conflict', message }.
 * With one platform the line is optional; with several it is required.
 */
export function resolvePlatform({ platforms, body }) {
  const registry = platforms ?? {};
  const known = Object.keys(registry);
  const written = [...new Set(parseIssueBody(body).platform)];

  if (written.length > 1) {
    return { ok: false, reason: 'conflict', message: `the issue names two platforms (${written.join(', ')}); an issue belongs to one, so split it into one issue per platform with Depends-on` };
  }
  if (written.length === 1) {
    const name = written[0];
    if (!Object.hasOwn(registry, name)) {
      return { ok: false, reason: 'unknown', message: `the issue says Platform: ${name}, which is not a platform of relevo.yml (${names(registry)})` };
    }
    return { ok: true, name, entry: registry[name] };
  }
  if (known.length === 1) return { ok: true, name: known[0], entry: registry[known[0]] };
  return { ok: false, reason: 'missing', message: `Platform: line naming one of the platforms of relevo.yml (${names(registry)})` };
}

const norm = (p) => String(p ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');

/**
 * The platform of a change that has no issue, from the paths it changed (used by `check`). A platform owns a path when the
 * path is inside its folder; a platform whose folder is `.` owns every path that no other platform's folder contains.
 * With one platform it is that one. Returns { ok: true, name, entry } or { ok: false, reason: 'none' | 'several', message,
 * candidates }: `none` when no path is in any platform, `several` when the paths fall in more than one.
 */
export function resolvePlatformFromPaths({ platforms, paths }) {
  const registry = platforms ?? {};
  const known = Object.keys(registry);
  if (known.length === 1) return { ok: true, name: known[0], entry: registry[known[0]] };
  const folder = (e) => norm(e.path).replace(/\/+$/, '');
  const inside = (path, f) => f === '' || f === '.' || path === f || path.startsWith(`${f}/`);
  const depth = (f) => (f === '' || f === '.' ? 0 : f.split('/').length);
  const owners = new Set();
  [...new Set((paths ?? []).map(norm).filter(Boolean))].forEach((path) => {
    const hits = known.filter((n) => inside(path, folder(registry[n])));
    if (!hits.length) return;
    const best = Math.max(...hits.map((n) => depth(folder(registry[n]))));
    hits.filter((n) => depth(folder(registry[n])) === best).forEach((n) => owners.add(n));
  });
  const candidates = [...owners];
  if (candidates.length === 1) return { ok: true, name: candidates[0], entry: registry[candidates[0]] };
  if (!candidates.length) return { ok: false, reason: 'none', message: `no changed path is inside a platform of relevo.yml (${known.join(', ')}); name the platform`, candidates: known };
  return { ok: false, reason: 'several', message: `the changes touch more than one platform (${candidates.join(', ')}); name the one to review`, candidates };
}
