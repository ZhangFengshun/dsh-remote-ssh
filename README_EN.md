---
description: "Read when installing, configuring or troubleshooting @zhangfengshun/dsh-remote-ssh: a VS Code Remote-SSH-style DSH plugin that opens a directory on a remote server or supercomputer over SSH as a native DSH workspace, with the file tree, preview, search, editing, terminal, Git panel and 16 remote_ssh_* model tools going straight to the remote."
kind: "package-bundle"
---

# @zhangfengshun/dsh-remote-ssh

[中文](./README.md) | English

## Summary

`@zhangfengshun/dsh-remote-ssh` lets DSH work on a remote server or supercomputer the way VS Code Remote-SSH does: pick a remote directory and it becomes a native DSH workspace. The built-in Files tab, previews, search, editor saves, the integrated terminal, the better-sidebar Git panel and the `remote_ssh_*` model tools all act on the remote directly — no manual syncing. The plugin mounts only through the official `cordis.patch.yml` + profile mechanism and never patches DSH sources. It also boots without `dsh-better-sidebar`: on DSH 0.4 the built-in Files tab also talks to the remote directly.

## Table of Contents

**Use this package**

- [Features](#features)
- [Screenshots](#screenshots)
- [Installation](#installation)
- [Quick Start](#quickstart)
- [Remote Files](#remote-files)
- [Remote Terminal](#terminal)
- [Model Tools](#model-tools)
- [Write-back Bridge & Mirror Sync](#writeback-and-sync)
- [`@` File Reference Completion](#file-reference)
- [Command Timeout & Recovery](#timeout-and-cancel)
- [Settings & Configuration](#settings)
- [Compatibility](#compatibility)
- [Security & Privacy](#security)
- [Troubleshooting](#troubleshooting)

**Understand the implementation**

- [How It Works](#how-it-works)
- [Caching & Consistency](#caching-and-consistency)

**Model and limitations**

- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

**Meta**

- [Changelog](#changelog)
- [License](#license)

-----

<a id="features"></a>
## Features

| Capability | Description |
| --- | --- |
| 🔌 SSH connections | Key / password auth, ProxyJump jump hosts, one-click import from `~/.ssh/config`, one-step "Save and test"; saved connections can be edited in place (the `id` stays, workspaces and sessions carry on) |
| 🌐 Remote workspaces | Pick "🌐 Remote directory" under "Add workspace" and the remote directory becomes a native DSH workspace; the local mirror only registers the workspace — no whole-tree sync |
| 📂 Remote files | The DSH 0.4 built-in Files tab (`dsh-client-ui-sidebar-files` + `dsh-api-workspace-files`) talks to the remote directly: list / preview / search; the tab header shows `user@host:/remote/path` with a "REMOTE" badge, and the search bar expands automatically when a remote Files page opens |
| 🗂 better-sidebar | File tree, preview, editor save, upload, the "Open with / reveal" context menu and the Git panel all run on the **remote** (adapted to 0.15 – 0.37) |
| 💻 Remote terminal | The built-in Terminal tab detects remote workspaces and runs `ssh -tt` into the workspace's remote directory; key, password and ProxyJump all work |
| 🤖 Model tools | 16 `remote_ssh_*` tools; connection parameters are inferred inside remote-workspace sessions; pooled SSH sessions (≈15× measured for `remote_ssh_exec`); command-level timeout + `remote_ssh_kill` as the recovery hatch |
| 🔁 Write-back bridge | The agent's `write` / `edit` land in the local mirror and are pushed back to the matching remote file; a freshness guard (Guard B) checks whether the remote changed elsewhere, and failures are reported by default |
| 📦 Mirror sync | `remote_ssh_sync` / `remote_ssh_push` / `remote_ssh_diff`: size sentinel, mirror-only file protection, sub-path and exclude rules, wall-clock budget |
| 🗂 `@` file references | In remote-workspace sessions `@` completion lists **remote** files (git repos via `git ls-files`, non-git via bounded `find`; 60 s index cache + 900 ms query budget) |
| ⚡ Performance | Single-round-trip merged reads, raw-text fast path, read / list LRUs (5 s TTL), media byte cache + ETag (304), warm connections after startup |
| 🪟 Windows remotes | OpenSSH remotes whose default shell is cmd.exe go through a PowerShell channel: Files tab and model tools work; `sync` / `push` and the Git panel are excluded |
| 🛡 Access control | Every plugin route uses the host trust verdict (loopback / `--trusted-host`), Host and Origin fences; `/remote-ssh/api/*` also requires the `x-requested-with` header |

<a id="screenshots"></a>
## Screenshots

**Settings → Remote Connections**: connection profiles (key / password / ProxyJump jump host) · connection test · one-click import from `~/.ssh/config`

<p align="center"><img src="assets/settings-remote-connections.png" width="420" alt="Settings: remote connections"></p>

**Built-in Files tab**: browse the remote host's files directly (the right-hand tree is the remote directory; saving writes straight to the remote)

<p align="center"><img src="assets/remote-files-tab.webp" width="820" alt="Built-in Files tab browsing remote files directly"></p>

**Built-in Terminal tab**: SSH into the remote supercomputer automatically (a SLURM environment pictured); the session on the left lets the model call `remote_ssh_*` tools without connection parameters

<p align="center"><img src="assets/remote-terminal.webp" width="820" alt="Built-in Terminal tab SSHing into a remote supercomputer"></p>

<a id="installation"></a>
## Installation

**Prerequisites**

| Item | Requirement |
| --- | --- |
| DSH | ≥ 0.1.5-rc.1; the peer range names every verified line explicitly: `^0.1.0-rc.6 \|\| ^0.1.5-rc.1 \|\| ^0.1.7-rc.2 \|\| ^0.2.0-rc.1 \|\| ^0.2.1-rc.1 \|\| ^0.3.0-rc.1 \|\| ^0.4.0-rc.1`. The new harness compatibility gate (which judges by the plugin's own DSH peer range) lets it through — **no** per-version "accept risk" waiver is needed. On the 0.1.2 stable line, use the v0.18.1-era plugin release |
| dsh-better-sidebar | Optional, ≥ 0.15. The plugin uses its `/sidebar/api/` file API, 0.24's `open.external` endpoint, the batch `fs.trees` and `fs.mkdir` added in 0.23, `fs.createFile` / `fs.readPage` from 0.25, and `git.init` / `git.commit-info` / `fs.realpath` / `git.repositories` / `git.publish` added in 0.34 – 0.36 (all adapted). **This plugin can be installed on its own**: since 2.4.18 a missing better-sidebar no longer stalls web boot; **on DSH 0.4** the built-in Files tab (`dsh-client-ui-sidebar-files` + `dsh-api-workspace-files`) can also list / preview / search remote workspaces since 2.4.70. better-sidebar's own editor tab and Git panel still require it |
| Local SSH client | Windows: the system OpenSSH (`%SystemRoot%\System32\OpenSSH\ssh.exe`); Linux / macOS: openssh-client |
| Remote host | Any standard OpenSSH sshd (supercomputer / server / jump host; Windows OpenSSH — see [Compatibility](#compatibility)) |

**One command to install** (no token, API key or extra configuration needed):

```bash
dsh plugin --profile <name> add @zhangfengshun/dsh-remote-ssh@2.5.0
```

**Restart DSH** after installing. `@zhangfengshun/dsh-remote-ssh` must come **after** `dsh-better-sidebar` in the bundles list. The plugin manager shows the name **"Remote SSH"** (Chinese UI: 「远程 SSH」), supplied by `meta.title` in `locale/*.json`.

Uninstall:

```bash
dsh plugin --profile <name> remove @zhangfengshun/dsh-remote-ssh
```

> **What if I install only this plugin and not `dsh-better-sidebar` (or it fails to load)?** Since 2.4.18 the plugin boots normally: the client declares only kernel services (`slots` / `locale`) as hard dependencies and reaches better-sidebar through a **child-fiber soft inject** (`ctx.inject(["betterSidebar"], …)`). With better-sidebar present the remote file editor tab is registered; without it the plugin degrades silently.
>
> - **Available**: the "Remote Connections" settings section, the model tools (`remote_ssh_*`), the remote terminal integration and `@` remote file completion; **on DSH 0.4** the built-in Files tab also works — since 2.4.70 the plugin soft-injects into the host `workspaceFiles` service (`dsh-api-workspace-files`) so remote workspaces list / preview text and binary files / search from the remote (`changes` is not bridged; remote directories have no live refresh).
> - **Not available**: better-sidebar's editor tab and Git panel — that `/sidebar/api/fs.*` channel belongs to better-sidebar. On older DSH (0.1 – 0.3, no `workspaceFiles` service) the Files tab's remote read/write still needs better-sidebar.
> - Plugin versions before 1.0.0 stay **pending forever** in this setup; the frontend reports `web boot: 1 entry did not activate` / `pending (waiting for service: betterSidebar)` (issue [#18](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/18)).
> - With better-sidebar absent the host logs a `patch: entry "better-sidebar" not found` warning — `dsh-app-boot` warns unconditionally about missing patch targets, so **it is normal and can be ignored**.

> **Cannot install / the plugin does not show up?** Since DSH 0.2.0-rc.1 the harness judges compatibility by the plugin's declared **DSH peer range**; if it does not cover the running version the install / activation is refused (`Plugin … is incompatible with dsh <version>`) and the plugin manager offers a per-version "accept risk" waiver. Since 2.4.16 this plugin's peer range names every verified line explicitly, so **no waiver** is needed to install; 2.4.55 / 2.4.61 added `^0.3.0-rc.1` and `^0.4.0-rc.1`. If you are on an older plugin version, upgrade instead of clicking "accept risk" (the check is strict semver: a prerelease runtime is only covered by a range that lists its line explicitly).

<a id="quickstart"></a>
## Quick Start

**Three steps**

1. **Settings → Remote Connections** → click "+ Add Connection", fill in host / port / user / key or password / default remote directory / jump host (optional) and use "Save and test" to verify in one step; or save, then click "Test Connection" on that row — the result shows right below it. If you already have `~/.ssh/config`, click "Import from ~/.ssh/config…" and tick the hosts to import (host / user / port / keyPath / ProxyJump are filled in). **A saved connection can be edited in place** via "Edit" on its row (change port, user or key) — the connection `id` stays the same and the workspaces and sessions attached to it keep working. **"Delete" asks for confirmation first** and spells out which remote workspaces will be removed with it (files on the remote are untouched).
2. **Add workspace** → choose "Choose remote directory…" (or switch the "Add workspace" dialog to "🌐 Remote") → pick a connection → browse and choose a remote directory; if it does not exist yet, click "📁 New dir" to create it in place (both the Local and Remote tabs support it) and enter it right away; the dialog also offers an optional "Sync scope". Once confirmed the directory becomes a native DSH workspace, and the session panel's "Environment" section shows the remote path / local mirror / local directory (copyable).
3. Open a session in that workspace: the built-in Files tab shows the remote files (saving writes straight to the remote), and the Terminal tab SSHes into the workspace's **remote directory**.

**Just talk to the model inside the session** (no connection parameters needed in a remote-workspace session):

```text
What is under /home/user/project? Then change line 20 of train.py.
Run squeue -u $USER and put the queue into a table.
Grep this directory's *.log files for lines containing ERROR.
```

<a id="remote-files"></a>
## Remote Files

Inside a remote workspace, file access has two channels depending on whether `dsh-better-sidebar` is installed:

### Built-in Files tab (DSH 0.4, no better-sidebar needed)

- **Since 2.4.70** the plugin soft-injects into the host `workspaceFiles` service (`dsh-api-workspace-files`): for remote workspaces the file tree list, paged text preview, binary reads and search by file name all come from the remote; local workspaces and older DSH without that service are unaffected.
- **Since 2.4.71** the client adds rendering enhancements: the tab header shows `user@host:/remote/path` plus a "REMOTE" badge (no more local mirror path), the name segment is bold and the hover `title` is the full remote path plus a hint; folder icons in the list use a warm orange palette with slightly looser row spacing and heavier folder names; opening a Files page in a remote workspace expands the built-in search bar automatically (once the user collapses it by hand it is not re-expanded in this session; each pane keeps its own state).
- These are **display-layer** enhancements and do not change the session cwd: the tab header only **displays** the remote path, while the tab's context menu / directory actions still receive the local mirror path.
- Limits (see [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)): `changes` is not bridged (no live refresh for remote directories); search uses remote `find`, prunes common noise directories and does **not** apply `.gitignore` rules (`respectGitignore` has no effect), while `includeHidden` and the exclude list do apply; text preview lazily chunks at 256 KiB and large binary reads chunk at 2 MiB.

### dsh-better-sidebar integration

With `dsh-better-sidebar` (≥ 0.15) installed, the plugin takes over the following endpoints with `exact` routes: remote workspaces go through SSH, local workspaces through the local fs (same semantics and error codes as upstream).

- **File tree and file operations** (11 `fs.*` endpoints): `fs.tree`, `fs.trees` (0.23+ batch listing, one SSH round trip for all expanded directories), `fs.read`, `fs.readPage` (0.26.1 paged preview of large files; page-boundary fallback and decoding happen locally), `fs.write`, `fs.search`, `fs.rename`, `fs.remove`, `fs.mkdir`, `fs.createFile`, `fs.realpath` (0.36.0, path normalisation before open-with / reveal, done on the local mirror with no SSH).
- **`fs.search` contract**: returns `{ matches, truncated }`, where `matches` are cwd-relative, `/`-separated paths (identical to upstream). Remote search is shallow-first (`-maxdepth 3`, **returns as soon as there is a hit**, deep search warms the cache in the background; only a zero-hit shallow pass waits for the deep `-maxdepth 8` search), prunes noise directories before walking, and runs under a remote wall-clock budget — on timeout it returns the partial results collected so far and marks them incomplete.
- **Preview and download** (`/sidebar/file`): remote files use a single-round-trip merged read (one SSH round trip returns `size` / `mtime` and the content; text-like extensions prefer a raw transfer, and a byte-length + U+FFFD double check falls back to base64 on mismatch); MIME types cover images / PDF / audio / video; a byte cache (30 s TTL, ≤ 8 MiB per entry) plus `ETag` makes reopening or re-rendering the same image return `304`. Local workspaces stream from local disk with no size limit and single-range `Range` support.
- **Editor save** (better-sidebar 0.25+'s `POST /sidebar/write`): in a remote workspace the save request is redirected to the plugin endpoint `/remote-ssh/write`, which writes straight to the remote (up to 32 MiB per save) and preserves the file's BOM and line endings; `expectedMtimeMs` is an optimistic lock against the **remote** mtime, and a stale baseline returns `409 fs-conflict` so the editor offers a reload; files in GBK / UTF-16 / UTF-32 or other non-UTF-8 encodings are **refused** explicitly (never overwrite them with UTF-8) — edit them on the remote or let the model write them with the tools.
- **Upload** (`POST /sidebar/upload`): uploads inside a remote workspace are forwarded to `/remote-ssh/upload` and written to the remote over SSH (same limit as better-sidebar, 128 MiB).
- **Open with** (`open.external`, 0.24+'s "Open with / reveal in file manager"): a remote workspace opens `vscode://vscode-remote/ssh-remote+<alias><remote path>` — the alias comes from `~/.ssh/config` (same Host name, or same HostName with matching port and compatible user), `url` keeps the scheme the client chose (vscode / cursor / zed), and `reveal` opens the remote directory **containing** the file; `~` is expanded by the plugin into the remote home's absolute path (cached per connection for 10 minutes). Without a usable alias and with a non-22 port the plugin falls back to the local behaviour and logs a warning in the DSH log. Do **not** set `openWith.sshHost` in better-sidebar — that branch is opened by the client itself and still carries the local mirror path.
- **Git panel** (24 `git.*` methods): `status`, `diff`, `log`, `branch`, `commit-diff`, `show`, `stage`, `unstage`, `commit`, `checkout`, `discard`, `revert`, `cherry-pick`, `blame`, `diff-head`, `worktrees`, `pull`, `push`, `graph`, `history`, `repositories`, `publish`, `init`, `commit-info` run on the **remote** in remote workspaces; the pure model endpoints (`git.models` / `git.suggest-message` / `git.commit-model`) never touch repository paths and are still delegated upstream. `git.status` is fetched in one remote script and one SSH round trip (including 0.28's `upstream` / `ahead` / `behind` / `detached` / `operation`, per-entry `staged` / `unstaged` line counts and a 2000-entry cap); `git.graph` / `git.history` support snapshot-cursor paging and `graph-stale` 409 / `graph-limit` 400; when the workspace root is a multi-repo parent, multi-repo discovery runs (depth ≤ 4, ≤ 200 per level, skipping dot-directories and `node_modules`, cached for 60 s) and the client shows a repo picker.
- **Remote editor tab**: when better-sidebar is present the plugin still registers a hidden tab `remssh:editor` (the legacy remote file editor, openable via `betterSidebar.openTab({ type: "remssh:editor", … })`); day-to-day remote browsing and editing happens in the built-in Files tab.
- **Tree root label**: the root row of the better-sidebar file tree shows the **remote directory name** (not the mirror directory ID), with the full remote path on hover.
- **Sidebar workspace rows**: the folder icon of a remote workspace gets a globe badge, aligned precisely by the shell row key `data-row-key="workspace:<native workspace id>"` (a local project with the same name is not mislabelled); the badge colour is taken from the folder icon's own computed colour, so it is visible in light and dark themes. Self-check: run `window.__dshRemoteSshGlobeStats(true)` in the DevTools console.

### Remote workspaces and the local mirror

- Every remote workspace has a **local mirror directory**: `<DSH data root>/remote-workspaces/<workspaceId>` (`<DSH data root>` = the host-injected `profileContext.home` → `DSH_HOME` → `~/.dsh`; the legacy root `~/.dsh/remote-workspaces` is still recognised). It is registered as a native DSH workspace and is the session cwd and the model's session directory.
- The mirror ships with `.remote-ssh.json` (connection info: `profileId` / `host` / `port` / `user` / `keyPath` / `proxyJump` / `remotePath`, **no password**) and a placeholder `README.md` telling the model to use the `remote_ssh_*` tools.
- The mirror is an **outbound buffer, not a remote snapshot**: to read the latest remote content in a session use the Files tab or `remote_ssh_cat` — the mirror may already be stale.
- Deleting a remote workspace removes the local record and deletes the mirror directory (changes in the mirror that were not pushed to the remote are lost; the confirmation dialog says so); mirror directories still referenced by other workspaces are not deleted.

### Path ownership rules

Each file request is routed by the ownership of the **requested path**, not just the session cwd:

- a path inside a mirror → mapped to the corresponding remote path;
- a Windows drive / UNC path (including `C:foo`) → **local**, even inside a remote-workspace session;
- a `/...` remote absolute path (not under a mirror root) → **passed through as-is** (clicking a remote absolute path in chat, `/tmp/x.log`, opens directly);
- a relative path → resolved against the session cwd;
- a single request mixing local and remote / mirror paths → explicit `400`, never guessing a side;
- a path under the mirror base that belongs to no registered workspace → explicit error (read and write), never treated as a local path.

<a id="terminal"></a>
## Remote Terminal

The built-in Terminal tab is wired through `cordis.patch.yml`, which points the `shell` config of both `dsh-better-sidebar` and the host's native `terminal-controller` at the wrapper the plugin generates (`<DSH data root>/remote-ssh/dsh-remote-shell[.cmd]` → `dsh-remote-shell.js` next to it; rewritten on every plugin load).

- **Detection**: the wrapper checks for `.remote-ssh.json` in the current directory — a remote workspace runs `ssh -tt`; a local workspace launches the platform's default shell (`bash -l` / `powershell`) as usual.
- **Landing directory**: on the remote it first `cd`s into the workspace's `remotePath` (`~` is expanded by the remote shell; falls back to `$HOME` if the directory is gone), then starts the interactive login shell `${SHELL:-/bin/bash} -l`.
- **Authentication**: key connections pass `-i <keyPath>`; without a `keyPath` (password / `keyboard-interactive`) it connects anyway and lets ssh ask in the terminal (once per new terminal; the wrapper stores no credentials and explicitly clears `SSH_ASKPASS` / `SSH_ASKPASS_REQUIRE`, with `PreferredAuthentications=password,keyboard-interactive`, `PubkeyAuthentication=no`, `NumberOfPasswordPrompts=3`).
- **ProxyJump**: connections with a jump host use `-J`.
- **ssh options**: `-o StrictHostKeyChecking=no -o ExitOnForwardFailure=no` (so a busy `RemoteForward` port in ssh config does not stop the terminal from opening).
- **node resolution**: the wrapper needs node; it takes the first existing absolute path from: the `nodePath` setting → the `DSH_REMOTE_SSH_NODE` environment variable → the running process's interpreter `process.execPath` (only when its file name is `node` / `node.exe`) → `DSH_DESKTOP_NODE_EXECUTABLE` → a node next to the interpreter → `%DSH_HOME%\dsh-runtimes\*\dependencies\node\bin\node[.exe]` → `<app install dir>\resources\runtime\*\dependencies\node\bin\node[.exe]`. If all miss it falls back to PATH, and if that fails too it prints an actionable error and exits with 127 (no more cmd's `'node' is not recognized` flash).

<a id="model-tools"></a>
## Model Tools

**Choosing a connection**: call `remote_ssh_profiles` first to check names and auth methods, then pass the returned `id` as `profileId`. The same host may have several profiles. The plugin supplies saved passwords or keys automatically — never send a password to the model. You may also pass `host` + `user` (+ `port` / `keyPath`) for an ad-hoc key connection — such inline connections do **not** read saved passwords and carry no ProxyJump; a self-run `scp` does not inherit plugin credentials either. For jump hosts or passwords, save a profile and use `profileId`.

**Choosing a transport**: when you already have the full text, use `remote_ssh_write` to write straight to the remote (it overwrites; the parent directory must exist) and `remote_ssh_cat` to read it back. Prefer absolute remote paths when naming a connection explicitly. Only a bulk push from the workspace mirror needs `remote_ssh_push`, scoped with `paths`.

### Tool reference

| Tool | Purpose |
| --- | --- |
| `remote_ssh_profiles` | List connection profiles + the current session's remote workspace context (`id` / `profileId` / `title` / `remotePath` / `mirrorPath`) |
| `remote_ssh_exec` | Run a remote command (default 120 s **local wait budget**; `timeoutMs` widens / disables it; `stdin` writes standard input; cancelling with the stop button SIGHUPs the remote process group) |
| `remote_ssh_kill` | Force-close pooled SSH sessions and best-effort SIGHUP their remote process groups (the recovery hatch for hung commands; `all: true` closes every session) |
| `remote_ssh_ls` | List a remote directory |
| `remote_ssh_cat` | Read a remote file (base64 transfer, binary-safe; up to 4 MiB per read, the excess is cut and flagged with `truncated`) |
| `remote_ssh_write` | Create or overwrite a remote text file directly (`base64 -d` write; up to 4 MiB of content per call, larger content is refused with an error) |
| `remote_ssh_upload` | Local workspace → remote, single file (binary-safe) |
| `remote_ssh_download` | Remote → local workspace, single file (binary-safe) |
| `remote_ssh_grep` | Search remote file contents (`grep -rnIE`; `include` / `ignoreCase` / `maxResults`, default 200) |
| `remote_ssh_glob` | Find remote files (`find -name`; `maxResults`, default 500) |
| `remote_ssh_mkdir` | Create a remote directory (`mkdir -p`, parents included) |
| `remote_ssh_delete` | Delete a remote file / directory (`rm -rf`, irreversible) |
| `remote_ssh_move` | Move / rename (`mv`) |
| `remote_ssh_sync` | Sync the remote into the local mirror (**whole tree**; narrow with `paths` / `exclude`; oversized roots are refused; mirror-only files are not deleted by default) |
| `remote_ssh_push` | Push local mirror changes back to the remote (always excludes the plugin's own `.remote-ssh.json` and placeholder `README.md`) |
| `remote_ssh_diff` | **Read-only** diff between the two sides (`direction`: `mirror-only` default / `remote-only` / `both`): self-check for command outputs and for remote leftovers from a local `rm`; never pushes or deletes |

Inside a remote-workspace session you can call the tools without `profileId` or other connection parameters; relative paths resolve against the workspace's remote directory (`remote_ssh_exec` `cd`s there first). `remote_ssh_exec` uses a persistent SSH session pool — ≈15× faster per command in real measurements.

**Remote semantics**: `timeoutMs` is only a **local wait budget** — when it expires the plugin stops waiting and drops the session; it **does not terminate the remote command** (the remote process may keep running, its output is simply no longer returned; disconnecting or quitting DSH is the same). For a hard remote limit use the remote's own `timeout <seconds> <command>`. Only **cancelling with the stop button** and `remote_ssh_kill` mean "terminate": the plugin sends SIGHUP to the remote shell's process group (waiting up to 4 s; same meaning as closing a terminal — tasks started with `nohup` / `setsid` are unaffected).

### Examples

**Example 1 · Run a remote command** (`remote_ssh_exec`, default 120 s timeout):

```json
{
  "command": "sinfo -h -o '%P %a %D %t %N' | head -20",
  "timeoutMs": 30000
}
```

Returns `{ ok, exitCode, stdout, stderr, error, truncated, isTimeout }` — for example:

```json
{ "ok": true, "exitCode": 0, "stdout": "cpu* up 12 idle 8 ...\n", "stderr": "", "error": "", "truncated": false, "isTimeout": false }
```

**Example 2 · Read and write files (no sync needed)**:

```json
{ "path": "~/project/config.yaml", "content": "lr: 0.001\nepochs: 50\n" }
```

```json
{ "path": "~/project/train.py" }
```

`remote_ssh_cat` transfers over base64 (binary-safe, up to 4 MiB per read); `remote_ssh_write` overwrites (up to 4 MiB of content — for larger content write the mirror file in a remote workspace and let the write-back bridge push it in chunks, or write in chunks with `remote_ssh_exec`).

**Example 3 · Long tasks and hang recovery** (widen explicitly for builds / training; kill a stuck session):

```json
{ "command": "cd ~/project && bash run_train.sh", "timeoutMs": 0 }
```

```json
{ "all": true }
```

`timeoutMs: 0` disables the timeout for this call; the environment variable `DSH_REMOTE_SSH_CMD_TIMEOUT_MS=600000` changes the global default. A timed-out pooled session is dropped and rebuilt automatically; `remote_ssh_kill` is the manual hatch available at any time.

**Example 4 · Tool calls inside a remote workspace** (no `profileId`; relative paths resolve against the workspace's remote directory):

```json
{ "path": "configs/exp1.yaml" }
```

**Example 5 · Local mirror sync and push** (edit offline, then upload in one go):

```json
{ "workspaceId": "w_xxx", "paths": ["src"], "exclude": ["data", "*.log"] }
```

```json
{ "workspaceId": "w_xxx" }
```

`remote_ssh_sync` pulls the remote into the local mirror; `remote_ssh_push` pushes mirror changes back to the remote (tar over ssh, batch-efficient). Details in [Write-back Bridge & Mirror Sync](#writeback-and-sync).

### Single-file transfer

Upload example: `remote_ssh_upload({profileId: "<saved connection id>", localPath: "dist/logo.png", remotePath: "/tmp/logo.png"})`. Download with `remote_ssh_download`; the two paths still mean local and remote respectively. It reuses the connection's password or key and does not require a local mirror. Only inside a remote workspace, omitting `profileId`, may `remotePath` be relative to the workspace.

- Requires a GNU/Linux remote (Bash, GNU coreutils) and a DSH that provides byte read/write, working-directory and sandbox-policy services; unavailable in read-only sessions. Local paths are confined to the session workspace. Single file ≤ 4 MiB, a dedicated SSH connection, a 120 s transfer wait, cancellable, no automatic retry on failure.
- No overwrite by default. Uploads go to an existing parent directory and are published only after a SHA-256 check; the target must not be a symlink; `overwrite: true` replaces the whole file (new files are usually 0600 — original permissions, owner and ACLs are not preserved). After an interrupted connection, check the target state first. Downloads verify length and SHA-256 and are written atomically by DSH; even with overwrite specified, read and version checks still apply.

<a id="writeback-and-sync"></a>
## Write-back Bridge & Mirror Sync

### Write-back bridge (the agent's `write` / `edit`)

The model-side file tools (the agent's `write` / `edit`) go through the **in-process** `ctx.fs` (the host base bundle mounts the local `fs-sandbox`) and never touch an HTTP route. The plugin wraps `ctx.fs`'s `writeText` / `editText`: the **original write still happens** (mirror content, sandbox fence and write-intent semantics unchanged), and on success the same content is pushed **directly to the matching remote file** (not a whole-mirror tar, so an old mirror can never overwrite other remote files), creating the remote parent directory with `mkdir -p` first. If the wrapper is unavailable (service missing / replaced) the plugin falls back to the old behaviour and says so in the log.

- **Large files still push**: content over 4 MiB is appended in base64 chunks (3 MiB chunks) and the remote byte count is verified, so it no longer fails deterministically.
- **Push failure is an error by default** (`writeBackFailure: "error"`): the message says the local mirror write succeeded and only the remote push failed, and offers `remote_ssh_push` as the remedy. To restore the old "log only, do not disturb the tool result" behaviour, set `writeBackFailure: "log"` (or `DSH_REMOTE_SSH_WRITEBACK_FAILURE=log`); in that mode, when Guard B blocks a push, the full report with remediation steps is written to the log too.
- **Guard B (on by default)**: after a successful push the plugin records the remote `size:mtime` (`<DSH data root>/remote-ssh/writeback-mtimes.json`) and re-checks it before the next push to the same path: **different, or the remote file is gone → no push**, with an error saying the local mirror write succeeded but the remote push did not, and two ways out: `remote_ssh_sync` (pull and compare) / `remote_ssh_push` (confirm the local side wins). On a shared cluster the most common "other writer" is **your own job that just finished** — this guard stops exactly the case where a job changed the remote, the mirror is still old, and the agent writes again and silently wipes the job's changes.
  - It only compares the remote against its own timeline (never against local mtime: clock skew across machines and tar / base64 rewrites make the two incomparable); **unreadable ≠ changed** — a failed `stat` or ssh jitter counts as "unknown state" and the push proceeds, leaving one log line.
  - An explicit remote write (`remote_ssh_write`, a file-panel save, `remote_ssh_upload`) or a successful `remote_ssh_push` / `remote_ssh_sync` clears the records (the mirror and remote agree again afterwards) — that is also the official way out after being blocked. `remote_ssh_delete` / `remote_ssh_move` clean the records for the affected paths.
  - **Turn it off**: the `writeBackFreshness: false` setting, or the environment variable `DSH_REMOTE_SSH_WRITEBACK_FRESHNESS=off` (back to unconditional overwrite).
- **Keep drafts off the remote**: a workspace can set `writeBack: false` to disable write-back entirely, or `writeBackExclude` to exclude paths (mirror-relative, supports `*` / `**` / `?`, a trailing `/` means a directory prefix), e.g. `["_patch/**", "*.log"]`. Both **only affect write-back**; `remote_ssh_push` can still push what you want by hand.
- **Command outputs are not written back automatically**: the bridge only wraps `write` / `edit`; files produced by running `bash` / `remote_ssh_exec` in the mirror directory (builds, scripts) land in the mirror only and are **not** pushed, with no failure signal. Before delivering, call the read-only `remote_ssh_diff` to list mirror-only files, then `remote_ssh_push` what you meant to ship; do **not** rely on write-back to cover command outputs (build caches and temp dumps should not silently reach a shared cluster either). A local `rm` in bash does not delete the remote copy either (by design, to protect shared-cluster files): check remote leftovers with `remote_ssh_diff` and `direction: "remote-only"` (or `"both"`), then `remote_ssh_delete`. `edit` / `write` can also modify files that exist on the remote but not yet in the mirror (they are materialised from the remote into the mirror, version-checked and then written back).
- Every switch here is also available in the settings panel (see [Settings & Configuration](#settings)).

### Local mirror sync: `remote_ssh_sync` / `remote_ssh_push` / `remote_ssh_diff`

`remote_ssh_sync` pulls the remote into the local mirror directory; `remote_ssh_push` pushes mirror changes back to the remote (tar over ssh). Sync is a gated whole-tree operation with a fixed order: *size sentinel → unpack into a temp directory → (whole-tree only) compare mirror-only files → atomic replace*; any failure leaves the old mirror untouched.

| Parameter | Effect |
| --- | --- |
| `paths` | Only sync these sub-paths (relative to the remote root), e.g. `["src","docs"]`. **A partial sync only overwrites those sub-paths and deletes nothing else in the mirror.** |
| `exclude` | Exclude rules (relative to the remote root, `*` supported), passed down as `tar --exclude=./x`, e.g. `["data","*.log"]` |
| `force` | Explicit confirmation: skip the size sentinel and the mirror-only file protection (only when a full whole-tree copy is really intended) |
| `maxBytes` | Size limit for this sync, overriding the workspace setting and the default **2 GiB** |
| `timeoutMs` | Wall-clock budget for this sync, default **10 minutes** (0 = unlimited) |
| `repairNames` | Clean up mojibake names left in an old mirror by older versions pulling non-ASCII names on Windows (only deletes copies proven to be a GBK-mangled form of a correct remote name; content follows the remote) |

```json
{ "workspaceId": "w_xxx", "paths": ["src"], "exclude": ["data", "*.log"] }
```

- **Size sentinel**: before deleting anything it runs `du -sb -c -- <scope>` (15 s budget, only over what is being synced). Over the limit, probe timeout, no `du` on the remote, unparseable output — **refused** outright, requiring an explicit `force: true`. Default limit 2 GiB (workspace `syncMaxBytes` / `DSH_REMOTE_SSH_SYNC_MAX_BYTES`).
- **Mirror-only files are not deleted by default**: before a whole-tree sync it compares the old mirror with the pulled result and refuses if any file exists in the mirror but not on the remote, listing up to 20 of them and suggesting `remote_ssh_push` first, or `force: true` to abandon them. The plugin's own `.remote-ssh.json` and placeholder `README.md` do not count (identified by content fingerprint).
- **`push` does not pollute the remote root**: `.remote-ssh.json` is always excluded (connection info never goes to the remote), and so is the plugin's placeholder `README.md` (your own `README.md` with the same name is unaffected).
- ⚠️ **`exclude` does not suppress paths explicitly listed in `paths`** (tar does not apply `--exclude` to command-line members): to exclude a large directory, raise `paths` to its parent so the large directory becomes a "member" rather than a "target". Also, an exclude pattern matching nothing **neither errors nor warns** (tar semantics).
- **Non-ASCII file names**: Windows' `tar.exe` (bsdtar) decodes raw UTF-8 names in ustar headers using the local ANSI code page and silently mangles them. The plugin makes the remote use `--format=pax --pax-option=delete=atime,delete=ctime,delete=mtime` (capability probe cached per connection; the size cost is zero compared with ustar); names already mangled in an old mirror are cleaned with `repairNames: true` (the first whole-tree sync lists the `mangled → correct` mapping).
- **Wall-clock budget**: sync / push default to 10 minutes (`timeoutMs` adjustable, 0 = unlimited; `DSH_REMOTE_SSH_SYNC_TIMEOUT_MS` changes the default); on timeout both ends are terminated and the old mirror is left untouched.
- **`remote_ssh_diff`** is read-only: `direction` is `mirror-only` (default, mirror-only files) / `remote-only` (remote-only files, e.g. leftovers a local `rm` did not propagate) / `both`; `paths` / `exclude` narrow the scope; it never pushes, deletes or modifies anything.

<a id="file-reference"></a>
## `@` File Reference Completion

In a remote-workspace session, typing `@` lists candidates from the **remote** (the same tree as the Files tab), not from the local mirror:

- **Index source**: git repositories use `git ls-files --cached --others --exclude-standard` (respects `.gitignore`, includes untracked files; measured on a real supercomputer: 0.117 s / 137 entries); non-git directories fall back to a bounded `find` (`maxdepth 5` + pruning, measured 1.57 s / 3121 entries);
- **Exclusion happens on the remote, before truncation**: `git ls-files --cached --others` output is not globally sorted (untracked files come first in readdir order), so directories like `node_modules/` could fill the first twenty thousand lines and eat the quota — excluded directories are therefore filtered by remote `grep -vE` before `head` (same source as `-prune`, regex generated from the same exclude table), with client-side filtering as a second safety net; a warning is logged when the index hits its cap so files may be missing;
- **Query semantics match the official provider one by one**: `@` and `@src/` list remote directories; `@read` runs index fuzzy matching (exact name > prefix > name substring > path substring > subsequence, directories weighted +25);
- **Never blocks the input box**: the index is cached per workspace for 60 s (invalidated after writing files / running commands), and each completion waits at most 900 ms — on timeout the old index answers and the rebuild continues in the background; large repos also get three-level degradation (full git 6 s → index-only git 3 s → bounded `find` `maxdepth 3` + 5 s), with a bounded `find` as an immediate fallback while the index is not ready; on connection errors it falls back to the local behaviour;
- **Local workspaces are unaffected**: non-remote sessions delegate straight to the host implementation; indexing and ranking are untouched.

<a id="timeout-and-cancel"></a>
## Command Timeout & Recovery

All SSH commands default to a **120 second** timeout (issue #5): a hung remote command (network stall, frozen remote process, a `cat` waiting on stdin) can no longer occupy the session forever and stall everything after it.

- **Automatic recovery on timeout**: the pooled session is discarded and rebuilt automatically, so subsequent commands keep working; one-shot connections terminate the SSH process;
- **Explicit widening**: `remote_ssh_exec`'s `timeoutMs` (milliseconds) overrides the per-call budget, `0` disables the timeout (long builds / training); the `DSH_REMOTE_SSH_CMD_TIMEOUT_MS` environment variable changes the global default;
- **Manual hatch**: `remote_ssh_kill` (or `all: true`) force-closes one / all pooled sessions, so hung commands can be cleaned up at any time;
- **Remote semantics of cancel / timeout / kill**: cancelling with the stop button and `remote_ssh_kill` try to **terminate the remote process group** (SIGHUP, waiting up to 4 s); a `timeoutMs` timeout or a disconnect only **stops waiting** — the remote command may keep running (use the remote `timeout` for a hard limit);
- Timed-out commands are **never retried automatically** (retrying a hung command only hangs again), and cancels are never retried either (re-running a command the user just stopped is the worst side effect); the model decides whether to use `remote_ssh_kill` or try another command.

<a id="settings"></a>
## Settings & Configuration

### The "Remote Connections" settings section

- **Connections**: add a connection, "Save and test", a per-row "Test Connection" (the result and last test status show below the row), "Edit" (in place; the connection `id` is unchanged), "Delete" (asks first and spells out which remote workspaces and mirror directories go with it); top-right "Import from ~/.ssh/config…" to tick and import hosts.
- **Remote workspaces**: each row shows the connection and remote path, write-back on / off and sync-scope tags (whole tree / N synced paths) plus an unsaved marker; buttons are "↓ Sync from remote", "↑ Push to remote", "Delete"; the collapsible "Write-back & sync" area holds "Enable write-back", "Write-back excludes", "Sync scope", "Sync excludes", "Size limit (GiB)".
- **Advanced** (collapsed by default): "Write-back & terminal (advanced)" — "When a write-back push fails" (make it visible to the model / log only), "Check the remote before pushing", the default sync scope for new workspaces (`defaultSyncPaths` / `defaultSyncExclude` / `defaultSyncMaxBytes`), and `nodePath`.

**Connection fields**: `name`, `host`, `port` (default 22), `user`, `authMethod` (`key` / `password`), `keyPath`, `password` (`secret`, stored locally only; leaving it blank while editing keeps the saved password), `remoteRoot` (default `~`), `proxyJump`.

**Remote workspace fields**: `title`, `remotePath`, `mirrorPath`, `shellWorkspaceId` (the shell's native workspace id, used to align the globe badge precisely), `syncPaths`, `syncExclude`, `syncMaxBytes` (0 = global default), `writeBack` (default `true`), `writeBackExclude`.

**Global preference fields**: `nodePath`, `writeBackFailure` (`error` / `log`), `writeBackFreshness`, `defaultSyncPaths`, `defaultSyncExclude`, `defaultSyncMaxBytes`, `warmConnections` (default `true`: 2 s after mounting, the plugin sends one no-op command per connection that has remote workspaces to warm the pooled session; `false` or `DSH_REMOTE_SSH_WARM=0` disables it).

**Storage**: connections and workspaces live in this plugin's loader-row Config (the new `settings` API since DSH 0.1.7-rc.2, fields marked `.volatile()`; older versions use the old `settings` API). Connections / workspaces written to `settings.yaml` before 0.1.7 are migrated once on the first start of a newer version (IDs and `mirrorPath` fully preserved).

**SSH config inheritance** (issue [#21](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/21)) has three layers:

1. **Importing ≠ inheriting at runtime**: "Import from ~/.ssh/config" copies the Host block's HostName / User / Port / IdentityFile / ProxyJump into the connection profile; editing `~/.ssh/config` later does not sync automatically (re-import). Import parses only `Host` blocks (`Include` is followed recursively), skips names containing `*` / `?` (so a global `Host *` is not imported — but ssh still applies it when connecting), and does not parse `Match` blocks.
2. **At connect time the connection profile wins**: the plugin always targets `user@host` and **always** passes `-p <port>` (22 when empty), and command-line arguments beat config — so port and user must be right (import fills them in); only when `keyPath` and `proxyJump` are **empty** does ssh use the config's `IdentityFile` / `ProxyJump`.
3. **Aliases and other options**: when the host is a Host alias, options the plugin does not set explicitly (`ProxyCommand`, `Compression`, `Ciphers`, `SetEnv`, …) apply as usual, but the plugin's own `-o` options (see [Security & Privacy](#security)) override same-named ones.

### Environment variables

| Variable | Effect | Default |
| --- | --- | --- |
| `DSH_REMOTE_SSH_CMD_TIMEOUT_MS` | Default remote command timeout (ms, `0` = disabled) | `120000` |
| `DSH_REMOTE_SSH_SYNC_TIMEOUT_MS` | Wall-clock budget for sync / push (ms, `0` = unlimited) | `600000` |
| `DSH_REMOTE_SSH_SYNC_MAX_BYTES` | Default size-sentinel limit for sync (bytes) | 2 GiB |
| `DSH_REMOTE_SSH_SYNC_PAX` | PAX mode for the remote tar when pulling on Windows: `off` / `none` disables, `min` / `plain` / `1` forces; unset = auto on Windows | auto |
| `DSH_REMOTE_SSH_WRITEBACK_FAILURE` | When a write-back push fails: `log` logs only, anything else = error | `error` |
| `DSH_REMOTE_SSH_WRITEBACK_FRESHNESS` | `off` disables the pre-push remote freshness check (Guard B) | on |
| `DSH_REMOTE_SSH_NODE` | Absolute node path for the terminal wrapper (below the `nodePath` setting) | auto-resolved |
| `DSH_REMOTE_SSH_ASKPASS` | Explicit `.cmd` askpass helper in a pure-ASCII directory (Windows password auth) | auto-selected |
| `DSH_REMOTE_SSH_SCP=0` | Disable scp for large files on Windows remotes; force 36 KB chunked stdin | scp when available |
| `DSH_REMOTE_SSH_WARM=0` | Disable the pooled connection warm-up 2 s after startup | on |
| `DSH_REMOTE_SSH_DEBUG_SHAPE=1` | Debug: dump the settings shape to `<profileHome>/dsh-remote-ssh-settings-shape.json` | off |
| `DSH_REMOTE_SSH_NO_LAUNCH=1` | Dry run: `open.external` does not actually invoke the local opener (tests) | off |

### Data and file locations

| Path | Contents |
| --- | --- |
| `<DSH data root>/remote-workspaces/<workspaceId>/` | The remote workspace's local mirror (`.remote-ssh.json` + placeholder `README.md`); the legacy root `~/.dsh/remote-workspaces` is still recognised |
| `<DSH data root>/remote-ssh/dsh-remote-shell.js`, `dsh-remote-shell.cmd` / `dsh-remote-shell` | The integrated-terminal wrapper (rewritten on every plugin load) |
| `<DSH data root>/remote-ssh/writeback-mtimes.json` | Remote `size:mtime` records of the write-back bridge (Guard B) |
| `C:\ProgramData\dsh-remote-ssh\askpass.cmd` → `C:\Users\Public\dsh-remote-ssh` → `~/.dsh/remote-ssh` | The askpass helper for Windows password auth (the first pure-ASCII, writable location wins) |
| This plugin's loader-row Config (settings) | Connection profiles (including passwords) and remote workspace records |

<a id="compatibility"></a>
## Compatibility

**Measured matrix** (all verified on real runtimes / sandboxes; anything not measured is marked as such):

| Component | Version | Status |
| --- | --- | --- |
| DSH | **0.4.0-rc.2** (sandbox, `dsh-web-app`) | ✅ Built-in Files tab talks to the remote (2.4.70); tab header remote path + "REMOTE" badge + auto-expanded search bar + folder palette (2.4.71); the plugin manager shows "Remote SSH"; the peer range covers `^0.4.0-rc.1` |
| DSH | 0.4.0-rc.1 | ✅ Compatibility gate lets it through (2.4.61); sandbox-tested with better-sidebar 0.37.0: plugin loads, >20 MB file preview / download and Range (2.4.64). Built-in Files tab support (since 2.4.70) is measured on 0.4.0-rc.2; both versions share the same code path |
| DSH | **0.3.0-rc.1** (the `next` channel; the install the reporter of issue [#48](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/48) had refused) | ✅ **installable since 2.4.55**: the three DSH peers now name `^0.3.0-rc.1` explicitly. The evidence is a **dependency-surface comparison**, not a local run: `dsh-tools`' `DefineToolOptions` only gained optional fields (`host` / `guidance`) relative to 0.2.2 and `defineTool` still exists; `dsh-client-ui-primitives` still exports `Modal`; `dsh-client-locale` still has `register` / `bind` / `subscribe` / `getSnapshot`. ⚠️ 0.3.0-rc.1 itself has not been run here; 0.3.0-rc.4 has been sandbox-tested (2.4.59 / 2.4.60 fixed two issues on that version) |
| DSH | **0.2.1-rc.1** (DeepSeek Harness desktop nightly, measured 2026-10-17) | ✅ supported since 2.4.32: the trust source moved from the now-removed `ctx.webRuntime.trustedHosts` to **`ctx.webStartup.trustedHosts`** (both soft-injected: older hosts fall back to the old source, and with neither it stays loopback-only), so `--trusted-host` remote access really takes effect; the three DSH peers explicitly add `^0.2.1-rc.1`; every API was re-checked — `webServer` / `subprocess` / `settings` / `slots` / `locale` / `defineTool` / cordis lifecycle unchanged (tools register, `testConnection` measured 200), zero warns / errors from this plugin. ⚠️ The host's new "a bound listen IP is trusted" exception is **not** followed here (deliberately stricter: these routes sit outside the host's browser token auth; use an explicit `--trusted-host` for remote access) |
| DSH | **0.2.0-rc.1** (DeepSeek Harness desktop nightly, 2026-09-28) | ✅ adapted and verified on a real runtime since 2.4.16: the peer range names that line explicitly (otherwise the harness **refuses install / activation**); the new `settings` API and old-data migration keep working (after upgrading, the first start restored every connection and workspace); the terminal patch still hits `terminal-controller`; the client inject list dropped the no-longer-provided `dsh-client-runtime` |
| DSH | **0.1.7-rc.2** (DSH Desktop v2.0.15) | ✅ since 2.4.15: the new `settings` API (`configure` / `describe` / `update`, data stored in this plugin entry's Config with `.volatile()` fields) + **one-time migration of the old `settings.yaml`** (connection / workspace IDs and `mirrorPath` fully preserved, nothing to rebuild); the sidebar terminal moved to the host's native `terminal-controller`, and the patch now covers both it and `better-sidebar` |
| DSH | 0.1.5-rc.1 / 0.1.6 / 0.1.0-rc.6 lines | ✅ host services / settings / tools / slots / upload & download interception all compatible (still covered by the peer range); ⚠️ **2.4.40 and earlier** misdetect the settings generation on this line (both APIs present → takes the 0.1.7+ branch → reads always empty, writes throw `namespace not registered`, i.e. "the connection list is always empty, import and save do nothing", issue [#34](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/34)); **fixed in 2.4.41** |
| DSH | 0.1.2-rc.1 stable line | ✅ (the 2.3.x-era baseline) |
| dsh-better-sidebar | 0.15.0 – 0.18.0 | ✅ `fs.tree` / `fs.read` / `fs.write` + `fs.search` (the `{ matches: cwd-relative '/'-separated paths, truncated }` contract, since 2.4.11; returning only `entries` crashed the "search by file name" route) |
| dsh-better-sidebar | 0.19.x | ⚠️ the plugin supports the 6-endpoint contract (incl. `fs.rename` / `fs.remove`); 0.19.0 / 0.19.1 themselves cannot load their host half on DSH Desktop — downgrade to 0.18.0 or use a fixed build (see [Troubleshooting](#troubleshooting)) |
| dsh-better-sidebar | **0.20 – 0.24.x** (measured 0.24.1) | ✅ **9 endpoints since 2.4.18**: 0.23+ changed the file tree to **batch `fs.trees`** (one request lists the visible set, ≤ 64 items) and added `fs.mkdir`; 0.24's "open with" goes through `open.external` |
| dsh-better-sidebar | **0.25.0 – 0.26.1** | ✅ **since 2.4.28 – 2.4.31**: every Git-panel endpoint (`git.*`) is taken over by exact routes and runs **on the remote**; 0.25.0's `fs.createFile` and 0.26.1's `fs.readPage` (paged preview of large files) match upstream semantics one by one |
| dsh-better-sidebar | **0.28.0 – 0.28.2** (measured 0.28.2) | ✅ **since 2.4.32 / 2.4.42**: `git.graph` (commit-graph paging with sha256 snapshot cursor, `graph-stale` 409 / `graph-limit` 400) and `git.history` (paged history fallback) are taken over; `git.status` adopts 0.28.0's new shape (`upstream` / `ahead` / `behind` / `detached` / `operation`, per-entry line counts, 2000-entry cap) |
| dsh-better-sidebar | **0.34.0** | ✅ **since 2.4.57**: `git.init` (initialise a repo in an empty directory, on the remote) and `git.commit-info` (commit details) are taken over |
| dsh-better-sidebar | **0.36.0 – 0.37.0** (measured 0.37.0) | ✅ **since 2.4.59**: `fs.realpath` (path normalisation before open-with / reveal), `git.repositories` (Repositories tree / multi-repo list), `git.publish` (publishing a branch without upstream) are taken over — 11 fs / 24 git methods, 3 model-only methods delegated; since 2.4.64 the local branch of `/sidebar/file` streams with Range (0.4.0-rc.1 + 0.37.0 sandbox: >20 MB preview / download); 2.4.66 verified loading and endpoints on 0.4.0-rc.2 + 0.37.0 |
| DSH built-in file sidebar | **0.4.0-rc.1 / 0.4.0-rc.2** (`dsh-client-ui-sidebar-files` + `dsh-api-workspace-files`) | ✅ **remote workspaces supported since 2.4.70 (no dsh-better-sidebar needed)**: soft-injects into the host `workspaceFiles` service's local data view and `search` — file tree list, paged text preview, binary reads and search by file name all come from the remote; `changes` keeps its original implementation (no live refresh for remote directories); local workspaces and older DSH (no such service) are unaffected. **Since 2.4.71** the tab header shows `user@host:/remote/path` + a "REMOTE" badge (no local mirror path), the search bar expands when opened, folder icons use a warm orange palette and row spacing is looser, close to better-sidebar |
| dsh-better-sidebar | **not installed / failed to load** | ✅ **boots normally since 2.4.18** (no more `web boot` block, see [Installation](#installation)): the settings "Remote connections" section, model tools, remote terminal and `@` completion work as usual; ⚠️ better-sidebar's own editor tab and git panel are unavailable (`/sidebar/api/fs.*` belongs to better-sidebar). **On DSH 0.4 the built-in Files tab works since 2.4.70** (see the row above). The host logs a `patch: entry "better-sidebar" not found` warning — normal |
| Remote sshd | standard OpenSSH (Linux / supercomputer / Windows) | ✅ key auth; ✅ password auth (on Windows via the system OpenSSH's native `SSH_ASKPASS`, zero dependencies, the helper lands in a pure-ASCII directory; on POSIX the local `sshpass` is required) |
| Remote OS | Linux / HPC (POSIX shell + GNU tools) | ✅ everything |
| Remote OS | **Windows** (OpenSSH server, default shell = cmd.exe) | ✅ Files tab list / read / write / rename / remove / create, `fs.readPage` paging, media bytes, upload, `@` reference index and search, plus the `remote_ssh_exec` / `ls` / `cat` / `glob` / `grep` / `write` / `mkdir` / `rm` / `mv` model tools: remote commands go through `powershell -EncodedCommand` with the same wire frames as the POSIX branch. One one-shot connection per command (no connection reuse). ⚠️ **Not supported**: `sync` / `push` (tar-over-ssh needs GNU tar and a POSIX shell; refused explicitly) and the Git panel. Only remotes whose default shell is **cmd.exe** are detected; "stop" only drops the local ssh and does not guarantee the remote process ends |
| Model | any (chosen by the host) | The plugin does not pick models; the 16 tools are registered through the host `tools` service |

The plugin never patches DSH sources or injects into the profile dependency tree — everything mounts through the official `cordis.patch.yml` + profile mechanism. `dsh.bundle.patch` inserts `@zhangfengshun/dsh-remote-ssh` into the profile's bundle stack and writes the shell wrapper config into the `better-sidebar` and `terminal-controller` entries (when an entry does not exist that patch target is ignored, harmlessly).

<a id="security"></a>
## Security & Privacy

- **Credentials stay local**: connection profiles (including `password`, schema `role("secret")`) live in this plugin's loader-row Config; the mirror's `.remote-ssh.json` only holds `profileId` / `host` / `port` / `user` / `keyPath` / `proxyJump` / `remotePath` and **never a password**; the terminal wrapper stores no credentials; `remote_ssh_push` always excludes `.remote-ssh.json` and the placeholder `README.md`. The Windows password askpass helper receives the password through an environment variable.
- **Non-interactive channel**: the `remote_ssh_*` tools, the Files tab and "Test Connection" all run in batch mode (`BatchMode=yes` + `PreferredAuthentications=publickey`, or askpass for passwords) and never prompt for QR codes or one-time passwords — by design (batch, concurrent, unattended work cannot wait for a human to scan). **For interactive login (QR code / password / OTP) use the built-in Terminal tab** (`ssh -tt`).
- **ssh options**: every non-interactive connection passes `-o StrictHostKeyChecking=accept-new`, `-o ConnectTimeout=15`, `-o ServerAliveInterval=30`, `-o ServerAliveCountMax=3`, `-o ClearAllForwardings=yes`; non-interactive sessions add `-o BatchMode=yes` / `-o PreferredAuthentications=publickey`. These `-o` options override same-named entries in `~/.ssh/config`.
- **HTTP route access control**: every plugin route (`/remote-ssh/api/*`, `/remote-ssh/upload`, `/remote-ssh/write`, `/sidebar/file`, `/sidebar/api/fs.*`, `/sidebar/api/git.*`, `/sidebar/api/open.external`) uses the host trust verdict: `Host` must be loopback or a host trusted via DSH `--trusted-host`; `Sec-Fetch-Site: cross-site` is refused; when `Origin` is present its hostname must match the request hostname (the literal `null` is refused). `/remote-ssh/api/*`, `fs.*` and `git.*` additionally require the `x-requested-with` header (cross-site attackers cannot send non-simple headers in a `no-cors` POST).
- **Paths and writes**: uploads go to an existing parent and are published only after a SHA-256 check, and the target must not be a symlink; `overwrite: true` replaces the whole file (new files are usually 0600 — original permissions, owner and ACLs are not preserved); single-file transfer confines local paths to the session workspace and is unavailable in read-only sessions.
- **Write-back guard**: before pushing, the plugin checks whether the remote was changed elsewhere (Guard B) — on shared clusters it prefers not to overwrite and reports instead; `writeBack: false` / `writeBackExclude` keep drafts off the remote.

<a id="how-it-works"></a>
## How It Works

Everything hangs off official extension points:

- **HTTP interception** (`ctx.webServer.register`; exact routes beat upstream prefix routes):
  - `/sidebar/api/fs.tree`, `fs.trees`, `fs.read`, `fs.readPage`, `fs.write`, `fs.search`, `fs.rename`, `fs.remove`, `fs.mkdir`, `fs.createFile`, `fs.realpath` (11) and `/sidebar/api/git.*` (24) — remote workspaces go through SSH, local workspaces through the local fs / local git;
  - `/sidebar/file` (preview / download / media bytes, with ETag and a byte cache);
  - `/remote-ssh/upload`, `/remote-ssh/write` (better-sidebar's `/sidebar/upload` and `/sidebar/write` are redirected here on the client);
  - `/remote-ssh/api/*` (prefix: the JSON API shared by the settings page, directory picker, terminal and plugin client: `listProfiles` / `saveProfile` / `deleteProfile` / `testConnection` / `listSshConfigHosts` / `listWorkspaces` / `createRemoteWorkspace` / `updateWorkspace` / `deleteWorkspace` / `getPrefs` / `savePrefs` / `updateWorkspaceGuards` / `envForSession` / `listDir` / `readFile` / `writeFile` / `grep` / `glob` / `mkdir` / `mkdirLocal` / `deleteFile` / `move` / `spawnTerminal` / `terminalWrite` / `terminalRead` / `terminalClose`).
- **`ctx.fs` read shadow (since 2.4.35)**: wraps `ctx.fs`'s read methods (`stat` / `lstat` / `resolve` / `readText` / `streamText` / `readBytes` / `readByteRange` / `listDir`) — **read locally when it exists, go to the remote only when it does not** (files that exist only on the remote work, and paths missing locally keep their original not-found semantics so host features such as skill discovery are unaffected). It also serves the built-in preview and older `ctx.fs` callers.
- **`ctx.fs` write-back bridge**: wraps `writeText` / `editText`; after the original write, the content is pushed to the matching remote file (see [Write-back Bridge & Mirror Sync](#writeback-and-sync)).
- **`workspaceFiles` bridge (DSH 0.4, since 2.4.70)**: soft-injects into the host `workspaceFiles` service; `list` / `stat` / `read` / `readBytes` / `search` for remote-workspace mirror paths go through SSH (`changes` is not bridged).
- **`ctx.fileReferences` wrapper**: in remote-workspace sessions the plugin computes `@` completion candidates itself; every other session delegates to the original implementation (see [`@` File Reference Completion](#file-reference)).
- **shell wrapper**: `cordis.patch.yml` points `better-sidebar` and `terminal-controller` at `<DSH data root>/remote-ssh/dsh-remote-shell[.cmd]`; the wrapper detects `.remote-ssh.json` and runs `ssh -tt`.
- **Model tools**: 16 `remote_ssh_*` tools registered via `ctx.tools.register(defineTool(…))`.
- **Client rendering enhancements** (`lib/client.js`; text / attribute edits only, no React nodes added or removed, self-healing via MutationObserver + a 1 s idempotent re-check): the globe badge on sidebar remote-workspace rows, the better-sidebar tree root label, the built-in Files tab's remote path label / "REMOTE" badge / folder palette / auto-expanded search bar, and the settings nav icon; the "Remote Connections" settings page and the Local / Remote "Add workspace" flow are client slot registrations too.
- **Windows remotes**: the remote is probed on first use (`echo __DSH_PROBE__%OS%__`, cached per connection); Windows remotes then go through the `powershell -EncodedCommand` channel (same wire frames as the POSIX branch), one one-shot connection per command; small writes go through one ssh call and larger content uses `scp.exe` from the same directory (falling back to 36 KB chunked appends).

Remote reads use a **single-round-trip merged read**: one pooled command returns the `size/mtime` frame and the file content together (text-like extensions prefer a raw transfer; a byte-length + U+FFFD double check falls back to base64 on mismatch, byte-identical); together with the host-side result cache and invalidation (next section).

<a id="caching-and-consistency"></a>
## Caching & Consistency

Remote reads and directory listings are cached on the host side (read LRU 32 entries + list LRU 64 entries, TTL 5 s; entries over 1 MiB are not cached, 32 MB total byte budget so large files do not linger): within the TTL reopening a file or switching tabs costs **0 network round trips**; after expiry a lightweight mtime+size re-check avoids re-transferring unchanged content.

Other caches:

- **Media byte cache**: `/sidebar/file` byte results are cached for 30 s (up to 48 entries, ≤ 8 MiB each, ≤ 64 MiB total); together with `ETag = "size-mtime"` reopening returns `304`;
- **Git status cache**: remote `git.status` 5 s TTL + epoch-aware; repo discovery 60 s; `git.*` uses its own pooled session (`|git`) so it never queues behind file-tree traffic;
- **Remote home cache**: `printf %s "$HOME"` cached per connection for 10 minutes (used by open.external to expand `~`);
- **`@` index cache**: per workspace for 60 s (invalidated after writing files / running commands);
- **Pooled sessions**: idle sessions are closed after 30 minutes; warmed 2 s after the plugin mounts; an ssh exit code 255 or a broken session drops it and retries once over a one-shot connection (timeouts and cancels are never retried).

Writes, deletes, moves, mkdir, upload, push, a successful remote exec and mutating git subcommands (add / reset / commit / checkout / revert / cherry-pick …) invalidate the relevant caches, with a per-connection cache epoch as a safety net for blind spots such as "same second, same size" writes. Changing connection parameters (host / port / user / auth / key / jump host) immediately discards the old identity's pooled sessions and all caches.

<a id="troubleshooting"></a>
## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| The remote's OpenSSH default shell is PowerShell (not cmd.exe) and the Files tab still cannot connect | `%OS%` in the probe only expands under cmd.exe, so such remotes are treated as POSIX. Set the sshd `DefaultShell` back to `cmd.exe` (a PowerShell default shell is not supported yet) |
| "Sync" / "push" is refused on a Windows remote, or the Git panel errors out | Both are **not adapted**, not a malfunction: `sync` / `push` rely on tar-over-ssh (GNU tar + POSIX shell), and the Git panel's remote scripts are POSIX shell. Edit remote files through the Files tab, upload, or use tools such as `remote_ssh_write` |
| Saving or uploading large files on a Windows remote hangs, or reports an scp error | When Windows OpenSSH hands exec stdin to PowerShell, data beyond about 100 KB stops arriving and EOF is unreliable. So content up to about 36 KB goes through one ssh call, and larger saves and uploads switch to **scp** (`scp.exe` next to the local ssh, same connection arguments and password channel). When scp is unavailable (no `scp.exe`, remote path is not a drive-letter absolute path, transfer fails) it falls back to 36 KB chunked appends — slower, but it completes. `DSH_REMOTE_SSH_SCP=0` forces the chunked path |
| "Test Connection" reports `Permission denied (publickey)` | ① The key has a passphrase: the plugin runs in batch mode (`BatchMode=yes`) and cannot prompt — load it with `ssh-add` first, or remove the passphrase; ② Windows host with a user in Administrators: the public key must go into `C:\ProgramData\ssh\administrators_authorized_keys`; ③ the username form (`user` / `.\user` / `user@domain`) must match what works manually |
| The sidebar file tab shows 「这类内容还没有可用的查看方式。」 | The `dsh-better-sidebar` host half did not load: 0.18.1 / 0.19.0 / 0.19.1 fail a runtime import of `SessionLogOffset` on DSH Desktop — downgrade to 0.18.0 or use a fixed build (upstream PR [#641](https://github.com/omdsh-dev/DSH-better-sidebar/pull/641)) |
| The whole frontend reports `Failed to load plugins` / `web boot: 1 entry did not activate` / `@zhangfengshun/dsh-remote-ssh: pending (waiting for service: betterSidebar)`, and Desktop shows "plugin recovery" | A known issue in ≤ 2.4.17 (issue [#18](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/18)): the plugin then declared better-sidebar's client service as a **hard dependency**, so without it the frontend stayed pending (a cordis fiber stays inactive when any inject key is missing). **Upgrade to 2.4.18**; or temporarily install `dsh-better-sidebar` (matching the kernel's version line) and restart |
| A remote workspace's Files tab shows the local mirror (only `README.md` / `.remote-ssh.json`) | ① The built-in Files tab needs DSH 0.4 and plugin 2.4.70 or later; ② the better-sidebar file tree needs plugin 2.4.18 or later and a restart (0.23+'s batch `fs.trees`, 0.25's `fs.createFile` etc. must be taken over, otherwise requests bypass interception and hit upstream, reading the local mirror); ③ on older DSH (0.1 – 0.3) without better-sidebar there is no usable remote file tab — install better-sidebar or upgrade to DSH 0.4 |
| "Open with / reveal" opens the local mirror, or "Open in VS Code" does nothing / cannot connect | `~/.ssh/config` needs an alias **consistent** with the connection (same Host name, or same HostName with matching port and user) — the plugin builds `vscode://vscode-remote/ssh-remote+<alias><remote path>`, so VS Code reuses that entry's `Port` / `User` / `IdentityFile` / `ProxyJump`. Without an alias and with a non-22 port the plugin **falls back to the local behaviour** and logs a warning in the DSH log (never fails silently). Also: do **not** fill in better-sidebar's `openWith.sshHost` — that branch is opened by the client itself with the mirror path |
| "Test Connection" reports **`配置的私钥文件不存在或不可读：…`** (or the raw message has `Warning: Identity file … not accessible`) | The `keyPath` points to a private key that does not exist on this machine (typo, key not synced to the new machine, or `~` written but the file is elsewhere). Fix the path, or **clear `keyPath`** to rely on ssh-agent / `IdentityFile` in `~/.ssh/config`; note that "Test Connection" runs in batch mode, so a passphrase-protected key cannot prompt (use `ssh-add` first) — the raw error means the identity file does not exist or is not accessible |
| The remote requires **QR code / one-time password / 2FA** (`keyboard-interactive`) and "Test Connection" still fails | "Test Connection", the files and the tools use the **non-interactive public-key channel** (`BatchMode=yes` + `PreferredAuthentications=publickey`) and never show a QR prompt — by design (batch, concurrent, unattended work cannot wait for a human to scan). **For interactive login use the built-in Terminal tab** (`ssh -tt`, which can scan QR codes / type passwords / OTPs); to make the files and tools work, add this machine's public key to the remote `~/.ssh/authorized_keys` (a `Permission denied (publickey,password,keyboard-interactive)` reply only says the remote **allows** these methods, not that this plugin can use them) |
| "Test Connection" / tools report `Permission denied` for password auth, and the diagnostics contain `ssh_askpass: posix_spawnp: No such file or directory` or `CreateProcessW failed error:2` | A known issue in ≤ 2.4.42 (issue [#36](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/36)): when the Windows username contains non-ASCII characters (e.g. Chinese), `%USERPROFILE%` (and `%TEMP%` below it) are not ASCII, and Windows OpenSSH launches the askpass helper through a narrow-character path → the helper never runs and ssh sends an empty password. **Since 2.4.43** the helper lands in the first pure-ASCII, writable directory (`C:\ProgramData\dsh-remote-ssh` → `C:\Users\Public\dsh-remote-ssh` → the user directory); if it still fails, point `DSH_REMOTE_SSH_ASKPASS` at a `.cmd` helper in a pure-ASCII directory (two lines: `@<nul set /p x="%RSSH_ASKPASS_PW%"` and `@echo.`) |
| Plugin file capabilities all return 403 when accessed from the LAN / another device | The trust verdict is the same as the host `/api` gateway (loopback + `--trusted-host`). Add the address to DSH's trust list: start with `--trusted-host <host[:port]>` (or access via a paired device); without it only local loopback works |
| Right after a release: `minimumReleaseAge` / `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` / "No matching version" | Supply-chain freshness policy, in two layers: ① **npm metadata propagation** usually takes 1–5 minutes (if `npm view` does not see the new version yet, it is this layer); ② the **DSH Desktop plugin manager uses pnpm**, whose `minimumReleaseAge` window is **24 hours in practice** — for about a day after a release the manager refuses to install it (logs in `<profile>/.plugin-manager/logs/*/pnpm.log` print the cutoff time). Wait for the window and retry. **To install right away**: add the package **name** to `minimumReleaseAgeExclude` in `<profile>/pnpm-workspace.yaml` — measured with pnpm 11.7, the *resolve a new version* path only honours the **plain package name** form; the `name@version` form only applies to *lockfile validation*, so pinning a version still hits `ERR_PNPM_NO_MATURE_MATCHING_VERSION` when replacing the old version |
| After moving to another computer the folder icon of a remote workspace lacks the globe badge | The badge is a client-side DOM decoration (shell workspace rows only have a fixed folder primitive; there is no per-workspace icon API). Its preconditions: client half loaded → host returns remote workspaces → row key / text matches → shell DOM structure unchanged → badge colour visible in this theme (since 2.4.17 it takes the icon's own computed colour). **Diagnose**: run `window.__dshRemoteSshGlobeStats(true)` in the DevTools console — `undefined` means the client half is not loaded (hard-reload the page after upgrading); `remoteWorkspaces: 0` means the host returned no workspaces (check plugin version and harness compatibility); `remoteWorkspaces > 0` with `globesInDom: 0` means the title or DOM did not match (compare `titleSamples` with what the sidebar actually shows) |
| Sync refused: "exceeds the sync limit" / "cannot confirm the remote size within 15 seconds" | The size sentinel: before deleting anything the volume is measured, default limit **2 GiB**. A remote root mixing code and datasets is the normal case. Three ways out: ① `paths: ["src"]` to sync only the sub-paths you need (recommended); ② `exclude: ["data"]` to drop large directories; ③ `force: true` when a whole-tree copy is really wanted. The limit itself is the workspace `syncMaxBytes` or `DSH_REMOTE_SSH_SYNC_MAX_BYTES` |
| Sync refused: "will delete N files that exist only in the mirror" | This is the **data-loss guard**: those mirror files (typically from a failed push or local command outputs) would vanish in a whole-tree replace. `remote_ssh_push` them first, or confirm and retry with `force: true`. The plugin's own `.remote-ssh.json` and placeholder `README.md` are not counted |
| Sync reports "N suspected mojibake file names from an older version" | Copies rewritten by ≤ 2.4.22 when pulling non-ASCII names on Windows (issue [#22](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/22)). Retry with `repairNames: true` to clean them (a whole-tree sync removes them with the atomic replace; a partial sync deletes those copies); make sure the remote is the latest before editing their content |
| **On DSH Desktop the Terminal tab flashes and closes (`'node' is not recognized…`)** | The wrapper needs node, and Desktop deliberately does not put its bundled node on the child PATH. Since 2.4.25 the wrapper resolves an absolute path in the order listed under [Remote Terminal](#terminal); if it still fails, the most direct fix is to **set `nodePath` to the absolute path of the node executable in Settings → Advanced → Write-back & terminal (advanced)** (or set `DSH_REMOTE_SSH_NODE`) |
| **`write` / `edit` errors with "the local mirror write succeeded, but it was not pushed to the remote"** | This is **Guard B**, on by default (issue [#24](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/24)): before pushing, the plugin found the remote file changed since the last push (on a shared cluster usually your own finished job wrote it), so it chooses to **report, not overwrite** — pushing would silently wipe those changes. Handling: `remote_ssh_sync` (or `remote_ssh_cat`) to pull and compare first; to make the local side win, `remote_ssh_push` (a successful push / sync clears the record, so it will not keep blocking). To turn it off entirely: the `writeBackFreshness` setting, or `DSH_REMOTE_SSH_WRITEBACK_FRESHNESS=off`. If the log says "cannot confirm the remote state", that is a connection problem — the plugin **pushes anyway** and leaves one log line (unreadable ≠ changed). With `writeBackFailure: "log"` the tool does not error, but **the full report is still written to the log** |
| `write` / `edit` succeeds but the file is missing on the remote | Only happens in ≤ 2.4.23 (content over 4 MiB was blocked and only logged). Since 2.4.24 content over 4 MiB is pushed in chunks with a byte-count check and other failures error by default (see above); if it still happens, upgrade and restart DSH |
| **Draft / scratch files written inside the session directory get pushed to the remote (a shared cluster project directory)** | The write-back bridge treats the agent's `write` / `edit` as "write the mirror + push to remote". A workspace can set `writeBack: false` to disable write-back entirely, or `writeBackExclude` to exclude paths: mirror-relative, supporting `*` / `**` / `?`, a trailing `/` meaning a directory prefix, e.g. `["_patch/**", "*.log", "scratch/"]`. Both **only affect write-back**; `remote_ssh_push` can still push what you need by hand |
| Large-file reads are truncated | Single-read limit 4 MiB (`remote_ssh_cat` cuts the excess and flags `truncated`; text previews truncate at 4 MiB too). `remote_ssh_write` is also limited to 4 MiB of content per call; for larger files use the write-back bridge (write the mirror file with the agent's `write` / `edit` inside a remote workspace — pushed in chunks with a byte-count check) or `remote_ssh_exec` (`head` / `tail` / `sed` in pieces) |
| A command hangs and never returns | After the default 120 s timeout the session is dropped (a **timeout does not terminate the remote command**); use `timeoutMs: 0` for long tasks, and `remote_ssh_kill` or the stop button at any time — both SIGHUP the remote process group |
| Remote images / PDF / previews open slowly (and stay slow on repeat) | Since 2.4.48 `/sidebar/file` is merged into one command (1 RTT) with a byte cache + ETag (reopening the same image returns 304); the first open no longer pays the SSH handshake (pooled sessions are warmed 2 s after plugin start; disable with `warmConnections: false` or `DSH_REMOTE_SSH_WARM=0`). If it is still slow, check whether the byte-cache limits (8 MiB per entry) are hit or whether the link latency is high |

<a id="model-experience"></a>
## Model Experience

### `remote_ssh_*` tool registration

#### What the model sees

At plugin load the plugin registers 16 `remote_ssh_*` tools once via `ctx.tools.register(defineTool(…))` (`remote_ssh_profiles` / `kill` / `exec` / `ls` / `cat` / `write` / `upload` / `download` / `grep` / `glob` / `mkdir` / `delete` / `move` / `sync` / `push` / `diff`). Tool names, parameter schemas and the bilingual (Chinese + English) descriptions are static and do not change per session. Mutating tools (`remote_ssh_exec` / `write` / `delete` / `move` etc.) say in their descriptions that they modify the remote; `remote_ssh_profiles` tells the model to reuse saved credentials via `profileId` and never ask for passwords. Tool outputs are bounded by each tool's `maxResults` (`grep` default 200, `glob` default 500), the 4 MiB read limit and truncation flags.

#### Token effect

Fixed: the 16 tool names, descriptions (bilingual, around 6k characters in total) and parameter schemas sit in the model context with the host tool list, one copy per session; tool call arguments and results enter the conversation per call.

#### KV Cache effect

Does not affect the KV cache: the tool definitions are registered at plugin load and never change afterwards; the plugin's HTTP routes, rendering enhancements and caches never rewrite the system prompt or history and never inject messages into the conversation.

### Write-back bridge and mirror directory

#### What the model sees

A remote workspace's session directory is the local mirror directory, seeded with a placeholder `README.md` (listing the `remote_ssh_*` tools and saying the remote files are not stored locally). When the model writes a mirror file with the built-in `write` / `edit`, the plugin pushes the same content back to the remote; if the push is blocked by Guard B or fails, the tool returns error text saying the local write succeeded but the remote push did not, with the `remote_ssh_sync` / `remote_ssh_push` remedies (`writeBackFailure: "log"` only logs). The descriptions of `remote_ssh_diff` and `remote_ssh_push` remind the model that files produced by `bash` in the mirror are not written back automatically and must be checked and pushed before delivery.

#### Token effect

Conditional, per call: the placeholder `README.md` only enters the context when the model reads that file; write-back failure text enters the tool result; `remote_ssh_diff` / `remote_ssh_push` lists hold at most 20 entries each (with a `truncated` flag).

#### KV Cache effect

Does not affect the KV cache: the bridge never rewrites the system prompt or history; it only appends the current tool result.

### `@` file reference completion

#### What the model sees

In remote-workspace sessions, `@` completion candidates come from the remote index (`git ls-files` or bounded `find`) and are assembled into the user message's reference by the host; the plugin writes no text to the model itself — the index results are surfaced through the host's file-reference provider.

#### Token effect

Host-controlled: the plugin only supplies candidate lists (within `REF_MAX_RESULTS`); how a selected reference enters the message is up to the host.

#### KV Cache effect

Does not affect the KV cache: completion happens while the user is typing and never changes the prefix of requests already sent.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Gaps without `dsh-better-sidebar`** — better-sidebar's own editor tab and Git panel are unavailable; on older DSH (0.1 – 0.3, no `workspaceFiles` service) the Files tab's remote read/write needs it; on DSH 0.4 the built-in Files tab works, but `changes` is not bridged (no live refresh).
- **The `ctx.fs` read shadow is local-first (since 2.4.35, issue #29)** — `ctx.fs` read methods read the mirror when it exists locally and go to the remote only otherwise. ① If a file was changed remotely by someone else while the mirror also holds an older copy, the **mirror** copy is read (re-pull with `remote_ssh_sync` to refresh); ② remote file changes **never** trigger a live refresh (`ctx.fs.watch` is a no-op for the remote shadow), so previews do not follow updates; ③ whole-file remote reads are capped at 4 MiB.
- **DSH 0.4 built-in Files tab (`workspaceFiles`)** — list / paged text preview / binary reads / search always come from the remote; `changes` is not bridged; search uses remote `find`, prunes common noise directories (`node_modules` / `.git` etc.) and does **not** apply `.gitignore` rules (`respectGitignore` has no effect), while `includeHidden` and the exclude list apply; text preview lazily chunks at 256 KiB and large binary reads chunk at 2 MiB, with the single byte window still bounded by upstream `maxBytes` (default 2 MiB); 2.4.71's remote path label, "REMOTE" badge, folder palette and auto-expanded search bar are client rendering enhancements (no session cwd change): the tab header only **displays** `user@host:/remote/path`, while the tab's context menu / directory actions still receive the local mirror path; once the user collapses the auto-expanded search bar it is not re-expanded in this session.
- **Cache freshness** — files changed by the integrated terminal (`ssh -tt`) or other remote processes rely on the TTL + re-check fallback and can be stale for up to **5 seconds**.
- **Remote `/sidebar/file` preview / download** — pooled sessions cap a single command's output at 8 MiB (about 6.29 MiB after base64 inflation goes through the pool); larger files automatically fall back to a one-shot connection retry (succeeds with one extra reconnect), with a hard limit of 64 MiB per file; the byte cache holds at most 8 MiB per entry (larger files are re-fetched each time).
- **Binary content disguised with a text extension** costs one extra base64 fallback round trip (the result is correct).
- **Single-file transfer** (`remote_ssh_upload` / `remote_ssh_download`) requires a GNU/Linux remote (Bash, GNU coreutils); unavailable in read-only sessions; single file ≤ 4 MiB, dedicated SSH connection, no overwrite by default, no automatic retry.
- **The write-back bridge only covers the agent's `write` / `edit`** — files produced by `bash` / `remote_ssh_exec` in the mirror directory stay in the mirror and are not pushed automatically; a local `bash` `rm` does not delete the remote copy either (check with `remote_ssh_diff`, follow up with `remote_ssh_push` / `remote_ssh_delete`).
- **Sidebar editor save** — files in GBK / UTF-16 / UTF-32 or other non-UTF-8 encodings are refused explicitly (never overwrite them with UTF-8); a stale baseline returns `fs-conflict`, so reload in the editor before editing.
- **Integrated terminal** — password / `keyboard-interactive` connections prompt once per new terminal (the wrapper stores no password and does not use the saved `password` field); passphrase-protected keys need `ssh-add` first.
- **Windows remotes (OpenSSH default shell = cmd.exe)** — `sync` / `push` are not supported (tar-over-ssh needs GNU tar and a POSIX shell; refused explicitly) and neither is the Git panel; one one-shot connection per command (no reuse); only remotes whose default shell is **cmd.exe** are detected (a PowerShell default shell is not supported yet); "stop" only drops the local ssh and does not guarantee the remote process ends.
- **`remote_ssh_exec`'s `timeoutMs` is only a local wait budget** — it never terminates the remote command; use the remote `timeout` for a hard limit.
- **`~/.ssh/config` inheritance** — importing only copies fields (later edits to the config do not sync); at connect time the plugin always passes `-p <port>` and `user@host`, so the config's `IdentityFile` / `ProxyJump` are used only when `keyPath` and `proxyJump` are empty; the plugin's own `-o` options override same-named ones (see [Settings & Configuration](#settings)).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer context — click to expand</summary>

- **Repository layout**: `lib/index.js` is the host (a single ESM file, ~11k lines: HTTP interception, the SSH session pool, the `ctx.fs` write-back bridge and read shadow, the `workspaceFiles` bridge, the `fileReferences` wrapper, the model tools, the settings compatibility layer, the Windows remote channel); `lib/client.js` is the browser bundle (`window.__ModuleLoader__.load`, React `h()` + `@deepseek-ai/dsh-client-ui-primitives`; the settings page, the "Add workspace" flow, the DOM rendering enhancements and all global CSS live here); `locale/zh.json` and `locale/en.json` supply the plugin manager display name and blurb; `cordis.patch.yml` is the bundle patch; `tests/` is the bundled assertion suite.
- **Tests**: in Git Bash put the system directories first on PATH before running (otherwise about 20 tar-related assertions fail falsely):
  ```bash
  export PATH="/c/Windows/System32:/c/Windows:$PATH"
  node tests/run-all.mjs
  ```
  Current baseline: **65 files / 3594 assertions / 0 failures**. Every test file must end by printing `结果: N 通过, M 失败`, otherwise the runner treats it as CRASH.
- **Version discipline**: `package.json`'s `version` must equal the top `## [x.y.z]` version in `CHANGELOG.md`, and the install command in the READMEs must match (several tests guard this).
- **Release procedure, evidence records and known pitfalls** (sandboxes, the real DOM shape `data-files-path="true"`, the 8.3 short-path vs `DSH_HOME` issue, etc.) are all recorded in [MAINTENANCE.md](./MAINTENANCE.md); per-release details live in [CHANGELOG.md](./CHANGELOG.md).

</details>

<a id="changelog"></a>
## Changelog

Version history and per-release details live in [CHANGELOG.md](./CHANGELOG.md). Latest: **2.5.0** (2027-01-02) — the Chinese and English READMEs were redesigned to follow the DSH plugin documentation conventions (front matter, summary, anchored table of contents, Model Experience, Known Limitations and Deferred Work, Dev Note) and corrected against the current code (16 tools, password-auth terminal, better-sidebar 0.34 – 0.37 endpoints, file size limits). Functional changes are in the previous release **2.4.71** (built-in Files tab shows the remote path and a "REMOTE" badge, expands the search bar on open, plugin display name "Remote SSH").

<a id="license"></a>
## License

[MIT](./LICENSE)

<a id="qixi"></a>
## ❤️ Happy Qixi

This project is a Qixi Festival gift for **zhangyi**.

May it connect us as closely as it connects to distant supercomputers. Happy Qixi ❤️

—— August 18, 2026

---

If this plugin helps you, a ⭐ [star on GitHub](https://github.com/ZhangFengshun/dsh-remote-ssh) or a favourite on [DSH Market](https://dshmarket.com) helps more people who work on remote supercomputers find it.
