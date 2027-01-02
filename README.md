---
description: "安装、配置和排查 @zhangfengshun/dsh-remote-ssh 时阅读：类 VS Code Remote-SSH 的 DSH 插件，经 SSH 把远程服务器或超算上的目录打开为原生 DSH 工作区，文件树、预览、搜索、编辑、终端、Git 面板与 16 个 remote_ssh_* 模型工具都直达远端。"
kind: "package-bundle"
---

# @zhangfengshun/dsh-remote-ssh

[English](./README_EN.md) | 中文

## 概述

`@zhangfengshun/dsh-remote-ssh` 让 DSH 像 VS Code Remote-SSH 一样在远程服务器或超算上工作：选一个远端目录，它就成为原生 DSH 工作区。内置「文件」页签、预览、搜索、编辑器保存、集成终端、better-sidebar 的 Git 面板与模型的 `remote_ssh_*` 工具都直接对远端生效，不需要手工同步。插件只通过官方 `cordis.patch.yml` 与 profile 机制挂载，不修改 DSH 源码。不装 `dsh-better-sidebar` 也能启动：DSH 0.4 起内核自带的「文件」页签同样直连远端。

## 目录

**使用本插件**

- [功能特性](#features)
- [截图](#screenshots)
- [安装](#installation)
- [快速上手](#quickstart)
- [远程文件](#remote-files)
- [远程终端](#terminal)
- [模型工具](#model-tools)
- [写回桥与镜像同步](#writeback-and-sync)
- [`@` 文件引用补全](#file-reference)
- [命令超时与恢复](#timeout-and-cancel)
- [设置与配置](#settings)
- [兼容性](#compatibility)
- [安全与隐私](#security)
- [故障排查](#troubleshooting)

**了解实现**

- [工作原理](#how-it-works)
- [缓存与一致性](#caching-and-consistency)

**模型与限制**

- [模型体验](#model-experience)
- [已知限制与暂缓事项](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

**元信息**

- [更新日志](#changelog)
- [许可证](#license)

-----

<a id="features"></a>
## 功能特性

| 能力 | 说明 |
| --- | --- |
| 🔌 SSH 连接 | 密钥 / 密码认证、ProxyJump 跳板机、`~/.ssh/config` 一键导入、「保存并测试」一步验证；已保存的连接可原地编辑（`id` 不变，工作区与会话沿用） |
| 🌐 远程工作区 | 在「添加工作区」里选「🌐 远程目录」，远端目录成为原生 DSH 工作区；本地镜像目录只需登记，不做整树同步 |
| 📂 远程文件 | DSH 0.4 内置「文件」页签（`dsh-client-ui-sidebar-files` + `dsh-api-workspace-files`）直连远端：列表 / 预览 / 搜索；页签头部显示 `user@host:/远端路径` 与「远程」徽标，打开远程文件页时自动展开搜索框 |
| 🗂 better-sidebar | 文件树、预览、编辑器保存、上传、右键「打开方式 / 在文件管理器中显示」与 Git 面板全部改在**远端**执行（已适配 0.15 – 0.37） |
| 💻 远程终端 | 内置「终端」页签自动检测远程工作区，`ssh -tt` 连到工作区对应的远程目录；密钥、密码与 ProxyJump 都可用 |
| 🤖 模型工具 | 16 个 `remote_ssh_*` 工具；远程工作区会话免填连接参数；持久 SSH 会话池（`remote_ssh_exec` 实测 ≈15×）；命令级超时 + `remote_ssh_kill` 兜底 |
| 🔁 写回桥 | agent 的 `write` / `edit` 落本地镜像后定向推回远端对应文件；推送前检查远端是否被别处改动（护栏 B），失败默认报错 |
| 📦 镜像同步 | `remote_ssh_sync` / `remote_ssh_push` / `remote_ssh_diff`：体积哨兵、镜像独有文件保护、子路径与排除规则、墙钟预算 |
| 🗂 `@` 引用补全 | 远程工作区会话里 `@` 补全列**远端**文件（git 仓库 `git ls-files`，非 git 有界 `find`；索引缓存 60 秒 + 900ms 查询预算） |
| ⚡ 性能 | 单往返合并读、raw 文本快路径、读 / 列举 LRU（5 秒 TTL）、媒体字节缓存 + ETag（304）、启动后预热连接 |
| 🪟 Windows 远端 | 默认 shell 为 cmd.exe 的 OpenSSH 远端走 PowerShell 通道：文件页签与模型工具可用；`sync` / `push` 与 Git 面板除外 |
| 🛡 访问控制 | 所有插件路由沿用宿主信任判定（loopback / `--trusted-host`）、Host 与 Origin 围栏；`/remote-ssh/api/*` 另要求 `x-requested-with` 头 |

<a id="screenshots"></a>
## 截图

**设置 → 远程连接**：连接配置（密钥 / 密码 / ProxyJump 跳板机）· 连接测试 · 从 `~/.ssh/config` 一键导入

<p align="center"><img src="assets/settings-remote-connections.png" width="420" alt="设置：远程连接"></p>

**内置「文件」页签**：直接浏览远程主机文件（右侧文件树即远程目录，编辑保存直写远程）

<p align="center"><img src="assets/remote-files-tab.webp" width="820" alt="内置文件页签直接浏览远程文件"></p>

**内置「终端」页签**：自动 SSH 到远程超算（图为 SLURM 作业调度环境）；左侧会话即模型免填调用 `remote_ssh_*` 工具

<p align="center"><img src="assets/remote-terminal.webp" width="820" alt="内置终端页签自动 SSH 远程超算"></p>

<a id="installation"></a>
## 安装

**前置要求**

| 项 | 要求 |
| --- | --- |
| DSH | ≥ 0.1.5-rc.1，peer 范围显式列出每条已验证版本线：`^0.1.0-rc.6 \|\| ^0.1.5-rc.1 \|\| ^0.1.7-rc.2 \|\| ^0.2.0-rc.1 \|\| ^0.2.1-rc.1 \|\| ^0.3.0-rc.1 \|\| ^0.4.0-rc.1`。新版 harness 的兼容性门（按插件自己声明的 DSH peer 范围判定）不会拦住它，**不需要**任何「接受风险」豁免。0.1.2 稳定线请用 v0.18.1 时代的插件版本 |
| dsh-better-sidebar | 可选，≥ 0.15。本插件使用其 `/sidebar/api/` 文件 API、0.24 的 `open.external`「打开方式」端点、0.23 起的批量 `fs.trees` 与 `fs.mkdir`、0.25 的 `fs.createFile` / `fs.readPage`、0.34 – 0.36 新增的 `git.init` / `git.commit-info` / `fs.realpath` / `git.repositories` / `git.publish`（均已适配）。**可以只装本插件**：2.4.18 起未安装它时不再卡住 web boot；**DSH 0.4 起**内核自带的「文件」页签（`dsh-client-ui-sidebar-files` + `dsh-api-workspace-files`）自 2.4.70 起也能浏览 / 预览 / 搜索远程工作区。better-sidebar 专属的编辑器页签与 Git 面板仍需它 |
| 本机 SSH 客户端 | Windows：系统自带 OpenSSH（`%SystemRoot%\System32\OpenSSH\ssh.exe`）；Linux / macOS：openssh-client |
| 远程主机 | 任意标准 OpenSSH sshd（超算 / 服务器 / 跳板机均可；Windows OpenSSH 见[兼容性](#compatibility)） |

**一条命令安装**（无需 token、API Key 或额外配置）：

```bash
dsh plugin --profile <name> add @zhangfengshun/dsh-remote-ssh@2.5.0
```

安装后**重启 DSH**。`@zhangfengshun/dsh-remote-ssh` 必须在 bundles 列表中排在 `dsh-better-sidebar` **之后**。插件管理页里显示的名字是 **「远程 SSH」**（英文界面 `Remote SSH`），由 `locale/*.json` 的 `meta.title` 提供。

卸载：

```bash
dsh plugin --profile <name> remove @zhangfengshun/dsh-remote-ssh
```

> **只装本插件、不装 `dsh-better-sidebar`（或它加载失败）会怎样？** 2.4.18 起可以正常启动：客户端只把内核服务（`slots` / `locale`）声明为硬依赖，better-sidebar 改走**子 fiber 软注入**（`ctx.inject(["betterSidebar"], …)`）—— 装了才注册远程文件编辑器页签，没装就静默降级。
>
> - **能用**：设置页「远程连接」、模型工具（`remote_ssh_*`）、远程终端集成、`@` 远程文件补全；**DSH 0.4 起**内核自带的「文件」页签也能用 —— 2.4.70 起本插件软注入接管宿主 `workspaceFiles` 服务（`dsh-api-workspace-files`），远程工作区的列表 / 文本与二进制预览 / 搜索都走远端（`changes` 不接管，远端目录无实时刷新）。
> - **不能用**：better-sidebar 专属的编辑器页签与 Git 面板 —— 那套 `/sidebar/api/fs.*` 通道属于 better-sidebar。旧版 DSH（0.1 – 0.3，没有 `workspaceFiles` 服务）不装 better-sidebar 时「文件」页签的远程读写仍不可用。
> - 1.0.0 之前的旧版插件在这里会**永久 pending**，前端直接报 `web boot: 1 entry did not activate` / `pending (waiting for service: betterSidebar)`（issue [#18](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/18)）。
> - better-sidebar 缺席时宿主会打一条 `patch: entry "better-sidebar" not found` 的 warn —— `dsh-app-boot` 对缺席的 patch 目标无条件告警，**属正常，可忽略**。

> **装不上 / 插件列表里不出现？** DSH 0.2.0-rc.1 起，harness 会按插件声明的 **DSH peer 版本范围**判定兼容性，覆盖不到当前运行时版本时会**拒绝安装 / 激活**（提示 `Plugin … is incompatible with dsh <版本>`），并在插件管理器里给出逐版本的「接受风险」豁免。2.4.16 起本插件的 peer 范围已显式列出所有已验证版本线，**不需要**豁免即可安装；2.4.55 / 2.4.61 又补上 `^0.3.0-rc.1` 与 `^0.4.0-rc.1`。若你用的是更早的插件版本，请升级而不是点「接受风险」（判定是严格 semver：预发布运行时只被「版本线显式列出」的范围覆盖）。

<a id="quickstart"></a>
## 快速上手

**三步上手**

1. **设置 → 远程连接** → 点「+ 添加连接」，填主机 / 端口 / 用户名 / 密钥或密码 / 默认远程目录 / 跳板机（可选），用「保存并测试」一步验证；也可以保存后点这一行的「测试连接」，结果就显示在这一行下面。已有 `~/.ssh/config` 可点「从 ~/.ssh/config 导入…」勾选主机导入（自动填充 host / user / port / keyPath / ProxyJump）。**已保存的连接点这一行的「编辑」就能改**（换端口、换用户、换私钥）—— 连接 `id` 不变，挂在它下面的工作区与会话继续沿用，不用重建；**「删除」会先弹窗确认**，并写明会连带移除哪些远程工作区（远端上的文件不受影响）。
2. **添加工作区** → 选「选择远程目录…」（或在「添加工作区」弹窗顶部切到「🌐 远程目录」）→ 选连接 → 浏览并选择远程目录；目录还不存在时点「📁 新建目录」就地创建（本地 / 远程 tab 均支持），创建后自动进入新目录；弹窗里还可填可选的「同步范围」。确认后该目录成为原生 DSH 工作区，会话面板的「环境」区会显示远端路径 / 本地镜像 / 本地目录（可复制）。
3. 进入该工作区会话：内置「文件」页签直接显示远程文件（编辑保存直写远端），「终端」页签自动 SSH 到该工作区的**远程目录**。

**会话内直接对模型说**（远程工作区会话中免填连接参数）：

```text
看看 /home/user/project 下有什么，然后把 train.py 的第 20 行改掉
跑一下 squeue -u $USER，把排队情况整理成表格
把这个目录的 *.log 里含 ERROR 的行抓出来
```

<a id="remote-files"></a>
## 远程文件

远程工作区里，文件能力有两条通道，取决于装没装 `dsh-better-sidebar`：

### 内置「文件」页签（DSH 0.4，无需 better-sidebar）

- **2.4.70 起**软注入接管宿主 `workspaceFiles` 服务（`dsh-api-workspace-files`）：远程工作区的文件树列表、文本分页预览、二进制读取、按文件名搜索都取远端；本地工作区与旧版 DSH（没有该服务）零影响。
- **2.4.71 起**客户端渲染层增强：页签头部直接显示 `user@host:/远端路径` + 「远程」徽标（不再显示本地镜像路径），名称段加粗，悬停 `title` 为完整远端路径加说明；目录列表的文件夹图标改用暖橙配色、行距略松、目录名加粗；进入远程工作区的文件页时自动展开内置搜索框（用户亲手收起后本次会话不再自动展开；多个分栏各自独立）。
- 这些是**显示层**增强，不改会话 cwd：页签头部只是**显示**为远端路径，该页签的右键菜单 / 目录动作拿到的路径仍是本地镜像路径。
- 限制（详见[已知限制与暂缓事项](#known-limitations-and-deferred-work)）：`changes` 不接管（远端目录无实时刷新）；搜索基于远端 `find`，剪掉常见噪声目录，**不应用 `.gitignore` 规则**（`respectGitignore` 不生效），`includeHidden` 与排除名单生效；文本预览按 256 KiB 惰性分块，大二进制整读按 2 MiB 分块。

### dsh-better-sidebar 集成

装了 `dsh-better-sidebar`（≥ 0.15）时，下面这些端点都由本插件以 `exact` 路由接管：远程工作区走 SSH，本地工作区走本地 fs（与上游同一套语义与错误码）。

- **文件树与文件操作**（11 个 `fs.*` 端点）：`fs.tree`、`fs.trees`（0.23+ 批量列举，一次 SSH 往返列举全部已展开目录）、`fs.read`、`fs.readPage`（0.26.1 大文件分页预览，页尾回退与解码在本地做）、`fs.write`、`fs.search`、`fs.rename`、`fs.remove`、`fs.mkdir`、`fs.createFile`、`fs.realpath`（0.36.0，open-with / reveal 前的路径规范化，在本机镜像上做、不发 SSH）。
- **`fs.search` 契约**：返回 `{ matches, truncated }`，`matches` 是 cwd 相对、`/` 分隔的路径（与上游自带实现一致）。远程搜索浅层优先（`-maxdepth 3`，**有命中就立即返回**，深挖转后台预热缓存；浅层零命中才同步等深挖 `-maxdepth 8`），遍历前剪噪声目录，并带远端墙钟预算 —— 到点返回已收集的部分结果并标记不完整。
- **预览与下载**（`/sidebar/file`）：远程文件用单往返合并读（一次 SSH 往返取 `size` / `mtime` 与内容，文本类扩展名优先 raw 直传，字节长与 U+FFFD 双校验失败自动回退 base64）；按扩展名给出图片 / PDF / 音视频等 MIME；字节缓存（30 秒 TTL，单条 ≤ 8 MiB）+ `ETag`，同一张图重复打开 / 重渲染直接 `304`。本地工作区走本机流式下发，无大小上限并支持单段 `Range`。
- **编辑器保存**（better-sidebar 0.25+ 的 `POST /sidebar/write`）：远程工作区的保存请求被改投插件端点 `/remote-ssh/write`，直写远端（单次上限 32 MiB），并保留原文件的 BOM 与行尾；`expectedMtimeMs` 对**远端** mtime 做乐观锁，基线过期返回 `409 fs-conflict` 让编辑器提示重载；GBK / UTF-16 / UTF-32 等非 UTF-8 文件**明确拒绝**保存（避免用 UTF-8 覆盖老编码），请在远端改或让模型用工具写。
- **上传**（`POST /sidebar/upload`）：远程工作区的上传请求被转发到 `/remote-ssh/upload`，经 SSH 直接写到远端（上限与 better-sidebar 一致，128 MiB）。
- **打开方式**（`open.external`，0.24+ 的「打开方式 / 在文件管理器中显示」）：远程工作区改开 `vscode://vscode-remote/ssh-remote+<别名><远端路径>` —— 别名取自 `~/.ssh/config`（Host 同名或 HostName 相同、端口一致、用户兼容），`url` 保留客户端选中的 scheme（vscode / cursor / zed），`reveal` 打开该文件**所在的远端目录**；`~` 由插件自己展开成远端 home 的绝对路径（按连接缓存 10 分钟）。没有可用别名且端口不是 22 时回退本机行为，并在 DSH 日志里打一条 warn。**不要**在 better-sidebar 的 `openWith.sshHost` 里手填主机 —— 那条分支由客户端自行打开，路径仍是本地镜像路径。
- **Git 面板**（24 个 `git.*` 方法）：`status`、`diff`、`log`、`branch`、`commit-diff`、`show`、`stage`、`unstage`、`commit`、`checkout`、`discard`、`revert`、`cherry-pick`、`blame`、`diff-head`、`worktrees`、`pull`、`push`、`graph`、`history`、`repositories`、`publish`、`init`、`commit-info` 在远程工作区里于**远端**执行；纯模型端点（`git.models` / `git.suggest-message` / `git.commit-model`）不碰仓库路径，仍交给上游。`git.status` 一条远端脚本一次 SSH 往返取齐（含 0.28 的 `upstream` / `ahead` / `behind` / `detached` / `operation`、条目级 `staged` / `unstaged` 行数、2000 条截断）；`git.graph` / `git.history` 支持快照游标分页与 `graph-stale` 409 / `graph-limit` 400；工作区根是多仓库父目录时做多仓库发现（深度 ≤ 4 层、每层 ≤ 200、跳过 `.` 开头与 `node_modules`，结果缓存 60 秒），客户端随即显示仓库选择器。
- **远程编辑器页签**：better-sidebar 存在时仍注册一个隐藏页签 `remssh:editor`（历史遗留的远程文件编辑器，可经 `betterSidebar.openTab({ type: "remssh:editor", … })` 打开）；日常的远程文件浏览与编辑已由内置「文件」页签承担。
- **树根标签**：better-sidebar 文件树的根行显示**远程目录名**（而不是镜像目录 ID），悬停可见完整远程路径。
- **侧边栏工作区行**：远程工作区的文件夹图标叠加一枚地球角标，按壳层行键 `data-row-key="workspace:<原生工作区 id>"` 精确对齐（与远程工作区同名的本地项目不会被误标）；角标颜色取文件夹图标自身的计算色，深浅主题都可见。自检：开发者工具 Console 执行 `window.__dshRemoteSshGlobeStats(true)`。

### 远程工作区与本地镜像

- 每个远程工作区对应一个**本地镜像目录**：`<DSH 数据根>/remote-workspaces/<workspaceId>`（`<DSH 数据根>` = 宿主注入的 `profileContext.home` → `DSH_HOME` → `~/.dsh`；历史根 `~/.dsh/remote-workspaces` 仍被识别）。它已注册为原生 DSH 工作区，是会话 cwd 与模型的会话目录。
- 镜像目录里预置 `.remote-ssh.json`（连接信息：`profileId` / `host` / `port` / `user` / `keyPath` / `proxyJump` / `remotePath`，**不含密码**）和一份说明用的占位 `README.md`，提示模型应当使用 `remote_ssh_*` 工具。
- 镜像目录是**出站缓冲区，不是远端快照**：要在会话里读远端最新内容请用「文件」页签或 `remote_ssh_cat` —— 镜像里的内容可能已经过期。
- 删除远程工作区会移除本机记录并删除镜像目录（镜像里还没推送到远端的改动会丢失；确认弹窗会写明）；仍被其它工作区引用的镜像目录不会被误删。

### 路径归属规则

每条文件请求按**请求路径**的归属决定去向，而不是只看会话 cwd：

- 镜像成员路径 → 映射到远端对应路径；
- Windows 盘符 / UNC（含 `C:foo`）→ **本地**，即使会话在远程工作区；
- `/...` 远端绝对路径（不在镜像根下）→ **原样下发**（聊天里点远端绝对路径、`/tmp/x.log` 都能直接打开）；
- 相对路径 → 按会话 cwd 解析；
- 同一次请求混用本机与远端 / 镜像路径 → 明确 `400`，不猜一侧；
- 镜像目录下但不属于任何已注册工作区的路径 → 明确报错（读写都报），不再当成本地路径去操作。

<a id="terminal"></a>
## 远程终端

内置「终端」页签通过 `cordis.patch.yml` 把 `dsh-better-sidebar` 与宿主原生 `terminal-controller` 的 shell 配置都指向本插件生成的 wrapper（`<DSH 数据根>/remote-ssh/dsh-remote-shell[.cmd]` → 同目录的 `dsh-remote-shell.js`；每次插件加载都会重写）。

- **自动判定**：wrapper 检查当前目录的 `.remote-ssh.json` —— 远程工作区走 `ssh -tt`；本地工作区照常启动平台默认 shell（`bash -l` / `powershell`）。
- **落点**：进入远端后先 `cd` 到工作区对应的 `remotePath`（其中的 `~` 交给远端 shell 展开；目录不存在时回退 `$HOME`），再启动交互式登录 shell `${SHELL:-/bin/bash} -l`。
- **认证**：密钥连接传 `-i <keyPath>`；没有 `keyPath`（密码 / `keyboard-interactive`）时照常连接，由 ssh 在终端里交互提问（每个新终端输一次；wrapper 不保存任何口令，并显式清掉 `SSH_ASKPASS` / `SSH_ASKPASS_REQUIRE`，参数为 `PreferredAuthentications=password,keyboard-interactive`、`PubkeyAuthentication=no`、`NumberOfPasswordPrompts=3`）。
- **ProxyJump**：填了跳板机的连接通过 `-J` 生效。
- **ssh 选项**：`-o StrictHostKeyChecking=no -o ExitOnForwardFailure=no`（ssh config 里的 `RemoteForward` 端口被占时终端仍能打开）。
- **node 解析**：wrapper 需要 node，按以下顺序取第一个真实存在的绝对路径：设置里的 `nodePath` → 环境变量 `DSH_REMOTE_SSH_NODE` → 当前进程解释器 `process.execPath`（仅当文件名是 `node` / `node.exe`）→ `DSH_DESKTOP_NODE_EXECUTABLE` → 与解释器同目录的 node → `%DSH_HOME%\dsh-runtimes\*\dependencies\node\bin\node[.exe]` → `<应用安装目录>\resources\runtime\*\dependencies\node\bin\node[.exe]`。全部落空时回退 PATH 查找，再失败就打印可操作的错误并以 127 退出（不会闪一下 cmd 的 `'node' is not recognized`）。

<a id="model-tools"></a>
## 模型工具

**选择连接**：先用 `remote_ssh_profiles` 核对名称和认证方式，把返回的 `id` 作为 `profileId`。同一主机可能有多条配置。插件自动使用已保存的密码或密钥，无需把密码发给模型。也可以临时传 `host` + `user`（+ `port` / `keyPath`）走密钥认证 —— 这种内联连接不读取已保存的密码，也不带 ProxyJump；自行运行的 `scp` 同样不会继承插件密码。需要跳板机或密码时请把连接存为配置再用 `profileId`。

**选择传输方式**：已有完整文本时，用 `remote_ssh_write` 直接写入远端（会覆盖，父目录须存在），用 `remote_ssh_cat` 回读。显式指定连接时建议传远端绝对路径。只有从工作区镜像批量推送时才需要 `remote_ssh_push`，用 `paths` 限定范围。

### 工具一览

| 工具 | 用途 |
| --- | --- |
| `remote_ssh_profiles` | 列出连接配置 + 当前会话远程工作区上下文（`id` / `profileId` / `title` / `remotePath` / `mirrorPath`） |
| `remote_ssh_exec` | 执行远程命令（默认 120s **本地等待预算**，`timeoutMs` 可放宽 / 禁用，`stdin` 可写标准输入；按停止键取消会 SIGHUP 远端进程组） |
| `remote_ssh_kill` | 强制关闭池化 SSH 会话，并尽力给远端进程组发 SIGHUP（挂起命令的兜底恢复；`all: true` 关闭全部） |
| `remote_ssh_ls` | 列举远程目录 |
| `remote_ssh_cat` | 读取远程文件（base64 传输，二进制安全；单次最多 4 MiB，超出部分截断并标记 `truncated`） |
| `remote_ssh_write` | 直接创建或覆盖远程文本文件（base64 解码后写入；单次内容上限 4 MiB，超出直接报错） |
| `remote_ssh_upload` | 本地工作区 → 远端，单文件（含二进制） |
| `remote_ssh_download` | 远端 → 本地工作区，单文件（含二进制） |
| `remote_ssh_grep` | 搜索远程文件内容（`grep -rnIE`；`include` / `ignoreCase` / `maxResults` 默认 200） |
| `remote_ssh_glob` | 查找远程文件（`find -name`；`maxResults` 默认 500） |
| `remote_ssh_mkdir` | 创建远程目录（`mkdir -p`，含父目录） |
| `remote_ssh_delete` | 删除远程文件 / 目录（`rm -rf`，不可恢复） |
| `remote_ssh_move` | 移动 / 重命名（`mv`） |
| `remote_ssh_sync` | 远端同步到本地镜像（**整树**：可用 `paths` / `exclude` 收窄，体积超限会被拒，镜像独有文件默认不删） |
| `remote_ssh_push` | 本地镜像推送回远端（自动排除插件自有的 `.remote-ssh.json` 与占位 `README.md`） |
| `remote_ssh_diff` | **只读**列两端差异（`direction`：`mirror-only` 默认 / `remote-only` / `both`）：命令产物自查 + 本地 `rm` 未传播的远端残留自查；不推送、不删除 |

远程工作区会话中调用工具可免填 `profileId` 等连接参数，相对路径基于工作区远程目录解析（`remote_ssh_exec` 会先 `cd` 到工作区远程目录）。`remote_ssh_exec` 使用持久 SSH 会话池，单命令实测 ≈15× 提速。

**远端语义**：`timeoutMs` 只是**本地等待预算** —— 到点只放弃等待并丢弃会话，**不会终止远端命令**（远端进程可能继续运行，输出不再回传；断开连接 / 退出 DSH 同理）。需要远端硬时限请用远端自己的 `timeout <秒> <命令>`。**按停止键取消**与 `remote_ssh_kill` 才代表「终止」：插件会给远端 shell 所在的进程组发 SIGHUP（最多等 4s；与关终端同义，`nohup` / `setsid` 起的任务不受影响）。

### 调用示例

**示例 1 · 执行远程命令**（`remote_ssh_exec`，默认 120s 超时）：

```json
{
  "command": "sinfo -h -o '%P %a %D %t %N' | head -20",
  "timeoutMs": 30000
}
```

返回 `{ ok, exitCode, stdout, stderr, error, truncated, isTimeout }`——例如：

```json
{ "ok": true, "exitCode": 0, "stdout": "cpu* up 12 idle 8 ...\n", "stderr": "", "error": "", "truncated": false, "isTimeout": false }
```

**示例 2 · 文件读写（无需同步）**：

```json
{ "path": "~/project/config.yaml", "content": "lr: 0.001\nepochs: 50\n" }
```

```json
{ "path": "~/project/train.py" }
```

`remote_ssh_cat` 走 base64 传输（二进制安全，单次最多读 4 MiB），`remote_ssh_write` 覆盖写入（内容上限 4 MiB；更大的内容请写在远程工作区的镜像文件里由写回桥分块推送，或用 `remote_ssh_exec` 分块写入）。

**示例 3 · 长时任务与挂起恢复**（构建 / 训练显式放宽，卡住可强杀会话）：

```json
{ "command": "cd ~/project && bash run_train.sh", "timeoutMs": 0 }
```

```json
{ "all": true }
```

`timeoutMs: 0` 禁用本次超时；环境变量 `DSH_REMOTE_SSH_CMD_TIMEOUT_MS=600000` 可改全局默认。超时后池化会话自动丢弃重建，`remote_ssh_kill` 是随时可用的手动兜底。

**示例 4 · 远程工作区内的工具调用**（免填 `profileId`，相对路径基于工作区远程目录）：

```json
{ "path": "configs/exp1.yaml" }
```

**示例 5 · 本地镜像同步与回推**（离线批改后再一次性上传）：

```json
{ "workspaceId": "w_xxx", "paths": ["src"], "exclude": ["data", "*.log"] }
```

```json
{ "workspaceId": "w_xxx" }
```

`remote_ssh_sync` 把远端拉进本地镜像目录，`remote_ssh_push` 把镜像改动推回远端（tar over ssh，批量高效）。细节见[写回桥与镜像同步](#writeback-and-sync)。

### 单文件传输

上传示例：`remote_ssh_upload({profileId: "<已保存连接 id>", localPath: "dist/logo.png", remotePath: "/tmp/logo.png"})`。下载用 `remote_ssh_download`，两个路径仍分别指本地和远端。复用连接的密码或密钥，不要求本地镜像。在远程工作区中省略 `profileId` 才能使用工作区相对远端路径。

- 需要 GNU/Linux 远端（Bash、GNU coreutils）和提供字节读写、工作目录及沙箱策略服务的 DSH；只读会话不可用。本地路径限制在会话工作区内。单文件 ≤ 4 MiB，独立 SSH 连接，传输等待 120 秒，支持取消，失败不自动重试。
- 默认不覆盖。上传到已有父目录，SHA-256 校验后才发布，目标不能是符号链接；`overwrite: true` 替换的是整个文件（新文件通常为 0600，不保留原权限、所有者或 ACL）。连接中断后请先核对目标状态。下载校验长度和 SHA-256 后由 DSH 原子写入；即使指定覆盖也受读取和版本检查约束。

<a id="writeback-and-sync"></a>
## 写回桥与镜像同步

### 写回桥（agent 的 `write` / `edit`）

模型侧的文件工具（agent 的 `write` / `edit`）走的是**进程内** `ctx.fs`（宿主 base bundle 挂的是本地 `fs-sandbox`），不经过任何 HTTP 路由。本插件包装 `ctx.fs` 的 `writeText` / `editText`：**原写入照旧**（镜像内容、沙箱围栏、写意图语义全不变），成功后把同一份内容**定向推回远端对应的那个文件**（不是整镜像 tar，避免用旧镜像覆盖远端其它文件），写前自动 `mkdir -p` 远端父目录。包装不可用时（服务缺失 / 被替换）退回旧行为并在日志提示。

- **大文件照推**：超过 4 MiB 的内容改分块 base64 追加（3 MiB 分块）并校验远端字节数，不再确定性失败。
- **推送失败默认报错**（`writeBackFailure: "error"`）：消息写清「本地镜像已写入成功、只是没同步到远端」，并给出 `remote_ssh_push` 这条补救路径。想恢复「只写日志、不影响工具返回」的旧行为：设置 `writeBackFailure: "log"`（或环境变量 `DSH_REMOTE_SSH_WRITEBACK_FAILURE=log`）；这种模式下被护栏 B 拦下时，带补救步骤的完整报告也会写进日志。
- **护栏 B（默认开）**：推送成功后插件记下远端的 `size:mtime`（`<DSH 数据根>/remote-ssh/writeback-mtimes.json`），下次推同一路径前复查：**不一致或远端那份已消失 → 不推送**，并报错说明「本地镜像已写入成功、只是没推到远端」，给出 `remote_ssh_sync`（拉下来比对）/ `remote_ssh_push`（确认以本地为准）两条出路。共享集群上最常见的「另一个写入者」就是**你自己刚跑完的作业** —— 这条护栏挡的正是「作业改了远端、镜像还是旧版、agent 再写一次把改动覆盖掉」。
  - 只在**远端自己的时间轴**上自比（不与本地 mtime 比：跨机时钟偏移、tar / base64 重写都会让两边不可比）；**读不到 ≠ 被改过** —— `stat` 失败、ssh 抖动都归为「状态未知」照常推送，只留一行日志。
  - 显式写远端（`remote_ssh_write`、文件面板保存、`remote_ssh_upload`）或 `remote_ssh_push` / `remote_ssh_sync` 成功之后，相关记录会被清掉（那之后镜像与远端又是一致的）—— 这也是被拦下后的官方出路。`remote_ssh_delete` / `remote_ssh_move` 也会清理对应路径的记录。
  - **关掉它**：设置 `writeBackFreshness: false`，或环境变量 `DSH_REMOTE_SSH_WRITEBACK_FRESHNESS=off`（回到「每次都无条件覆盖」）。
- **不想让草稿跟着进远端**：工作区可设 `writeBack: false` 整体关闭写回，或用 `writeBackExclude` 排除路径（镜像相对路径，支持 `*` / `**` / `?`，结尾带 `/` 视为目录前缀），例如 `["_patch/**", "*.log"]`。两者都**只影响写回**，`remote_ssh_push` 仍可手工把需要的东西推上去。
- **命令产物不在自动写回范围**：写回桥只包装 `write` / `edit`；在镜像目录里用 `bash` / `remote_ssh_exec` 跑命令（构建、脚本等）产生的文件只会落在镜像里，**不会自动推到远端**，且没有任何失败提示。交付前调用只读的 `remote_ssh_diff` 列出「镜像独有文件」，确认后用 `remote_ssh_push` 补推；**不要**指望自动写回覆盖命令产物（构建缓存、临时 dump 也不该无声推到共享集群）。本地 `bash` 里的 `rm` 也不会自动删远端（安全设计：避免误删共享集群文件），自查远端残留用 `remote_ssh_diff` 传 `direction: "remote-only"`（或 `"both"`），确认后用 `remote_ssh_delete` 删除。`edit` / `write` 也能直接改「远端有、本地镜像没有」的文件（自动从远端物化到镜像、核对版本后写回远端）。
- 这些开关都能在设置面板里改（见[设置与配置](#settings)）。

### 本地镜像同步：`remote_ssh_sync` / `remote_ssh_push` / `remote_ssh_diff`

`remote_ssh_sync` 把远端拉进本地镜像目录，`remote_ssh_push` 把镜像改动推回远端（tar over ssh）。同步是「有门槛的整树操作」，顺序固定为 *体积哨兵 → 解包到临时目录 →（整树时）比对「只存在于镜像的文件」→ 原子替换*，任何一步失败都**不碰旧镜像**。

| 参数 | 作用 |
| --- | --- |
| `paths` | 只同步这些子路径（相对远端根），例如 `["src","docs"]`。**局部同步只覆盖对应子路径，不删除镜像里任何其它文件。** |
| `exclude` | 排除规则（相对远端根，支持 `*`），下推为 `tar --exclude=./x`，例如 `["data","*.log"]` |
| `force` | 显式确认：跳过体积哨兵与「仅存在于镜像的文件」保护（确认要整树全量复制时才用） |
| `maxBytes` | 本次同步的体积上限，覆盖工作区设置与默认 **2 GiB** |
| `timeoutMs` | 本次同步的墙钟预算，默认 **10 分钟**（0 = 不限） |
| `repairNames` | 清理旧镜像里由旧版在 Windows 上拉取非 ASCII 名产生的乱码文件名（只删已证明是某个远端正确名被 GBK 改写的副本，内容以远端为准） |

```json
{ "workspaceId": "w_xxx", "paths": ["src"], "exclude": ["data", "*.log"] }
```

- **体积哨兵**：删除任何东西之前先 `du -sb -c -- <本次范围>`（15 秒预算，只测要同步的范围）。超过上限、探测超时、远端无 `du`、输出不可解析 —— **一律拒绝**，要求显式 `force: true`。默认上限 2 GiB（工作区 `syncMaxBytes` / 环境变量 `DSH_REMOTE_SSH_SYNC_MAX_BYTES` 可调）。
- **镜像独有文件默认不删**：整树同步前比对旧镜像与拉取结果，发现「远端没有、镜像里有」的文件就拒绝并列出清单（最多 20 条），提示先 `remote_ssh_push` 补推，或确认放弃后加 `force: true`。插件自己写的 `.remote-ssh.json` 与占位 `README.md` 不算（按内容指纹识别）。
- **`push` 不污染远端根**：始终排除 `.remote-ssh.json`（连接信息绝不推到远端），并排除插件写的占位 `README.md`（你自己写的同名文件不受影响）。
- ⚠️ **`exclude` 不抑制被显式列进 `paths` 的路径**（tar 对命令行点名的成员不做 `--exclude` 过滤）：要排除大目录，请把 `paths` 提到它的父目录，让大目录成为「成员」而不是「目标」。另外，不匹配任何内容的 exclude 模式**不会报错也不会提示**（tar 的语义）。
- **非 ASCII 文件名**：Windows 本机的 `tar.exe`（bsdtar）按本地 ANSI 代码页解码 ustar 头里的裸 UTF-8 名，会静默改写成乱码。插件让远端改用 `--format=pax --pax-option=delete=atime,delete=ctime,delete=mtime`（能力探针逐连接缓存，体积与 ustar 相同）；旧镜像里已经乱码的名字用 `repairNames: true` 清理（首次整树同步会列出 `乱码名 → 正确名` 的对应关系）。
- **墙钟预算**：同步 / 推送默认 10 分钟（`timeoutMs` 可调，0 = 不限；环境变量 `DSH_REMOTE_SSH_SYNC_TIMEOUT_MS` 改默认），到点自动终止两端进程且不动旧镜像。
- **`remote_ssh_diff`** 是只读的：`direction` 为 `mirror-only`（默认，镜像独有）/ `remote-only`（远端独有，如本地 `rm` 未传播的残留）/ `both`；支持 `paths` / `exclude` 收窄范围；不推送、不删除、不改动任何文件。

<a id="file-reference"></a>
## `@` 文件引用补全

远程工作区会话里输入 `@`，候选来自**远端**（与「文件」页签的树一致），而不是本地镜像目录：

- **索引来源**：git 仓库用 `git ls-files --cached --others --exclude-standard`（尊重 `.gitignore`、含未跟踪文件；真实超算实测 0.117s / 137 条），非 git 目录回退有界 `find`（`maxdepth 5` + 剪枝，实测 1.57s / 3121 条）；
- **排除在远端、截断之前**：`git ls-files --cached --others` 的输出不是全局字典序（未跟踪文件按 readdir 顺序先输出），`node_modules/` 这类目录可能占满前两万行把配额吃光 —— 因此排除目录由远端 `grep -vE` 在 `head` 之前完成（与 `-prune` 同源，正则由同一份排除表生成），客户端过滤仅作双保险；索引达到上限时会打一条 warn 提示可能漏文件；
- **查询语义与官方 provider 逐条对齐**：`@` 与 `@src/` 走远端目录列举；`@read` 走索引模糊匹配（同名 > 前缀 > 名称子串 > 路径子串 > 子序列，目录加权 +25）；
- **不卡输入框**：索引按工作区缓存 60 秒（写文件 / 执行命令后自动失效），单次补全只等 900ms —— 超时先用旧索引作答、重建在后台进行；大仓里还有三级降级（完整 git 6s → 仅索引 git 3s → 有界 `find` `maxdepth 3` + 5s），索引未就绪时用有界 `find` 即时兜底；连接异常时自动回退到本地行为；
- **本地工作区不受影响**：非远程会话直接委托宿主原实现，索引与排序完全没有改动。

<a id="timeout-and-cancel"></a>
## 命令超时与恢复

所有 SSH 命令默认 **120 秒**超时（issue #5）：一条挂起的远端命令（网络卡顿、远端进程僵死、等待 stdin 的 `cat`）不会再永久占用会话、拖死后续命令。

- **超时后自动恢复**：池化会话超时即被丢弃并自动重建，后续命令照常执行；一次性连接超时即终止 SSH 进程；
- **显式放宽**：`remote_ssh_exec` 传 `timeoutMs`（毫秒）覆盖单次预算，`0` 禁用超时（长时构建 / 训练）；环境变量 `DSH_REMOTE_SSH_CMD_TIMEOUT_MS` 覆盖全局默认；
- **手动兜底**：`remote_ssh_kill`（或 `all: true`）强制关闭某个 / 全部池化会话，挂起命令随时可清理；
- **取消 / 超时 / kill 的远端语义**：按停止键取消与 `remote_ssh_kill` 会尽力**终止远端进程组**（SIGHUP，最多等 4s）；`timeoutMs` 超时、断连只**放弃等待**，远端命令可能继续运行（需要硬时限请用远端 `timeout`）；
- 超时命令**不做自动重试**（重试一条挂起的命令只会再次挂起），取消也绝不重试（重跑一条刚被用户停掉的命令是最坏的副作用），由模型决定是否改用 `remote_ssh_kill` 或换命令重试。

<a id="settings"></a>
## 设置与配置

### 设置页「远程连接」

- **连接**：添加连接、「保存并测试」、每行的「测试连接」（结果与上次测试状态显示在该行下面）、「编辑」（原地修改，连接 `id` 不变）、「删除」（先确认，并写明会连带移除哪些远程工作区及其镜像目录）；右上角「从 ~/.ssh/config 导入…」勾选主机导入。
- **远程工作区**：每条显示连接与远端路径、写回开 / 关标签、同步范围标签（整树 / 同步 N 项）、未保存标记；按钮为「↓ 同步到本地」「↑ 推送到远端」「删除」；折叠区「写回与同步」里有「启用写回」「写回排除」「同步范围」「同步排除」「体积上限（GiB）」。
- **高级设置**（默认收起）：「写回与终端（进阶）」——「写回推送失败时」（让模型看见 / 只写日志）、「推送前检查远端是否被改过」、新工作区的默认同步范围（`defaultSyncPaths` / `defaultSyncExclude` / `defaultSyncMaxBytes`）、`nodePath`。

**连接字段**：`name`、`host`、`port`（默认 22）、`user`、`authMethod`（`key` / `password`）、`keyPath`、`password`（`secret`，只存本机；编辑时留空 = 保留已保存的密码）、`remoteRoot`（默认 `~`）、`proxyJump`。

**远程工作区字段**：`title`、`remotePath`、`mirrorPath`、`shellWorkspaceId`（壳层原生工作区 id，用于地球角标精确认行）、`syncPaths`、`syncExclude`、`syncMaxBytes`（0 = 用全局默认）、`writeBack`（默认 `true`）、`writeBackExclude`。

**全局偏好字段**：`nodePath`、`writeBackFailure`（`error` / `log`）、`writeBackFreshness`、`defaultSyncPaths`、`defaultSyncExclude`、`defaultSyncMaxBytes`、`warmConnections`（默认 `true`，插件挂载 2 秒后对每个有远程工作区的连接发一条 no-op 命令预热池化会话；`false` 或 `DSH_REMOTE_SSH_WARM=0` 关闭）。

**存储**：连接与工作区保存在本插件 loader 行的 Config（DSH 0.1.7-rc.2 起的新 `settings` API，字段标 `.volatile()`；更早版本走旧 `settings` API）。0.1.7 之前写在 `settings.yaml` 里的连接 / 工作区会在新版本首次启动时一次性迁移（ID 与 `mirrorPath` 全保留）。

**SSH 配置继承**（issue [#21](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/21)）分三层：

1. **导入 ≠ 运行时继承**：「从 ~/.ssh/config 导入」是把该 Host 块的 HostName / User / Port / IdentityFile / ProxyJump 抄进连接配置，之后再改 `~/.ssh/config` 不会自动同步（重新导入即可）。导入只解析 `Host` 块（`Include` 递归跟进），含 `*` / `?` 的名字跳过（全局 `Host *` 不会被导入，但连接时 ssh 仍会应用它），`Match` 块不解析。
2. **连接时以连接配置为准**：插件固定以 `user@host` 为目标，并**总是**传 `-p <端口>`（没填就是 22），而命令行参数优先于 config，所以端口与用户名必须填对（导入会帮你填好）；只有 `keyPath` 与 `proxyJump` **留空**时，才会用 config 里的 `IdentityFile` / `ProxyJump`。
3. **别名与其余选项**：把「主机」填成 Host 别名时，config 里插件没有显式指定的选项（`ProxyCommand`、`Compression`、`Ciphers`、`SetEnv` 等）照常由 ssh 应用，但插件自己传的 `-o`（见[安全与隐私](#security)）会覆盖同名项。

### 环境变量

| 变量 | 作用 | 默认 |
| --- | --- | --- |
| `DSH_REMOTE_SSH_CMD_TIMEOUT_MS` | 远程命令默认超时（毫秒，`0` = 禁用） | `120000` |
| `DSH_REMOTE_SSH_SYNC_TIMEOUT_MS` | 同步 / 推送的墙钟预算（毫秒，`0` = 不限） | `600000` |
| `DSH_REMOTE_SSH_SYNC_MAX_BYTES` | 同步体积哨兵的默认上限（字节） | 2 GiB |
| `DSH_REMOTE_SSH_SYNC_PAX` | Windows 本机拉取时远端 tar 的 PAX 方案：`off` / `none` 关闭，`min` / `plain` / `1` 强制；未设置 = Windows 上自动 | 自动 |
| `DSH_REMOTE_SSH_WRITEBACK_FAILURE` | 写回推送失败时：`log` 只写日志，其余 = 报错 | `error` |
| `DSH_REMOTE_SSH_WRITEBACK_FRESHNESS` | `off` 关闭推送前的远端新鲜度检查（护栏 B） | 开 |
| `DSH_REMOTE_SSH_NODE` | 集成终端 wrapper 使用的 node 绝对路径（次于设置项 `nodePath`） | 自动解析 |
| `DSH_REMOTE_SSH_ASKPASS` | 显式指定纯 ASCII 目录下的 `.cmd` askpass 助手（Windows 密码认证） | 自动挑选 |
| `DSH_REMOTE_SSH_SCP=0` | 关闭 Windows 远端大文件改用 scp，强制走 36 KB 分块 stdin | scp 可用即用 |
| `DSH_REMOTE_SSH_WARM=0` | 关闭启动后 2 秒的池化连接预热 | 开 |
| `DSH_REMOTE_SSH_DEBUG_SHAPE=1` | 调试：写出设置形状快照 `<profileHome>/dsh-remote-ssh-settings-shape.json` | 关 |
| `DSH_REMOTE_SSH_NO_LAUNCH=1` | 干跑：`open.external` 不真正调用本机打开器（测试用） | 关 |

### 数据与文件位置

| 路径 | 内容 |
| --- | --- |
| `<DSH 数据根>/remote-workspaces/<workspaceId>/` | 远程工作区的本地镜像目录（`.remote-ssh.json` + 占位 `README.md`）；历史根 `~/.dsh/remote-workspaces` 仍被识别 |
| `<DSH 数据根>/remote-ssh/dsh-remote-shell.js`、`dsh-remote-shell.cmd` / `dsh-remote-shell` | 集成终端 wrapper（每次插件加载重写） |
| `<DSH 数据根>/remote-ssh/writeback-mtimes.json` | 写回桥护栏 B 记录的远端 `size:mtime` |
| `C:\ProgramData\dsh-remote-ssh\askpass.cmd` → `C:\Users\Public\dsh-remote-ssh` → `~/.dsh/remote-ssh` | Windows 密码认证用的 askpass 助手（自动挑纯 ASCII 且可写的落点） |
| 本插件 loader 行的 Config（settings） | 连接（含密码）与远程工作区记录 |

<a id="compatibility"></a>
## 兼容性

**实测矩阵**（均为真机 / 沙盒验证；未实测的会明确标注）：

| 组件 | 版本 | 状态 |
| --- | --- | --- |
| DSH | **0.4.0-rc.2**（沙盒实测，`dsh-web-app`） | ✅ 内置「文件」页签直连远端（2.4.70）、页签头部远端路径 + 「远程」徽标 + 自动展开搜索框 + 文件夹配色（2.4.71）、插件管理页显示「远程 SSH」；peer 范围覆盖 `^0.4.0-rc.1` |
| DSH | 0.4.0-rc.1 | ✅ 兼容门放行（2.4.61）；沙盒实测（+ better-sidebar 0.37.0）：插件加载、>20MB 文件预览 / 下载与 Range（2.4.64）。内置「文件」页签支持（2.4.70 起）在 0.4.0-rc.2 上实测，两版本共用同一代码路径 |
| DSH | **0.3.0-rc.1**（`next` 渠道，issue [#48](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/48) 报告者实测安装被拒） | ✅ **2.4.55 起放开安装门**：三个 DSH peer 显式补上 `^0.3.0-rc.1`。依据是**依赖面比对**而非本机运行：`dsh-tools` 的 `DefineToolOptions` 相对 0.2.2 只新增可选字段（`host` / `guidance`）、`defineTool` 仍在；`dsh-client-ui-primitives` 仍导出 `Modal`；`dsh-client-locale` 仍有 `register` / `bind` / `subscribe` / `getSnapshot`。⚠️ 0.3.0-rc.1 本身没有实机跑过；0.3.0-rc.4 上有沙盒实测（2.4.59 / 2.4.60 修掉该版本的两个问题） |
| DSH | **0.2.1-rc.1**（DeepSeek Harness 桌面端 nightly，2026-10-17 实测） | ✅ 2.4.32 起适配：信任源从已被移除的 `ctx.webRuntime.trustedHosts` 迁到 **`ctx.webStartup.trustedHosts`**（两个都软注入，老宿主自动退回旧源、都没有则 loopback-only），`--trusted-host` 的远程访问路径因此真正生效；三个 DSH peer 显式补上 `^0.2.1-rc.1`；逐 API 复核 `webServer` / `subprocess` / `settings` / `slots` / `locale` / `defineTool` / cordis 生命周期全部未变（工具注册通过，`testConnection` 实测 200），本插件零 warn / 零 error。⚠️ 宿主新增的「监听绑定 IP 即受信」例外本插件**不跟随**（有意更严：本插件路由在宿主浏览器令牌认证之外，需要远程访问请显式 `--trusted-host`） |
| DSH | **0.2.0-rc.1**（DeepSeek Harness 桌面端 nightly，2026-09-28） | ✅ 2.4.16 起适配并真机验证：peer 范围显式列出该版本线（否则 harness 会**拒绝安装 / 激活**）；`settings` 新 API 与旧数据迁移继续有效（实测升级后首次启动即恢复全部连接与工作区）；终端 patch 仍命中 `terminal-controller`；客户端注入清单同步移除运行时已不提供的 `dsh-client-runtime` |
| DSH | **0.1.7-rc.2**（DSH Desktop v2.0.15） | ✅ 2.4.15 起适配：`settings` 新 API（`configure` / `describe` / `update`，数据存于本插件 entry 的 Config，字段标 `.volatile()`）+ **旧 `settings.yaml` 一次性迁移**（连接 / 工作区 ID 与 `mirrorPath` 全保留，无需重建）；侧边栏终端改由宿主原生 `terminal-controller` 管理，patch 已同时覆盖它与 `better-sidebar` |
| DSH | 0.1.5-rc.1 / 0.1.6 线 / 0.1.0-rc.6 线 | ✅ 主机服务 / settings / tools / slot / 上传下载拦截全部咬合（peer 范围继续覆盖）；⚠️ **2.4.40 及更早**在这一代上会误判 settings 代际（两套接口都在 → 走 0.1.7+ 新分支 → 读恒空、写抛 `namespace not registered`，表现为「连接列表永远为空、导入与保存都没反应」，issue [#34](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/34)），**2.4.41 起修复** |
| DSH | 0.1.2-rc.1 稳定线 | ✅（插件 2.3.x 时代基线） |
| dsh-better-sidebar | 0.15.0 – 0.18.0 | ✅ `fs.tree` / `fs.read` / `fs.write` + `fs.search`（`{ matches: cwd 相对 '/'-分隔路径, truncated }` 契约，2.4.11 起；此前只回 `entries` 会让「按文件名搜索」崩掉整块页签） |
| dsh-better-sidebar | 0.19.x | ⚠️ 插件侧已适配 6 端点（含 `fs.rename` / `fs.remove`）；但 0.19.0 / 0.19.1 自身在 DSH Desktop 上主机半边无法加载，需降级到 0.18.0 或使用修复版（见[故障排查](#troubleshooting)） |
| dsh-better-sidebar | **0.20 – 0.24.x**（实测 0.24.1） | ✅ **2.4.18 起适配 9 端点**：0.23+ 的文件树改为**批量 `fs.trees`**（一次请求列举「可见集」，≤ 64 条）+ 新增 `fs.mkdir`，0.24 的「打开方式」走 `open.external` |
| dsh-better-sidebar | **0.25.0 – 0.26.1** | ✅ **2.4.28 – 2.4.31 起适配**：git 面板的全部端点（`git.*`）改由 exact 路由接管并**在远端执行**；0.25.0 的 `fs.createFile`、0.26.1 的 `fs.readPage`（大文件分页预览）逐个对齐上游语义 |
| dsh-better-sidebar | **0.28.0 – 0.28.2**（实测 0.28.2） | ✅ **2.4.32 / 2.4.42 起适配**：`git.graph`（提交图分页，含 sha256 快照游标、`graph-stale` 409 / `graph-limit` 400）与 `git.history`（分页历史兜底）接管；`git.status` 补齐 0.28.0 的新形状（`upstream` / `ahead` / `behind` / `detached` / `operation` + 条目级行数 + 2000 条截断） |
| dsh-better-sidebar | **0.34.0** | ✅ **2.4.57 起适配**：`git.init`（空目录初始化仓库，远端执行）与 `git.commit-info`（提交详情）接管 |
| dsh-better-sidebar | **0.36.0 – 0.37.0**（实测 0.37.0） | ✅ **2.4.59 起适配**：`fs.realpath`（open-with / reveal 前的路径规范化）、`git.repositories`（Repositories 树 / 多仓库清单）、`git.publish`（未设 upstream 的分支发布）接管 —— fs 11 个 / git 24 个，模型类 3 个不接管；2.4.64 起 `/sidebar/file` 本地分支流式下发 + Range（0.4.0-rc.1 + 0.37.0 沙盒实测 >20MB 预览 / 下载）；2.4.66 在 0.4.0-rc.2 + 0.37.0 上验证加载与端点正常 |
| DSH 内置文件侧栏 | **0.4.0-rc.1 / 0.4.0-rc.2**（`dsh-client-ui-sidebar-files` + `dsh-api-workspace-files`） | ✅ **2.4.70 起支持远程工作区（无需 dsh-better-sidebar）**：软注入接管宿主 `workspaceFiles` 服务的本地取数视图与 `search` —— 文件树列表、文本分页预览、二进制读取、按文件名搜索均取远端；`changes` 保持原实现（远端目录无实时刷新）；本地工作区与旧版 DSH（无该服务）零影响。**2.4.71 起**页签头部直接显示 `user@host:/远端路径` + 「远程」徽标（不再显示本地镜像路径）、打开时自动展开搜索框、文件夹图标暖橙配色与更松行距，观感贴近 better-sidebar |
| dsh-better-sidebar | **未安装 / 加载失败** | ✅ **2.4.18 起可正常启动**（不再阻塞 `web boot`，见[安装](#installation)）：设置页「远程连接」、模型工具、远程终端、`@` 补全照常；⚠️ better-sidebar 专属的编辑器页签与 git 面板不可用（`/sidebar/api/fs.*` 属于 better-sidebar）。**DSH 0.4 上内置「文件」页签自 2.4.70 起可用**（见上一行）。宿主会打一条 `patch: entry "better-sidebar" not found` 的 warn，属正常 |
| 远程主机 sshd | 标准 OpenSSH（Linux / 超算 / Windows） | ✅ 密钥认证；✅ 密码认证（Windows 用系统 OpenSSH 原生 `SSH_ASKPASS`，零依赖、助手自动落在纯 ASCII 目录；POSIX 需本机 `sshpass`） |
| 远端操作系统 | Linux / 超算（POSIX shell + GNU 工具） | ✅ 全部能力 |
| 远端操作系统 | **Windows**（OpenSSH 服务，默认 shell = cmd.exe） | ✅ 文件面板的列举 / 读写 / 重命名 / 删除 / 新建、`fs.readPage` 分页预览、图片等媒体字节、上传、`@` 引用索引与搜索，以及 `remote_ssh_exec` / `ls` / `cat` / `glob` / `grep` / `write` / `mkdir` / `rm` / `mv` 等模型工具：远端命令改走 `powershell -EncodedCommand`，帧格式与 POSIX 分支同构。每条命令一次一次性连接（不复用连接）。⚠️ **不支持** `sync` / `push`（tar-over-ssh 依赖 GNU tar 与 POSIX shell，显式拒绝）与 Git 面板；只识别默认 shell 为 **cmd.exe** 的远端；「停止」只断开本地 ssh，不保证终止远端进程 |
| 模型 | 不限（由宿主决定） | 插件不挑选模型；16 个工具经宿主 `tools` 服务注册 |

插件不修改 DSH 源码、不注入 profile 依赖树，全部能力经官方 `cordis.patch.yml` + profile 机制挂载。`dsh.bundle.patch` 把 `@zhangfengshun/dsh-remote-ssh` 插入 profile 的 bundle 栈，并给 `better-sidebar` 与 `terminal-controller` 两条 entry 写入 shell wrapper 配置（entry 不存在时该 patch 目标被忽略，无害）。

<a id="security"></a>
## 安全与隐私

- **凭据只存本机**：连接配置（含 `password`，schema 标 `role("secret")`）保存在本插件 loader 行的 Config 里；镜像目录的 `.remote-ssh.json` 只写 `profileId` / `host` / `port` / `user` / `keyPath` / `proxyJump` / `remotePath`，**从不包含密码**；终端 wrapper 不保存任何口令；`remote_ssh_push` 永远排除 `.remote-ssh.json` 与插件占位 `README.md`。Windows 密码认证的 askpass 助手通过环境变量取口令。
- **非交互通道**：`remote_ssh_*` 工具、文件页签、测试连接都走批处理模式（`BatchMode=yes` + `PreferredAuthentications=publickey`，或密码时经 askpass），不会弹出扫码 / 动态口令提示 —— 这是刻意设计（批量、并发、无人值守都不能等人工扫码）。**交互式登录（扫码 / 输密码 / 输动态口令）请用内置「终端」页签**（`ssh -tt` 交互通道）。
- **ssh 选项**：每次非交互连接固定传 `-o StrictHostKeyChecking=accept-new`、`-o ConnectTimeout=15`、`-o ServerAliveInterval=30`、`-o ServerAliveCountMax=3`、`-o ClearAllForwardings=yes`，非交互会话另有 `-o BatchMode=yes` / `-o PreferredAuthentications=publickey`。这些 `-o` 会覆盖 `~/.ssh/config` 里的同名项。
- **HTTP 路由访问控制**：所有插件路由（`/remote-ssh/api/*`、`/remote-ssh/upload`、`/remote-ssh/write`、`/sidebar/file`、`/sidebar/api/fs.*`、`/sidebar/api/git.*`、`/sidebar/api/open.external`）沿用宿主信任判定：只接受 `Host` 为 loopback 或 DSH `--trusted-host` 信任的主机；`Sec-Fetch-Site: cross-site` 拒绝；带 `Origin` 时必须与请求 hostname 一致（字面量 `null` 拒绝）。`/remote-ssh/api/*`、`fs.*`、`git.*` 等还要求 `x-requested-with` 头（跨站攻击者无法在 `no-cors` POST 里携带非简单头）。
- **路径与写入**：上传到已有父目录、SHA-256 校验后才发布，目标不能是符号链接；`overwrite: true` 替换整个文件（新文件通常为 0600，不保留原权限、所有者或 ACL）；单文件传输的本地路径限制在会话工作区内，只读会话不可用。
- **写回护栏**：推送前检查远端是否已被别处改动（护栏 B），共享集群上默认宁可不覆盖并报告；`writeBack: false` / `writeBackExclude` 可阻止草稿进入远端。

<a id="how-it-works"></a>
## 工作原理

插件全部挂在官方扩展点上：

- **HTTP 拦截**（`ctx.webServer.register`，exact 路由优先于上游 prefix 路由）：
  - `/sidebar/api/fs.tree`、`fs.trees`、`fs.read`、`fs.readPage`、`fs.write`、`fs.search`、`fs.rename`、`fs.remove`、`fs.mkdir`、`fs.createFile`、`fs.realpath`（11 个）与 `/sidebar/api/git.*`（24 个）—— 远程工作区走 SSH，本地工作区走本地 fs / 本机 git；
  - `/sidebar/file`（预览 / 下载 / 媒体字节，带 ETag 与字节缓存）；
  - `/remote-ssh/upload`、`/remote-ssh/write`（better-sidebar 的 `/sidebar/upload`、`/sidebar/write` 在客户端被重定向到这里）；
  - `/remote-ssh/api/*`（prefix：设置页、目录选择器、终端与插件客户端共用的 JSON API：`listProfiles` / `saveProfile` / `deleteProfile` / `testConnection` / `listSshConfigHosts` / `listWorkspaces` / `createRemoteWorkspace` / `updateWorkspace` / `deleteWorkspace` / `getPrefs` / `savePrefs` / `updateWorkspaceGuards` / `envForSession` / `listDir` / `readFile` / `writeFile` / `grep` / `glob` / `mkdir` / `mkdirLocal` / `deleteFile` / `move` / `spawnTerminal` / `terminalWrite` / `terminalRead` / `terminalClose`）。
- **`ctx.fs` 读影子（2.4.35 起）**：包装 `ctx.fs` 的读方法（`stat` / `lstat` / `resolve` / `readText` / `streamText` / `readBytes` / `readByteRange` / `listDir`）—— **本地有就照旧读本地，本地没有才回远端取**（对只存在于远端的文件可用，且本地不存在的路径保持原始 not-found 语义，不影响技能发现等宿主功能）。同时供内置预览与旧版 `ctx.fs` 调用方使用。
- **`ctx.fs` 写回桥**：包装 `writeText` / `editText`，原写入照旧后定向推回远端对应文件（见[写回桥](#writeback-and-sync)）。
- **`workspaceFiles` 桥（DSH 0.4，2.4.70 起）**：软注入接管宿主 `workspaceFiles` 服务，远程工作区镜像路径的 `list` / `stat` / `read` / `readBytes` / `search` 走 SSH（`changes` 不接管）。
- **`ctx.fileReferences` 包装**：远程工作区会话的 `@` 补全由插件自己算候选，其余会话委托回原实现（见[`@` 文件引用补全](#file-reference)）。
- **shell wrapper**：`cordis.patch.yml` 把 `better-sidebar` 与 `terminal-controller` 的 shell 指向 `<DSH 数据根>/remote-ssh/dsh-remote-shell[.cmd]`，wrapper 检测 `.remote-ssh.json` 后 `ssh -tt`。
- **模型工具**：`ctx.tools.register(defineTool(…))` 注册 16 个 `remote_ssh_*` 工具。
- **客户端渲染层增强**（`lib/client.js`，只改文本 / 属性、不增删 React 节点，MutationObserver + 1 秒幂等复检自愈）：侧边栏远程工作区行的地球角标、better-sidebar 树根标签、内置「文件」页签的远端路径标签 / 「远程」徽标 / 文件夹配色 / 自动展开搜索框、设置页导航图标；设置页「远程连接」与「添加工作区」的「本地目录 / 远程目录」流程也是客户端 slot 注册。
- **Windows 远端**：首次使用时探测远端（`echo __DSH_PROBE__%OS%__`，结果按连接缓存）；Windows 远端改走 `powershell -EncodedCommand` 通道（帧格式与 POSIX 分支同构），每条命令一次一次性连接；写文件小块走一次 ssh、较大内容改用同目录的 `scp.exe`（失败回退 36 KB 分块追加）。

远程读取采用**单往返合并读**：一条池化命令同时返回 `size/mtime` 帧与文件内容（文本类扩展名优先 raw 直传，字节长 + U+FFFD 双校验失败自动回退 base64，结果逐字节一致）；配合主机侧结果缓存与变更失效（见下节）。

<a id="caching-and-consistency"></a>
## 缓存与一致性

远程读取与目录列举结果在主机侧缓存（读 LRU 32 条 + 列举 LRU 64 条，TTL 5 秒；单条 > 1 MiB 不缓存、总量 32 MB 字节预算，防止大文件驻留拖慢宿主）：TTL 内重复打开或切回页签 **0 网络往返**；过期后先做一次轻量 mtime+size 复验，未变化则免重传。

其它缓存：

- **媒体字节缓存**：`/sidebar/file` 的字节结果缓存 30 秒（最多 48 条，单条 ≤ 8 MiB，总量 ≤ 64 MiB），配合 `ETag = "size-mtime"` 重复打开直接 `304`；
- **git 状态缓存**：远端 `git.status` 5 秒 TTL + epoch 感知；仓库发现 60 秒；`git.*` 使用独立池化会话（`|git`），与文件树流量互不排队；
- **远端 home 缓存**：`printf %s "$HOME"` 按连接缓存 10 分钟（open.external 展开 `~` 用）；
- **`@` 索引缓存**：按工作区缓存 60 秒（写文件 / 执行命令后失效）；
- **池化会话**：空闲 30 分钟回收；插件挂载 2 秒后预热；ssh 退出码 255 或会话异常时自动丢弃并回退一次性连接重试一次（超时与取消不重试）。

写、删除、移动、建目录、上传、推送（push）、成功的远端 exec 与变更类 git 子命令（add / reset / commit / checkout / revert / cherry-pick 等）会自动失效相关缓存，并以每连接缓存代（epoch）兜底「同秒同 size 写」等粒度盲区。改连接参数（host / port / user / 认证 / 私钥 / 跳板机）后旧身份的池化会话与全部缓存立即作废。

<a id="troubleshooting"></a>
## 故障排查

| 现象 | 原因与解法 |
| --- | --- |
| 远端的 OpenSSH 默认 shell 是 PowerShell（不是 cmd.exe），文件面板仍然连不上 | 探针里的 `%OS%` 只在 cmd.exe 下展开，这类远端会被当成 POSIX。把 sshd 的 `DefaultShell` 改回 `cmd.exe`（默认 shell 是 PowerShell 的情况尚未适配） |
| Windows 远程上「同步 / 推送」被拒绝，或 Git 面板报错 | 都是**未适配**，不是故障：`sync` / `push` 依赖 tar-over-ssh（GNU tar + POSIX shell），Git 面板的远端脚本是 POSIX shell 语法。远端文件的修改请用文件面板保存、上传，或用 `remote_ssh_write` 等模型工具 |
| Windows 远程上保存或上传较大的文件时卡住不动，或报 scp 相关错误 | Windows OpenSSH 把 exec 的 stdin 交给 PowerShell 时，超过约 100 KB 的数据就不再送达，EOF 也时有时无。所以约 36 KB 以内的内容走一次 ssh；更大的保存与上传改用 **scp**（与本机 ssh 同目录的 `scp.exe`，同一套连接参数与口令通道）。scp 用不了（找不到 `scp.exe`、远端路径不是盘符绝对路径、传输失败）时自动回退成按 36 KB 分块追加 —— 慢，但能完成。可用环境变量 `DSH_REMOTE_SSH_SCP=0` 强制走分块 |
| 「测试连接」报 `Permission denied (publickey)` | ① 私钥**带口令**：插件以批处理模式运行（`BatchMode=yes`），无法交互输口令 —— 先用 `ssh-add` 加载，或去掉密钥口令；② Windows host 且用户在 Administrators 组时，公钥须写入 `C:\ProgramData\ssh\administrators_authorized_keys`；③ 用户名的写法（`user` / `.\user` / `user@domain`）要与手动连接一致 |
| 侧边栏文件页签显示「这类内容还没有可用的查看方式。」 | `dsh-better-sidebar` 主机半边未加载：0.18.1 / 0.19.0 / 0.19.1 在 DSH Desktop 上会因 `SessionLogOffset` 运行时导入失败 —— 降到 0.18.0 或使用修复版（上游 PR [#641](https://github.com/omdsh-dev/DSH-better-sidebar/pull/641)） |
| 前端整屏报 `Failed to load plugins` / `web boot: 1 entry did not activate` / `@zhangfengshun/dsh-remote-ssh: pending (waiting for service: betterSidebar)`，Desktop 还提示「插件恢复」 | ≤ 2.4.17 的已知问题（issue [#18](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/18)）：本插件当时把 better-sidebar 的客户端服务声明为**硬依赖**，未安装它的用户前端会停在 pending（cordis 的 fiber 只要一个 inject 键缺失就整体不激活）。**升级到 2.4.18** 即可；或临时装上 `dsh-better-sidebar`（注意版本线要与内核匹配）并重启 |
| 远程工作区的「文件」页签显示的是本地镜像目录（只有 `README.md` / `.remote-ssh.json`） | ① 用内置「文件」页签需要 DSH 0.4 + 插件 2.4.70 及以上；② 用 better-sidebar 的文件树需要插件 2.4.18 及以上并重启 DSH（0.23+ 的批量 `fs.trees`、0.25 的 `fs.createFile` 等端点必须被接管，否则请求会绕回落回上游、读本地镜像）；③ 旧版 DSH（0.1 – 0.3）不装 better-sidebar 时没有可用的远程文件页签 —— 请装 better-sidebar，或升级到 DSH 0.4 |
| 右键「打开方式 / 在文件管理器中显示」打开的是本地镜像目录，或「用 VS Code 打开」没反应 / 提示连不上 | 需要 `~/.ssh/config` 里有与连接**一致的别名**（Host 同名或 HostName 相同、且端口与用户名一致）—— 插件据此生成 `vscode://vscode-remote/ssh-remote+<别名><远端路径>`，VS Code 会复用该条目的 `Port` / `User` / `IdentityFile` / `ProxyJump`。没有别名且端口不是 22 时插件**回退本机行为**并在 DSH 日志里打一条 warn（避免静默失败）。另外：**不要**在 better-sidebar 的 `openWith.sshHost` 里手填主机 |
| 「测试连接」报 **`配置的私钥文件不存在或不可读：…`**（或原始信息里有 `Warning: Identity file … not accessible`） | 连接里 `keyPath` 指向的私钥文件在本机不存在（拼错路径、换机后密钥没同步、或写了 `~` 但文件不在那儿）。改成正确路径，或**清空 `keyPath`** 改为依赖 ssh-agent / `~/.ssh/config` 里的 `IdentityFile`；注意「测试连接」以批处理模式运行，带口令的密钥无法交互输口令（先 `ssh-add`） |
| 远端要求**扫码 / 动态口令 / 二次验证**（`keyboard-interactive`），「测试连接」仍失败 | 「测试连接」与文件、工具能力走的是**非交互公钥通道**（`BatchMode=yes` + `PreferredAuthentications=publickey`），不会弹出扫码提示 —— 这是刻意设计（批量、并发、无人值守都不能等人工扫码）。**交互式登录请用内置「终端」页签**（`ssh -tt` 交互通道，可扫码 / 输密码 / 输动态口令）；要让文件与工具能力可用，请在远端 `~/.ssh/authorized_keys` 收录本机公钥（贴出的 `Permission denied (publickey,password,keyboard-interactive)` 只说明远端**允许**这些方式，不代表本插件能用它们） |
| 「测试连接」/ 工具对密码认证报 `Permission denied`，且诊断里出现 `ssh_askpass: posix_spawnp: No such file or directory` 或 `CreateProcessW failed error:2` | ≤ 2.4.42 的已知问题（issue [#36](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/36)）：Windows 用户名含中文等非 ASCII 字符时 `%USERPROFILE%`（以及它下面的 `%TEMP%`）都不是 ASCII，而 Windows OpenSSH 用窄字符路径启动 askpass 助手 → 助手根本没执行，ssh 把空口令发给服务端。**2.4.43 起**助手自动落在纯 ASCII 且可写的目录（`C:\ProgramData\dsh-remote-ssh` → `C:\Users\Public\dsh-remote-ssh` → 用户目录）；仍失败时用环境变量 `DSH_REMOTE_SSH_ASKPASS` 显式指定纯 ASCII 目录下的 `.cmd` 助手（两行内容：`@<nul set /p x="%RSSH_ASKPASS_PW%"` 与 `@echo.`） |
| 从局域网 / 另一台设备访问时插件文件能力全部报 403 | 信任判定与宿主 `/api` 网关同源（loopback + `--trusted-host`）。把访问地址加进 DSH 信任列表即可：启动时加 `--trusted-host <host[:port]>`（或经配对设备访问）；未配置时仅本机 loopback |
| 刚发布就安装：`minimumReleaseAge` / `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` / 「No matching version」 | 供应链新鲜度策略，分两层：① **npm 元数据传播**通常 1–5 分钟（`npm view` 看不到新版本就属于这层）；② **DSH Desktop 插件管理器走 pnpm**，其 `minimumReleaseAge` 窗口**实测为 24 小时** —— 新版本发布后约一天内，管理器安装会被策略拦下（日志在 `<profile>/.plugin-manager/logs/*/pnpm.log`，里面会打印 cutoff 时间）。等到窗口过去重试即可。**想立刻装**：把包**名**加进 `<profile>/pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` —— pnpm 11.7 实测，*解析新版本*这条路径只认**纯包名**形式；`名@版本` 形式只对 *lockfile 校验* 生效，所以钉住版本仍会在卸载旧版、装新版时撞上 `ERR_PNPM_NO_MATURE_MATCHING_VERSION` |
| 换一台电脑后，远程工作区的文件夹图标上没有本机看到的地球角标 | 该角标是客户端半边的 DOM 装饰（壳层工作区行只有固定文件夹原语，没有 per-workspace 图标 API），成立前提是：客户端半边已加载 → 宿主能返回远程工作区 → 行键 / 文本匹配 → 壳层 DOM 结构一致 → 角标颜色在该主题下可见（2.4.17 起取图标自身计算色）。**排查**：在开发者工具 Console 执行 `window.__dshRemoteSshGlobeStats(true)` —— 返回 `undefined` 说明客户端半边没加载（升级插件后硬刷新页面）；`remoteWorkspaces: 0` 说明宿主没返回工作区（查插件版本与 harness 兼容性）；`remoteWorkspaces > 0` 而 `globesInDom: 0` 说明标题或 DOM 没匹配上（对照输出里的 `titleSamples` 与侧边栏实际显示文字） |
| 同步被拒：「超过同步上限」/「无法在 15 秒内确认远端体积」 | 体积哨兵：删除任何东西之前先量体积，默认上限 **2 GiB**。远端根是「代码 + 数据集」的混合目录时这是常态。三条路：① 用 `paths: ["src"]` 只同步需要的子路径（推荐）；② 用 `exclude: ["data"]` 排掉大目录；③ 确实要整树复制就带 `force: true`。上限本身可用工作区字段 `syncMaxBytes` 或环境变量 `DSH_REMOTE_SSH_SYNC_MAX_BYTES` 调整 |
| 同步被拒：「将删除 N 个只存在于镜像、远端没有的文件」 | 这是**数据丢失防线**：镜像里那批文件（常见于某次 push 失败、或本地命令产物）在整树替换时会消失。先 `remote_ssh_push` 把它们补推到远端，或确认放弃后带 `force: true` 重试。插件自己的 `.remote-ssh.json` 与占位 `README.md` 不计入这个清单 |
| 同步被提示「N 个疑似旧版本乱码文件名」 | ≤ 2.4.22 在 Windows 上拉取非 ASCII 名留下的改写副本（issue [#22](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/22)）。带 `repairNames: true` 重试即可清理（整树同步随原子替换移除；局部同步会删掉这些副本）；改动正文前请确认远端才是最新 |
| **DSH Desktop 上一打开「终端」页签就一闪而过（`'node' is not recognized…`）** | wrapper 需要 node，而桌面端按设计不把自带 node 放进子进程 PATH。2.4.25 起会按[远程终端](#terminal)里的顺序自动解析绝对路径；仍失败时最直接的办法是**在设置面板「高级设置 → 写回与终端（进阶）」里把 `nodePath` 填成 node 可执行文件的绝对路径**（或设环境变量 `DSH_REMOTE_SSH_NODE`） |
| **`write` / `edit` 报错说「本地镜像已写入成功，但**没有推送到远端**」** | 这是默认开启的**护栏 B**（issue [#24](https://github.com/ZhangFengshun/dsh-remote-ssh/issues/24)）：推之前插件发现远端这一份自上次推送后已被改动（共享集群上最常见的就是你自己刚跑完的作业写了它），于是选择**只报告、不覆盖** —— 直接推上去会把那些改动静默抹掉。处理：先 `remote_ssh_sync`（或 `remote_ssh_cat`）把远端拉下来比对；确认要以本地为准，用 `remote_ssh_push` 覆盖（push / sync 成功后该记录会被清掉，不会一直拦着）。想彻底关掉：设置里的 `writeBackFreshness`，或环境变量 `DSH_REMOTE_SSH_WRITEBACK_FRESHNESS=off`。若日志里写的是「无法确认远端状态」，那是连接问题 —— 这种情况插件**照常推送**，只留一行日志（读不到 ≠ 被改过）。设了 `writeBackFailure: "log"` 时工具不会报错，但**同一份完整报告会写进日志** |
| `write` / `edit` 返回成功，远端却没有这个文件 | 只发生在 ≤ 2.4.23（超过 4 MiB 的内容被拦下且只写日志）。2.4.24 起 > 4 MiB 改分块上传并校验字节数，其余失败默认报错（见上一条）；仍出现请升级并重启 DSH |
| **在会话目录里写的草稿 / 临时文件被推到远端（共享集群的项目目录）** | 写回桥对 agent 的 `write` / `edit` 是「落镜像 + 推远端」。工作区可设 `writeBack: false` 整体关掉写回，或用 `writeBackExclude` 排除路径：镜像相对路径、支持 `*` / `**` / `?`，结尾带 `/` 视为目录前缀，例如 `["_patch/**", "*.log", "scratch/"]`。两者都**只影响写回**，`remote_ssh_push` 仍可手工把需要的东西推上去 |
| 大文件读取被截断 | 单文件读取上限 4 MiB（`remote_ssh_cat` 超出部分截断并标记 `truncated`，文本预览同样按 4 MiB 截断）。`remote_ssh_write` 单次内容上限也是 4 MiB；更大的文件通过写回桥（在远程工作区里用 agent 的 `write` / `edit` 写镜像文件，分块推送并校验字节数）或 `remote_ssh_exec`（`head` / `tail` / `sed` 分段）处理 |
| 命令卡住不返回 | 默认 120s 超时后自动丢弃会话（**超时不杀远端命令**）；长时任务用 `timeoutMs: 0`，随时可用 `remote_ssh_kill` 或按停止键取消 —— 两者都会 SIGHUP 远端进程组 |
| 远程图片 / PDF / 预览打开慢（反复打开同样慢） | 2.4.48 起：`/sidebar/file` 合并为单条命令（1 个 RTT）+ 字节缓存 + ETag（同一张图重复打开直接 304）；首次打开不再付 SSH 握手（插件启动 2 秒后预热池化会话，`warmConnections: false` 或 `DSH_REMOTE_SSH_WARM=0` 可关闭）。仍慢请检查是否命中字节上限（单条 8 MiB）或链路延迟 |

<a id="model-experience"></a>
## 模型体验

### `remote_ssh_*` 工具注册

#### 模型看到什么

插件加载时通过 `ctx.tools.register(defineTool(…))` 一次性注册 16 个 `remote_ssh_*` 工具（`remote_ssh_profiles` / `kill` / `exec` / `ls` / `cat` / `write` / `upload` / `download` / `grep` / `glob` / `mkdir` / `delete` / `move` / `sync` / `push` / `diff`），工具名、参数 schema 与中英双语描述都是静态的，不随会话变化。`remote_ssh_exec` / `write` / `delete` / `move` 等写类工具在描述里写明会修改远端；`remote_ssh_profiles` 的描述提示模型用 `profileId` 复用已保存凭据、不要把密码发给模型。工具输出受各自的 `maxResults`（`grep` 默认 200、`glob` 默认 500）、4 MiB 读取上限与截断标记约束。

#### Token 影响

固定：16 个工具的名称、描述（中英双语，合计约 6 千字符）与参数 schema 随宿主工具清单常驻模型上下文，每个会话一份；工具调用参数与返回值按次进入对话。

#### KV Cache 影响

不影响 KV Cache：工具定义在插件加载时注册后不再变化，插件的 HTTP 路由、渲染层增强与缓存都不改写系统提示或历史消息，也不向对话注入任何消息。

### 写回桥与镜像目录

#### 模型看到什么

远程工作区的会话目录是本地镜像目录，里面预置一份占位 `README.md`（列出 `remote_ssh_*` 工具并说明「远程文件不在本机」）。模型用内置 `write` / `edit` 写镜像文件时，同一份内容会被插件推回远端；推送被护栏 B 拦下或失败时，工具返回错误文本，说明本地写入已成功、未推到远端，并给出 `remote_ssh_sync` / `remote_ssh_push` 的补救路径（`writeBackFailure: "log"` 时只写日志）。`remote_ssh_diff` 与 `remote_ssh_push` 的描述提醒模型：`bash` 等命令在镜像里产生的文件不会自动写回，交付前要自查并补推。

#### Token 影响

条件性、按次：占位 `README.md` 只在模型读取该文件时进入上下文；写回失败时的错误文本进入工具结果；`remote_ssh_diff` / `remote_ssh_push` 的列表最多各 20 条（`truncated` 标记）。

#### KV Cache 影响

不影响 KV Cache：写回桥不改写系统提示或历史消息，只在工具返回时追加当次结果。

### `@` 文件引用补全

#### 模型看到什么

远程工作区会话里 `@` 补全的候选来自远端索引（`git ls-files` 或有界 `find`），由宿主组装进用户消息的引用；插件本身不向模型写任何文本，索引结果经宿主的文件引用 provider 呈现。

#### Token 影响

由宿主决定：插件只提供候选列表（`REF_MAX_RESULTS` 上限内），选中后引用如何进入消息由宿主控制。

#### KV Cache 影响

不影响 KV Cache：补全发生在用户输入阶段，不改变已发送的请求前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与暂缓事项

- **不装 `dsh-better-sidebar` 时的缺口** — better-sidebar 专属的编辑器页签与 Git 面板不可用；旧版 DSH（0.1 – 0.3，没有 `workspaceFiles` 服务）不装它时「文件」页签的远程读写不可用；DSH 0.4 起内置「文件」页签可用，但 `changes` 不接管（无实时刷新）。
- **`ctx.fs` 读影子是「本地优先」（2.4.35 起，issue #29）** — `ctx.fs` 的读方法本地有就照旧读镜像，镜像里没有才回远端取。① 文件在远端被其它人改动、而镜像里也有旧版本时，读到的仍是**镜像那份**（用 `remote_ssh_sync` 重拉镜像即最新）；② 远端文件的变更**不会**触发实时刷新（`ctx.fs.watch` 对远端影子是空实现），预览不会自动跟新；③ 远端整文件读受 4 MiB 单次上限约束。
- **DSH 0.4 内置「文件」页签（`workspaceFiles`）** — 列表 / 文本分页预览 / 二进制读取 / 搜索始终取远端；`changes` 不接管；搜索基于远端 `find`，会剪掉常见噪声目录（`node_modules` / `.git` 等）、**不应用 `.gitignore` 规则**（`respectGitignore` 不生效），`includeHidden` 与排除名单生效；文本预览按 256 KiB 惰性分块、大二进制整读按 2 MiB 分块，单次字节窗口仍受上游 `maxBytes`（默认 2 MiB）限制；2.4.71 的远端路径标签、远程徽标、文件夹配色与自动展开搜索框是客户端渲染层增强（不改会话 cwd）：页签头部只是**显示**为 `user@host:/远端路径`，该页签的右键菜单 / 目录动作拿到的路径仍是本地镜像路径；自动展开的搜索框被用户亲手收起后本次会话不再自动展开。
- **缓存新鲜度** — 集成终端（`ssh -tt`）与远端其它进程改动的文件依赖 TTL + 复验兜底，最多 **5 秒**陈旧。
- **远程 `/sidebar/file` 预览 / 下载** — 池化会话单条输出上限 8 MiB（base64 膨胀后约 6.29 MiB 以内走池化）；更大的文件自动回落一次性连接重试（可成功，多付一次重连开销），单文件硬上限 64 MiB；字节缓存单条上限 8 MiB（更大的文件每次重新拉取）。
- **二进制内容伪装成文本扩展名**时会多一次 base64 回退往返（结果正确）。
- **单文件传输**（`remote_ssh_upload` / `remote_ssh_download`）需要 GNU/Linux 远端（Bash、GNU coreutils）；只读会话不可用；单文件 ≤ 4 MiB、独立 SSH 连接、默认不覆盖、失败不自动重试。
- **写回桥只覆盖 agent 的 `write` / `edit`** — `bash` / `remote_ssh_exec` 在镜像目录里产生的文件只落在镜像里，不会自动推到远端；本地 `bash` 里的 `rm` 也不会自动删远端（用 `remote_ssh_diff` 自查，`remote_ssh_push` / `remote_ssh_delete` 补做）。
- **侧栏编辑器保存** — GBK / UTF-16 / UTF-32 等非 UTF-8 文件明确拒绝保存（避免用 UTF-8 覆盖老编码）；基线过期返回 `fs-conflict`，需要在编辑器里重载后再改。
- **集成终端** — 密码 / `keyboard-interactive` 连接每个新终端需输一次密码（wrapper 不保存口令、不使用已保存的 `password` 字段）；带口令的私钥需先 `ssh-add`。
- **远端是 Windows（OpenSSH 默认 shell = cmd.exe）** — 不支持 `sync` / `push`（tar-over-ssh 依赖 GNU tar 与 POSIX shell，显式拒绝）与 Git 面板；每条命令一次一次性连接（不复用连接）；只识别默认 shell 是 **cmd.exe** 的远端（默认 shell 是 PowerShell 的远端尚未适配）；「停止」只断开本地 ssh，不保证终止远端进程。
- **`remote_ssh_exec` 的 `timeoutMs` 只是本地等待预算** — 到点不会终止远端命令；需要硬时限请用远端 `timeout`。
- **`~/.ssh/config` 继承** — 导入只是抄写字段（之后改 config 不自动同步）；连接时固定传 `-p <端口>` 与 `user@host`，只有 `keyPath` 与 `proxyJump` 留空时才用 config 里的 `IdentityFile` / `ProxyJump`；插件自己的 `-o` 选项会覆盖同名项（详见[设置与配置](#settings)）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

- **仓库结构**：`lib/index.js` 是 host（ESM 单文件，约 1.1 万行：HTTP 拦截、SSH 会话池、`ctx.fs` 写回桥与读影子、`workspaceFiles` 桥、`fileReferences` 包装、模型工具、设置兼容层、Windows 远端通道）；`lib/client.js` 是浏览器 bundle（`window.__ModuleLoader__.load`，React `h()` + `@deepseek-ai/dsh-client-ui-primitives`，设置页、「添加工作区」流程、DOM 渲染层增强与全局 CSS 都在这里）；`locale/zh.json`、`locale/en.json` 提供插件管理页的显示名与简介；`cordis.patch.yml` 是 bundle patch；`tests/` 是自带的断言套件。
- **测试**：在 Git Bash 里先把系统目录放到 PATH 前面再跑（否则约 20 条 tar 相关断言会假失败）：
  ```bash
  export PATH="/c/Windows/System32:/c/Windows:$PATH"
  node tests/run-all.mjs
  ```
  当前基线 **65 个文件 / 3594 条断言 / 0 失败**。每个测试文件末尾必须打印 `结果: N 通过, M 失败`，否则 runner 判 CRASH。
- **版本纪律**：`package.json` 的 `version` 必须等于 `CHANGELOG.md` 顶部 `## [x.y.z]` 版本，README 安装命令里的版本号也要同步（多条测试守卫）。
- **发布流程、实据记录与已知坑**（沙盒、`data-files-path="true"` 的真实 DOM 形状、8.3 短路径与 `DSH_HOME` 等）都记在 [MAINTENANCE.md](./MAINTENANCE.md)；每版改动细节在 [CHANGELOG.md](./CHANGELOG.md)。

</details>

<a id="changelog"></a>
## 更新日志

完整版本历史见 [CHANGELOG.md](./CHANGELOG.md)。最近一版 **2.5.0**（2027-01-02）：按 DSH 插件文档规范重新设计中英文 README（front matter、概述、锚点目录、模型体验、已知限制与暂缓事项、开发备注），并按当前代码校正过时描述（16 个工具、密码认证终端、better-sidebar 0.34 – 0.37 端点、文件大小上限等）。功能改动见前一版 **2.4.71**（内置「文件」页签显示远端路径与「远程」徽标、自动展开搜索框、插件显示名「远程 SSH」）。

<a id="license"></a>
## 许可证

[MIT](./LICENSE)

<a id="qixi"></a>
## ❤️ 七夕快乐

本项目是送给 **zhangyi** 的七夕礼物。

愿它像连接起一台台远方的超算一样，也把我们紧紧连在一起。七夕快乐 ❤️

—— 2026 年 8 月 18 日

---

如果这个插件帮到了你，欢迎在 GitHub 上点个 ⭐ [Star](https://github.com/ZhangFengshun/dsh-remote-ssh)，或到 [DSH Market](https://dshmarket.com) 收藏——这会帮助更多需要远程超算开发的人找到它。
