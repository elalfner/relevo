#!/usr/bin/env node
// The command-line entry of the tracker, for the skills: `node scripts/tracker.mjs <verb> [args] [--config relevo.yml] [--repo owner/name]`.
// Verbs print JSON (or a URL for the ones that create) and exit 0; a failure prints the reason and exits 1; bad usage exits 2.
//   issue-get <n> [--fields a,b]      issue-list [--state s] [--search q]    issue-create --title t --body-file f [--milestone m] [--assignee a]
//   issue-edit-body <n> --body-file f [--withdraw-approval]  issue-edit <n> [--title t] [--body-file f] [--withdraw-approval]  state-set <n> [--add a,b] [--remove c]  comment-add <n> --body-file f      comments-list <n>
//   comment-create <n> --body-file f (prints { id, url })    comment-edit <n> --comment <id> --body-file f
//   issue-close <n>                    delivery-open --branch b --base b --title t --body-file f    delivery-get <branch>
// `issue-edit-body` applies the rules of can-edit-issue: an approved issue (`ready`, no `go`) is edited only with --withdraw-approval, which
// removes `ready` first; any other refusal, and a body equal to the current one, changes nothing (a refusal exits 1).
// `issue-edit` changes the title and/or the body in one step under the same rules; a title is changed only when the issue has no branch
// `feature/<n>-*` (local or on the remote, when there is one): when there is one, or it cannot be read, the title is kept, the body is still written and the answer says why.
// The body comes from a file (never from the command line), so no text of an issue is parsed as an option.

import { readFileSync } from './lib/guarded-fs.mjs';
import { VERBS } from './lib/tracker/index.mjs';
import { loadTracker } from './lib/tracker/load.mjs';
import { editBody, editIssue } from './lib/tracker/edit-body.mjs';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const verb = args[0];
const opt = (name) => { const i = args.indexOf(`--${name}`); return i === -1 ? undefined : args[i + 1]; };
const list = (name) => (opt(name) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const fail = (message, code = 2) => { console.error(message); process.exit(code); };
const number = args[1] && !args[1].startsWith('--') ? args[1] : undefined;
const body = () => { const f = opt('body-file'); if (!f) fail('--body-file is required'); return readFileSync(f, 'utf8'); };
const need = (n) => { if (!/^\d{1,9}$/.test(String(n ?? ''))) fail(`${verb} needs an issue number`); return n; };

const KEBAB = Object.fromEntries(VERBS.map((v) => [v.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), v]));
if (!KEBAB[verb]) fail(`unknown verb "${verb ?? ''}"; the verbs are: ${Object.keys(KEBAB).join(', ')}`);

let tracker;
let config;
try {
  ({ tracker, config } = loadTracker({ configPath: opt('config') ?? 'relevo.yml', repo: opt('repo') ?? null }));
} catch (error) {
  fail(error.message, 1);
}

const calls = {
  issueGet: () => tracker.issueGet(need(number), opt('fields')),
  issueList: () => tracker.issueList({ state: opt('state'), search: opt('search'), fields: opt('fields'), limit: opt('limit') }),
  issueCreate: () => tracker.issueCreate({ title: opt('title'), body: body(), milestone: opt('milestone'), assignee: opt('assignee') }),
  issueEditBody: () => {
    const done = editBody({ tracker, number: need(number), body: body(), withdraw: args.includes('--withdraw-approval'), labels: config.labels ?? {} });
    if (!done.ok) fail(done.message, 1);
    return done.message;
  },
  issueEdit: () => {
    const title = opt('title');
    if (title === undefined && !opt('body-file')) fail('issue-edit needs --title, --body-file or both');
    const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const hasBranch = (n) => {
      const pattern = `feature/${n}-*`;
      if (git('branch', '--list', pattern) !== '') return true;
      const remote = git('remote').split('\n')[0]; // a files project has none: only the local branches count
      return remote !== '' && git('ls-remote', '--heads', remote, pattern) !== '';
    };
    const done = editIssue({ tracker, number: need(number), title, body: opt('body-file') ? body() : undefined, withdraw: args.includes('--withdraw-approval'), labels: config.labels ?? {}, hasBranch });
    if (!done.ok) fail(done.message, 1);
    return done.message;
  },
  stateSet: () => tracker.stateSet(need(number), { add: list('add'), remove: list('remove') }),
  commentAdd: () => tracker.commentAdd(need(number), body()),
  commentCreate: () => tracker.commentCreate(need(number), body()),
  commentEdit: () => tracker.commentEdit(need(number), opt('comment'), body()),
  commentsList: () => tracker.commentsList(need(number)),
  issueClose: () => tracker.issueClose(need(number)),
  deliveryOpen: () => tracker.deliveryOpen({ branch: opt('branch'), base: opt('base'), title: opt('title'), body: body() }),
  deliveryGet: () => tracker.deliveryGet(args[1]),
};
try {
  const result = calls[KEBAB[verb]]();
  if (result !== undefined) console.log(typeof result === 'string' ? result : JSON.stringify(result));
} catch (error) {
  fail(String(error.stderr ?? error.message).trim(), 1);
}
