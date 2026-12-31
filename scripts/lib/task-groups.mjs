// Splits the pending tasks of a change into the groups the developer builds one at a time. Implements "The developer
// builds one section of tasks at a time" of the go specification.
//
// A group is a section of `tasks.md` (`## 1. Title`) with its unchecked tasks (`- [ ] 1.1 ...`), in file order. A change
// with three pending tasks or fewer is one group: splitting it would cost more launches than it saves. A task that is
// under no section goes in a group of its own at the end.
//
// A task marked `[replica]` (see replica-plan.mjs) is a group of its own, flagged `replica`, so that each replica is one launch
// and one checkpoint. Replica groups are never joined by the small-change rule, and they come after the groups they copy.
//
// A launch is what one developer builds: the next groups in order while their pending tasks add up to LAUNCH_TASKS or
// fewer, and a bigger group on its own. With a replica, or with Antigravity, each launch is one group.

import { parseTaskLine } from './tasks-file.mjs';

export const SMALL_CHANGE = 3;
export const LAUNCH_TASKS = 8;
export const REPLICA_MARK = /^\[replica\]\s*/i;

/** The numbers of the tasks that are checked (`- [x] 2.1 ...`), in order and once each: the work that the boxes say is done. */
export function doneTaskIds(tasksText) {
  const ids = [];
  String(tasksText ?? '').split('\n').forEach((line) => {
    const task = parseTaskLine(line);
    if (task?.done && task.id && /^\d{1,3}\.\d{1,3}$/.test(task.id) && !ids.includes(task.id)) ids.push(task.id);
  });
  return ids;
}

// [{ groups: [1, 2], tasks }]: the groups are numbered from 1, in the order of `groups`.
function launchesOf(groups, oneGroupEach) {
  const launches = [];
  groups.forEach((group, index) => {
    const last = launches.at(-1);
    if (!oneGroupEach && last && last.tasks.length + group.tasks.length <= LAUNCH_TASKS) {
      last.groups.push(index + 1);
      last.tasks.push(...group.tasks);
    } else {
      launches.push({ groups: [index + 1], tasks: [...group.tasks] });
    }
  });
  return launches;
}

/**
 * Every task that has a number, done or not, in file order: [{ id, done, rest, section }]. `rest` is the text after the
 * number; `section` is { number, title } of the numbered heading above the task, one object per heading, or null.
 */
export function sectionedTasks(tasksText) {
  const tasks = [];
  let current = null;
  String(tasksText ?? '').split('\n').forEach((line) => {
    const heading = /^##\s+(\d+)\.\s*(.*)$/.exec(line);
    if (heading) {
      current = { number: heading[1], title: heading[2].trim() };
      return;
    }
    if (/^##\s/.test(line)) {
      current = null; // a heading with no number ("Workflow follow-up") ends the numbered sections
      return;
    }
    const task = parseTaskLine(line);
    if (task?.id) tasks.push({ id: task.id, done: task.done, rest: task.text.slice(task.id.length).trim(), section: current });
  });
  return tasks;
}

/**
 * { groups: [{ section, title, tasks: ['1.1', '1.2'] }], launches: [{ groups: [1, 2], tasks }], pending }.
 * `section` is the number of the heading ('1', '2', ...) or null for a task outside any section; a replica group also has `replica: true`.
 * `tool` is the tool that builds; only `antigravity` changes the launches.
 */
export function taskGroups(tasksText, { tool = null } = {}) {
  const bySection = new Map();
  const replicas = [];
  for (const { id, done, rest, section } of sectionedTasks(tasksText)) {
    if (done) continue;
    if (REPLICA_MARK.test(rest)) {
      replicas.push({ section: section?.number ?? null, title: rest.replace(REPLICA_MARK, '').trim(), tasks: [id], replica: true });
      continue;
    }
    if (!bySection.has(section)) bySection.set(section, { section: section?.number ?? null, title: section?.title ?? '', tasks: [] });
    bySection.get(section).tasks.push(id);
  }
  // The tasks under no section are one group, at the end.
  const loose = bySection.get(null);
  bySection.delete(null);
  const normal = [...bySection.values(), ...(loose ? [loose] : [])];
  const pendingNormal = normal.reduce((total, g) => total + g.tasks.length, 0);
  const pending = pendingNormal + replicas.length;
  const small = pendingNormal <= SMALL_CHANGE && normal.length > 1;
  const groups = [...(small ? [{ section: null, title: '', tasks: normal.flatMap((g) => g.tasks) }] : normal), ...replicas];
  return { groups, launches: launchesOf(groups, replicas.length > 0 || tool === 'antigravity'), pending };
}
