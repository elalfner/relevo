#!/usr/bin/env node
// Plans and applies the repository setup. Usage:
//   node scripts/init.mjs plan  [--answers answers.json] [--repo owner/name] [--from version] [--json]
//   node scripts/init.mjs detect   (prints the detected stack(s) as JSON, changes nothing)
//   node scripts/init.mjs quick [--platforms platforms.json] [--language en|es]   (prints the answers of the quick setup as JSON: the platforms, the defaults, the credential of the secrets)
//   node scripts/init.mjs apply [--answers answers.json] [--repo owner/name] [--from version] [--skip id,id] [--json]
//   --from names the published version a workflow that differs came from, when none is close enough to tell
// `plan` changes nothing. `apply` carries out the planned changes except installs (the skill asks first).
// answers.json: { "members": ["a","b"], "specWriter": "a", "reviewMode": "peer", "language": "en", "platforms": { "app": { "stack": "flutter", "path": ".", "targets": ["android"] } }, "stackProfiles": [], "declinedStackProfiles": [] }
// It never reads or writes the model API key.
// exit 0: done   exit 2: bad arguments or a failed change

import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { gatherFacts, readOnlyGh, vueWebFacts, WORKFLOW_FILES } from './lib/doctor.mjs';
import { findRepo, isRemote } from './lib/gh-web.mjs';
import { ghClient } from './lib/gh-client.mjs';
import { applyPlan, planInit, quickAnswers, renderPlan, resolveCredential, skipItems } from './lib/init.mjs';
import { findRestrictedFiles, restrictedList } from './lib/restricted-paths.mjs';
import { planUpgrades, publishedTemplates, unifiedDiff } from './lib/workflow-upgrade.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const fail = (m) => {
  console.error(m);
  process.exit(2);
};

const mode = process.argv[2];
if (!['plan', 'apply', 'detect', 'quick'].includes(mode)) fail('usage: init.mjs <plan|apply|detect|quick> [--answers file] [--repo owner/name] [--json]');

// `detect` changes nothing and needs no GitHub: it prints the stack(s) of this folder as JSON, for the quick setup.
if (mode === 'detect') {
  const { detectStack } = await import('./lib/detect-stack.mjs');
  console.log(JSON.stringify(detectStack({ exists: existsSync, read: (p) => readFileSync(p, 'utf8'), listDir: (p) => readdirSync(p) }), null, 2));
  process.exit(0);
}

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const run = (name, args, input) => execFileSync(name, args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
const tool = (name, args) => run(name, args);

let repo = arg('repo') ?? process.env.GITHUB_REPOSITORY ?? null;
if (!repo && isRemote(process.env)) repo = findRepo({ env: process.env, git: (args) => run('git', args) }); // no GraphQL in a web session
if (!repo) {
  try {
    repo = run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim();
  } catch {
    fail('could not find the GitHub repository: run inside one, or pass --repo owner/name (and sign in with `gh auth login`)');
  }
}

const answers = arg('answers') ? JSON.parse(readFileSync(arg('answers'), 'utf8')) : {};
const facts = gatherFacts({
  tool,
  gh: readOnlyGh((args) => run('gh', args)),
  exists: existsSync,
  read: (p) => readFileSync(p, 'utf8'),
  listDir: (p) => readdirSync(p),
  skillDirs: ['.claude/skills', '.agents/skills', `${homedir()}/.claude/skills`],
  // The restricted files that exist here are found by name (no file is opened); the settings of the person are read by name too.
  root: process.cwd(),
  restrictedFiles: (list) => findRestrictedFiles(process.cwd(), list),
  readUser: (path) => (existsSync(`${homedir()}/${path}`) ? readFileSync(`${homedir()}/${path}`, 'utf8') : null),
  repo,
});

facts.vueWeb = vueWebFacts(facts.config?.platforms ?? answers.platforms ?? {}, { tool, exists: existsSync });

let admin = false;
try {
  admin = JSON.parse(run('gh', ['api', `repos/${repo}`])).permissions?.admin === true;
} catch {
  admin = false;
}

const templates = {
  config: readFileSync(`${root}/templates/relevo.yml`, 'utf8'),
  agentBlocks: answers.agentBuild && answers.agentBuild !== 'claude' ? readFileSync(`${root}/templates/agents/${answers.agentBuild}-step.yml`, 'utf8') : null,
  workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, readFileSync(`${root}/templates/workflows/${f}`, 'utf8')])),
  // The stacks the plugin ships a profile for: any other stack is defined only by the repository.
  shippedStacks: readdirSync(`${root}/stacks`).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)),
};
const keepPaths = ['openspec/specs/.gitkeep', 'openspec/changes/archive/.gitkeep'];
const current = {
  workflows: Object.fromEntries(WORKFLOW_FILES.map((f) => [f, existsSync(`.github/workflows/${f}`) ? readFileSync(`.github/workflows/${f}`, 'utf8') : null])),
  gitignore: existsSync('.gitignore') ? readFileSync('.gitignore', 'utf8') : null,
  keepFiles: Object.fromEntries(keepPaths.map((p) => [p, existsSync(p)])),
  stackProfiles: Object.fromEntries([...new Set([...(answers.stackProfiles ?? []), ...Object.values(answers.platforms ?? facts.config?.platforms ?? {}).map((p) => p?.stack).filter(Boolean)])].map((s) => [s, existsSync(`.relevo/stacks/${s}.md`)])),
};

