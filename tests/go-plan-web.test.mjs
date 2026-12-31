// `go-plan` in a session on the web, end to end with a stub `gh`: the record of the approved text is read from the comments.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { issueHash } from '../scripts/lib/issue-hash.mjs';

const script = fileURLToPath(new URL('../scripts/go-plan.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'relevo-go-web-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const TEXT = { title: 'Counter', body: '## Scenarios\n- **WHEN** a\n- **THEN** b\n\n## Edge cases\n- c\n' };
const READY_AT = '2026-10-15T10:00:00Z';
const record = {
  user: { login: 'github-actions[bot]', type: 'Bot' }, created_at: '2026-10-15T10:00:20Z', updated_at: '2026-10-15T10:00:20Z',
  body: `<!-- relevo:approved-text hash=${issueHash(TEXT)} at=${READY_AT} -->\nRecorded.`,
};

symlinkSync(process.execPath, join(dir, 'node'));
// The cloud can build when the workflow exists and no secret list is readable (unknown is not missing).
writeFileSync(join(dir, 'gh'), `#!/usr/bin/env node
const a = process.argv.slice(2);
const issue = { number: 7, ...${JSON.stringify(TEXT)}, state: 'open', labels: [{ name: 'relevo:ready' }], assignees: [{ login: 'ana' }], updated_at: '2026-10-16T10:00:00Z' };
const path = a.find((x) => x.startsWith('repos/')) ?? '';
const out = (v) => process.stdout.write(JSON.stringify(v));
if (a[1] === 'user') out({ login: 'ana' });
else if (a[1] === 'graphql') process.exit(1);
else if (path.endsWith('/permission')) out({ permission: 'write' });
else if (path.includes('/timeline')) out([[{ event: 'labeled', label: { name: 'relevo:ready' }, actor: { login: 'ana' }, created_at: '${READY_AT}' }]]);
else if (path === 'repos/o/r/issues/7') out(issue);
else if (path.includes('/comments')) out([process.env.RECORD ? [${JSON.stringify(record)}] : []]);
else if (path.endsWith('/relevo-go.yml') && process.env.CLOUD) out({});
else if (path.includes('/contents/') || path.includes('/actions/')) process.exit(1);
else out(a.includes('--slurp') ? [[]] : []);
`);
chmodSync(join(dir, 'gh'), 0o755);
writeFileSync(join(dir, 'relevo.yml'), 'limits:\n  run_max_cost: 5\nteam:\n  spec_writer: ana\n  members: [ana]\n');

const decide = (flags, extra = {}) => {
  const env = { ...process.env, PATH: `${dir}:/usr/bin:/bin`, CLAUDE_CODE_REMOTE: 'true', RELEVO_UNATTENDED: '', ...extra };
  return JSON.parse(execFileSync(process.execPath, [script, '--repo', 'o/r', '--config', join(dir, 'relevo.yml'), '--place', 'local', '--only', '7', ...flags], { cwd: dir, encoding: 'utf8', env })).decisions[0];
};

test('Scenario: Only a comment, a label or the assignee changed - go-plan builds it when the record matches, and asks when there is none', () => {
  assert.equal(decide(['--can-ask'], { RECORD: '1' }).action, 'start');
  const asked = decide(['--can-ask']);
  assert.deepEqual([asked.report, asked.approval.edited, asked.labels], ['approve_edited', 'unknown', { add: [], remove: [] }]);
});

test('go-plan reads whether the cloud can build, so that the message names go only then', () => {
  const without = decide([]);
  assert.equal(without.report, 'unverified_text');
  assert.doesNotMatch(without.reason, /apply only go/);
  assert.match(decide([], { CLOUD: '1' }).reason, /--here, or apply only go /);
});
