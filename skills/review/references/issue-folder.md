# The folder of the issue

`review`, `fix` and `ship` use this before they switch to the branch of the issue. Nobody opens a second worktree by hand and nobody is asked: the issue is worked in the folder where it already is, otherwise in this checkout when it is free, otherwise in a worktree that Relevo makes.

## 1. Where does the issue live?

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/issue-folder.mjs resolve --issue <issue> --branch <branch> --json
```

It reads git and the state of the reviews and changes nothing. It prints `{ "folder", "how", "here", "reasons" }`. Exit 2 is a bad usage or not a git repository: show what it printed and stop.

- `how` is `current`: the branch is checked out here, or this checkout is not occupied. Go on in this folder, as before.
- `how` is `holder`: another folder of this clone already holds the branch (a run of `go` that failed keeps its worktree, for example) or the open review of the issue. Work in `folder`.
- `how` is `create`: the issue is in no folder and this checkout is occupied (`reasons` say by what). Relevo makes a worktree for it, with no question:

  ```bash
  node ${CLAUDE_PLUGIN_ROOT}/scripts/issue-folder.mjs create --issue <issue> --branch <branch>
  ```

  It checks out the branch there, installs the dependencies of the platform of the issue as `go` installs them, and runs `worktree.setup` of `relevo.yml` when the project declares one (read from the base branch, never from the branch of the issue). Say in one line that the issue lives in that worktree, with its path. Exit 0 prints `{ "worktree" }`. Exit 3 (the path is taken by a folder that does not hold the branch), 5 (the dependencies could not be installed) and 6 (the setup command failed) print why; on 5 and 6 it already removed the new worktree. On any of them stop, show the message, and change no label, comment or file. Without a setup command the message may name files that the main checkout has and the new worktree lacks (names only, nothing was read): pass that line on.

## 2. Enter the folder

When the folder is not the one the session is in, enter it with `EnterWorktree` and its `path`. Never switch the branch of another folder to make room.

- In an Antigravity session (`ANTIGRAVITY_AGENT` or `ANTIGRAVITY_CONVERSATION_ID` is set) a session cannot change folders on its own: when `how` is `holder` or `create` (after it made the worktree), stop with the path for the person to open there, and change no label, comment or file.
- When `EnterWorktree` refuses (the session already runs inside another worktree, for example): stop with the path for the person to open there, and change nothing. A worktree that `create` just made stays: it is the folder of this issue.

From then on every command, script and agent works in that folder. The branch is already checked out there: skip `git switch`, and keep the `git pull --ff-only` and the rest of the step.

## 3. The command to start the app

When the person has to start the app of an issue that lives in another folder than the main checkout, the command you give starts with a change to the full path of that folder (`cd "<folder>" && <command>`), never a relative path.

## 4. Leave and remove

When the step ends well, and the folder is a worktree that `create` made, leave it with `ExitWorktree` and `keep`, and from the folder you came from run:

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/issue-folder.mjs remove --issue <issue> --branch <branch>
```

It removes the worktree, without `--force`, only when Relevo made it and nothing in it would be lost: no uncommitted change or untracked file, every commit on the remote or in a merged pull request (in a project with no remote the commits stay in the local branch), no open review or image waiting, and no environment or other restricted file that the main checkout does not have (compared by name; none is read). A locked worktree and the one the session is in are never removed. It prints `{ "removed", "worktree", "reasons" }`. When `removed` is false and `reasons` is not empty, tell the person why in one line; the worktree stays and `ship`, or the cleanup of `status`, `go` and `review`, removes it later. A worktree that Relevo did not make is never touched.

The worktrees that Relevo made for closed issues are also removed by the cleanup, which `status`, `go` and `review` run first:

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/worktree-cleanup.mjs
```

It never stops the command that ran it. Print its lines as they are: one says how much space was freed, others say which worktree of a closed issue stays and why. Without network it keeps every worktree and prints nothing.
