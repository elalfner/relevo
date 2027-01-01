#!/usr/bin/env node
// The groups of pending tasks the developer builds one at a time. Usage:
//   node scripts/task-groups.mjs <path to tasks.md> [--tool antigravity]
// Prints JSON { groups: [{ section, title, tasks }], launches: [{ groups, tasks }], pending }. One group per section of
// tasks.md that has unchecked tasks, and one group when three tasks or fewer are pending. A launch of the developer takes
// the next groups while their tasks add up to 8 or fewer; with a replica or with Antigravity it takes one group.
//   exit 0: printed   exit 2: no file given or it cannot be read

import { taskGroups } from './lib/task-groups.mjs';
import { readFileSync } from './lib/guarded-fs.mjs';
import { recordGroups } from './lib/group-progress.mjs';
import { progressDir } from './lib/worktree-path.mjs';

const file = process.argv[2];
if (!file) {
  console.error('usage: task-groups.mjs <path to tasks.md> [--tool antigravity]');
  process.exit(2);
}
let text;
try {
  text = readFileSync(file, 'utf8');
} catch (error) {
  console.error(`task-groups: ${error.message}`);
  process.exit(2);
}
const flag = process.argv.indexOf('--tool');
const result = taskGroups(text, { tool: flag === -1 ? null : process.argv[flag + 1] });
// The progress shows the group in progress out of these; without a progress folder, or when it cannot be written, nothing changes.
recordGroups(progressDir(), result.groups.length, result.groups.map((group) => group.tasks));
console.log(JSON.stringify(result));