// The quick setup: the answers file is made of defaults; only the platforms (detected, or given by the person) vary.
if (mode === 'quick') {
  const { detectStack } = await import('./lib/detect-stack.mjs');
  const platforms = arg('platforms') ? JSON.parse(readFileSync(arg('platforms'), 'utf8')) : detectStack({ exists: existsSync, read: (p) => readFileSync(p, 'utf8'), listDir: (p) => readdirSync(p) }).platforms;
  if (Object.keys(platforms).length === 0) fail('no platform: pass --platforms <file> with { "name": { "stack": "...", "path": "." } }');
  console.log(JSON.stringify(quickAnswers({ platforms, language: arg('language') ?? 'en', secrets: facts.secrets, installedWorkflow: current.workflows['relevo-go.yml'] }), null, 2));
  process.exit(0);
}

// A workflow that exists and differs may be updated by a merge with the published templates (asked for lazily: it uses npm).
const published = publishedTemplates({ exec: (cmd, args) => run(cmd, args) });
process.on('exit', () => published.cleanup());
let versions;
const source = { versions: () => (versions ??= published.versions()), read: published.read };
const upgrades = (file) => {
  try {
    const state = planUpgrades({
      files: [file], ours: current.workflows, templates: templates.workflows, agentBlocks: templates.agentBlocks,
      labels: facts.config?.runner?.labels ?? answers.runnerLabels, buildLabels: facts.config ? facts.config.runner?.build_labels ?? null : answers.runnerBuildLabels ?? null, labelNames: facts.config?.labels ?? null, credential: resolveCredential({ answer: answers.credential, secrets: facts.secrets, installed: current.workflows['relevo-go.yml'] }).credential, build: answers.agentBuild ?? 'claude', from: arg('from') ?? null, source, restricted: restrictedList(facts.config),
    })[file];
    return state.status === 'update' ? { ...state, diff: unifiedDiff(current.workflows[file], state.text) } : state;
  } catch (err) {
    return { status: 'error', message: String(err.message ?? err).split('\n')[0] };
  }
};

let items;
try {
  items = planInit({ facts, answers, templates, current, admin, upgrades });
} catch (err) {
  fail(err.message);
}

// The output is never followed by `process.exit`: on a pipe it is written asynchronously, and exiting would cut it.
if (mode === 'plan') {
  console.log(process.argv.includes('--json') ? JSON.stringify(items, null, 2) : renderPlan(items));
} else {
  const io = {
    gh: ghClient({ run: execFileSync }), // the same `gh`, except that a web session answers label creation over REST
    write: (p, text) => {
      mkdirSync(dirname(resolve(p)), { recursive: true });
      writeFileSync(p, text);
    },
    append: (p, line) => {
      const have = existsSync(p) ? readFileSync(p, 'utf8') : '';
      appendFileSync(p, `${have === '' || have.endsWith('\n') ? '' : '\n'}${line}\n`);
    },
  };
  const skipped = (arg('skip') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const results = applyPlan(skipItems(items, skipped), { repo, io });
  skipped.forEach((id) => console.error(`skipped ${id}: run init again to apply it`));
  if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 2));
  else {
    results.forEach((r) => {
      console.log(`${r.ok ? 'done  ' : 'FAILED'} ${r.id}: ${r.message}`);
      (r.checklist ?? []).forEach((c) => console.log(`         by hand: ${c}`));
    });
    items.filter((i) => i.status === 'manual').forEach((i) => {
      console.log(`by hand ${i.id}: ${i.description}`);
      (i.checklist ?? []).forEach((c) => console.log(`         ${c}`));
    });
  }
  process.exitCode = results.some((r) => !r.ok && !r.checklist) ? 2 : 0;
}
