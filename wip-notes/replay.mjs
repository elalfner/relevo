import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
const repo = '/home/user/.relevo-worktrees/relevo-300';
const archive = join(repo, 'openspec/changes/archive');
const snapshot = (dir) => {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const p = join(e.parentPath ?? e.path, e.name);
    out.push(`${relative(dir, p)}${e.isDirectory() ? '/' : `=${readFileSync(p, 'utf8')}`}`);
  }
  return out.sort().join('\n\u0000');
};
const [a, b] = [0, 1].map(() => { const d = mkdtempSync(join(tmpdir(), 'replay-')); mkdirSync(join(d, 'openspec/specs'), { recursive: true }); mkdirSync(join(d, 'openspec/changes/archive'), { recursive: true }); return d; });
const env = { ...process.env, OPENSPEC_TELEMETRY: '0' };
let same = 0, refused = 0; const diffs = [];
for (const dated of readdirSync(archive).sort()) {
  const name = dated.replace(/^\d{4}-\d{2}-\d{2}-/, '');
  for (const d of [a, b]) cpSync(join(archive, dated), join(d, 'openspec/changes', name), { recursive: true });
  const r1 = spawnSync('openspec', ['archive', name, '-y'], { cwd: a, env, encoding: 'utf8' });
  const r2 = spawnSync(process.execPath, [join(repo, 'scripts/spec.mjs'), 'archive', name, '-y'], { cwd: b, encoding: 'utf8' });
  const x = snapshot(join(a, 'openspec')), y = snapshot(join(b, 'openspec'));
  if (x === y) same += 1; else diffs.push({ dated, os: (r1.stdout + r1.stderr).slice(-600), mine: (r2.stdout + r2.stderr).slice(-600) });
  if (r2.status !== 0) refused += 1;
  for (const d of [a, b]) rmSync(join(d, 'openspec/changes', name), { recursive: true, force: true });
  if (diffs.length > 0) break;
}
console.log({ same, refused, different: diffs.length });
for (const d of diffs) console.log(d);
for (const d of [a, b]) rmSync(d, { recursive: true });
