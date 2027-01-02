# dsh-remote-ssh 维护与发布手册（Maintainer Playbook）

> 本手册由维护会话于 2026-09-10 从 DSH 归档历史会话中提炼（session d5dc5130 主会话、
> 996c0822 工程师子会话等），并逐项在当前机器上验证通过。不含任何密钥。

### 2.5.0 发布实据（2027-01-02，用户要求：按 DSH 插件文档的一般写法、基于当前库所有功能重新设计 README，满意后发 v2.5.0）

**来源**：用户先看过 2.4.71 效果（「非常好」），随后要求「按照 dsh 插件项目文档的一般写法并根据当前库的所有功能重新设计这个插件的 readme 文件吧。先不发布只在本地修改，最终我满意以后我们发布一个 v2.5.0 的版本」。本地改完跑完测试后用户确认「满意，发 v2.5.0」。

**做法（纯文档版本 + 4 处版本守卫测试放宽；`lib/index.js`、`lib/client.js`、`cordis.patch.yml` 与 2.4.71 逐字节相同）**：
- **规范依据**：上游 `deepseek-ai/deepseek-harness` 的 `docs/AGENTS.md`、`docs/cookbook/adding-a-package.md` §4（README 结尾规范顺序：Model Experience 的 `What the model sees` / `Token effect` / `KV Cache effect` → `Known Limitations and Deferred Work`）与 §5（`locale/*.json` 显示元数据）、`.agents/skills/dsh-doc-writing` 的 `package-bundle` 模板与 metadata-links-i18n 参考；安装版 asar 里的官方示例 `dsh-client-ui-sidebar-files/README.zh.md`（front matter `description` + `kind`、`[English](README.md) | 中文`、概述 / 目录 / 锚点 / 开发备注 `<details>`）与 `dsh-plugin-detail/src/document.ts`（读 `locale/<lang>.json` 的 `meta.detail`，否则读包 `README.md`，渲染前 `markdownOf` 去 BOM 与 YAML front matter）。
- **README.md / README_EN.md 全量重写**（各 613 行，81977 / 88891 字节）：YAML front matter（`description`：本页覆盖什么、何时读；`kind: "package-bundle"` —— 本包含 `dsh.bundle.patch`，按 §4 选 bundle 模板；不加 `name`/`audience`/`tags`）→ 标题 → 语言切换 → `## 概述`（4 句）→ `## 目录`（使用本插件 / 了解实现 / 模型与限制 / 元信息 四组）→ `-----` → 带显式 `<a id="..."></a>` 锚点的章节（22 个锚点、目录 32 条链接全部命中）→ 尾部规范顺序 `## 模型体验`（`#### 模型看到什么` / `#### Token 影响` / `#### KV Cache 影响` × 工具注册 / 写回桥与镜像目录 / `@` 补全）→ `## 已知限制与暂缓事项` → `### 开发备注`（`<details>` 折叠：仓库结构、测试命令与基线、版本纪律、MAINTENANCE/CHANGELOG 指针）→ 更新日志 / 许可证 / `## ❤️ 七夕快乐`（原样保留）。
- **章节结构**：概述 · 目录 · 功能特性 · 截图 · 安装 · 快速上手 · 远程文件（内置「文件」页签 / dsh-better-sidebar 集成 / 远程工作区与本地镜像 / 路径归属规则）· 远程终端 · 模型工具（工具一览 / 调用示例 / 单文件传输）· 写回桥与镜像同步 · `@` 文件引用补全 · 命令超时与恢复 · 设置与配置（设置页 / SSH 配置继承 / 环境变量 / 数据与文件位置）· 兼容性 · 安全与隐私 · 工作原理 · 缓存与一致性 · 故障排查 · 模型体验 · 已知限制与暂缓事项 · 开发备注 · 更新日志 · 许可证 · 七夕快乐。
- **按当前代码校正的过时内容**（逐条对 `lib/index.js` / `lib/client.js` 复核）：16 个 `remote_ssh_*` 工具（旧文「13 个」）；终端密钥与密码 / `keyboard-interactive` 都可用（旧文「仅密钥认证」，2.4.46 起已支持密码）；node 解析顺序与远程落地目录；better-sidebar 0.15 – 0.37 逐版本行（补 0.34.0 `git.init` / `git.commit-info`、0.36.0 – 0.37.0 `fs.realpath` / `git.repositories` / `git.publish`）；`fs.*` 11 个端点、`git.*` 24 个方法（`GIT_METHODS`，另 3 个纯模型端点交上游）；`/sidebar/file` 池化约 6.29 MiB（`SESSION_MAX_STDOUT` 8 MiB ÷ base64 4/3）、硬上限 64 MiB（`REMOTE_DOWNLOAD_LIMIT`）、字节缓存 30 秒 / 48 条 / 8 MiB 一条 / 64 MiB 总量；编辑器保存 `/remote-ssh/write` 上限 32 MiB（`REMOTE_WRITE_LIMIT`，保留 BOM / 行尾、`expectedMtimeMs` 乐观锁、拒绝非 UTF-8）；`remote_ssh_write` 实为覆盖写、单次内容上限 4 MiB（`remoteWriteFile` 的 `MAX_BYTES`，纠正旧文「原子写入」）；`remote_ssh_cat` 单次 4 MiB 截断；`remote_ssh_upload` / `download` 上限 4 MiB（`TRANSFER_LIMIT`）；DSH 0.4.0-rc.1 / 0.4.0-rc.2 实测行；连接 / 工作区 / 全局偏好字段与 12 个环境变量（逐个对 `process.env.DSH_REMOTE_SSH_*` 与 `PrefsSchema`）；数据与文件位置（`mirrorBaseDir`、`wrapperDir`、`writeback-mtimes.json`、askpass 落点）；安全与隐私（凭据只存 Config、`.remote-ssh.json` 不含密码、`trustVerdict` / `x-requested-with`、`-o` 选项）；工作原理（全部 `/sidebar/api/*` 与 `/remote-ssh/*` 路由、`API_BASE` 26 个方法、`ctx.fs` 读写桥、`workspaceFiles` 桥、`fileReferences` 包装、`cordis.patch.yml`、Windows 通道）；缓存常量（读 LRU 32 / 列举 64 / TTL 5s / 1 MiB 单条 / 32 MB 总量、字节缓存、git 状态 5s、仓库发现 60s、home 10 分钟、`@` 索引 60s、会话空闲 30 分钟、预热 2s）。
- **故障排查**：保留对当前版本仍有意义的约 20 条（测试守卫要求的原文全部保留：`web boot: 1 entry did not activate`、`pending (waiting for service: betterSidebar)`、`patch: entry "better-sidebar" not found`、`keyboard-interactive` / 扫码、`私钥文件不存在`、`Windows 远程上「同步 / 推送」被拒绝`、`默认 shell 是 PowerShell`、`Git 面板`、`一次性连接`、`SIGHUP` 等），删去纯历史「已修复于 2.x」考古条目（历史都在 CHANGELOG）。
- **版本守卫测试放宽**（2.5.x 起不再每次发版手改测试）：`tests/auth-error-diagnostics.test.mjs` C17 `/^2\.4\./` → `/^2\.\d+\./`；`tests/request-path-ownership.test.mjs` C10 `/^2\.4\.\d+$/` → `/^2\.\d+\.\d+$/`；`tests/session-path.test.mjs` C16 与 `tests/sidebar-file-stream.test.mjs` F9 由只认 `2.4.(27+)` 改为 semver 下限比较（`>= 2.4.27`）。
- **版本与文档同步**：`package.json` `2.4.71` → `2.5.0`；两份 README 安装命令由 `@2.4.71` 改为 `@zhangfengshun/dsh-remote-ssh@2.5.0`、更新日志节改述 2.5.0；`CHANGELOG.md` 顶部新增 `## [2.5.0] — 2027-01-02` 条目。

**测试**：全量 **65 文件 / 3594 断言 / 0 失败**（`node tests/run-all.mjs`，Git Bash 前置 `export PATH="/c/Windows/System32:/c/Windows:$PATH"`）。另用脚本校验：两份 README 的 YAML front matter 可被 `yaml` 解析（仅 `description` + `kind` 两键）、22 个锚点与 32 条目录链接全部命中、代码围栏成对（各 26 个）、表格列数一致（修掉 DSH 前置要求表 peer 范围 `||` 在单元格内未转义导致破列的问题——GFM 表格里代码段内的 `|` 也要写成 `\|`）；文件头无 BOM、无乱码样本；`git diff -- lib/index.js lib/client.js` 为 0 行。

| 项 | 值 |
| --- | --- |
| 提交 | release `9e91191`（8 文件 +918/−382：README.md / README_EN.md / CHANGELOG.md / package.json + 4 个测试文件） |
| npm tarball | shasum `b7a2ed912239335305b87a46ef67dc1e7a150e61`（回下载 sha1 == shasum）；integrity `sha512-t8SJukM48dwKwvwiTGkkTEPWT3qkNYn4RHFFGNdY04DOIsxniIlsDMowfPt0NVi0j1//v4aJnb4NkL2zFghm/w==`；package size 430.5 kB / unpacked 1.3 MB / 10 files；版本级 URL（`@zhangfengshun%2Fdsh-remote-ssh/2.5.0`，`Cache-Control: no-cache`）轮询第 10 次（约 2.5 分钟）200；`dist-tags.latest=2.5.0`；packument `readme` = 新中文 README（81992 字节，含 `## 概述`）；解包 10 个文件与仓库逐字节一致（`lib/index.js` SHA256 `f8ce2a0a…`、`lib/client.js` `d13e8edb…`，与 2.4.71 相同） |
| tag / Release | `v2.5.0`（annotated `192f8727…`，指向 `9e91191`），`releases/latest` = `v2.5.0`（正式版发布未带 `--latest=false`）；main 与 tag 已推送 |
| CI | `tests` run **53256346225 success**（head `9e91191`） |
| 回帖 | 无（用户请求，非 GitHub issue） |

**这次的备注**：① 本机 `curl` 访问 `www.npmjs.com` 页面返回 403、`github.com/.../releases/tag/v2.5.0` 返回 000（直连 HTML 被挡），因此网页 URL 未单独核实，改以注册表 API、`gh api releases/latest`、`gh run view` 与回下载比对为准；② npmjs.com 的 README 渲染器是否吞掉开头 YAML front matter 未在浏览器里实测（DSH 插件详情 `markdownOf` 会剥掉、GitHub 不显示；DSH 官方 npm 包 README 同样带 front matter，按约定保留）；③ DSH 插件详情只读包内 `README.md`（中文版），英文界面想显示英文详情需在 `locale/en.json` 加 `meta.detail` 指向单独文档 —— 本次未做。

### 2.4.71 发布实据（2027-01-02，用户本地对比反馈：内置文件页签头部显示本地镜像路径、观感不及 better-sidebar；插件页名字太长）

**来源**：用户停用 `dsh-better-sidebar` 用 2.4.70 内置「文件」页签（已能列出远端文件）后发来两张截图对比：① 内置页签头部显示 `C:\Users\Administrator\.dsh\remote-workspaces\wmydvef81c7ti`（本地镜像路径，看不出是远端）；② 观感明显不如 better-sidebar（没有常驻搜索框、灰色文件夹图标、行距紧）。随后又贴插件管理页截图：「此外我希望这个地方显示的名字简单一点」——页面把插件名显示为完整 npm 包名 `@zhangfengshun/dsh-remote-ssh` 与一大段英文描述。

**根因/定位**：
- 头部路径来自 `dsh-client-ui-sidebar-files/src/client/FilesBody.tsx` 的 `<PathLabel path={cwd} data-files-path …/>`：`cwd = useProjection('workingDirectoryHost')?.cwd ?? resolveWorkingDirectory(projectedCwd, sessionCwd)`，是会话工作目录投影 = 本地镜像路径。它同时是内置文件树的根（行 `data-files-path` 用绝对本地路径拼 `childPath`，本插件 2.4.70 的 `workspaceFiles` 桥按镜像路径映射到远端）。因此**不能改 cwd**（本地 fs/终端/agent 工具全依赖它），与 issue #9 的 better-sidebar 树根标签同样走渲染层替换。
- 插件管理页标题来自 `dsh-app-boot/src/package-meta.ts` 的 `readPluginMeta`：解析 `<包>/locale/en.json`（需 `exports` 暴露），再扫同目录 `*.json` 的 `meta.title` / `meta.description`，没有 locale 才回落 `package.json` 的 `name` / `description`。本插件此前没有 `locale/`。
- **真实 DOM 坑（沙盒实测才暴露）**：FilesBody 写的是 JSX 布尔属性 `data-files-path`，React 渲染成 `data-files-path="true"`——路径只存在于 PathLabel 的 `title` 属性里。第一版按 `data-files-path` 取值补丁不生效；改为 `localPathOfLabel(el)`（已打补丁时认 `data-rssh-remote-for` / `data-rssh-display`，否则认 `title`，`data-files-path` 仅作非 `"true"` 时的兜底）。

**修法（全部在 `lib/client.js` 客户端渲染层 + 插件元数据；`lib/index.js` 未改）**：
- `refreshRemoteFilesMeta`（启动 + 每 30s）用 `listWorkspaces` + `listProfiles` 建镜像路径→`{remotePath, hostLabel:user@host}` 映射（最长前缀优先、Windows 大小写不敏感、前缀边界判断）。
- `fixRemotePathLabel`：命中映射时把目录段换成 `user@host:/远端/目录/`、名称段换成远端 basename（CSS 加粗）、`title` = 完整远端路径 + 本地化说明；记录 `data-rssh-remote-for` / `data-rssh-display` / `data-rssh-orig-*`，映射失效（工作区删除）时还原原文并摘标。只改文本节点/属性，不增删 React 节点；每标签挂 scoped MutationObserver（childList/characterData/title/data-files-path）+ 1s 复检（`recheckRemoteFiles`）自愈 React 重渲染与换路径。
- `applyRemoteFilesIn`：按导航器 `data-files-root` 或头部 PathLabel 给远程页面/导航器打 `data-rssh-remote-files="1"`（本地工作区不打、不改、不动搜索框）；接入既有的 MutationObserver 同步钩子与全量扫描分支。
- CSS（只用主题 token，遵守 settings-ui 不写死颜色守卫）：`[data-path-label][data-rssh-remote-path='1']::before{content:attr(data-rssh-badge)}` 远程徽标（`--dsw-alias-state-warn-label/tertiary/primary`，跟随明暗主题）、名称段加粗；`[data-files-navigator][data-rssh-remote-files='1']` 下文件夹 svg `--dsw-alias-state-warn-primary` 暖橙、`li[data-files-entry] > div > button` padding `6px 10px` / gap `7px`、目录行字重 500。
- `ensureRemoteSearchBar`：远程文件页无搜索输入框时自动点一次 `[data-files-search-toggle]`（模仿 better-sidebar 常驻搜索框）；捕获阶段检测到用户亲手收起（点击时输入框还在）记 `closed` 不再展开；`opening` 1.2s 防抖、最多 3 次放弃；按 `data-files-navigator` 面板 id 记状态，多面板独立。
- 词典：`lib/client.js` zh/en 新增 `files.remoteBadge`（远程/REMOTE）、`files.remotePathHint`。
- 插件显示名：新增 `locale/zh.json`（title「远程 SSH」）、`locale/en.json`（title `Remote SSH`）+ 短简介；`package.json` 加 `exports["./locale/*.json"]` 与 `files: ["locale", …]`，`description` 同步精简。

**测试**：新增 `tests/builtin-files-remote-label.test.mjs` **94 条**（提取真实函数 + DOM 桩：映射构建/排序/大小写/前缀防误命中、根/子孙/单 span/无 hostLabel/本地标签、`data-files-path="true"` 真实 DOM 细节、React 还原自愈/换路径/映射清空还原/语言切换、页面与导航器打标、搜索框自动展开与用户收起/重试上限、本地工作区零影响、预览导航器、多面板独立、CSS/词典/接线静态断言）；新增 `tests/plugin-display-meta.test.mjs` **23 条**（locale 格式符合 readPluginMeta、简称/简介长度、exports/files、Node 自引用解析 `@zhangfengshun/dsh-remote-ssh/locale/*.json`）；`tests/tree-root-label.test.mjs` 1s 定时器断言兼容新增的 `recheckRemoteFiles()`。全量 **65 文件 / 3594 断言 / 0 失败**。

**沙盒真机（不装 `dsh-better-sidebar`，`dsh@0.4.0-rc.2` + `dsh-web-app@0.4.0-rc.2` + 本插件 2.4.71 tgz，独立 `DSH_HOME`）**：经插件 API `saveProfile` + `createRemoteWorkspace` 建远程工作区（`/data/home/zhang/RSI_RANS`），无头 Chrome CDP 打开右侧「文件」页：页面/导航器 `data-rssh-remote-files="1"`；头部 PathLabel 文本 `zhang@example.invalid:/data/home/zhang/RSI_RANS`、name span `font-weight:600`、`::before` content「远程」色 `rgb(221,134,41)`/底 `rgb(39,36,31)`；搜索框自动展开（placeholder「搜索文件」）；合成行探针（真实 DOM 结构）量到文件夹 svg 色 `rgb(245,158,11)`、行 padding `6px 10px`、gap `7px`、字重 500；tree 显示「正在读取…」（沙盒无 sshd，远端桥已接管而非本地 README.md）；插件管理页列表/详情显示「远程 SSH」+ 中文短简介，标题不再出现长包名；0 未捕获异常 / 0 console error / 0 log error；沙盒进程与目录已清理、端口 48750/48751 无监听。**沙盒环境备注**：`%TEMP%` 是 8.3 短路径 `C:\Users\ADMINI~1\…`，而 DSH 原生工作区会把路径规范成长名 `C:\Users\Administrator\…`，插件 settings 里存的短名 mirrorPath 因此与 DSH 传下来的长名 cwd 不相等（`remoteWorkspaceForPath`/客户端映射都不命中，内置页签一度仍列本地 README.md）；改用完整路径 `DSH_HOME` 启动后通过。真实用户镜像根是 `%USERPROFILE%\.dsh\remote-workspaces`（正常即长名），本次不改代码；若将来有用户主目录被 8.3 短名化的报告，再做短/长路径归一化。

| 项 | 值 |
| --- | --- |
| 提交 | release `feb27a7`（10 文件 +868/−14） |
| npm tarball | shasum `5d66a03e6a060554657cd2287cfce1d72bcdc1ba`（回下载 sha1 == shasum）；版本级 URL 200（发布后约 1 分钟先 404、轮询第 5 次 200）；`dist-tags.latest=2.4.71`；解包 `lib/index.js` SHA256 `f8ce2a0a…`（未变）、`lib/client.js` `d13e8edb…`、`locale/en.json`、`locale/zh.json`、`package.json` 与仓库逐字节一致 |
| tag / Release | `v2.4.71`（annotated，指向 `feb27a7`），`releases/latest` = `v2.4.71`；tag 与 main 已推送 |
| CI | `tests` run **53250080892 success**（head `feb27a7`） |
| 回帖 | 无（用户本地反馈，非 GitHub issue） |

**这次的经验**：**UI 补丁必须在真实浏览器 DOM 里验，不能只照 TSX 源码推断 DOM 属性**——这次 `data-files-path` 实为 React 渲染的布尔字符串 `"true"`，单测桩若按 TSX 想当然写成真路径，第一版就会假绿、真机不生效。另：`settings-ui` 测试的「不写死颜色」守卫把 `light-dark(#hex…)` 也算硬编码，配色一律用 `--dsw-alias-state-*` 主题 token。

### 2.4.70 发布实据（2027-01-02，用户本地反馈：无 `dsh-better-sidebar` 时内置文件页签只显示本地镜像 README）

**来源**：用户本地 DSH Desktop（0.4.0-rc.2）截图：侧边栏「文件」页签根目录只剩占位 `README.md`（其实看到的是本地镜像目录 `%USERPROFILE%\.dsh\remote-workspaces\<id>`），看不到远程文件。用户随后装了 `dsh-better-sidebar` 恢复显示，并要求「**没有 dsh-better-sidebar 时也支持 DSH 内置的 `dsh-client-ui-sidebar-files` + `dsh-api-workspace-files`**」。

**根因**：DSH 0.4 内置文件页签不经过本插件拦截的 `/sidebar/api/fs.*` HTTP 路由，而是走 Typert RPC `workspaceFiles.list/stat/read/readBytes/search/changes` → 宿主 `WorkspaceFiles` 服务（`dsh-api-workspace-files`）。其 `list` 经 `withHostAccess(host, run)` 直接拿 `this.ctx.fs`（已被读桥包装、**本地优先**）：镜像根在本地存在 → `lstat`/`listDir(镜像根)` 命中本地占位目录（只有 README.md），根本不走远端。`stat`/`read` 对本地镜像里存在但被 Git 截断或占位的文件也会读错。better-sidebar 走 HTTP 路由被 `webServer` 转发远端，所以装了它一切正常。

**为什么不动 `ctx.fs`**：读桥的「本地优先」是 agent `read/write/edit`（版本乐观锁 `remote:` vs 本地 `dev:ino:…`）、`bash` 本地产物可见性等契约的基石；把它改成「镜像路径一律走远端」会波及所有既有用户。且上游 `WorkspaceFiles` 只调用 `fs` 的稳定端口（`resolve/processPath/lstat/stat/listDir/streamText/readBytes/readByteRange`），在服务层包一层就能覆盖内置页签全部读写。

**修法**：
- 新增 `installWorkspaceFilesBridge(svc, hooks)`（在 `lib/index.js`，与读桥并列）：从 `ctx.inject(["fs"], …)` 内嵌 `sctx.inject(["workspaceFiles"], …)` 注入，服务后到时也能挂上（真实 Cordis 4.3.0 实测）；只写服务实例的**自有属性** `withHostAccess` 与 `search`（Cordis traceable 网关按 `Reflect.get(服务实例, 实现名)` 动态解析，自有属性可命中），卸载时按安装前「是否自有属性」还原或 `delete`。上游 `origFs` 原样保留，非镜像路径逐方法委托。
- `patchedWithHostAccess(host, run)`：仅 `host.kind === "local"` 时改传 `viewFs`。`viewFs` 对「落在本地镜像映射内」的路径走 `makeMirrorFsReader`（新增 `statFollow`，`buildRemoteEntryCommand(..., follow)`——POSIX/Windows 两条 follow 探测脚本都加了 follow 参数，且 `findMirrorRoot` 现在也认镜像根自身）：`lstat` 保留链接类型、`stat` 跟随链接（坏链接 → absent，与 `dsh-fs-local` 语义一致）、`listDir` 映射 `{name,type,size,version:"remote:…"}` 且子 target 由 `absOfPath(entry.name, abs)` 合成、`streamText` 256KiB 分块 `readRange` + 流式 UTF-8 解码、`readBytes` 2MiB 分块并保留 `FS_TOO_LARGE`、`readByteRange` 直透窗口。
- `patchedSearch`：先过权限护栏（`hostId` 为空、绝对路径、落在 `scope.roots` 本地根内且 `resolveMirror` 命中才接管，其余全委托原方法）；空白 query → `gateway/bad-request`；远端用新增 `remoteTypedSearch`（`find -printf`/Windows 脚本输出 `型\t相对路径` 帧，`remoteGlob` 新增 `opts.typed`，缓存/TTL/浅层零命中同步深挖与 `remoteSearch` 同预算）→ `buildSearchAnswer` 补祖先目录、过滤排除名单与隐藏项、按深度+路径排序、`maxResults` 截断并给出 `incomplete`。错误全部造结构型 RemoteError（`isDSHRemoteError:true`）。
- **顺带修复**：读桥 `patched.listDir` 里 `absOfPath(abs, entry.name)` 参数颠倒（签名是 `(path, cwd)`），子项 target 一直指回父目录；新桥用正确顺序。
- **边界（写进 README 已知限制）**：`changes` 不接管（内置页签不会实时刷新外部变化，重开/手动刷新即可）；`search` 按文件名 `find`，不应用 `.gitignore`、照旧剪噪声目录（`respectGitignore` 不生效，`includeHidden` 与排除名单生效）；本地工作区与未装/旧版 DSH 走原生路径零变化（无 `workspaceFiles` 服务时注入回调不触发）。

**测试**：新增 `tests/workspace-files-bridge.test.mjs` **127 条**（A follow 探测命令 POSIX+Windows；B `statFollow`；C `installWorkspaceFilesBridge` 全部方法含 256KiB UTF-8 跨块边界、2MiB+16 分块、上限 `FS_TOO_LARGE`、线性惰性读、上游 `list/read` 形状模拟、search 护栏/排序/排除/截断/错误码/abort、自有属性还原；D 接线静态断言；E `remoteTypedSearch` 转义/缓存/深挖/失效）。同步更新 4 个既有静态守卫（`fs-read-bridge`、`fs-search-contract`、`windows-remote-followup`、`windows-remote` 计数 34→35）。全量 **63 文件 / 3477 断言 / 0 失败**。

**沙盒真机**：隔离 `DSH_HOME` + 一次性 profile，栈 `@deepseek-ai/dsh@0.4.0-rc.2` + `dsh-web-app@0.4.0-rc.2` + 本插件 2.4.70 tgz，**故意不装 `dsh-better-sidebar`**（profile bundles `[dsh-base, dsh-web-app, @zhangfengshun/dsh-remote-ssh]`）：`/remote-ssh/api/listProfiles`、`/sidebar/api/fs.tree` 200，token 交换 303，无头 Chrome CDP 首屏 `DeepSeek Harness`、`hasFailedPlugins:false`、0 未捕获异常 / 0 console error / 0 log error，宿主日志无插件告警；安装版 `lib/index.js` SHA256 与仓库一致。另用沙盒 `cli/` 里 npm 扁平安装的真实 `cordis@4.3.0` + 真实 `WorkspaceFiles`（`dsh-api-workspace-files`）+ 真实 `remoteErrorOf` 起集成 harness **28/28**：镜像根 `list` 列远端条目（无占位 README）、子目录 `path` 相对、链接目录跟随、越界/不存在围栏、`stat/read` 分页/`eof`/`readBytes`/`readByteRange`/`baseFile`、`search` 答案能被真实 `remoteErrorOf` 识别、本地工作区 0 次远端命令、卸载恢复原方法。嵌套 `ctx.inject` 在服务后注册时也能触发的行为经真实 Cordis 验证。

| 项 | 值 |
| --- | --- |
| 提交 | release `32b7c13`（10 文件 +1431/−56，含新测试 734 行） |
| npm tarball | shasum `b8a7abbb83ca75620b0f631effcce93636e3bcd9`（回下载 sha1 == shasum）；版本级 URL 200（`@scope%2fname` 编码路径）；`dist-tags.latest=2.4.70`；解包 `lib/index.js` SHA256 `f8ce2a0a…`、`lib/client.js` `f759099c…`（未变）与仓库逐字节一致 |
| tag / Release | `v2.4.70`（annotated，指向 `32b7c13`），`releases/latest` = `v2.4.70`；tag 与 main 已推送 |
| CI | `tests` run **53247996442 success**（head `32b7c13`） |
| 回帖 | 无（用户本地反馈，非 GitHub issue） |

**这次的经验**：DSH 同一份 `ctx.fs` 会有多条并行消费通道——HTTP 路由（better-sidebar，靠 `webServer` 拦截）与 Typert RPC 服务（DSH 内置插件，直接调 `ctx.get("workspaceFiles")`）。给新 UI 做远程适配时，要沿内置包的**真实调用链**读到宿主服务层（有真实 Cordis + 真实服务类的 harness 才测得出「网关能否命中服务实例自有属性补丁」「嵌套 inject 能否等后到服务」），并坚持**在服务层打补丁、不动底层 fs 契约**，这样向后兼容范围可控、卸载可完全还原。

### 2.4.69 发布实据（2026-12-31，issue #57：`streamText` 首次迭代 `FS_NOT_FOUND` 逃逸 → 远程 `AGENTS.md` 未注入）

**来源**：`HaoZhang16` 的报告（DSH 0.4.0-rc.1 + 2.4.63、0.4.0-rc.2 + 2.4.68 均可复现）：远程工作区项目根 `AGENTS.md` 未自动注入模型上下文（本地全局 `~/.dsh/AGENTS.md` 正常）。报告自带根因、复现方式与测试盲区，精准到行号。

**根因**：`installFsReadBridge` 的 `patched.streamText` 只把 `orig.streamText(target, signal)` 的**调用**包进 try/catch；真实 `dsh-fs-local` 的 `streamText` 是 async 生成器 —— 文件检查（`FS_NOT_FOUND`/`ENOENT`）发生在**首次 `next()`**，早已离开 try/catch。本地镜像没有、远端有的 `AGENTS.md`：`stat` 回退远端成功，`streamText` 首迭代抛错逃逸 → DSH 指令加载器 `for await` 捕获后标 `unavailable`。普通 `read` 小文件走 `readText`（立即 await）所以正常。既有 `fs-read-bridge.test.mjs` 的 fake 是「调用时直接抛」，从未覆盖「首次迭代才抛」。

**修法**（`patched.streamText`）：try/catch 内先 `await gen.next()` 探测首块 —— 迭代阶段抛 not-found 才回退远端（`remoteTextOf` → `localFirst`，无镜像抛本地原错、不泄 `NO_MIRROR`）；本地存在则 `yield first.value; yield* gen`（`finally` 里 `gen.return()` 防早退泄漏）；空文件返回空流；非 not-found（`EACCES` 等）原样抛出不走远端。

**测试**：`fs-read-bridge.test.mjs` 新增 **C7 段 11 条**（首次迭代才抛错的 async 生成器 fake，按报告者建议构造）：C7b/C7c 修复前红灯，修复后全绿；覆盖远端回退/真正 `readWhole`/只探测一次/无镜像抛原错不告警/EACCES 透出/本地存在与空文件零回归。全量 **62 文件 / 3350 断言 / 0 失败**。

**沙盒真机**：`0.4.0-rc.2`（latest）+ web-app + better-sidebar 0.37.0 + 2.4.69 tgz：三端点 200，无头 Chrome 全新 profile 0 未捕获异常 / 0 console error / 0 log error。

| 项 | 值 |
| --- | --- |
| 提交 | release `d93ab9e`（6 文件 +130/−4） |
| npm tarball | shasum `a8ec5c874d20085f4c079a5d214d5afdad4de263`（回下载 sha1 == shasum）；版本级 URL 200；`dist-tags.latest=2.4.69`；解包 `lib/index.js` SHA256 `23b51442…` == 仓库 |
| tag / Release | `v2.4.69`（annotated，指向 `d93ab9e`），`releases/latest` = `v2.4.69` |
| CI | `tests` run **52914726763 success**（head `d93ab9e`） |
| 回帖 | issue #57 `issuecomment-8246288324`（感谢 + 说明已先修发布，欢迎补真实指令加载器集成测试 PR） |

**这次的经验**：**包装返回 async 生成器的服务方法，try/catch 必须包到第一次 `next()`**——调用本身不执行任何 I/O。「调用时抛」和「首次迭代时抛」在 JS 里是两回事，测试 fake 要区分两者（这次 fake 恰好只覆盖了前者）。与 2.4.67/2.4.68 的「mock 没真跑」「绕过真实调用链」同属一类：**测试替身与真实实现的行为差**。

### 2.4.68 发布实据（2026-12-31，issue #56 复测：`direction` 在 `syncOptsFrom` 丢失）

**来源**：`siegluo` 在 2.4.67 复测（02:37Z）：tar 命令修复确认通过（`remote_ssh_diff` 能正常返回、macOS bsdtar 3.5.3 远端跑通），但指出 `remote-only`/`both` 的远端独有一半永远为空，根因定位到 `syncOptsFrom` 没返回 `direction`。

**核实**：`remote_ssh_diff` 的 `execute` 调 `remoteMirrorOnlyDiff(..., syncOptsFrom(ws, args))`；`syncOptsFrom` 返回对象只有 `paths/exclude/force/maxBytes/timeoutMs/repairNames` —— 确实没有 `direction` → `o.direction` 恒 undefined → 回落 `mirror-only`。**为什么 2.4.67 的测试没抓到**：D 段直接调 `remoteMirrorOnlyDiff(..., { direction: 'both' })` 绕过了工具选项组装函数（与 2.4.67 实据里「mock runner 没真跑 tar」是同型教训：测试绕过了真实调用链）。

**修法**：`syncOptsFrom` 返回对象补 `direction: src.direction`（sync/push 不读该字段，无影响）。`wantRemote` 为 true 时 `onlyRemoteTotal: 0` / `onlyRemote: []` 本就显式返回（可区分「查过为 0」与「没查」），透传修好后自然生效。

**测试**：`tests/remote-edit-and-delete.test.mjs` D 段新增 D6–D9：D6 `syncOptsFrom` 透传 `direction`；D7 经 `syncOptsFrom` 链路传 `both` 时远端独有显式 `0`/`[]`；D8 经链路传 `remote-only` 真正列出远端独有 2 条；D9 变异负向控制。全量 **62 文件 / 3339 断言 / 0 失败**（43.6 s）。

**沙盒真机**：`0.4.0-rc.2`（latest）+ web-app + better-sidebar 0.37.0 + 2.4.68 tgz：三端点 200、无头 Chrome 全新 profile 0 未捕获异常 / 0 console error / 0 log error。

| 项 | 值 |
| --- | --- |
| 提交 | release `1f50c66`（6 文件 +35/−6，含测试 D6–D9） |
| npm tarball | shasum `fc1507f567c471e783c77544b7b46882b87156da`（回下载 sha1 == shasum）；版本级 URL 200；`dist-tags.latest=2.4.68`；解包 `lib/index.js` SHA256 `93c097c1…` == 仓库 |
| tag / Release | `v2.4.68`（annotated，指向 `1f50c66`），`releases/latest` = `v2.4.68` |
| CI | `tests` run **52888400459 success**（head `1f50c66`，job full-suite success） |
| 回帖 | issue #56（`issuecomment` 见 GitHub；保持 open 请报告者复测） |

**这次的经验**：**测试必须覆盖「工具 execute 的选项组装 → 核心函数」整条链**。2.4.67 和 2.4.68 两次漏检同源：一次是 mock runner 绕过了真 tar，一次是直接调核心函数绕过了 `syncOptsFrom`。以后给工具加新参数时，静态断言要同时覆盖「schema 声明」与「组装函数透传」两处。

### 2.4.67 发布实据（2026-12-31，issue #56 复测：`remote_ssh_diff` 的 `tar -tf` 拿目录当归档 + runner 参数错位）

**来源**：`siegluo` 在 2.4.66 复测（12-30 15:58Z）：#56 其余三项修复全部确认通过（远端独有 edit、delete mtime 清理、direction schema），但 `remote_ssh_diff` 仍失败，直接指出 `tar -tf '<目录>'` 在 bsdtar 下必错，并诚实标注「GNU tar 没实测是推断」「你们测试是不是 mock runner」。

**本方双重实测确认**：同一份目录分别喂给 Windows bsdtar 3.8.9（`tar.exe -tf <dir>`）→ **exit 1 `Error reading`**；WSL GNU tar 1.35 → **exit 2 `Cannot read: Is a directory`**。报告者的推断完全成立。再查代码还发现第二层叠加：`remoteMirrorOnlyDiff` 把 `sshArgv().argv` 传给 `diffRunner`，后者当远端命令字符串传给 `runRemote`（内部又 `sshArgv` 一次）→ 远端实际执行的是逗号串 `'ssh,-o,…'`，stderr 全丢，只回「未知错误」。

**为什么 2.4.65 / 2.4.66 全量都绿却漏了它**：`remote-diff.test.mjs` 的 mock runner 断言 `/tar -tf '\/remote\/proj'/` 匹配命令字符串 —— **测试把错误命令钉成了预期，从未跑过真 tar**。`2.4.66` 的 F 段新增的真跑测试也正是先抓了「`exclude` 对显式 `paths` 成员不过滤」这个我们测试期望自身的错误（与 `remote_ssh_sync` README 早就写明的 tar 固有规则一致），证明**真跑比形状断言多抓一整类错误**。

**修法**：① 新函数 `buildRemoteListFilesCommand(dir, scope, excludes)` 生成 `e=$(mktemp) || exit 1; { tar -cf - -C <dir> <excludes> <scope> 2>"$e"; } | tar -tf -; if [ -s "$e" ]; then cat "$e" >&2; rm -f "$e"; exit 1; fi; rm -f "$e"` —— 纯 POSIX（不依赖 `PIPESTATUS`），左侧任何报错（目录不存在等）都返回非零退出，绝不会被右侧空输入吞成「空目录」；`shellQuotePath` 保留 `~` 展开。② `remoteMirrorOnlyDiff` 的 runner 第 2 参改为命令字符串，失败取 `stderr || error` 前 3 行（≤300 字）。③ 测试新增 F 段真跑 WSL GNU tar（含旧命令必失败的负向控制与目录不存在非零退出）；同步更新 `remote-diff` 的 A5/B4 形状断言与 runnerOf 参数。全量 **62 文件 / 3335 断言 / 0 失败**（37.4 s，BSdtar 下）。

| 项 | 值 |
| --- | --- |
| 提交 | release `29cf35e`（7 文件 +90/−12） |
| npm tarball | shasum `ff6724f5fbee8823dbb4cb8012088e7b62fdba66`（回下载 sha1 == shasum）；版本级 URL 200；`dist-tags.latest=2.4.67`；解包 `lib/index.js` SHA256 `a82d3eab…` == 仓库 |
| tag / Release | `v2.4.67`（annotated，指向 `29cf35e`），`releases/latest` = `v2.4.67` |
| CI | `tests` run **52877313061 success**（head `29cf35e`） |
| 回帖 | issue #56 `issuecomment-8240439747`（保持 open 请报告者在 macOS bsdtar 3.5.3 上复测） |

**这次的经验（强烈值得后续记住）**：
1. **涉及远端命令字符串的测试，必须有「真 shell + 真工具」跑一遍**（本机 WSL 或 bash 都行）：只断言命令字符串形状，永远抓不到「参数语义写错」（`-f` 接目录）和「argv 被二次包装」这两类错。
2. **runner 抽象参数对齐**：本仓 runner 约定是 `(profile, cmdString, stdinData, maxBytes, …)`（与 `runPooled`/`runRemote` 一致）；只有直接喂 `subprocess.spawn` 的地方才吃 `argv`。跨层传递时传「命令字符串」不要传 `sshArgv` 产物。
3. **管道失败检测**：`A | B` 的退出码是 B 的。B 是 `tar -tf -` 时，A 失败会静默产出空列表（→ 差异工具把远端判为空！）——用 stderr 临时文件非空检查兜住，比依赖 `set -o pipefail`（POSIX sh 不一定有）更稳。

**遗留**：等报告者 macOS bsdtar 3.5.3 复测 `direction: both`；`hengzhi-review.html` 来路未明（报告者确认那段期间只有 bash 与模型文件工具，排除侧栏保存，继续留观）。

### 2.4.66 发布实据（2026-12-30，issue #56 补充观察：远端独有文件 edit 必败 / mtime 残留 / 差异方向）

**来源**：#56 报告者 `siegluo` 的补充观察（2.4.65 轮承诺单独跟踪），用户指令「立即修复 bug」驱动。2.4.65 由当晚 21:00 例行计划任务发布（本会话后来经跨会话消息确认并核实状态文件一致）。

**根因（对上游 `@deepseek-ai/dsh-tool-fs` / `dsh-util-file-operations` 0.4.0-rc.2 源码核对确认）**：

1. **远端独有文件 `edit` 报 `file changed since it was read`**：
   - 上游 `edit` 工具 `execute` 调 `files.fs.resolve`（只规范化路径，不查存在性）→ `ctx.waterfall("fs/edit-intent", target, …)` 取 `expected`（policy 插件给的 `replaceIfVersion` 版本来自 `read` 时 `fs/observed` 记录的 `info.version`）→ `files.fs.editText(target, edit, intent, …)`。
   - 本插件读桥（#29，`installFsReadBridge`）让远端独有文件 `read` 读到了远端内容，`fs/observed` 记录的 `version` 是远端合成的 `"remote:file:size:mtime"`；但写桥（`installFsWriteBridge`）把 `editText` 原样交给本地后端（`target.targetKey` 就是本地镜像路径）—— 本地文件不存在 → 必抛 `FS_STALE_VERSION`（或 ENOENT）。重读读的仍是远端，版本仍是 `remote:…`，所以「重读后仍如此」。
   - 本地 version 格式是 `dev:ino:size:mtimeNs:ctimeNs`（`dsh-util-file-operations` `versionOf`），与远端字符串结构不同 → **正确做法不是伪造本地 version，而是物化成真实本地文件再交给原生本地后端**。
2. **`writeback-mtimes.json` 残留**：`remote_ssh_delete` / `remote_ssh_move` 成功后只清了读缓存，没调 freshness 记录清理 → 下次同名文件在本地创建再 edit，`freshnessVerdict` 拿旧 `prevStamp` 对比已消失的远端 → 判定「远端这份已经不存在了（我们上次推送过，之后被删除或改名）」而护栏 B 拦截。
3. **`remoteMirrorOnlyDiff`（2.4.65）过滤 bug**：`if (!excludePaths.length && remoteFiles.has(child)) continue;` —— 只要 `exclude` 非空就不去重远端已有文件，导致 `onlyMirror` 混入两端共有的文件。

**修法与边界**：
- **写桥物化远端影子**（`materializeRemoteShadow`，仅 hooks 全齐时启用）：本地缺失且远端存在 → `createIfAbsent` 拒绝；核对 `expected.version`（`remote:` 前缀）与当前远端 `size:mtime` 不一致抛 `FS_STALE_VERSION`；远端字节经临时文件 + 原子 rename 落镜像 → 调原生本地 `write`/`edit`/`patch`（传 `expected=undefined`，因为远端版本核对已完成，交给本地后端的是真实本地文件 + 原生 `withLock`）→ `onWritten` 照旧走 `mirrorWriteToRemote`（护栏 B / `writeBack` / `writeBackExclude` 全生效）。
- **本地 `rm` 不传播是刻意保留的安全设计**（`bash` 一次 `rm -rf` 绝不能自动映射为远端 `rm -rf`）：用 `remote_ssh_diff` 新增 `direction`（`mirror-only` / `remote-only` / `both`）把「远端有、本地镜像没有」的差异显式摆出来，确认后用 `remote_ssh_delete` 删。`remote_ssh_diff` 改用独立 `additionalProperties:false` schema（含 `onlyRemote`/`onlyRemoteTotal`），不再与 `syncOutput` 共享。

**测试**：`tests/remote-edit-and-delete.test.mjs` **25 条**全绿（含远端版本过期拒绝、子树 mtime 精确清理不误伤 `sub2`/`a.txt.bak`、direction 三态、`exclude` 去重修复、无 hooks 零回归、变异负向控制）；同步更新 `fs-write-bridge` 接线正则（多行 hooks 对象）与 `remote-diff` C5 schema 断言（独立 diff schema）。全量 **62 文件 / 3332 断言 / 0 失败 / 无 SKIP**（138 s）。

**沙盒真机**：`0.4.0-rc.2`（当前 latest）+ `web-app@0.4.0-rc.2` + `dsh-better-sidebar@0.37.0` + 2.4.66 tgz（免豁免安装，安装版 lib 与仓库 SHA256 `7c26881e…` 一致）：三端点 200，无头 Chrome 全新 profile 0 未捕获异常 / 0 console error / 0 log error，宿主日志无插件错误。

| 项 | 值 |
| --- | --- |
| 提交 | release `702e9f5`（9 文件 +547/−25） |
| npm tarball | shasum `6d4656177c7bbbe1228fc87cbe558de185f4fad2`（回下载 sha1 == shasum）；版本级 URL 200；`dist-tags.latest=2.4.66`；解包 `lib/index.js` SHA256 `7c26881e…` == 仓库 |
| tag / Release | `v2.4.66`（annotated，指向 `702e9f5`），`releases/latest` = `v2.4.66` |
| CI | `tests` run **52779071960 success**（head `702e9f5`） |

**遗留**：未在真机 SSH 远端 + 真实模型 `edit` 工具层跑端到端（需 sshd + agent loop；行为证据为写桥测试里的真实本地文件读写 + 模拟宿主 version 守卫 + 对上游源码逐行核对）。报告者「`hengzhi-review.html` 出现在远端但 mtime 无记录、git 无历史」的谜团仍未解释 —— 一个可能来源是侧栏编辑器保存（走 `/sidebar/api/fs.write`）或其它同步通道，留待观察。

### 2.4.65 发布实据（2026-12-30，issue #56：命令产物不自动写回；新增只读差异清单）

**来源**：`siegluo` 的新 issue #56（DSH 0.4.1-alpha.1 / macOS）。写回桥只包装 agent 的 `write` / `edit`，`bash` 在镜像目录产生的文件（如 `archify` finalize 的 5 个交付物）只落本地镜像、远端缺失且无任何提示；报告者自己给出三层建议，其中「最小改动：显式且可核对」被采纳，自动写回命令产物明确不做（构建缓存/临时 dump 会无声推到共享集群）。

**修法**：新增只读模型工具 `remote_ssh_diff`（`lib/index.js`，+106 行），复用 `syncOutput` schema（新增声明 `truncated`）与 `syncOptsFrom` 选项组装；`remoteMirrorOnlyDiff` 用一条 `tar -tf <remotePath> [exclude] [scope]` 经一次性 SSH（`runRemote`，不占池化会话）取远端清单，本地有界 walk（`SYNC_SCAN_BUDGET_MS` / `SYNC_SCAN_MAX_FILES`，跳过 `.remote-ssh.json` 与占位 README）对照，返回 `onlyMirrorTotal` + 前 20 条 `onlyMirror` + `truncated` / `notice`。支持 `workspaceId` / `paths` / `exclude` / `timeoutMs`，不推送、不删镜像、不写远端。镜像目录说明文件与中英 README 补明「命令产物不在自动写回范围」。

**测试**：新增 `tests/remote-diff.test.mjs` **21 条**（真实镜像目录树 + 远端清单对照、变异负向控制、paths/exclude/通配/列表上限/远端失败、工具注册与静态接线）；`tests/sync-safety.test.mjs` 入口数 4→5；`tests/cancel.test.mjs` 工具总数 15→16、`stripAbort` 出口 2→3。全量 **61 文件 / 3307 断言 / 0 失败 / 无 SKIP**（`ci-deps` 0.37.0 对拍）；CI `tests` run **52764350275 success**（head `846fa16`）。

| 项 | 值 |
| --- | --- |
| 提交 | release `846fa16`（8 文件） |
| npm tarball | shasum `b02b89217e74dcb865eacf0f92e16cd0820e59d0`（回下载 sha1 == shasum）；版本级 URL 200（发布后约 2 分钟先 404、随后 200）；`dist-tags.latest=2.4.65`；解包 `lib/index.js` SHA256 `eb489b9ad51d765588d115c9ba1f80291345e6d03d83544137e520f302d9f370` == 仓库 == 沙箱安装版，`lib/client.js` `f759099c…` 未变 |
| tag / Release | `v2.4.65`（annotated），`releases/latest` = `v2.4.65` |
| 回帖 | issue #56 `issuecomment-8223250558` |

**沙盒真机**：隔离 `DSH_HOME` + 一次性 profile，栈 `0.4.0-rc.2`（`dist-tags.latest/next`）+ `dsh-web-app@0.4.0-rc.2` + `dsh-better-sidebar@0.37.0` + 本插件 2.4.65 tgz（免豁免安装、bundle 顺序 base/web-app/better-sidebar/remote-ssh、安装版 lib 与仓库逐字节一致）；启动 token 换签名 Cookie（303）后 `/remote-ssh/api/listProfiles`、`/sidebar/api/fs.realpath`（`..` 归一）、`/sidebar/api/git.repositories` 均 200；全新 Chrome user-data-dir + CDP 引导 **0 未捕获异常 / 0 console error / 0 log error**，标题 `DeepSeek Harness`，正文含工作区名；沙箱进程与临时目录已清理，真实 `~/.dsh/profiles/ci-deps`（0.37.0）未改动。

**这次踩的坑 / 经验**：
1. **新增 helper 插在 `remoteSyncUp` 前面会破坏现有测试的源码切片**：`sync-safety.test.mjs` 与 `tool-output-schema.test.mjs` 用 `grab('async function remoteSyncUp')` + `src.indexOf('function syncErrText(')` … `remoteSyncUp` 尾部取整段实现；新函数放在这段之前、且其注释缺少 `*/` 闭合时，`upIdx` 定位与 `new Function` 注入会断。把新 helper 放在 `remoteSyncUp` 之前但**保证注释闭合、且 `remoteSyncUp` 的函数头紧接独立注释块**，回归断言即可继续通过。
2. **变异负向控制的精确字符串会被新增代码撞车**：`windows-remote.test.mjs` E7 用 `t.replace('resolveTimeoutMs(timeoutMs), signal);', ...)` 全局替换第一个命中；新增的 `runnerForMirrorOnly` 若含同样子串且排在 `runPooled` 前面，E7 会误伤新函数而不使 C13 变红。给新调用点加注释/改写形状（如 `/* cancel */ signal`）即可保持变异锚点唯一。
3. **CDP 冒烟须用首次打印的启动 token**：host.log 被第二次启动失败的 EADDRINUSE 覆盖后，grep 会取不到 token；保留最初 URL 中的 token 才能拿到正确页面（401 与 0 异常不是同一件事）。

**遗留**：issue #56 补充观察的两条（本地 `rm` 不传播到远端、`writeback-mtimes.json` 不清理；远端独有文件无法 `edit`）未在本版处理，留待后续单独跟踪；`remote_ssh_diff` 只比对文件存在性，不做内容哈希或远端独有文件清单。

### 2.4.64 发布实据（2026-12-30，issue #54 / PR #55：本地工作区 >20MB 文件预览/下载 400）

**来源**：外部贡献者 `STofone` 的 issue #54 + PR #55（同一作者自带补丁与 369 行测试）。本插件 exact 接管 `/sidebar/file` 的**本地工作区分支**仍是旧 `readFile` + 20MB 硬上限（`info.size > 20*1024*1024` → `400 not a file or too large`），截走了上游 better-sidebar 本地的流式下发与 Range 能力；远端 64MB 取回是另一分支。

**独立复核结论（合并理由）**：只改本地分支；路径归属（`sessionCwdFrom` / `resolveSessionPath`）与信任围栏代码未动；先等流 `open` 再写响应头（打开失败仍由外层 catch 回 400）；文档类带与上游一致的沙箱 CSP；`nosniff` / `no-referrer`；`pipeline` 收束客户端断连。合并干净无冲突（`git merge --no-ff 143150d`），保留作者提交。

**验证**：
- 全量（本机含 WSL + `ci-deps@0.37.0`）：**59 文件 / 3286 断言 / 0 失败 / 无 SKIP**（3207 + 79 新测试；`session-path` 断言数不变、挂具改真 `Writable`）。主分支 `tests` CI run **52723217337 success**（head `e91b46d`）。（注：fork PR 头 `143150d` 的 workflow 运行显示 failure 但 jobs 列表为空、日志已不可读，且其提交已被本方完整合入并在主分支全绿验证。）
- **沙盒真机前后对照**（隔离临时 `DSH_HOME`、0.4.0-rc.1 + web-app@0.4.0-rc.1 + better-sidebar@0.37.0，同一个 25,000,000 字节文件，只换插件 tgz）：
  - 2.4.63：`GET /sidebar/file?sessionId=sb-sess&path=…&cwd=…&download=1` → **400** `not a file or too large`（复现）；
  - 2.4.64：同请求 **200**、25,000,000 B、SHA-256 `eb13a8bc…` 与源文件完全一致；Range `0-1023` / 后缀 `24998976-` / 开放 `24990000-` 均 **206** + 正确 `Content-Range`，分片与源切片逐字节一致（BYTES-IDENTICAL ×3）；越界 `30000000-` → **416**；小文件 200、缺失文件 400。

| 项 | 值 |
| --- | --- |
| 提交 | PR merge `143150d`（merge 后本地 HEAD）+ release `e91b46d`（4 文件） |
| npm tarball | shasum `eccfa5cd3cbd3c743b780f33394d8fd2c54906c4`（回下载 sha1 == shasum）；版本级 URL 200；`dist-tags.latest=2.4.64`；解包 `lib/index.js` SHA256 `ba2a015a…` == 仓库 |
| tag / Release | `v2.4.64`（annotated，指向 `e91b46d`），`releases/latest` = `v2.4.64` |
| 回帖 / 状态 | issue #54 `issuecomment-8216816354`（PR 正文 `Fixes #54` 使其随 merge 自动关闭）；PR #55 已自动标为 MERGED，`issuecomment-8216816968` |

**这次踩的坑 / 经验**：
1. **PR 正文带 `Fixes #N` 会在 merge 时自动关闭 issue** —— 想发回帖的话 merge 后先 `gh issue comment`（issue 已关不影响评论），不必再 `gh issue close`（幂等提示 already closed）。
2. **`/sidebar/file` 端点要求 `sessionId` 非空**：手动 curl 只带 `path`/`cwd` 会拿到 `400 sessionId and path are required`（handler 前置校验）；做真机冒烟时给一个非空占位 `sessionId` + `cwd` 即可走本地分支。
3. **curl 的 cookie 文件带 `#HttpOnly_` 前缀行**：改用 `node fetch` 手工解析 `cookies.txt` 时若过滤掉 `#` 开头的行就会丢掉 HttpOnly 会话 Cookie → 401。用 `curl -b <file>`（原生认该格式）最稳，或解析时只剥 `#HttpOnly_` 前缀。
4. **复核 fork PR 用本地 `git merge --no-ff <oid>` 而不是往 worktree junction node_modules**：既保留 PR 的 MERGED 标记与作者提交，又避开 worktree + junction 被 `remove --force` 连带删除主仓库依赖的老坑（2.4.63 实据）。

### 上游对拍记录（2026-12-28，better-sidebar 0.37.0：无新端点，无需接管；配套关系变化）

**对拍**：`~/.dsh/profiles/ci-deps` 重装为 `dsh-better-sidebar@0.37.0 + yaml@2.9.1 + @deepseek-ai/schemastery@3.18.4`（CI 同款 `npm i --prefix … --legacy-peer-deps` 配方，4 秒），全量 **58 文件 / 3207 断言 / 0 失败**。逐字节 diff 0.36.0 → 0.37.0（两版 tarball 解包对比）：**没有任何新增 API 路由**，只有两处上游内部改动——① `resolveWorkspaceDirectory()`：工作区主目录改从 `registry.environments.mainDirectory(envId)` 解析、保留 legacy `workspace.path` 回退（上游对 DSH 0.4 的适配，印证了 #51 修复里我们用 `environments` API 的方向正确）；② 注入键 `connection.authentication` → `connection:authentication`（上游内部服务，本插件从不注入，无交集）。**结论：无需接管、无需发版。**

**配套关系变化（重要，用户侧指引）**：`dsh-better-sidebar@0.37.0` 的 **peer 已放弃 DSH 0.3 线**（0.3.0-rc.5 兼容门直接拒装，本机沙箱实测）。即：**DSH 0.3.x 宿主上最新可用的是 0.36.0；0.37.0 是给 0.4.0-rc.x 配套的**。本插件两条线都支持（peer 显式列线），不受影响。

**沙盒真机（新组合首次验证）**：`0.4.0-rc.1 + dsh-web-app@0.4.0-rc.1 + dsh-better-sidebar@0.37.0 + 本插件 2.4.63`（免豁免安装）：宿主启动、三端点 200、无头 Chrome 全新 profile **0 未捕获异常 / 0 console error / 0 log error**、宿主日志无插件错误。0.3 线（rc.5 + 0.36.0 + 2.4.63）已在 2.4.63 轮验证。`ci-deps` 对拍基线自此与 `@latest` 同步在 **0.37.0**（CI 的 tests.yml 仍钉 0.26.1，未动）。

### 2.4.63 发布实据（2026-12-28，issue #52：池化会话 stdin 异步 EPIPE 带崩宿主）

**来源**：`AsterNighT`（DSH Desktop 0.3.0-rc.5 + 2.4.60，核对过 main 2.4.62 同路径）：12-26/12-28 三次宿主崩溃，致命异常 `fatal uncaught exception: Error: write EPIPE`，堆栈 `CommandSession._next (lib/index.js:803)` / `_check (753)`。报告自带根因（只监听 stdout 的 end/error，stdin 的异步 EPIPE 无人接）、建议修法（stdin error 监听 + 写前守卫）与本地验证；无 PR，按其方案自行实现。

**根因**：`Writable.write()` 对已死管道**不抛同步异常**，错误在下一个 tick 以 `'error'`（EPIPE）事件送达；`_next()` 的 `try/catch` 接不住异步事件，未监听的 stream error → `uncaughtException` → **整个 DSH host 退出**。触发条件：命令完成后 `_check → _next` 的窗口里 ssh 已死（断网/远端重启/被杀）且 stdout 的 `end` 尚未送达（`alive` 仍为 true，旧守卫拦不住）。

**修法**（两道防线，与报告者建议一致）：
1. `_doConnect` 给 stdin 注册 error 监听：诊断进 `errBuf`（关闭信息带 `stdin: write EPIPE`）、走既有 `onEnd()` 拒绝当前与排队命令；
2. `_next()` 写前守卫：`stdin` 存在 / 未 `destroyed` / 未 `writableEnded`，否则本条与队列按「ssh 会话已关闭」拒绝、`terminate` + 置空 handle——交给既有重连逻辑（`exec → connect → _doConnect`，下次 exec 第二次 spawn）。

**测试**：新增 `tests/stdin-error.test.mjs` **16 条**（真实 `Writable` 作 stdin，`process.on('uncaughtException')` 把崩溃转成断言）：A 正常往返；B 命令完成后管道死亡 → 当前/队列拒绝 + 0 uncaught；C destroyed-but-alive → 干净失败 + 自动重连（第二次 spawn）；D **变异负向控制**（删监听后 B 必须真崩）；E 接线断言。`remote-hup` 假 stdin 补 `on()`（旧挂具是裸对象，建连挂监听直接 TypeError——**新增 stream 级防线后，grep 一遍 tests 里的 `stdin:` 假件**）。全量 **58 文件 / 3207 断言 / 0 失败**（3191 + 16）。

**验证**：沙箱真机 0.3.0-rc.5（= 报告环境同线）+ 2.4.63 tgz（安装版 lib 与仓库 sha256 逐字节一致 `79dfc42b…`）：三端点 200、无头 Chrome 全新 profile 0 异常、宿主日志无插件错误。

| 项 | 值 |
| --- | --- |
| 提交 | release `43d5796`（7 文件：lib/index.js、tests/stdin-error.test.mjs、tests/remote-hup.test.mjs、package.json、CHANGELOG、README×2） |
| npm tarball | shasum `a9c8bc1a30bc049b852821cdfbb36c3c82f6b005`（回下载 sha1 == shasum）；版本级 URL 200；解包 lib 与仓库逐字节一致 |
| tag / Release | `v2.4.63`（annotated，指向 `43d5796`），`releases/latest` = `v2.4.63` |
| CI | `tests` run 52265121130（head 43d5796）**success** |
| 回帖 | issue #52 `issuecomment-8145964773` 后关闭（completed，@AsterNighT 致谢） |

**这次踩的坑 / 经验**：
1. **publish 的 CDN 双路径滞后**（新形态，比 2.4.51 那次更极端）：`npm publish` 成功后版本端点 **404 长达 ~12 分钟**（此前各版 1–2 分钟内 200），然后版本端点先 200、**packument（dist-tags/versions）继续滞后数分钟**。核对口径不变：以版本端点 + 回下载 sha1 + `npm view dist-tags` 三者逐个转绿为准，不要在 404 期间重发（会 EPUBLISHCONFLICT 或真出双包）。
2. **`git worktree remove --force` 会顺着 junction 删真身**：pr50 复核时给 worktree 造过指向主仓库 node_modules 的 junction，remove --force 后主仓库 node_modules 被清空，全量测试「找不到依赖: yaml」+ 两个文件 CRASH——先 `ls node_modules` 查测量装置再怀疑代码。以后 worktree 里需要依赖就 `npm i`（6 秒），不要 junction。
3. **测试里制造「当前命令被拒绝」时要同步挂接 handler**：`onEnd → reject` 可能早于测试代码继续执行，先 `Promise.allSettled([p2,p3])` 再观察，别裸 `await`（本测试第一版就因此误崩）。

**遗留**：better-sidebar 0.37.0 对拍接管仍在当晚例行任务待办；GUI 级「断连瞬间发命令」的端到端未做（行为级证据为 B/C/D 段 + 报告者堆栈）。

### 2.4.62 发布实据（2026-12-28，issue #51：删除工作区误删共用镜像；PR #50 合并落地）

**来源**：`yxsj245` 在看到 2.4.61 解决安装门后自行关闭 PR #50（03:50Z），随即开 issue #51 跟踪运行期问题：DSH 0.4 允许多工作区共用/嵌套目录（A 主目录 `mirror`、B 主目录 `mirror/sub`），删除 A 时本插件的删除联动把整个 `mirror` 递归 rm，B 仍在注册表但主目录消失。其 PR 里的 `d0e0eb3` 已附修复（三种共用场景保留文件）。

**本方独立复现**（合并前，红）：最小单测驱动 main 的 `pruneWorkspaceEntriesForNativeId('A-id')` → `{removedCount:1, removedDirs:["C:\\m"], remainingWs:["b"]}` —— `rm` 无引用检查，实锤。

**合并与裁决**（merge `4e62857`，保留作者提交 1a2b70e / 806b1fa / d0e0eb3）：与 2.4.61 重复的 peer 扩线 / manifest / README / CHANGELOG 按 main 为准（4 处冲突全取 main）；其 `fs-realpath` 脆弱断言修复（`join` 预折叠 `..`，旧断言在长 TEMP 机器上必挂、本机靠 8.3 短路径才碰巧通过 —— 与本会话记录过的 PATH 坑同源）、`module-load` 改拷 `.mjs`（不依赖 Node 22+ 模块语法探测）、`workspace-delete-sync` D2 段（+4）与 `workspace-shell-id` C2（+3）原样保留。**向后兼容微调（用户明令）**：其 `cleanupWorkspace` 把 registry 异常从「吞掉继续」改成了「直接 return」，合并时改回「吞掉继续」—— 老宿主镜像清理行为与 2.4.61 完全一致，0.4 的引用保护不受影响（`removeUnusedWorkspaceMirror` 独立兜底）。全部 0.4 新 API（`findByMainDirectory` / `environments`）均为特性探测，无版本嗅探。其 auth C18 / session C20「README 不钉版本」的口径未采纳（维持仓库「钉版本 + 随版本更新」惯例）。

**修法要点**：删镜像前遍历全部工作区环境资源，dir 资源落在镜像根内（含根本身）→ 保留；无法确认 → 保留 + warn（`removeUnusedWorkspaceMirror`）；归属查找仅唯一匹配成立；删除联动只按落盘 id、`registry.delete` 返回 `false` 不联动；建区时镜像对应多个原生工作区 → 拒绝并提示。

**验证**：
- 单元：合并后 main 复现场景转绿；全量 **58 文件 / 3191 断言 / 0 失败**（3181 → +10：D2/C2 新增、fs-realpath/module-load 计数持平）。
- 沙箱真机：`0.4.0-rc.1`（免豁免安装 2.4.62 tgz，安装版 lib 与仓库逐字节一致）与 `0.3.0-rc.5`（latest）各一套：三端点 200、无头 Chrome 全新 profile **0 未捕获异常 / 0 console error / 0 log error**、宿主日志无插件错误。GUI 级「双工作区共用目录 → 删 A 保 B」端到端未做（需宿主 workspaceRegistry 的 HTTP 驱动，留待 0.4 转正后的真机轮），行为级证据为 D2/C2 单测 + 代码评审。

| 项 | 值 |
| --- | --- |
| 提交 | merge `4e62857`（12 文件）+ release `30f6840`（4 文件：package.json、CHANGELOG、README×2） |
| npm tarball | shasum `20ba652474fe3928ea7ece2d32595375135c2a87`（回下载 sha1 == 发布 shasum）；版本级 URL 200；`dist-tags.latest = 2.4.62`（曾滞后数分钟显示 2.4.61，版本端点先行 200 —— 与 2.4.51 实据记录的 packument 缓存滞后一致）；解包 `lib/index.js` 与仓库逐字节一致（`21d4a580…`，client 同 2.4.61） |
| tag / Release | `v2.4.62`（annotated，指向 `30f6840`），Release 已建，`releases/latest` = `v2.4.62` |
| 回帖 | issue #51 `issuecomment-8139027750` 后关闭（completed）；PR #50 两条说明（`…8139030974` / `…8139041968`） |
| CI | `tests` run 52223713895（head 30f6840）**success** |

**这次的经验**：
1. **贡献者的修复分支要整支跑全量再合并**：其分支在本机两文件 CRASH 是 worktree 缺 `node_modules`（junction 后全绿 3183）——「CRASH」先怀疑测量装置，再怀疑代码。
2. **外部 PR 与 main 撞车时的裁决清单**：逐文件决定取谁（重复实现取 main；独立修复取 PR；口径分歧按仓库惯例），在 merge commit 信息里逐条写明 —— 这次 auth/session 两个测试 hunk 无冲突但与 main 口径相反，**无冲突 ≠ 可保留**，合并后必须全量跑一遍让断言口径互相校验（C18/C20 若不还原会在发布步必炸）。
3. **作者自行关闭的 PR 也能"合并落地"**：`refs/pull/N/head` 可拉取、可 merge 进 main，署名与历史完整；GitHub 不再标 MERGED（作者先关），在 PR 里补一条说明即可。
4. **push 代理抖动**：`git -c http.proxy= push` 首次 `Failure when receiving data from the peer`、重试仍连不上时，改回**带默认代理**的 `git push` 反而一次成功（与 2.4.51 记录的 tag 方向相反）——两边都试，别死磕一种。

**遗留**：GUI 级共用目录端到端未做（见上）；better-sidebar 0.37.0 对拍接管仍在当晚例行任务待办。

### 2.4.61 发布实据（2026-12-28，DSH 0.4.0-rc.1 安装门：三条 client peer 扩线）

**来源**：外部 PR #50（`yxsj245`，草稿）报告「适配 DSH 0.4：恢复 Remote SSH 插件加载」，其首笔提交把 `tests/manifest-compat.test.mjs` 的 `TARGET` 默认值切到 `0.4.0-rc.1` 复现拒载 —— 与 2026-12-27 夜间巡检在沙盒里的独立发现一致（`npm dist-tags.next` 已开 0.4.0-rc.1 线；当时用 `allow-version` 豁免验证过运行期无破坏，结论"等窗口再发版"）。本轮按维护者决策正式发兼容版，未合并该 PR（草稿且仅有测试目标一行，其复现价值已在实据里记录）。

**根因**：0.4.0-rc.1 的兼容门按插件 DSH peer 声明判定，2.4.60 三条 peer（`dsh-client-locale` / `dsh-client-ui-primitives` / `dsh-tools`）只列到 `^0.3.0-rc.1` → `installation rejected`（三条一起报）。`@deepseek-ai/cordis` 的 `^4.0.1` 无需动：0.4.0-rc.1 实带 cordis ~4.2.1，caret 正式版语义天然覆盖。

**修法**：三条 peer 各追加 `|| ^0.4.0-rc.1`（严格 semver 下同线后续 `0.4.0-rc.2` 自动覆盖；`0.4.1-rc.1` / `0.4.0-alpha.3` 不覆盖，加入 `UNCOVERED_LINES` 不越界声明）。

**测试**（`tests/manifest-compat.test.mjs`，52 → **68 条**）：`0.3.0-rc.1` 从 API_CHECKED 挪入 VERIFIED（2026-12 起在 rc.4/rc.5 真机实测过，同元组）；新增 `0.4.0-rc.1` 实测线；比较器自检 +5（覆盖 rc.1/rc.2、拒 alpha.3 / 0.4.1-rc.1 / 0.5.0）；`TARGET` 默认改 `0.3.0-rc.5`（当前 latest）、`CORDIS_VERSION` 默认改 `4.2.1`（0.4 线实带；两者保留环境变量覆盖）。全量 **58 文件 / 3181 断言 / 0 失败 / 无 SKIP**。

**验证**：
- **沙箱真机（0.4.0-rc.1，免豁免）**：官方 CLI `@deepseek-ai/dsh@0.4.0-rc.1` + `dsh-web-app@0.4.0-rc.1` + `dsh-better-sidebar@0.36.0` + 本插件 2.4.61 tgz（与仓库逐字节一致），`dsh plugin add` **无 allow-version 直接放行**（2.4.60 在同一环境下被拒 —— 同环境前后对照即本修法的决定性证据）；宿主启动，三端点 200（listProfiles / fs.realpath 含 `..` 归一 / git.repositories 发现沙盒仓库），无头 Chrome 全新 user-data-dir 引导 **0 未捕获异常 / 0 console error / 0 log error**，宿主日志仅 Node SQLite experimental warning（内核自带）。
- **回归（0.3.0-rc.5 = latest）**：同样全绿（三端点 200 + 前端 0 异常）。
- CI `tests`（run 52217775654，commit bb3401b）：见下表结论。

| 项 | 值 |
| --- | --- |
| 提交 | release `bb3401b`（5 文件 +47/−18：package.json、tests/manifest-compat.test.mjs、CHANGELOG.md、README.md、README_EN.md） |
| npm tarball | shasum `38bbdba0f0079d1c560f225cfb8c3f7790eae313`，8 文件，解开 1,110,190 B；版本级 URL 200、`dist-tags.latest = 2.4.61`、回下载 tgz sha1 == 发布 shasum、解包 lib 与仓库逐字节一致（index `2a3e03f2…` / client `f759099c…`，均与 2.4.59→2.4.60 相同——本版零代码改动，纯声明面） |
| tag / Release | `v2.4.61`（annotated，指向 `bb3401b`），Release 已建，`releases/latest` = `v2.4.61` |
| PR #50 | 未合并；回帖说明 2.4.61 已修复 + 邀请贡献者用新版验证/继续 0.4 运行期适配 |

**这次的经验**：
1. **0.4 线的开线信号要盯 `dist-tags.next`**：alpha（0.4.0-alpha.1/3）出现时不发版是对的；**rc.1 出现就该排发版窗口**——桌面端「接受风险」按钮和用户侧安装被拒都会跟着 rc.1 来（0.4.0-rc.1 于 2026-12-26 16:31 UTC 上 npm，PR #50 当晚就被挡；本方沙盒 12-27 巡检独立发现，2.4.61 于 12-28 发布，响应约 35 小时）。
2. **兼容门类修复的验证要用"同环境前后对照"**：同一个沙箱、同一个栈，只换插件版本 2.4.60→2.4.61，`installation rejected` → 放行，比任何断言都硬。
3. **纯声明面改动也要走全量沙盒**：本版 lib 零改动，但宿主实际加载的 peer 声明变了，冒烟（安装门 + 启动 + 端点 + 前端）一样不能省。
4. **外部 PR 与自有修复撞车时的处置**：先在 PR 里确认其复现与本方诊断一致，修法落到 main 并回帖链接，PR 保持草稿交贡献者决定"关闭或转向运行期适配"——不抢功、不静默覆盖他人正在进行的工作。

**遗留**：`upstream-drift` 周检（12-28 03:00 UTC）结果待确认；better-sidebar 0.37.0（2026-12-27 18:12 UTC 发布）的端点对拍接管在当晚例行任务里做，与本版无关（2.4.61 按 0.36.0 对拍验证）。

### 2.4.60 发布实据（2026-12-23，沙箱真机验证发现 DSH 0.3.0-rc.4 槽位冲突）

**来源**：2.4.59 发布后按要求在隔离沙箱做真机验证：官方 CLI `@deepseek-ai/dsh@0.3.0-rc.4` + `dsh-web-app` + `dsh-better-sidebar@0.36.0` + 本插件，独立 `DSH_HOME` 与一次性 profile、回环临时端口、临时 SSH 主机/客户端密钥；宿主通过启动 token 换签名 Cookie，按 `x-requested-with: XMLHttpRequest` 调 `/remote-ssh/api/*` 与 `/sidebar/api/*`，另用无头 Chrome CDP 做前端引导冒烟。

**真机发现**：前端加载阶段抛未捕获异常 `list slot "conversation.session.panel.environment.row" already has an entry with id "project" at priority 0 (registered by …) — register at a different priority to shadow it (lowest renders)`。

**根因**：2.4.56 接管内置 `project` 行时复用了同 id + 默认 `priority: 0`；0.3.0-rc.4 `SlotCore.register` 对 list 槽位要求同 id 必须在不同 priority，同优先级直接抛错（内置 `ProjectRow` 不带 priority 默认 0）。**修复**：客户端注册改为 `id: "project", priority: -100`（与 `directoryFlow` 遮蔽同款；`entriesOfSlot` 按 priority 升序同 id 只留第一个 → 低于内置 0 先渲染，卸载后内置行露出）。仅改 `lib/client.js`，`lib/index.js` 与 2.4.59 逐字节一致。

**验证**：
- `tests/env-remote-row.test.mjs` 38 → **41 条**：B 段断言 `id:"project"` + `priority:-100` + `order:0`；D 段新增变异控制（删 priority 行退回默认 0 → 负向断言失配）；全量 **58 文件 / 3167 断言 / 0 失败 / 无 SKIP**；CI `51343542952` success。
- **沙箱真机复验（2.4.60）**：宿主实际下发的插件 bundle 含 `priority: -100`；无头 Chrome 全新 user-data-dir 加载 → **0 未捕获异常 / 0 console error / 0 console API error**，标题 `DeepSeek Harness`，正文含工作区名，无 `Failed to load plugins` / `did not activate`。
- **端点真机实测（真实 HTTP 打到运行中宿主，含真实 SSH 到回环临时 sshd）**：
  - `fs.realpath`：本地会话相对路径 → 200 归一化绝对路径；`..` 归一、不存在路径回落输入、缺 `path` 400；远程会话相对路径 → 200 解析到镜像路径（真实文件）；连接计数不变（零 SSH）。
  - `git.repositories`：本地工作区 → 4 条（含嵌套仓库、游离 tag `v9`、`hasRemotes` 布尔），跳过隐藏目录与 `node_modules`；远程工作区走真实 SSH → 3 条且 `root` 映射为镜像路径，大小写/类型正确；带 `repoRoot` 仍返回全工作区（验证发现范围以工作区根为准）；单次约 1.3 s。
  - `git.publish`：本地有远端子仓库 → 200 `{ok:true}`，bare 仓库 `refs/heads/main` == 子仓库 HEAD，`branch.main.remote/merge` 已设；无远端仓库 → HTTP 500 `git-error "no remote configured"`；远程带 `repoRoot` → 200 `{ok:true}`，远端 bare ref 与 HEAD 一致且 upstream 已设；远程不带 `repoRoot`（工作区根非仓库）→ HTTP 500 `git-error fatal: not a git repository`。
  - `POST /remote-ssh/api/listProfiles` → 200 `{ok:true, profiles:[]}`。

| 项 | 值 |
| --- | --- |
| 提交 | release `a1360d3`（6 文件：package.json、lib/client.js、tests/env-remote-row.test.mjs、CHANGELOG.md、README.md、README_EN.md；MAINTENANCE.md 为后续文档提交） |
| npm tarball | shasum `8fc2371c1d3a1716b1f08f15cfacc669c0015b93`；发布后版本级 URL 200、`dist-tags.latest = 2.4.60`、回下载 tgz sha1 一致、解包 `lib/client.js` 逐字节一致 |
| `lib/index.js` SHA256 | `2a3e03f2161a722fb77a3fa64925f0209e7a4389b5f323e20592bda59e7fbbde`（与 2.4.59 相同） |
| `lib/client.js` SHA256 | `f759099cac75f00fa400e20dbd8d537b79839c766db73ab68defd8c36d8b71a3`（2.4.59 为 `2a65a18f…`） |
| tag / Release | `v2.4.60`（annotated，指向 `a1360d3`），Release 已建，`releases/latest` = `v2.4.60`（正式版不带 `--latest=false`） |

**这次踩的坑**：

1. **修完后旧无头 Chrome profile 复验仍报同一条异常**：异常堆栈里 bundle `rev` 是旧值，而宿主当前 `index.html` 指向新 `rev` —— 旧的 Chrome user-data-dir 仍加载了旧页面/bundle（CDP `Network.clearBrowserCache` + `setCacheDisabled` 未足以绕开），换全新 user-data-dir 后 0 异常。真机复验改代码后务必换全新浏览器 profile（或新 target 并核对实际加载 bundle 的 rev / 内容）。
2. **别只看自动化的「无报错」**：本次若没加无头浏览器引导冒烟，真实 0.3 宿主上的客户端槽位冲突不会被 Node 单测发现（测试只断言源码里注册参数）；发版前沙箱真机栈应保留为固定检查项。
3. **Windows OpenSSH 客户端权限 / known_hosts 副作用**：临时客户端私钥需 `icacls` 收紧 ACL 否则报 Bad permissions；真实 `~/.ssh/known_hosts` 会被写入本次临时主机的条目，验证后按行精确清理。

**遗留**：会话面板内 `EnvRemoteRow` 的实际渲染未逐像素/交互检查（仅确认前端 0 异常启动 + bundle 正确 + 端点真机返回）；沙箱内一次性文件/进程已清理。

### 2.4.59 发布实据（2026-12-23 夜间维护，上游漂移：better-sidebar 0.36.0 三个新端点）

**来源**：无新 issue/PR（open 仅 #41，最后动态 2026-12-02 已回帖、无新回复；PR #49 已于 2.4.58 合并）。按「升级 better-sidebar 后必做对拍」处理 2.4.58 遗留待办：`dsh-better-sidebar@latest` = **0.36.0** 新增 `fs.realpath` / `git.repositories` / `git.publish`，0.36.0 跑全量红 4 条（`sidebar-0250-endpoints` C8/C9、`sidebar-0282-history` D5/D6）。先把 `~/.dsh/profiles/ci-deps` 重装为 `dsh-better-sidebar@0.36.0 yaml@2.9.1 @deepseek-ai/schemastery@3.18.4` 复现红灯，再实现并转绿。

**代码要点**（详见 CHANGELOG [2.4.59]）：`GIT_METHODS` 22 → 24（`repositories`、`publish` 插在 `init`/`commit-info` 之前，保持既有测试变异锚点）；fs exact 路由 10 → 11（`fs.realpath`）。
- `fs.realpath`：本地/远端两分支同一口径 = `localPathOf`（按会话 cwd / 镜像根归一）+ `realpathOrInput`（本机镜像 realpath，失败回落输入）；**不发 SSH**（返回值交给本机桌面宿主做 open-with/reveal，与未接管时上游宿主行为一致）。import 新增 `realpath`（node:fs/promises）。
- `git.publish`：`git remote` → `origin` 优先 / 否则首个 → `git push --set-upstream <remote> HEAD`；无远端抛 `{code:"git-error", message:"no remote configured"}`；不改工作树 → 不失效缓存；走 handler 的 `run`/`cwd`（远端即 `effective.remoteDir`，带 `repoRoot` 时映射到选中子仓库）。
- `git.repositories`：远端 = `discoverRemoteRepoRoots`（复用 issue #40 扫描，60 s 缓存）+ `rev-parse --show-toplevel` 探测 → 去重排序（toplevel 在前）→ **一条**摘要脚本（每根 `BEGIN i` / `LOC` / `STATUS` / `REMOTES` / `TAGS` / `END` 或 `FAIL`，status 含 NUL 先落 `$T.st.i`）→ `parseRepoSummaryBlocks` + `summarizeRepoStatus`（`# branch.oid` 取 oid、`parsePorcelainV2Z` 取分支/游离/跟踪；游离且有 `tag --points-at HEAD` 记 tag，否则 commit 前 8 位）；`root`/`parentRoot` 经 `mirrorRootOf` 映射回镜像路径；位置三行 `git-dir`/`git-common-dir`/`show-superproject-working-tree` 判 `repository` / `worktree`（common-dir 与 git-dir 不同，parent=dirname(common-dir)）/ `submodule`（superproject）；单根失败跳过、摘要脚本 SSH 失败抛 `git-error`。**发现始终用会话工作区根（`remote` 而非 `effective`）**——上游 `git.repositories` 用 `gitCwdOf(payload)`，客户端带的已选中 `repoRoot` 不缩小发现范围。本地 = JS 复刻同一套 BFS（`readdir` + realpath，跳过 `.` 开头与 `node_modules`）+ `localRepositorySummary`（真 git；`localRootIdentity` 把 `C:/x` 与 `C:\x` 视为同一路径）。

**验证**：新增 `tests/fs-realpath.test.mjs` **27 条**、`tests/git-publish.test.mjs` **36 条**、`tests/git-repositories.test.mjs` **84 条**（含变异负向控制、真 git 临时仓库端到端）；全量 **58 文件 / 3164 断言 / 0 失败 / 无 SKIP**（本机含 WSL，0.36.0 对拍；基线 55/3017 → +3 文件 / +147 条）；CI `51340116576` success（3125 通过 / 0 失败；`unicode-names` 整文件跳过 + `wrapper-terminal` 1 处跳过 = 无 WSL 前提）；`node --check lib/index.js`、`git diff --check`、CRLF=0 通过。本机无运行中的 DSH 宿主，未做真机界面验证。

| 项 | 值 |
| --- | --- |
| 提交 | release `2c6590e`（8 文件，+1313 / -6） |
| npm tarball | shasum `352623ed3934755fe3c2a076f5ac08ce5fe29ef6`，8 文件，381.8 kB，解开 1.1 MB |
| `lib/index.js` SHA256 | `2a3e03f2161a722fb77a3fa64925f0209e7a4389b5f323e20592bda59e7fbbde`（仓库 = tarball 一致；git blob `444498b5…`） |
| `lib/client.js` SHA256 | `2a65a18f2929f65c4708816c48a56c91d059579ed7eca8a5b68da52160c582ba`（未改动） |
| tag / Release | `v2.4.59`（annotated，tag 对象 `6de4d2d6…`，指向 `2c6590e`），Release 已建，`releases/latest` = `v2.4.59`（正式版**不带** `--latest=false`，核对通过） |
| npm 公开 | 版本级 URL 200（发布后约 2 分钟，12 次 ×10 s 轮询）、`dist-tags.latest = 2.4.59`、回下载 tgz sha1 = 发布 shasum、解包后 `lib/index.js` SHA256 逐字节一致 |
| 上游对拍 | `upstream-drift` 最近一次（2026-12-21）success；本次本机用 `@latest`=0.36.0 全量对拍通过；`tests.yml` 仍钉 0.26.1（未改工作流） |

**遗留**：上游若再发新端点由 weekly `upstream-drift` 盯；#41 仍等贡献者设计稿；本机 `ci-deps` 现为 0.36.0（与 `@latest` 同步），下次发版窗口如上游再升级需重装钉版复测。

### 2.4.58 发布实据（2026-12-23，PR #49：remote_ssh_upload / remote_ssh_download 单文件传输）

**来源**：外部贡献 PR #49（`1cy3ish`，fork `docs/ssh-profile-guidance`，2 个提交 `3467f30` 文档 + `be14188` 特性），提供「复用已保存 SSH 认证的单文件上传/下载」模型工具与工具说明/README 改写。

**处理方式**：先本地独立复核（detached worktree 全量 55 文件 / 3017 通过 / 0 失败；对照 `@deepseek-ai/dsh-*@0.3.0-rc.1` 与 `0.3.0-rc.4` 的类型声明核对 `fs.writeBytes(…, sandboxPolicy)` / `fs/write-intent` / `fs/observed` / `fs.sandboxMode` / `workingDirectory.host/ensure` / `sandboxPolicy.resolve` 签名一致；安全面检查通过），随后经维护者批准首次贡献者的 `tests` workflow（run `50997612198`，action_required → success：2978 通过 / 0 失败，跳过均为无 WSL 前提），在 PR 回帖（comment `7974819878`）后以 merge commit `79aac40` 合并（保留作者提交），再由维护者补 2.4.58 版本段 / README 安装号并发布。

**代码要点**（详见 CHANGELOG [2.4.58]）：`remote_ssh_upload` / `remote_ssh_download`；只接受已保存 `profileId` 或当前远程工作区（显式 id 无效不回退、不接受临时 host/user）；本地路径限当前本地会话工作区（`workingDirectory.ensure` + `sandboxPolicy.resolve` + `fs.contains`），拒绝只读会话 / `.remote-ssh.json` / 非本地 exec host；远端仅 GNU/Linux（`isWinRemote` 拒绝）、≤4 MiB、一次性 SSH + 120 s 超时 + 透传取消 + 不自动重试；上传默认不覆盖（`ln -T`），覆盖走 `mktemp` + SHA-256 + `mv -fT`；下载本地校验长度与 SHA-256 后走 `fs.writeBytes`（含 `fs/write-intent`）并发 `fs/observed`。工具总数 13 → 15。

**验证**：新增 `tests/file-transfer.test.mjs` **35 条**（含 WSL 真跑 GNU 脚本往返）；`cancel` / `windows-remote` 的计数与接线断言同步更新；全量 **55 文件 / 3017 断言 / 0 失败**（本机，better-sidebar 0.35.1 对拍）；CI `51220225917` success；`node --check lib/index.js`、`git diff --check` 通过。

| 项 | 值 |
| --- | --- |
| 提交 | merge `79aac40` + release `8d3ef54` |
| npm tarball | shasum `9e32286f427e67cebf84fe4d98adcd685d968dbe`，8 文件，375.1 kB，解开 1.1 MB |
| `lib/index.js` SHA256 | `1bc21bde3d49e2778b0592533763784adf2f73fae010d2e5b63c1494169215cc`（仓库 = 发布包 = git blob，逐字节一致） |
| `lib/client.js` SHA256 | `2a65a18f2929f65c4708816c48a56c91d059579ed7eca8a5b68da52160c582ba` |
| tag / Release | `v2.4.58`（annotated，tag 对象 `03b829e7…`，指向 `8d3ef54`），Release 已建并设为 Latest |
| PR 回帖 | 复核回复 `issuecomment-7974819878`；合并后 PR #49 状态 MERGED |
| 发布耗时 | `npm publish` 后约 1.5 分钟版本级 URL 返回 200、`dist-tags.latest = 2.4.58`（staged publish 正常） |

**这次踩的坑 / 新发现**：

1. **正式版发布不要带 `--latest=false`**：本次照 §3 `# 0c` 的写法给新版本加了 `--latest=false`，核对 `releases/latest` 时发现 Latest 仍停在 v2.4.57 —— `gh release create --latest=false` 是「显式不设为 Latest」，只该用于**历史版本补档**；正式版发布应省略该参数（默认按日期与版本自动选 Latest）或建完后 `gh release edit <tag> --latest`，再独立核对 `gh api repos/<owner>/<repo>/releases/latest --jq .tag_name`。
2. **上游漂移已到来（发布时顺手发现）**：`dsh-better-sidebar@latest` 已是 **0.36.0**，新增 **3 个端点未接管**：`fs.realpath`、`git.repositories`、`git.publish` —— 用 0.36.0 跑全量会红 4 条（`sidebar-0250-endpoints` C8/C9、`sidebar-0282-history` D5/D6）。2.4.58 按 0.35.1 对拍验证（3017 / 0 失败）；0.36.0 的接管是下一项待办（上游实现已看过：`fs.realpath` = `resolveTarget` + `realpath` 失败回落 requested；`git.publish` = `git push --set-upstream <origin 或首个 remote> HEAD`；`git.repositories` = 多仓库根发现 + 每个根一份 `repositorySummary`）。
3. **测试总数比预期少 6 条先查对拍依赖**：本机 `~/.dsh/profiles` 被清空后，`ci-deps` 里的 `dsh-better-sidebar` 没了 → 两个对拍文件的 D/C 段静默 SKIP，总数 3017 → 3011（仍是 0 失败，runner 不把 `SKIP` 字样计入局部跳过）。按 `.github/workflows/tests.yml` 配方重装 `~/.dsh/profiles/ci-deps`（`dsh-better-sidebar@<目标版> yaml@2.9.1 @deepseek-ai/schemastery@3.18.4`）即可恢复；验证基线时按目标上游版本显式钉版，别让 `@latest` 在发布窗口里偷偷换版本。

**未做**：本机无运行中的 DSH 宿主（`~/.dsh` 仅剩凭据文件），未做真机界面 / 模型工具实测；desktop profile 装包验证不适用。

### 2.4.51 发布实据（2026-12-07，issue #43：已保存连接可原地编辑）

> §0 表格里那一行停在 2.4.44（原文保留）；2.4.45–2.4.50 的实据见 CHANGELOG 与各自的发布会话，本条是最新一条。

**来源**：#43（`YuanMW969`）：服务器端口每次开机都变，但已保存的连接改不了端口，只能新建一条 ——
而远程工作区、会话都挂在旧条目的 `id` 上，新建等于全部重建。

**根因**：宿主 `saveProfile` 早就支持按 `id` 原地更新（`id: existing ? existing.id : 新 id`），缺的只有两处 ——
客户端没有编辑入口；改完身份后旧身份的池化会话、六类缓存、以及镜像目录里的 `.remote-ssh.json`
（内置终端 wrapper 的**唯一**连接来源，wrapper 读不到 settings）都没有跟着换。

**改动**（commit `9e7b129`，9 文件 +461/−12）：

- 客户端：卡片加「编辑」；表单带 `id` 回填（口令留空 = 沿用已存值）；标题/按钮随编辑态切换；
  编辑态可「取消编辑」；点编辑自动滚到表单（`id="rssh-profile-form"` + `scrollIntoView`，带环境守卫）。
- 宿主：`dropProfileRuntime(oldProfile)` —— 按旧 `profileKey` 精确匹配 + `旧key|角色` 前缀匹配，
  `close()` 并删掉主 / `|git` 两条池化会话；清 `readCache` / `treeCache` / `bytesCache` / `gitStatusCache` /
  `gitDiscoveryCache` / `remoteHomeCache` 六张表；`epoch+1` 兜漏钩子；单个会话 `close()` 抛错不中断。
- 宿主：`saveProfile` 里 `identityChanged` 只比连接身份（host/port/user/认证方式/私钥/跳板机/口令），
  端口比较归一成数字；变了才拆运行时 + `freshnessForgetProfile()` + 重写各镜像目录的 `.remote-ssh.json`
  （每个工作区独立兜错，失败只告警不阻塞保存）。
- `gitDiscoveryCache` 从 `apply()` 内上移到模块层（六张表里唯一在闭包里的，避免"加载期被调用"踩 TDZ）；
  两个既有测试的沙箱随之补声明。

**验证**：新增 `tests/profile-edit.test.mjs`（**92 条**，含 `identityChanged` / `dropProfileRuntime` 的
行为测试、真跑 wrapper 截获 `spawn` argv 的端到端、变异控制）；全量 **48 文件 / 2548 断言 / 0 失败**；
CI run `47842821484` success。

**产物**：

| 项 | 值 |
| --- | --- |
| npm tarball | shasum `ae9facb752ee6f3c2693f8d0372aaf196ed13899`，8 文件，334,422 B，解开 960,105 B |
| `lib/index.js` SHA256 | `59C05874FD9FB633AA01EC9A599FC23CD647584A25A66B81FCA63020C2C97BE6`（仓库 = 发布包 = 安装后，三者逐字节一致） |
| `lib/client.js` SHA256 | `78845A1B25B96B55B1A70CD1221E15E4488B7250117043F18297EDF9C2723AA2` |
| tag / Release | `v2.4.51`（annotated，tag 对象 `4447515e…`，指向 `9e7b129`），Release 已建（Latest） |
| 本地 profile | 已 `pnpm add` 到 2.4.51；**宿主未重启 → 运行中的进程仍是 2.4.50** |
| 回帖 | issue #43 comment `7485608189` |

**这次踩的坑（下轮照做）**：

1. `git push` 走全局 `http.proxy=http://127.0.0.1:7897` 会 `SSL_ERROR_SYSCALL` / schannel 握手失败；
   绕过代理直连有时能通，有时 `Connection reset` / `Couldn't connect`。可用的组合：主分支推送用
   `git -c http.proxy= -c https.proxy= push`（本次一次成功）；tag 推送绕过代理连试 4 次全失败，
   改回**带代理**一次成功。真到了都不通，再走 API 建 tag（`POST /git/tags` + `POST /git/refs`）。
2. 往本地 profile `pnpm add` 时，其它依赖里有 GitHub Release 直链（`dsh-skill-mcp-panel` 的 `.tgz`）——
   无代理会 `ETIMEDOUT` / `fetch failed`；设 `HTTPS_PROXY` / `HTTP_PROXY` 指向 7897 后 7.4 s 装完。
3. 发布后包文档 `https://registry.npmjs.org/<pkg>` 可能仍给旧 `dist-tags`（本次轮询 2 分钟都显示 2.4.50），
   但版本端点 `/2.4.51` 已 200、`npm view <pkg> dist-tags` 已是 2.4.51 —— 判断"是否真的发布成功"
   要查版本端点或 `npm view`，别只看包文档就重发。

### 2.4.53 发布实据（2026-12-09，Windows 远端 @ 引用的相对路径）

**来源**：2.4.52 发布后做运行态验证时自己撞出来的（没有对应 issue）。

**做法（这一轮值得复用的验证手法）**：没有可连的 Windows 远端，就把插件**生成出来的**
`powershell -EncodedCommand <base64>` 命令原样交给 `cmd.exe` 执行 —— 这正是 sshd 默认 shell 为 cmd.exe 时的
传输形态。逐脚本真跑（列目录 / stat 帧 / 分页读 / 覆盖与追加写 / 150 KB 含 NUL 的流式上传 / grep 帧 / glob /
mkdir / noclobber / test / wc / mv / rm / home），40 项里撞出真缺陷：

`$i.FullName.Substring($root.Length)` 假设根与 PowerShell 回报的完整路径逐字符同形。根为 8.3 短路径
（`C:\Users\ADMINI~1\…`）时截出残余前缀 → 输出 `check/子目录/b.txt` 而非 `子目录/b.txt` → `@` 引用指向
不存在的目录。**修法**：按名字逐层拼（`$child=$i.Name; if($prefix){ $child=$prefix+'/'+$i.Name }`），
影响 `winGlobScript` 相对模式与 `winRefIndexScript`，POSIX 分支未动。

**验证**：`tests/windows-remote-followup.test.mjs` 增至 38 条（形状断言 + 真 PowerShell 上长/短两种根实跑）；
`windows-remote.test.mjs` 的 A16b 更新到新形状；全量 **50 文件 / 2689 断言 / 0 失败**；CI `48200864369` success。

**产物**：

| 项 | 值 |
| --- | --- |
| 提交 | `1ff9f74`（7 文件 +116/−13） |
| npm tarball | shasum `f040bc6f3c268b5e3894cf60dc5291e4e67a0b43`，8 文件，345,874 B，解开 993,215 B |
| `lib/index.js` SHA256 | `9591AD8AC330…`（仓库 = 发布包 = 安装后，三方一致） |
| `lib/client.js` SHA256 | `37986F4BAAC3…`（本版未改客户端） |
| tag / Release | `v2.4.53`（annotated，tag 对象 `2003d1ca…`），Release Latest |
| 本地 profile | 已装 2.4.53；**宿主未重启 → 运行中的进程仍是 2.4.52** |
| 回帖 | issue #44 comment `7536562479` |

**运行态验证的另一半（2.4.52 重启后做的，手法值得复用）**：用 `/remote-ssh/api`（带 `x-requested-with` 头即可过
信任围栏）对**运行中的进程**做端到端：

1. 新建一条临时连接 → 2. 改端口（同 id）→ 返回 id 不变、条数不变 → 3. **立刻发命令**：报新端口
`Connection timed out`（若旧池化会话没被关，就会从旧会话秒回 —— 这条才是 #43 的决定性证据）→
4. 改回端口后命令恢复 → 5. 删除临时条目、条数复原。全程不碰用户已有连接。

### 2.4.56 发布实据（2026-12-13，DSH 0.3 会话「环境」区显示远端路径）

**来源**：用户反馈 —— 远程工作区会话右上角「环境」显示的是本地镜像路径，看不到远端。

**根因**：0.3 会话面板新增的 Environment 区，内置 `project` 行显示的是**会话工作目录**；
远程工作区在本机只是镜像目录（会话 cwd 必须是镜像，`fs.*` 拦截才能转发），所以那一行必然是本地路径。

**两轮修法**（第一轮实测后按反馈升级）：

| 轮次 | 做法 | 结果 |
| --- | --- | --- |
| ① 新增行 | `conversation.session.panel.environment.row` 注册自建 id `remote-ssh` | 实测渲染正确（截图确认），但内置行仍把本地路径摆在最显眼处 |
| ② 接管内置行 | 改用 `id: "project"`（槽位目录：reusing a shipped id replaces that cell） | 远程会话以 `user@host` + 远端路径为主、本地镜像降为次要；**本地会话由本插件画工作目录**（接管后不能让它消失） |

**踩到的坑**：接管后 `pnpm add file:<同一个 tgz>` 会报 `Already up to date` 而**不重装**（依赖 spec 没变），
必须换一个 tgz 文件名（或 remove 再 add）才能强制刷新。

**验证**：`tests/env-remote-row.test.mjs` **38 条**（`envForSession` 行为测试、两种渲染、双语键、5 项变异控制）；
全量 **52 文件 / 2916 断言 / 0 失败**；CI `49005975423` success；三方哈希一致。

| 项 | 值 |
| --- | --- |
| 提交 | `c5669af`（7 文件 +321/−3） |
| npm tarball | shasum `305de2141138a82e47c35ca9c78e8e69ade4aca9`，8 文件，367,015 B，解开 1,061,726 B |
| tag / Release | `v2.4.56`（annotated，tag 对象 `18d18b6e…`），Release Latest |
| 本地 profile | 已换回 registry 版本 `2.4.56`（依赖声明不再是 `file:`） |

**遗留**：宿主原生那一行的「在文件夹显示 / 复制文件夹路径」菜单没有了，本版只提供「复制」；
接管版只做过一轮「新增行」形态的界面实测，接管形态靠单元测试 + 运行时 Slots 目录保证。

### 2.4.55 发布实据（2026-12-12，issue #48：DSH 0.3.0-rc.1 装不上）

**来源**：#48 由 `dsh-plugin-hub` 安装器代提交。0.3.0-rc.1（`next` 渠道）用户装 2.4.54 时，宿主报
`Plugin … is incompatible with dsh 0.3.0-rc.1: requirements {...}` 并整条拒绝。

**根因**：三个 DSH peer 范围只列到 `^0.2.1-rc.1`；caret 在 0.x 上按 minor 提升，`^0.2.x` 的上限是 `<0.3.0`。

**修法**：三个 peer 各追加 `|| ^0.3.0-rc.1`；不声明 `0.3.1-rc.1` / `1.x`（越界会让不兼容宿主照样装上）。

**依据（依赖面比对，非运行实测）**：
- `dsh-tools@0.3.0-rc.1`：`DefineToolOptions` 相对 0.2.2 只新增可选 `host`/`guidance`，`defineTool` 仍在；
- `dsh-client-ui-primitives@0.3.0-rc.1`：client bundle 仍导出 `Modal`；
- `dsh-client-locale@0.3.0-rc.1`：仍有 `register`/`bind`/`subscribe`/`getSnapshot`。

**验证**：`manifest-compat` 50 → **54 条**（新增 `API_CHECKED_LINES`，与 `VERIFIED_LINES` 分开）；全量
**51 文件 / 2878 断言 / 0 失败**；CI `48995567593` success；三方哈希一致。

| 项 | 值 |
| --- | --- |
| 提交 | `37edd8e`（5 文件 +48/−9） |
| npm tarball | shasum `c80efda3cb375e3519a7d8688152100157579ebf`，8 文件，363,759 B，解开 1,051,653 B |
| tag / Release | `v2.4.55`（annotated，tag 对象 `fbd4a7dc…`），Release Latest |
| 本地 profile | 已装 2.4.55；**宿主未重启 → 运行中仍是 2.4.54** |
| 回帖 | issue #48 comment `7655324691` |

**这一轮的关键事实（下轮直接可用）**：

1. **桌面端升级渠道不用改配置**：`resources/app-update.yml` 是 `channel: nightly`，而
   `https://download.deepseek.com/dsh-desk/feeds/win-x64/nightly.yml` 当天已指向 `0.3.0-rc.1`
   （`releaseDate 2026-12-12T11:11:47Z`，安装包 311 MB）。「切 next」= 装这个 nightly 版本。
2. **升到 0.3 之前必须核对所有已装插件的 peer 覆盖**（同一个门会连带拒掉别的插件）。2026-12-12 实测：
   `dsh-better-sidebar 0.33.0`（16 个 peer 均 `^0.2.2-rc.2`，连 `0.34.0-alpha.4` 也只到 `^0.2.3-alpha.4`）、
   `dsh-skill-mcp-panel 2.4.0`（只到 `^0.2.3-0`）都不覆盖 0.3 → 升级后文件页签/技能面板会消失；
   `dsh-usage-panel` / `dsh-restart-now` / 本地定制包没有 DSH peer，不受门限制。
3. **`@deepseek-ai/dsh@0.3.0-rc.1` 在 npm 上只有 9.7 MB**（`next` 标签），`engines.node` 要求 `^24.22.3`，
   而本机内建运行时是 24.21.0 —— 想旁路验证 0.3 需要另装一个符合要求的 node。

### 2.4.54 发布实据（2026-12-10，PR #46 Windows 保存/上传修复 + PR #47 设置页重画）

**来源**：同一贡献者 `veteranSalute` 的两个 PR。按贡献者本人两天内在两台 Windows 真机（Win10 + WinServer，
OpenSSH 10.4 / 9.5，PowerShell 5.1，默认 shell = cmd.exe）复测给出的一手数据。

**#46 修的三处**（我在代码层逐条核对过前两处）：

| 位置 | 事实 | 修法 |
| --- | --- | --- |
| `handleRemoteWrite` 保存前读头部 | `buildReadPageCommand(remotePath, 0, 65536)` **没带 win** —— 2.4.52 补了写、漏了读，保存任何文件第一步 400 | 带 `win` |
| 读影子层 `stat` / `readWhole` / `readRange` | 同样没带 `win`（守卫测试抓出来） | 三处分流 + `winEntryScript` |
| exec+stdin → PowerShell | 32/65 KB 能读到但 **EOF 不来**；131 KB 只到 108,544 B；1–2 MB 停在 0.8–0.9 MB；同通道换原生 `find` 读 5 MB 仅 0.9 s | stdin 按**声明的 base64 长度**读（≤48 KiB）；更大走 scp，回退 36 KiB 分块 |

**#47**：设置页重画（行模式、状态点、弹窗表单、删除确认、控件 token 化）。API 面与 main 逐项相同（我用
`api("…")` 的全集做差集，零差异）；zh/en 键集合一致；删除确认会枚举连带移除的工作区与镜像目录。

**验证**：`windows-remote-followup` 102 条、`windows-remote` 104 条、新增 `settings-ui` 118 条；合并后全量
**51 文件 / 2873 断言 / 0 失败**；CI `48381406299` success；三方哈希一致。

**产物**：

| 项 | 值 |
| --- | --- |
| 提交 | `9b1b046`(#46) + `fa89de9`(#47) + merge `019d66d` + release `88f27a8` |
| npm tarball | shasum `bef86c7c532828da0003c14de725e8462e698c8c`，8 文件，362,536 B，解开 1,048,772 B |
| `lib/index.js` SHA256 | `1A80E8CB8069…`（仓库 = 包内 = 安装后，三方一致） |
| `lib/client.js` SHA256 | `B62033672DCB…`（三方一致） |
| tag / Release | `v2.4.54`（annotated，tag 对象 `d30e1d41…`），Release Latest |
| 本地 profile | 已装 2.4.54；**宿主未重启 → 运行中仍是 2.4.53** |
| 回帖 | #44 `7562637977`；PR #46 `7562646761`；PR #47 `7562647672` |

**本轮学到的两条（重要）**：

1. **"把生成的脚本在本机真跑"只能验脚本本身，验不了 ssh 把 stdin 交给 PowerShell 这一段。**
   我 2.4.52 时用本机 `cmd.exe` 跑了 150 KB 上传并"通过"，真实 SSH 链路上却只到 108,544 B ——
   差异在 Windows OpenSSH 的 stdin 传递（EOF 不可靠）。以后凡是跨进程边界的通道，本地只能算半张证据。
2. **合并外部 PR 的流程坑**：本想用 `git worktree add <dir> main` 建演练区，但 main 已在当前工作树检出 →
   `worktree add` 失败，随后的 `git merge` 落在了本仓 main 上（未推送，可回退）。演练合并请用**游离 HEAD**
   （`git worktree add --detach <dir> main`）或直接在临时 clone 里做。

**遗留观察（未修，记录在案）**：#46 的 `winScpArgv` 假定 `sshArgv` 的 argv[0] 是 ssh 可执行文件并 `slice(1,-1)`；
在 **POSIX 宿主 + Windows 远端 + 密码认证**下 argv 头部是 `sshpass -p <pw>`，该假设不成立 → scp 分支会构造出畸形 argv，
失败后回退分块（不丢数据，只是白试一次）。下一版可以加个守卫。

### 2.4.52 发布实据（2026-12-08，issue #44 / PR #45：远端是 Windows 时可用）

**来源**：#44 与 PR #45 同一人（`veteranSalute`）。Windows Server 的 OpenSSH 服务默认 shell 是 cmd.exe，池化会话
`ssh <host> bash` 建不起来，所有 POSIX 命令全部失效（`bash` 不存在、`2>/dev/null` → `\dev\nul`）。

**处理方式**：合并 PR（保留作者身份，merge commit `2abc3aa`），再由维护者补 review 中发现的三处漏改（commit
`86213fe`）。**这是本仓第一次合入外部 PR**；合并前先在独立 worktree 跑全量，才发现 PR 自带的绿灯是假的。

**PR 的做法**（保留）：`echo __DSH_PROBE__%OS%__` 探测（cmd 展开 `%OS%`、POSIX 原样回显）→ 按连接缓存、
**失败不缓存**、`dropProfileRuntime()` 里清；`runPooled` 对 Windows 改走一次性 `runRemote`；命令统一
`powershell -EncodedCommand`（UTF-16LE → 纯 ASCII 命令行）；输出 UTF-8 + LF，帧与 POSIX 同构；`sync`/`push` 显式拒绝。

**补的三处漏改**（症状都是「文件面板能读、不能存」）：

| 位置 | 原状 | 修法 |
| --- | --- | --- |
| 侧边栏编辑器保存（`handleRemoteWrite` self-save 分支） | `base64 -d >` | 复用 `winWriteFullScript` |
| `streamRemoteUpload` | `cat > target` | 新增 `winUploadScript`：stdin 逐块 Read/Write，81920 B，恒定内存 |
| `remoteMtimeInfo` | `stat -c'%s %Y'`（`mtimeMs` 恒 0） | `__DSH_ST__` 帧 + `parseStatFrame` |

**验证**：PR 自带 `tests/windows-remote.test.mjs` 102 条；新增 `tests/windows-remote-followup.test.mjs` **24 条**；
4 个既有测试补 Windows helper 注入（`unicode-names` / `remote-abs-path` / `sidebar-write-route` / `fs-write-bridge`）；
`isWinRemote(` 计数断言 27 → 30；全量 **50 文件 / 2675 断言 / 0 失败**；CI `47962540858` success。

**产物**：

| 项 | 值 |
| --- | --- |
| npm tarball | shasum `504d9c75805b0abe6ea7951bceae2d8f2f29ef72`，8 文件，344,874 B，解开 991,045 B |
| `lib/index.js` SHA256 | `34933E166117B4F1D6177ABAF155656450BE3A25FFF60AC2409A59AA039D36B5`（仓库 = 发布包 = 安装后，三方逐字节一致） |
| `lib/client.js` SHA256 | `37986F4BAAC3CA5C728EEE4B1CF798AF0D5AADC9C90687523D793973DA1ECE01` |
| 提交 | `2abc3aa`（merge PR #45）+ `86213fe`（补三处） |
| tag / Release | `v2.4.52`（annotated，tag 对象 `2f8d13c9…`），Release Latest |
| 本地 profile | 已 `pnpm add` 到 2.4.52；**宿主未重启 → 运行中的进程仍是 2.4.50**（2.4.51/2.4.52 均未生效） |
| 回帖 | issue #44 comment `7502084035`；PR #45 comment `7502090152` |

**这轮学到的一条（重要）**：**"CI 绿" ≠ "本机能跑"**。`run-all.mjs` 把 SKIP 单独统计，而 `unicode-names.test.mjs`
依赖 WSL（GitHub 的 Windows runner 没有）→ 它在 CI 上是 SKIP 而非 FAIL，于是 PR 里那处
`ReferenceError`（缺 Windows helper 注入）永远不会让 CI 变红。合并外部 PR 前必须在本地跑一次全量并**看 SKIP 行**。

**发布流程这轮顺的地方**：npm 发布后包文档（packument）约 1 分钟才可见（`/2.4.52` 版本端点先 404 后 200、
`latest` 先是旧值），以版本端点 + `dist-tags` 为准；`git push` 仍需在「带代理 / 绕代理」之间交替重试（本轮
主分支第 2 次成、tag 第 2 次成）；`pnpm add` 到本地 profile 需 `HTTPS_PROXY` 指向 7897（本轮 87 s）。

## DSH 0.3.0-rc.1 升级处理实据（2026-12-13，本机）

宿主从 0.2.2-rc.5 升到 **0.3.0-rc.1**（内建 Node 24.22.3 / pnpm 11.28.5；`resources/app-update.yml` 的 channel 是
`nightly`，而 `feeds/win-x64/nightly.yml` 已指向 0.3.0-rc.1，所以"切 next"= 装 nightly 给出的版本，不改配置）。

### 升级后全量兼容性审计（6 个第三方插件）

| 插件 | 升级前 | 结论 | 处理 |
| --- | --- | --- | --- |
| `@zhangfengshun/dsh-remote-ssh` 2.4.55 | 2.4.55 | ✅ 直接可用（peer 已含 `^0.3.0-rc.1`） | 无 |
| `dsh-better-sidebar` 0.33.0 | 0.33.0 | ❌ 过了门、import 阶段炸 | 升 **0.34.0-alpha.4** |
| `dsh-skill-mcp-panel` 2.4.0 | 2.4.0 | ❌ 门拒绝（`incompatible-version`） | 装 PR #109 构建的 **2.4.1** |
| `dsh-usage-panel` / `dsh-video-preview` / `dsh-web-search-account` / `dsh-restart-now` | 不变 | ✅ 无 DSH peer 或 engines 宽松 | 无 |
| `dsh-superagent-prototype` 0.1.3 | 禁用 | ⏸ 不兼容（`engines.dsh ^0.2.1-alpha.2`） | 保持禁用 |

### 两个故障的根因（值得记的差异）

1. **`dsh-skill-mcp-panel`：门拒绝（stale declaration）** —— peer `@deepseek-ai/dsh` 只到 `^0.2.3-0`，
   `^0.2.x` 的 caret 上限是 `<0.3.0`。上游 PR **#109**（`universe-st` 分支，只改 peer + 版本号 → 2.4.1）已开着但未合并；
   我从该 PR 直接 `npm pack --ignore-scripts`（`lib/` 随仓库提交，无需重建），装成 `file:` 依赖
   `~/.dsh/packages/dsh-skill-mcp-panel-2.4.1.tgz`。等上游发版后换回 registry 版本。
2. **`dsh-better-sidebar`：过了门但 import 失败（changed surface）** —— 它的 `engines.dsh` 是
   `>=0.2.2-rc.3 <0.3.0`，而 `0.3.0-rc.1` 作为预发布**小于** `0.3.0`，所以门放行；真正的原因是 0.3 移除了
   `@deepseek-ai/dsh-session/surface` 这个子路径导出：

   ```
   ERR_PACKAGE_PATH_NOT_EXPORTED: Package subpath './surface' is not defined by "exports"
   in @deepseek-ai/dsh-session/package.json
   imported from dsh-better-sidebar/lib/index.js
   ```

   上游 issue **#1384** 已确认「0.34.0-alpha.4 已修复、latest 未跟着发」。升到该 alpha 后确认其 `lib/index.js`
   不再出现 `dsh-session/surface`，`fiberPhase` 由 `null` 变 `active`。

**诊断手法（可复用）**：`plugin_manager set_plugin` 的返回里带着**上次组合时的失败原因**——本例就是靠
`set_plugin(include:skill-mcp-panel, enabled)` 的 `warnings` 里拿到 better-sidebar 的那条 import 报错，比翻日志快。

### 验证（重启后，均在运行中的 0.3.0-rc.1 上）

- `list_bundles`：六个第三方插件 `error=无`，只有 superagent 一条 `incompatible-version`；
- `list_plugins`：`include:better-sidebar`、`include:skill-mcp-panel`、`include:remote-ssh` 等均 `fiberPhase: active`；
- 功能：`remote_ssh_profiles` 正常；`remote_ssh_exec` 真实远端返回 `FIXED_030_OK / Linux`；
- 这也把 2.4.55 发布说明里「运行时未实测」那句补成了**已实测**（issue #48 可据此更新）。

### 遗留风险

1. better-sidebar 目前是 **alpha**（上游为 0.3 修的分支版本），界面细节可能仍有抖动；上游发 latest 后切回。
2. 它的 `engines.dsh` 仍写 `<0.3.0`：现在能过是因为 rc 号小于 0.3.0；**0.3.0 正式版发布时会被门拒**，需上游再改。
3. `dsh-skill-mcp-panel` 是 `file:` 依赖指向本地构建（见上），非 registry 版本。
4. better-sidebar 0.34 的方法面变大（新增 `fs.watch`、`git.blame`、`git.stage` 等），本插件只拦截已知的
   `fs.*` / `git.*`；新增的 `git.*` 在远程工作区仍可能读本地镜像（与本次故障无关，留意即可）。
5. `/remote-ssh/api` 在 0.3 上返回 **401**：宿主给所有路由加了统一鉴权，属预期行为，设置界面走宿主鉴权通道不受影响。
6. 改依赖前留了 `package.json.bak-skillmcp-20261213` / `package.json.bak-bs-20261213`。

## 0. 当前状态（已验证）

| 项目 | 状态 |
| --- | --- |
| 本地版本 / npm latest / GitHub main | **2.4.44**（2026-11-03 发布，内容：**2.4.43 复测收尾 —— 取消 / `remote_ssh_kill` 会终止远端进程组（issue #35）**）—— 复测确认 2.4.43 的停止键已秒级生效（`sleep 60` 6.06 s，旧版 60.05 s），但**只断开了本地 ssh**：远端命令继续跑完（`END` 在 turn 结束后才写日志、`ps` 里有孤儿），`timeoutMs` 超时同样只放弃等待。修法：池化会话建连先写探针 `printf '\002RSSHPID%s\002\n' "$$"`（先于任何排队命令），解析后**剥离标记**并记下远端 shell PID（真机确认 `PID=PGID=SID`）；取消与 kill 用独立一次性通道 `kill -HUP -<pgid>`（4s 短超时、**不复用已取消的 signal**、与本地停稳并行）；用 HUP 而非 TERM（`nohup`/`setsid` 存活）；超时 / 断连不杀远端并写进文档。前序：2.4.43 协作式取消 + askpass ASCII、2.4.42 `git.history`、2.4.41 settings 代际（#34）、2.4.40 密码认证（PR #33）。npm `dist-tags.latest` / tag `v2.4.44` / GitHub Release（Latest）三者一致，commit `8dc37b8`（父 `d955025`）。npm tarball 2.4.44 shasum `463af7a60989caa04742521c00f1cfd1d505671d`（8 个文件 / 312,267 B / 解开 899,434 B）；仓库 `lib/index.js` SHA256 `B6A6EC24EDC9BA078A3E783115B2DB088DAF3BF10274666691EDCE446D2AACEA`，客户端未改动（`lib/client.js` 仍为 `CE1770869AD5AFC9DD53A9F08F986F4742CBAE92B808C644D648AC1FF2289363`）。**桌面 profile 已 `pnpm add` 到 2.4.44**（装上的 `lib/index.js` 与仓库 SHA256 逐字节一致），**宿主仍未重启 → 运行中的进程仍是 2.4.41** |
| 仓库 | https://github.com/ZhangFengshun/dsh-remote-ssh（HTTPS，分支 main） |
| npm 账号 | `npm whoami` → `zhangfengshun` ✅ |
| gh CLI | v2.97.0，已登录 `ZhangFengshun`（keyring），scopes: admin:public_key, gist, read:org, repo |
| 发布可见性 | package.json `publishConfig.access = "public"` |
| GitHub Release | **v2.4.44 = Latest**。（2026-11-03 核对）有 tag 的 **42 个版本全部有 Release**（含 v2.4.35 – v2.4.44）。2026-10-16 补了 `v2.4.18`（当时只发了 npm、没打 tag）：tag 指向 `3e65aa0`，产物 blob 与 npm 上 2.4.18 完全相同。npm 上另有 50 个更早版本从未打过 tag —— 不打算批量补（噪音大于价值），要补按 §3 的 `# 0c.` 走 |
| 文档（issue #21） | `~/.ssh/config` 的继承语义已按**代码**逐条写进两份 README 的故障排查表：导入 = 把 Host 块抄进连接配置；连接时以 profile 为准（总是 `-p <端口>` + `user@host`），只有 `keyPath` / `proxyJump` 留空才用 config 的值；导入侧只解析 `Host` 块（`Include` 递归）、含 `*`/`?` 的名字跳过、`Match` 块不解析 |

### 2.4.44 发布实据（2026-11-03，issue #35 复测收尾：取消 = 终止远端进程组）

**来源**：#35 报告者 `2026-11-03T05:38:26Z` 的复测：2.4.43 的取消已秒级生效（`sleep 60` → 6.06 s、`sleep 120` → 6.69 s；
取消后本地 ssh 无残留、下一条命令 0.9 s、远端没有重跑），但发现两点 ① **远端命令继续跑完**（`START`→`END` 跨 turn、
`ps` 可见孤儿，而本地 ssh 已消失）② **`timeoutMs` 被文档写成「超时=终止」**，实测超时后远端进程仍存活（`PPID=1`）。

**修法**：

- `CommandSession`：建连后先往 stdin 写 `printf '\002RSSHPID%s\002\n' "$$"`（早于任何排队命令）；stdout 到达时 `_absorbPid()` 解析并
  **从缓冲剥离标记**记进 `remotePid`；重连清空重探（防 pid 复用误杀）、远端非 bash 时缓冲 >8 KiB 即放弃；
  标记用 `\002…\002` 包裹，不会和普通输出混淆。
- `hupRemoteGroup(p, pgid)`：`Number.isInteger` 严格校验（1 < pid ≤ `0x7fffffff`），走 `runRemote` 的**独立一次性连接**
  执行 `kill -HUP -<pid> 2>/dev/null; true`，4 s 短超时、**不传 signal**、异常吞掉返回 false（best-effort）。
- `runPooled`：abort 分支 `Promise.all([settleWithin(execP, 3000), hupRemoteGroup(p, remotePgid)])` —— 两件事并行，
  取消返回不被多等一个 RTT；PGID 在 `dropSession()` **之前**从会话对象取（`withTimeout` 的 `onTimeout` 已经关过一次会话）；
  超时分支**不加** HUP。
- `remote_ssh_kill`：单连接与 `all` 两个分支都在 `close` / `delete` 之前发起 HUP 并 await（内部 4 s 上限兜底）。
- 文档：`remote_ssh_exec` / `remote_ssh_kill` / `timeoutMs` 的工具描述 + 两份 README 三处（超时章节、工具表、排错表）；
  CHANGELOG 2.4.44。

**验证**：

- `tests/remote-hup.test.mjs`（**42 条**）：探针逐字节断言（含双美元符）、标记解析/剥离、只探一次、重连重置、
  超长缓冲放弃；`hupRemoteGroup` 短路/独立通道/短超时/不传 signal/失败吞掉；runPooled 与 kill 的接线顺序、
  超时分支无 HUP；两份 README 语义断言；4 条变异负向控制。`tests/cancel.test.mjs` +8 条（94 条）。
- 真机 E2E `scripts/verify-remote-hup-group.mjs`（参数化、不含真实主机；真实 sshd + 真 bash）：**7/7 通过** ——
  `PID=PGID=SID`、断本地 ssh 后远端 `sleep` 存活、`kill -HUP -<pgid>` 后前台 `sleep` 消失、`nohup` 后台任务存活。
- 全量 **42 文件 / 2276 断言 / 0 失败**（本机）。

**发布三件套核对**：npm `latest` = 2.4.44（shasum `463af7a60989caa04742521c00f1cfd1d505671d`，8 文件 / 312,267 B / 解开 899,434 B）；
tag `v2.4.44` → `8dc37b8`；GitHub Release `v2.4.44` = **Latest**（`2026-11-03T08:30:17Z`）。issue 回帖 `issuecomment-6598951735`。

**CI 插曲（记一笔）**：发布提交 `8dc37b8` 的 `tests` run `41603691475` **报红** —— 新测试把仓库根写死成 `F:/MyAIProject/...`，
在 Actions 上直接 **CRASH**（汇总显示 `[CRASH]`、**不计入「失败」计数**，只看「结果: 0 失败」会漏掉）。修复提交 `4f013c3`
改成 `fileURLToPath(new URL('..', import.meta.url))`，run `41604152468` **success**。npm 上的 2.4.44 产物不受影响（只改测试文件，`lib/` 未变）。

**桌面 profile**：已 `pnpm add @zhangfengshun/dsh-remote-ssh@2.4.44`，profile 内 `lib/index.js` SHA256 与仓库一致；
**宿主未重启，运行中的仍是 2.4.41**（重启要 GUI 里点「立即重启」；非 UI 的 restart 接口返回 401）。

**未做（诚实记录）**：① 没有在 GUI 里真按一次停止键（需要运行中宿主 + 真实 profile）；② `remote_ssh_sync` / `remote_ssh_push`
的远端 `tar` 未单独发 HUP（管道两端终止后远端 tar 会因 EPIPE 自行退出）；③ 没有中文用户名的 Windows 机器做 GUI E2E（#36 仍用 `ssh-keygen` 通路）。


### 2.4.43 发布实据（2026-11-03，issue #35 取消 + issue #36 askpass）

**两项修复同版本发布**（2.4.43 此前未发布过任何正式产物）：

**A. issue #35 —— 协作式取消（停止键生效）**
现象/根因：DSH 的取消是**协作式**的（注册表不与工具 promise 竞速，工具必须自己观察 `exec.signal` 并在自有工作停稳后返回）；2.4.42 及以前全文件
`exec.signal` 出现 **0 次** → 停止键只把 turn 标成取消，远端命令照跑；`timeoutMs: 0`（长任务推荐用法）时等待无上限，而兜底
`remote_ssh_kill` 本身也是一次工具调用，同一 turn 卡住时按不到。报告者用 `sleep 60` 实测：连按 4 次停止键仍耗 60.053 s。
修法：`withTimeout(promise, ms, label, onTimeout, signal)`（取消 → `isAbort`；**先 reject 再 onTimeout**）；`runRemote` / `runPooled`
增尾参 `signal`（预取消**不建连**；取消后丢弃会话/`terminate` 并等 ≤3 s 停稳；**绝不回退一次性连接重跑**）；`runTarPipe`（sync/push）
支持取消；`toolContext.signal` + `signalRunner` 覆盖 11 个走 SSH 的工具；`isAbort` 经 `normExec` / `stripAbort` 净化。
验证：`tests/cancel.test.mjs` **86 条**（含 3 条变异负向控制：删 abort 分支 / 把 ls 改回裸 runner 必须变红）。

**B. issue #36 —— Windows 密码认证 askpass 落点**
真机复现（本机 `OpenSSH_for_Windows_9.5p2`，与报告者同版本，不需要远端 sshd）：`ssh-keygen -p` 改口令时由 OpenSSH 亲自调用 askpass，
同一份**字节完全相同**的助手脚本、只改 `SSH_ASKPASS` 路径 —— 中文目录 → `CreateProcessW failed error:2` +
`ssh_askpass: posix_spawnp: No such file or directory`；纯 ASCII 目录 → exit 0 `Your identification has been saved with the new passphrase.`。
修法：`ensureWindowsAskpass()` 按 `ProgramData\dsh-remote-ssh` → `Public\dsh-remote-ssh` → 用户目录（仅整条路径 ASCII 时）回退，
落盘前 `/^[\x20-\x7E]+$/` 校验，文件名取 `sha256(home)` 前 12 位；`DSH_REMOTE_SSH_ASKPASS` 可覆盖（非 ASCII 值忽略并回退）；
全失败时 `sshArgv()` **抛明确错误**；`sshErrorHint(text, p)` 按认证方式归因（先识别 `ssh_askpass` 证据，密码连接不再输出 keyPath 清单，
key 连接行为不变）。
验证：`tests/askpass-ascii.test.mjs` **39 条**（含真机 E2E 三条：中文路径必失败 → 同字节 ASCII 成功 → 插件落点被真实 `ssh-keygen` 接受）；
`tests/password-auth.test.mjs` 改为新落点（**29 条**）。

**发布三件套核对**：npm `latest` = **2.4.43**（shasum `8ed2a94f82f69b40902ec17281e930cd3b1dff23`，8 文件 / 308,845 B / 解开 890,493 B）；
tag `v2.4.43` → `7713cbe`；GitHub Release `v2.4.43` = **Latest**（`2026-11-03T01:27:13Z`）。CI：`tests` run `41559514943` success
（`headSha 7713cbe`，41 文件 / 2226 断言）；`upstream-drift` 本周无新跑（未改端点）。issue 回帖：#35 `issuecomment-6593032666`、#36 `issuecomment-6593033147`。

**桌面 profile**：`pnpm add @zhangfengshun/dsh-remote-ssh@2.4.43` 成功（`minimumReleaseAgeExclude` 里已有本包，不受 24 h 窗口限制），
`node_modules/.../lib/index.js` SHA256 与仓库一致；**宿主未重启 → 运行中的进程仍是 2.4.41**（重启必须在 GUI 里点「立即重启」；非 UI 的 restart 接口返回 401）。

**未做（诚实记录）**：① GUI 里真按停止键的端到端验证未做（需真实 profile + 运行中的宿主），当前证据是「真实函数 + 可编排假会话/假管道」的沙箱；
② 手头没有中文用户名的 Windows 机器，「设置 → 远程连接 → 测试连接」的真实 GUI 流程未做，`ssh-keygen` 走的是 OpenSSH 内部同一条 askpass 通路。

### 2.4.42 发布实据（2026-11-02，upstream-drift 报红）

**现象**：`upstream-drift`（每周一用 `dsh-better-sidebar@latest` 跑全量对拍）2026-11-02 的定时跑（run `41430536595`，main `68e4b95`）报红：
`sidebar-0250-endpoints.test.mjs` 的 C9 断言 `缺: git.history`（该文件 104 通过 / 1 失败；全量 38 文件 / 1985 通过 / 1 失败）。
本机装上 0.28.2 后逐条复现一致 —— 这正是该流水线的设计目的：**它红了就是上游发了新端点**。

**根因**：上游 **0.28.2**（2026-10-27 发布）新增端点 `git.history` —— 提交图分支数超过上限（`graph-limit`）时，
客户端会**回落到它继续翻页**。本插件此前只接管到 0.28.0 的 `git.graph`，该端点未注册 → 请求落到上游实现，
而远程工作区里上游用的是会话 cwd（**本地镜像**）目录：翻出来的历史来自镜像仓库（通常为空或滞后）。
与 2.4.18 / 2.4.28 / 2.4.32 同源的静默失效：不报错，只是结果不对。

**修法与验证**：
- `lib/index.js`：`GIT_METHODS` 追加 `history`、`interceptGitHandler` 加 `case "history"`、新增 `gitHistoryPage`
  + `historyLocalIo` / `historyRemoteIo`（远端一次 SSH 往返取「快照 + log + 快照」，用 `@@DSH_GH@@` 标记分段）。
- 口径逐条对齐上游：`count` 安全整数且 ≥1（内部上限 200）；游标 `base64url(JSON{version:1,fingerprint,offset})`，offset 1..10000；
  `log --branches --remotes HEAD --topo-order --no-decorate --no-show-signature --encoding=UTF-8 --max-count=limit+1 --skip=offset --format=%H%x00…%B%x00 --`；
  **指纹与 `git.graph` 分开算**（全量 `for-each-ref` 不限 heads/remotes + HEAD + shallow 边界文件的 sha256）；
  `graph-stale` 409 / `graph-limit` 400；条目 `refs` 恒为 `[]`（上游 history 不做引用装饰）。
- 本地全量：**39 文件 / 2098 断言 / 0 失败**。新增 `tests/sidebar-0282-history.test.mjs`（75 条，A 契约/参数/指纹/游标/8 类错误码、
  B 远端脚本标记与每页 2 次往返、C 真实临时仓库分页闭环 + 真过期、D 接线与上游键集合对拍 + 两向对照）；
  另加 `scripts/verify-remote-history-script.mjs`（25 条，WSL 真 sh + 真 git，覆盖标记分段、`--skip` 真分页、NOREPO、
  **浅克隆的 shallow 边界文件**、多分支与中文 `%B`）。
- CI：发布提交 `26ec265` 的 `upstream-drift` **全绿**（run `41480731429`：39 文件 / 2060 通过 / 0 失败，unicode-names 整文件跳过）。
  `tests.yml` 首跑红过一次（`2059 通过 / 1 失败`），**原因不在实现**：`tests.yml` 钉的对拍版本是 0.26.1（没有 `git.history`），
  而新测试把「上游确实有 history」写成了硬断言。已改为「**上游有而本插件没接管**才判红」（钉旧版打印 SKIP 而不是失败）+
  两向对照 D7/D8（旧上游不要求接管 / 上游多出未知端点必须精确报缺）。
  `tests.yml` 的钉版 0.26.1 → 0.28.2 **暂缓**：本机 gh token 没有 `workflow` scope，改 workflow 文件会被 GitHub 拒绝
  （`refusing to allow an OAuth App to create or update workflow`）；判据改后钉旧版不会误红，要升先 `gh auth refresh -s workflow`。

**未做（诚实记录）**：① 本机桌面 profile **仍是 2.4.41**（未升级、未重启），所以「远程工作区里点开提交图、翻到第二页」的真机验证还没做；
② 没有真实远程仓库做端到端（远端分支由 faked SSH 与 WSL 真 sh 双覆盖，但不等于真机）。

### 2.4.41 发布实据（2026-10-27，issue #34）

**现象与根因**：DSH 0.1.5-rc.3 上「连接列表永远为空、导入与保存都没反应」。0.1.5 / 0.1.6 的 `settings`
同时有 `register()` 与 `configure/describe/update`，但那一代没有把 loader 行的 Config 注册成 settings
命名空间 —— 判据只看接口存在性 → 误走 0.1.7+ 新分支 → 读恒空、写抛 `namespace not registered`。
这是 #16 的镜像（0.1.7 拿掉 `register` 那一侧）。

**修法与验证**：`settingsApiMode(svc, entryId)` 三态判定；两套都在时以「`describe({redactSecrets:false})`
能否看到本插件命名空间」为准，探测抛错按 legacy；`register()` 抛错退只读 config + warn。
新增 `tests/settings-api-mode.test.mjs`（25 条，含变异负向控制）；全量 **38 文件 / 2022 断言 / 0 失败**；
0.2.x 路径零行为变化（运行中宿主的 `dsh-settings` 里 `register(` 出现 0 次）。

**未做（诚实记录）**：本机只有 0.2.1-rc.3，0.1.5 安装包已不在，无法真机复现；按报告者给出的现场语义做等价仿真。
### 2.4.40 发布实据（2026-10-25，密码通道逐环离线验证）

**合并与 CI**：PR #33（外部贡献者 LPLS1zhang，`fix/password-auth-runtime`）以 merge commit `c1ace56` 合入 main，
合并前维护者在其分支上补了一个提交 `d985895`（env 命名、fs 拦截兜底、三处测试桩、文案文档）；
PR 工作流对首次贡献者默认 `action_required`，由维护者放行后 **full-suite pass**（2m18s）；发布提交 `8db3e6b` 的 push CI 同样绿。
全量本地：**37 文件 / 1997 断言 / 0 失败**。

**四环离线验证**（缺真实密码 sshd，逐环单验而不是端到端）：
1. `dsh-settings` 的 `describe()`：`value: options?.redactSecrets ? redacted.value : value` —— 传 `false` 才拿得到 `.role("secret")` 字段的明文，这条既是根因也是修法的依据。
2. `dsh-subprocess-local` 的 `childEnv()`："先清洗父环境、再合并调用方显式 `env`"（win32 走大小写不敏感覆盖），只拒绝控制通道变量 —— 所以 `SSH_ASKPASS` / `SSH_ASKPASS_REQUIRE` / 口令变量都能到达 `ssh.exe`。
3. 本机客户端 OpenSSH_for_Windows **9.5p2** 支持 `SSH_ASKPASS_REQUIRE=force`（需 8.4+）。
4. `askpass.cmd` 元字符保真：照实现的两行写法单独生成脚本，12 组口令（含 `&` `^` `!` `%` 双引号 空格 `|` `<` `>`）经 `cmd /c` 逐字节比对 **12/12 全对**，尾换行正确、无 BOM。

**未做（诚实记录）**：本机 `<profile>` 的 2 条连接都是密钥认证、**没有存密码**，因此没有「真实 sshd + 密码」的端到端实据；
等有密码测试机时按 §「2.4.39 真机四步」的方法补一轮（连接测试 + 文件面板 + 池化会话 stdout/stderr 分离）。
### 2.4.37 – 2.4.39 真机验证实据（2026-10-24 / 10-25，运行中宿主，DSH 0.2.1-rc.3）

方法同上：HTTP 打运行中宿主（`x-requested-with` 头 + 读 `value` 信封），端口以 GUI URL 为准（每次启动都变）。

- **2.4.37（issue #31）**：地球角标改按壳层行键认行；真机 `window.__dshRemoteSshGlobeStats(true)` 报 `matchedBy: "rowKey"`，与远程工作区**同名**的本地项目不再被误标。
- **2.4.38**：壳层 `workspace.json` 会在重启后丢掉新建工作区的原生注册 → `listWorkspaces` 从「缺了才补」升级为「每次核对」：id 变了跟上、实体没了清空、反查抛错保持原值、结果一致不写盘；重启后角标恢复。
- **2.4.39（issue #32）真机四步**：
  1. `getPrefs` 回 `deleteSync: true` —— 说明 `workspaceRegistry.delete` 的联动钩子确实挂上了（服务实例可写、cordis 未冻结实例）。
  2. **侧边栏删除工作区** → 设置条目**自动消失**、镜像目录被 rm 掉、壳层行消失（验证前 2 条 → 1 条）。这是 #32 第 1 条症状的正向证据。
  3. 删完再添加同一「连接 + 远程路径」→ 只新增 **1 条**（修复前会变成两条一样）；再添加一次 → `reused: true`、条目数不变。这是 #32 第 2 条的根治证据。
  4. 同远程路径 + **不同连接** → 各自一条（预期行为）；走本插件 API 删除时壳层行与镜像目录一并清干净。验证结束环境与验证前一致（1 个远程工作区 / 1 个镜像目录 / 4 个壳层行）。
- **DSH 0.2.1-rc.3 兼容抽查**：peer 门禁通过；`webServer.register` / `webStartup.trustedHosts` / `settings.describe|update|configure` / `workspaceRegistry.resolveByPath|create|delete|get|list` / `ctx.fs` 的 `readText|streamText|writeText|editText|stat|lstat|resolve` / `fileReferences` / `subprocess` / `tools.register` / `loader.await` / `profileContext` 全部在位；客户端 slot 名（`conversation.hero.workspace.directoryFlow`、`sidebar.workspaces.directoryFlow`）与壳层行标记（`div.projectRow[data-row-key="workspace:<id>"]`）未变，无需改代码即可升级。

### 2.4.35 / 2.4.36 真机验证实据（2026-10-21 重启后，运行中宿主）

方法：同下（HTTP 打运行中宿主，`x-requested-with` 头 + 读 `value` 信封）；本轮端口 **62882**（每次启动都变，以 GUI URL 为准）。
重启实据：DSH 主进程启动 **09:24:21**，`<DSH>/remote-ssh/dsh-remote-shell.cmd` 写入 **09:24:30**（2.4.36 的 `apply()`）。
（2.4.35 那轮的实据：主进程 2026-10-20 21:16:05 启动、21:16:15 写 wrapper。）

**① #29 读影子层（2.4.35 主线）：远端有、镜像没有的文件能读到**
用一个**镜像里完全没有该文件**的工作区（镜像顶层只有占位 `README.md` + `.remote-ssh.json`，远端同路径确有文件）：
- 走**进程内 `ctx.fs`**（与内置预览同一条通道：本会话的文件读工具）读 `<mirror>/scripts/submit_gpu.sbatch` → **返回 27 行脚本正文**（远端内容）；
- 换一个镜像里不存在的文件 `<mirror>/scripts/compare_periodic_hill_all.sh` → 返回 **52 行正文**；
- **负向控制**：`<mirror>/scripts/__no_such_2436__.sbatch` → `not found`（远端也没有时不伪造存在）；
- **本地优先**：镜像里已有的 `<mirror>/README.md` 仍读本地那份（内容为占位说明）。

**② #30 回归：2.4.35 下技能全灭，2.4.36 恢复（含现场复现）**

- **复现（2.4.35 运行中，同一台机器）**：`~/.dsh/skills` 有 12 个技能目录、`~/.agents/skills` 有 1 个；会话 cwd **没有** `.dsh/skills` / `.agents/skills` →
  `skill image-gen` 报 `skill "image-gen" is unknown or no longer available`，系统提示里没有技能目录。与 issue #30 描述逐条一致。
- **修复后（2.4.36 运行中）**：系统提示出现完整技能目录（14 条），`skill image-gen` **正常返回技能正文**；`getPrefs` / `listWorkspaces` 正常（3 个工作区），
  `~/.dsh/skills` 全程未改动。
- **根因链（已写进回归测试）**：本地 not-found → 读影子层回落 → 路径不在任何镜像里 → 旧代码抛中文 `FS_IO_ERROR` →
  `dsh-skill-filesystem` 只认 `FS_NOT_FOUND / ENOENT / FS_NOT_DIRECTORY` → provider 崩 → `dsh-tool-skill` 的 `if (!snapshot.complete) return decision;` 把整份技能目录丢弃。
  修法：读取器新增 `NO_MIRROR` 专有码 + 包装层 `localFirst()`（远端也拿不到就抛**本地原始错误**；`FS_NOT_TEXT` / `FS_TOO_LARGE` / `FS_ABORTED` 仍透出）。
- **测试**：`tests/fs-read-bridge.test.mjs` 由 87 条扩到 **110 条**（新增 23 条覆盖无镜像 / 连接失败 / 语义错误 / 合成 target）；全量 **33 文件 / 1874 通过 / 0 失败**。

**③ 顺带完成的插件全量更新（同一天，pnpm 正装）**

| 插件 | 变化 | 结果 |
| --- | --- | --- |
| `@zhangfengshun/dsh-remote-ssh` | 2.4.34 → 2.4.35 → 2.4.36 | 两次 `pnpm add`；8 文件与 npm tarball 逐字节一致 |
| `dsh-skill-mcp-panel` | **2.3.1 → 2.3.5** | 修「禁用任一 MCP 工具后宿主卡死」（上游 #59/#62）；pnpm 自动把 `dsh-skill-mcp-panel@2.3.1 \|\| 2.3.5` 加进 `minimumReleaseAgeExclude`（2.3.5 发布仅 8.5 h，24 h 冷静期绕过是显式记录） |
| `dsh-better-sidebar` / `dsh-usage-panel` / `dsh-web-search-account` | 0.28.0 / 0.2.3 / 1.0.0 | 均已是 npm 最新（后两者是本地 tgz，npm 无对应包），无需动作 |

备份：`_hotfix-backup\plugins-update-20261020214335\`（package.json / pnpm-lock.yaml / pnpm-workspace.yaml / cordis.patch.yml / 旧 2.3.1 目录）、
`_hotfix-backup\profile-desktop-2.4.34-20261020191424\`（2.4.35 热替换前的 2.4.34 安装）。

**踩坑记录（新增）**

- **本轮回归的教训**：#29 的读影子层只测了「镜像内 / 远端有」两条路径，漏了「**既不在镜像、也没有任何镜像**」这条最常见的本地路径 —— 而这正是所有普通本地项目（技能根、普通文件读）每天都会走的路径。
  以后凡是**全局包装 `ctx.fs`** 的改动，必须补一条「路径与远端无关时必须与旧版行为逐字段一致」的断言（现在 `localFirst` 与 `NO_MIRROR` 就是这条护栏）。
- **`read` 类负向控制要选对路径**：在 2.4.35 下用「不在镜像里的不存在文件」测 `read` 时，`resolve` 会把本地原错抛出来，看起来"没问题"；
  真正炸的是 `listDir` 一类**不做 resolve 直接列目录**的调用（技能 provider 就是这种）。探针要按消费者的真实调用形态选。

### 2.4.34 真机验证实据（2026-10-20 重启后，运行中宿主）

方法：直接打运行中宿主的 HTTP（本轮端口 **62225** —— 端口每次启动都会变，以 GUI URL 为准；必须带 `x-requested-with: XMLHttpRequest`）。
重启实据：DSH 主进程启动 **09:22:48**，`<DSH>/remote-ssh/dsh-remote-shell.cmd` 与 `.js` 写入 **09:22:57**（2.4.34 的 `apply()`）。

⚠️ 本轮新踩的两个探针坑：
- **`curl.exe` 在 PowerShell 下 `-d '{"id":"…"}'` 会被吞引号**，服务端回 `request body is not valid JSON`（不是接口问题）；
  改用 `--data-binary "@<UTF-8 无 BOM 文件>"`。
- **方法级回包是 `{"ok":true,"value":{…}}` 信封**：判断成败要读 `value.ok` / `value.error`，只读外层 `ok` 会把
  「未找到远程工作区」误判成成功（与 §0 已记录的"直接读 body.workspaces 得到 0 个工作区"同源）。

1. **新字段上线（#28）**：`getPrefs` 返回 `defaultSyncPaths` / `defaultSyncExclude` / `defaultSyncMaxBytes`
   （升级前同一接口只有 `nodePath` / `writeBackFailure` / `writeBackFreshness` 三个字段 —— 这是区分新旧构建最干脆的判据）。
2. **工作区同步范围写入且落盘**：对 `wmvcf2fqxqjr9` 发
   `updateWorkspaceGuards {writeBack:true, writeBackExclude:["_patch/"], syncPaths:[".dsh","docs"," .dsh "], syncExclude:["data/","*.log",""], syncMaxBytes:"1 GiB"}`
   → 回读 `syncPaths:[".dsh","docs"]`（`" .dsh "` 被 trim 且**去重**）、`syncExclude:["data/","*.log"]`（**空串被丢**）、
   `syncMaxBytes: 1073741824`（`"1 GiB"` 解析）；`listWorkspaces` 二次请求同值（不是回显入参）；
   `cordis.patch.yml` 的 workspaces 段同步出现 `syncPaths:` / `syncExclude:` / `syncMaxBytes: 1073741824`。验证后已还原 `[] / [] / 0`。
3. **全局默认往返**：`savePrefs {defaultSyncPaths:[".dsh","docs"], defaultSyncExclude:["data/"], defaultSyncMaxBytes:"512MB"}`
   → 回读 `512000000`；`getPrefs` 独立回读一致；磁盘出现 `defaultSyncPaths` / `defaultSyncExclude` / `defaultSyncMaxBytes` 三行。验证后还原为空。
4. **新工作区继承默认（#28 第 2/3 条）**：默认非空时 `createRemoteWorkspace {profileId, remotePath}` **不传** sync 参数
   → 新工作区拿到 `.dsh,docs / data/ / 512000000`；随后 `deleteWorkspace` 清理干净（镜像目录一并消失，工作区数回到 3）。
5. **显式参数优先于默认**：同一默认下 `createRemoteWorkspace {…, syncPaths:["only-this"], syncMaxBytes:1048576}`
   → 新工作区 `["only-this"] / 1048576`（未被默认覆盖）；已删除。
6. **负向控制**：未知工作区 → `value.ok:false`「未找到远程工作区」；`savePrefs {whatever:1}` → `value.ok:false`「没有可保存的字段」；
   `syncMaxBytes:"乱填"` → 归 **0**（不是 NaN，也不报错）。
7. **最终状态**：3 个工作区全部 `syncPaths: []` / `syncExclude: []` / `syncMaxBytes: 0` / `writeBack: true`（与验证前逐字段一致），
   磁盘 `defaultSyncPaths: []` / `defaultSyncExclude: []` / `defaultSyncMaxBytes: 0`。

有意**未做**的两项：① 没有真跑 `syncDown` / `syncUp` —— 那会把远端内容覆盖进镜像、可能冲掉本地未推送的改动，而同步端点本身是
2.4.20 起的既有能力（`tests/sync-safety.test.mjs` 覆盖）；② 没有截图 UI —— GUI 需要 `dsh web` 打印的带 token URL，但客户端 bundle
与 npm 包**逐字节一致**，且 `tests/settings-sync-scope-ui.test.mjs` 断言了控件、弹窗、按钮与中英文案。

### 2.4.33 真机验证实据（2026-10-17 重启后，运行中宿主）

方法同上（直接打 `http://127.0.0.1:50311/sidebar/api/*`，`x-requested-with` 头 + 计时）。重启实据：`dsh-remote-shell.cmd` mtime **19:58:17**（2.4.33 的 `apply()`）。

远程工作区 = 超算登录节点（高延迟公网链路）+ 大仓库（两个自带 `.git` 的 Julia 检出，zfs 网络盘）。对照基线是 2.4.32 同机同仓的测量：

1. **git.status（主要痛点）**：同仓库立即重取 **20-23ms**（5s TTL 缓存命中，0 SSH 往返）—— 原来每次 1.6~3.7s；真仓库（`XCALibre-latest`）TTL 过期重算 **1.2~3.0s**（zfs 负载波动；脚本已不再做两次全仓 numstat 扫描）。仓库根非 git 仓库 → 正确返回 `isRepo:false`（其 1.8~3.3s 耗时是 git 在网络盘上向上走查 `.git` 的固有成本，非脚本开销）。
2. **文件通道不再被 git 阻塞**：git.status 计算期间并发探测 `fs.trees`/`fs.read` 全部 1~30ms 返回（专用 `profileKey|git` 会话生效；2.4.32 时文件请求要排在慢 git 后面）。
3. **fs.read**：热缓存 29ms；TTL 过期后真实传输（压缩通道）**126~286ms**（~10-50KB 文本，2.4.32 同文件 ~150-173ms）。
4. **fs.trees**：冷列举（treeCache 未命中的深目录）108ms/层，热 1ms。
5. **非仓库/不存在的目录 → `isRepo:false`**（2.4.32 已修，回归确认仍在）。

### 2.4.31 真机验证实据（2026-10-16 重启后，运行中宿主）

方法：直接向运行中的宿主打 HTTP（`http://127.0.0.1:19387`），不采信插件自身的任何"已完成"输出；
远端证据用**我自己的 ssh 客户端**（凭据只从 `<profile>` 工作区的 `.remote-ssh.json` 读，不外显）。

1. **#27 修复**：`fs.tree {sessionId:"",path:""}` → **200**，`value.path` = 主目录、137 个条目（升级前同请求 → 400 `path 为必填项`）。
2. **反向控制**（放行面没被放大）：`fs.read` 空 path → 400、`fs.write` 空 path → 400、`fs.tree` 相对路径且无会话 → 400 `无法解析相对路径`。
3. **本地 `fs.readPage`**：159,934 字节文件 → 2 页（追踪 0→130783→159934），拼接后与原文件**逐字节相同**；`offset=size` → 空页 + `eof` + `nextOffset=size`；目录 → 400 `is a directory`；空 path → 400（未照搬 `fs.tree` 的空路径语义）；不存在 → 400 `cannot read`。
4. **接管身份判定**：`sessionId` 为空时上游实现会先因 `sessionId` 缺失报错 —— 上述请求返回 200，即证明处理者是本插件的分支，而不是上游。
5. **远端 `fs.readPage`（决定性证据）**：临时注册一个工作区指向远端 396,000 字节文件（**本地镜像里没有这个文件**）→ 4 页（0→130977→261954→392931→396000），拼接后 sha256 与远端原件一致（`a48c5a36…`），`size`/`mtimeMs` 来自远端 stat；**只在本地镜像存在的文件 → 400**（证明没有回落读镜像）。验证后临时工作区已用 `deleteWorkspace` 删除、远端临时目录已 rm、注册工作区数回到验证前的 2 个。
6. **顺带验证孤儿镜像守卫（2.4.29）仍在生效**：手工把未注册目录放进镜像根，请求被明确拒绝（"位于远程工作区镜像目录下，但它不属于任何已注册的远程工作区…"），没有在镜像上执行任何操作。

探针写法注记（踩过一次）：`/remote-ssh/api/*` 必须带 `x-requested-with` 头；其 HTTP 返回是 `{"ok":true,"value":{…}}` **信封**，
直接读 `body.workspaces` 会得到 undefined 并误判成"0 个工作区"（`fs.*` 同样是 `value` 信封）。
### 端点接管清单（截至 2.4.44）

- **2.4.59 接 better-sidebar 0.36.0 的 3 个端点**：`fs.realpath`（fs exact 路由 10 → 11）、`git.repositories` / `git.publish`（`GIT_METHODS` 22 → 24；0.34.0 的 `git.init` / `git.commit-info` 已在 2.4.57 接管，20 → 22）。`git.repositories` 的远端发现始终以**会话工作区根**为准（客户端带的已选中 `repoRoot` 不缩小范围）。详见 §2.4.59 发布实据与 CHANGELOG [2.4.59]。
- **2.4.43 无新增/变更路由**：两项修复都在工具层与连接层（取消信号、askpass 落点），HTTP 端点与 output schema 均未变，路由数仍为 **32**。

- **2.4.37 – 2.4.39 期间无新增/变更路由**：三版只改内部逻辑与客户端渲染（角标认行方式、id 漂移自愈、壳层删区联动）；2.4.39 的联动挂在 `workspaceRegistry.delete` 服务方法上，不是 HTTP 端点，`getPrefs` 只是多回一个 `deleteSync` 字段。
- **2.4.42 接 better-sidebar 0.28.2 的 `git.history`**（提交图分支数超上限时的分页历史兜底）：上游 0.28.2 在 `git.graph` 之外又加了一个碰仓库的端点，未接管时远程工作区会拿本地镜像列历史 —— `upstream-drift` 2026-11-02 报红报的就是这一项（`sidebar-0250` 的 C9 对拍 `缺: git.history`）。实现与 `git.graph` 同形但指纹口径不同：**全量 `for-each-ref`（不限 heads/remotes）+ HEAD + shallow 边界文件**的 sha256，`graph-stale` 409 / `graph-limit` 400 复用同一组错误码。远端那段 sh 有独立验证：`node scripts/verify-remote-history-script.mjs`（WSL 真 sh + 真 git，25 条；与 `verify-remote-status-script.mjs` 同套路 —— 假 SSH 出口只能验数据流，验不了 POSIX 正确性）。
- 本插件以 `kind: "exact"` 接管 **32** 条路由（`/sidebar/api/fs.*` + `/sidebar/file` + `git.*`）：2.4.28 接 better-sidebar 0.25.0 的 6 个，2.4.31 接 0.26.1 的 `fs.readPage`，2.4.32 接 0.28.0 的 `git.graph`，2.4.42 接 0.28.2 的 `git.history`。**2.4.35 / 2.4.36 无变化**（#29 的读影子层是**进程内**包装 `ctx.fs`，不是 HTTP 路由；2.4.34 的 #28 只给已有端点 `updateWorkspaceGuards` / `createRemoteWorkspace` / `getPrefs` / `savePrefs` 加了字段并复用 `syncDown` / `syncUp`，同样没有新增路由）。
- `fs.readPage`：5 MiB 以上文件的只读分页预览，**128 KiB/页、页尾回退到最后一个换行**、整页无换行时原样返回，返回 `{kind,text,offset,nextOffset,eof,size,mtimeMs,encoding}`（字段名取自上游，消费方是上游预览面板，不能自创）。远端分支一次 SSH 往返取 `size/mtime` + 该页字节（`tail -c +N | head -c 131072 | base64 -w0`），**回退与解码在本地做**；失败映射成上游同款 `400 fs-error`。`path` 必填。
- 上游升级后先跑 `tests/sidebar-0250-endpoints.test.mjs`：它会列出「本插件未接管的上游端点」并对拍文件名校验等纯函数语义。上游重构（如 0.26.1 把单段名检查拆成 `assertSingleSegmentName`）会让上游沙箱抽取失败 —— 此时补抽对应函数即可，**不要**把对拍降级成「跳过」或放宽比较。

### 容易踩的坑

1. **行尾**：本仓 `core.autocrlf=true`，`git stash`/`git checkout`/`git show >` 都可能把 `lib/index.js` 变成 CRLF；而多个测试用含 `\n` 的标记切片源码，换行被改写会**整文件抛错**（不是断言失败，是异常，会掩盖同一文件里其它断言）。改完 `lib/` 下的文件后核一下「CRLF 行数应为 0」，或后续加 `.gitattributes`（`*.js text eol=lf`）一次性消除。注意 `README.md`/`README_EN.md` 本身就是 CRLF，改这两个文件要按它们自己的行尾写。
2. **断言要能在坏状态下报红、而不是抛错**：`r.body.value.xxx` 这种直接解引用在失败路径上会抛 `TypeError`，把后面所有断言一起吞掉（只有变异控制才暴露得出来）。统一写 `!!r.body.value && r.body.value.xxx === …`。
3. **不要往仓库里提交日期命名的目录/会话产物**（2026-10-17 用户明确要求）：一次性审计/验证脚本若值得保留，进 `scripts/` 并用描述性文件名（如 `scripts/verify-remote-status-script.mjs`），CHANGELOG 引用规范路径；不值得保留的留在仓库外。2.4.33 曾把 `audit-2026-10-17/` 提交进仓库，同日整改挪到 `scripts/`。

4. **插件设置只落在 `cordis.patch.yml`，且宿主会整份重写**：远程工作区条目/连接配置/全局默认同步范围都在 `<DSH_HOME>/profiles/<profile>/cordis.patch.yml`（**不是** `settings.json`）。宿主重启时常把整份文件重写一遍，所以手改文件很可能下次启动就被覆盖；要改走插件 API / 设置面板。排查"设置到底写没写进去"必须读这个文件。
5. **壳层删除工作区不经过插件 API**：壳层「删除工作区」只调 `workspaceRegistry.delete(id)`（`dsh-api-workspace-controller`），任何"只在自己 API 里删条目"的实现都会留孤儿条目（issue #32）。2.4.39 起靠挂接该方法联动清理，自检位是 `getPrefs` 返回的 `deleteSync`；若某天宿主把服务实例冻结或换实现，该字段会变 `false` 并打 warn，那时删区要手动清条目（宁可退化也不要静默丢配置）。

6. **`role("secret")` 的字段在运行时读不到（2026-10-25，PR #33 的根因）**：settings schema 里标了 `.role("secret")` 的字段，
   `settings.describe({ redactSecrets: true })` 读出来就是空串 —— 而插件拼 `sshpass -p …` 正是从这次读的结果取 `p.password`，
   于是"密码认证"从 v1 起就没有任何可用路径，表现是连接挂到 120 s 超时、**没有任何报错指向口令**。纪律：
   **运行时取明文用 `redactSecrets: false`，对外出口（HTTP API / 模型工具）必须自己剥**；2.4.40 起 `listProfiles` / `saveProfile` /
   `deleteProfile` / `remote_ssh_profiles` 一律只回 `passwordConfigured: true|false`。新增字段/出口时照此办理，
   别把"脱敏"责任留给读取侧。

7. **「接口存不存在」不能当 API 代际判据（2026-10-27，issue #34）**：settings 在 0.1.5 / 0.1.6 上
   **两套接口同时在**（`register()` + `configure/describe/update`），但 entry 命名空间尚未注册。
   只看接口存在性 → 误判成新版 → 读恒空、写抛错，功能整块静默失效（用户只看到「列表是空的」）。
   纪律：**判据要问「这条路现在真的能用吗」，而不是「这个方法存在吗」** —— 我们能探测就探测
   （`describe()` 里有没有本插件命名空间），探测失败时退到保守的旧路径；迁移期两条路都保留、都带
   兜底（`register()` 抛错退只读 config + 一行 warn，而不是让 `apply()` 抛错导致插件不加载）。

### 路径归属规则（2.4.30 起，issue #26）

fs 处理器**不再用会话 cwd 决定"这次请求走不走远端"**，而是逐条判每个请求路径（`payload.path` 与 `payload.paths[]`）的归属：

| 请求路径形态 | 归属 | 走向 |
| --- | --- | --- |
| 已注册远程工作区镜像成员 | `mirror` | 远端；剥镜像前缀拼**工作区根**（`remoteBase` 必须是根，不能是更深路径） |
| 目录自带 `.remote-ssh.json`（未注册但自描述） | `self-described` | 远端；基准就是该目录（2.4.x 旧行为） |
| `/...`（posix 绝对路径，且不是镜像成员） | `remote-abs` | 远端且**原样下发**（唯独这条会排除镜像成员 —— DSH 跑在 Linux 上时镜像路径本身就是 `/...` 形态） |
| 盘符 / UNC，含 `C:foo` 这种盘符相对 | `local` | **本地**，即使会话在远程工作区 |
| 相对路径 | `relative` | 按会话 cwd（远程会话 = 镜像根） |
| `~` 开头 / 空 | `tilde` / `empty` | 保持原有明确报错（不给 `~` 做展开） |

两条附加守卫：镜像根之下、但不属于任何已注册工作区的路径 → `400`（2.4.29 起，绝不在镜像上读写）；同一次请求里混用本机路径与镜像/远端路径 → `400`（猜一侧会让另一侧被静默忽略）。

**刻意保留、需要知道的两点**：① **本地会话**打开镜像成员路径仍走**远端**（镜像不是事实来源）；② 远端会话里的**相对路径**是**工作区相对**（相对镜像根），不是本机进程 cwd 相对。`localToRemote()` 的契约是"入参必须是本地镜像路径"，兜底命中会打 `warn`（2.4.30 起）—— 命中即说明上游分类漏了，别再调回 `debug`。
8. **`withTimeout` 必须「先 reject 再 onTimeout」；取消绝不回退重跑（2026-11-03，issue #35 的测试抓出的真 bug）**：`onTimeout` 会
   `terminate` 子进程 / `close` 会话，被它顺带 settle 的 `done` / `exec` 可能抢在 race 之前落地，把「超时/取消」误报成「命令自己失败了」
   （`tests/cancel.test.mjs` 的 F2/F8 就是抓这个的）。另外**取消绝不能回退一次性连接**：那条回退是「会话挂了」的自动重连，
   用它处理取消等于把用户刚停掉的命令再执行一遍（与 issue #5「超时不重试」同一条不变量）。
9. **Windows OpenSSH 用窄字符路径启动 askpass（2026-11-03，issue #36）**：`SSH_ASKPASS` 路径含非 ASCII（中文用户名 → `%USERPROFILE%`
   与 `%TEMP%` 都非 ASCII）时助手根本不会执行，ssh 发**空口令**、服务端只回 `Permission denied`。复现不需要 sshd：
   `ssh-keygen -t ed25519 -N pass1 -f key` 之后用 `SSH_ASKPASS=<路径> SSH_ASKPASS_REQUIRE=force RSSH_ASKPASS_PW=pass1 ssh-keygen -p -f key -N pass2`
   —— 失败时就是 `CreateProcessW failed error:2` + `ssh_askpass: posix_spawnp`。纪律：**任何交给外部进程的可执行路径都要先校验纯 ASCII**
   （2.4.43 的 `isAsciiAskpassPath()`），并给出 `DSH_REMOTE_SSH_ASKPASS` 这样的显式覆盖口；落点写不进去时要**抛明确错误**，
   不能让下游用一个空凭证去撞 `Permission denied` 再把用户引向错误方向。

10. **测试里不要写死仓库绝对路径（2026-11-03，2.4.44 的 CI 报红）**：本机全绿 ≠ CI 全绿 —— 把仓库根写成
   `F:/MyAIProject/...` 后，GitHub Actions 上该文件直接 **CRASH**，而 `tests/run-all.mjs` 的汇总把它记成
   「1 个文件有问题」，**「结果: N 通过, 0 失败」仍然显示 0 失败**，只看最后一行会以为通过。纪律：仓库根一律
   `fileURLToPath(new URL('..', import.meta.url))`（或至少 `new URL('..', import.meta.url).pathname`），
   推送后扫一眼 run 日志里的「有问题的文件 / [CRASH]」段。

## 1. GitHub 连接机制（如何工作的）

**认证链路**：`git push origin main` → git 调 credential helper → gh CLI 提供 token。

- `~/.gitconfig` 中由 `gh auth setup-git` 写入：
  ```
  [credential "https://github.com"]
    helper = !'C:\Program Files\GitHub CLI\gh.exe' auth git-credential
  ```
  （gist.github.com 同理）
- 系统级兜底：`E:/Program Files/Git/etc/gitconfig` 的 `credential.helper=manager`
  （Git Credential Manager）。
- 令牌本体存于 Windows 凭据管理器（keyring），**永远不要**打印/复制到明文文件。
- 验证命令：`gh auth status`（应显示 ✓ Logged in，Active account: true，
  Git operations protocol: https）。

**git 身份**：
- 全局：`user.name=zhangfengshun`、`user.email=zhangfsh2020@163.com`
- 本仓库覆盖：`user.name=ZhangFengshun`、`user.email=zhangfengshun21@mails.ucas.ac.cn`
  （提交前用 `git config user.name / user.email` 确认走的是仓库级配置）

**gh 附加能力（历史会话已实际用过）**：
- `gh repo fork --clone=false` + `gh pr create`：向 awesome-dsh-plugin 投稿
  （PR #4268，条目 `data/plugins/zhangfengshun__dsh-remote-ssh.yml`，category: remote）
- `gh repo edit --add-topic dsh-plugin`：仓库已加 `dsh-plugin` topic
- `gh api` 可用（token 含 admin:public_key，可临时注册测试 SSH 公钥，用完即删）

**故障排查**：若 push 突然要求输密码 → `gh auth status` 看登录是否失效；
重登录用 `gh auth login`（浏览器 OAuth 或粘贴 gho_ token），然后 `gh auth setup-git`。

## 2. npm 发布机制

- 认证：`%USERPROFILE%\.npmrc` 中的
  `//registry.npmjs.org/:_authToken=npm_***`（值不外泄）。
- 校验：`npm whoami` → `zhangfengshun`；失效表现为发布时 **401**。
- **token 更新流程（历史做法）**：用户在聊天里给出新 token →
  用 PowerShell 正则替换 `.npmrc` 中该行 → `npm whoami` 验证。
  ```powershell
  $npmrc = "$env:USERPROFILE\.npmrc"
  $lines = Get-Content $npmrc
  $lines = $lines -replace '^//registry\.npmjs\.org/:_authToken=.*$', '//registry.npmjs.org/:_authToken=<新token>'
  Set-Content -Path $npmrc -Value $lines -Encoding ascii
  npm whoami
  ```

## 3. 标准发布流程（历史会话沉淀，每条线都验证过）

```powershell
cd F:\MyAIProject\RemoteSSH\dsh-remote-ssh   # 2026-10-17 从桌面 temp\ChatGPTProProject 迁移到此
# 0. 改前先跑基线、改后再跑一次：npm test（= node tests/run-all.mjs 聚合运行器）
#    本机基线：28 文件 / 1469 通过 / 0 失败，约 7~14 秒。判定口径要看清：
#      FAIL / CRASH → 红；而**整文件跳过（0 断言）单列为 SKIP 并打印原因** —— 只看一个绿勾会被骗，
#      例如 CI 上没有 WSL：unicode-names 整文件跳过（31 条）+ wrapper-terminal 少 5 条 → 1433。
# 0b. push 之后 GitHub Actions 自动再跑一遍（已上线，2026-10-16 起为绿）：
#    · workflows/tests.yml —— windows-latest + Node 22 + 钉版上游 0.26.1（升 0.28.2 需 gh token 有 workflow scope）
#      + 运行时依赖 yaml/schemastery；
#    · workflows/upstream-drift.yml —— 每周一 03:00 UTC 用 @latest 跑：**它红了就是上游发了新端点**，
#      按「升级 better-sidebar 后必做对拍」接管，别改断言让它变绿。
#    两个坑（都踩过，已写进工作流注释）：
#      ⓐ 改 .github/workflows/* 不能用 origin —— 它是 OAuth App token，没有 workflow scope，
#         GitHub 直接拒收（refusing to allow an OAuth App to create or update workflow ...）。
#         改用 SSH 推：git push git@github.com:ZhangFengshun/dsh-remote-ssh.git main
#         （或先 gh auth refresh -h github.com -s workflow 解锁 token）。
#      ⓑ CI 上没有 DSH_PROFILE_DIR，而测试是按目录去找真实依赖的 → 缺 yaml / schemastery 时
#         module-load 6 条红、settings-compat 直接抛「找不到依赖: yaml」，**看着像代码回归**。
#         工作流里已显式装齐。本地要复现 CI 环境必须先 Remove-Item Env:DSH_PROFILE_DIR，
#         否则会被本会话的 DSH_PROFILE_DIR 兜底，永远复现不出来。
# 0c. 历史 tag / Release 补档（2026-10-16 补 v2.4.18 时走通的路径）：
#     ⓐ 先找**发布提交**：git log --all -S'## [<版本>]' -- CHANGELOG.md
#        （2.4.18 → 3e65aa0。注意 -S 搜 package.json 的 "version": "<版本>" 这次**没搜到**，
#         所以别只信一种找法 —— 提交信息 + CHANGELOG 段 + 时间线一起看）
#     ⓑ **先核对再打 tag**：下载 npm 上那一版（registry 的 <版本> 级 URL 取 dist.tarball），
#        用 git hash-object <解包后的 lib/index.js> 与 git rev-parse <提交>:lib/index.js 比 blob，
#        相同才说明这个提交就是当初发出去的那份（package.json 的 version 也要一致）。
#     ⓒ git tag -a <版本> <提交> && git push origin <tag>（tag 走 origin 即可，不碰工作流文件）
#        gh release create <tag> --notes-file <正文> **--latest=false**
#        ← 少这个参数会把 Latest 抢到旧版本上；建完必须独立核对：
#          gh api repos/<owner>/<repo>/releases/latest --jq .tag_name  仍是新版本。
# 1. 改代码 + 升 package.json version + 更新 CHANGELOG.md（版本段 + 修复/性能数据）
# 2. 提交 + 推送 + 发布（一条命令串行）：
git add -A
git commit -m "2.3.x: <一句话说明>"
git push origin main
npm publish            # 注意坑 6：本账号的发布会走 registry 侧 staged publish，"输出成功"≠"已公开"
# 2b. 发布后确认（必做，不要只看 npm view version —— packument 有缓存、会滞后几分钟）：
#     版本级 URL 返回 200 才算真的公开 →  curl https://registry.npmjs.org/<scope>%2F<pkg>/<版本>
#     再核对 dist-tags：npm view <pkg> dist-tags        （latest 应指向新版本）
#     最后回下载对比：npm pack <pkg>@<版本> 的 sha1 应等于 npm publish 输出里的 npm notice shasum
# 3. （可选）校验 npm 包内容：npm publish --dry-run
# 4. （可选）本地 pack 与 registry shasum 一致性核对（npm pack --dry-run --json vs
#    registry dist.shasum）
# 5. 装入 desktop profile：
dsh plugin --profile desktop add @zhangfengshun/dsh-remote-ssh@<版本>
```

### 已知坑（全部在历史会话中踩过并解决）

1. **`minimumReleaseAge` 供应链策略（2026-10-04 实测：窗口 = 24 小时，不是几分钟）**：
   刚发布的新版本走**应用内插件管理器**安装会被 pnpm 拦下：
   `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION  <pkg>@<ver> was published at <ISO>, within the
   minimumReleaseAge cutoff (<ISO>)`。两处证据与结论：
   - 策略窗口从日志里的 cutoff 反推 = **发布时刻 − cutoff = 24h**（导出 2.4.19 时读
     `<profile>/.plugin-manager/logs/<operation>/pnpm.log` 看到 cutoff 恰为检查时刻前 24 小时；
     历史上 2.4.16 也在同一窗口内被拦）；
   - 它验证的是 **lockfile 里所有 entries**（"Verifying lockfile against supply-chain policies
     (N entries)"），所以不是"只挡新包"，而是"锁文件里出现未满 24h 的版本就整体拒绝"；
   - **桌面 profile 是 pnpm 工程**（`<profile>/package.json` + `pnpm-lock.yaml` + `pnpm-workspace.yaml`，
     `nodeLinker: hoisted`，`autoInstallPeers: false`），应用内插件管理器其实就是在这个目录跑
     `pnpm add <pkg>@<ver>`（日志可见）；它用的是 **pnpm 11.8.0 + store
     `%LOCALAPPDATA%\pnpm\store\v11`**，与本机 CLI 的 pnpm（10.x / store v10）**store 不同** ——
     拿 CLI pnpm 直接 install 会要求"清空并重建 node_modules"
     （`ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`，非 TTY 下被拒），**不要照做**（会牵连 profile 里
     其它插件）。
   - 想立刻用上新版本：**就地更新**（把 registry 上该版本 tgz 解出的 `package/*` 覆盖到
     `<profile>/node_modules/<pkg>/`，并同步 `<profile>/package.json` 的依赖号）。这条路径不经过 pnpm，
     因此不受 24h 窗口限制；代价是 `pnpm-lock.yaml` 会暂时落后一版 —— 等窗口过去后由管理器安装自动收敛。
     备份放 `%USERPROFILE%\.dsh\packages\_hotfix-backup\profile-desktop-<时间戳>\`。

2. **npm notice 打到 stderr**：PowerShell 会把它包成 NativeCommandError 红字，
   但发布实际成功——以输出里 `+ @zhangfengshun/dsh-remote-ssh@x.y.z` 和
   `npm whoami` 为准，不要被红字吓到。判断成功可
   `npm publish 2>&1 | Select-String -Pattern "version:|\+ @zhangfengshun"`。
3. **LF→CRLF 警告**：`warning: in the working copy of '...', LF will be replaced by
   CRLF` 无害，忽略。
4. **发布前必查 `files` 字段**：package.json 的 `files` 白名单决定 tarball 内容，
   历史上有一次漏了 README_EN.md（2.1.7 补上）。发布后用 dry-run 输出核对文件清单。
5. **版本号一致性纪律**：commit message 以版本号开头（如 `2.3.9: pin ssh to
   System32 OpenSSH...`），CHANGELOG 顶部同步加同版本条目；npm 与 git 必须同时
   走到同一版本，否则后续排查对不上。
6. **registry 侧 staged publish（2026-09-29 发布 2.4.18 时踩到，会误判"发布失败"）**：
   本账号（2FA 开启、token 为 `npm_…` 细粒度令牌）的 `npm publish` 由 registry **暂存**受理，
   npm 照常打印 `npm notice version: x.y.z` 与 `+ @scope/pkg@x.y.z` 并以 0 退出，但版本**不会立刻公开**：
   - 立刻查会看到旧版本（`npm view version` 仍是上一个版本，packument 缓存 + 暂存未推广），
     于是很容易以为发布失败；
   - 重发同一个版本会得到 `npm error code E409 409 Conflict - PUT … Cannot publish over
     previously staged version "x.y.z"`（**不是**权限问题，也不是版本号被占用）；
   - `GET https://registry.npmjs.org/-/stage` 与 `npm stage list` 在本机可能显示为空（本地 npm 11.10.0
     **没有** `stage` 子命令；`npm stage list/view/approve/reject/download` 属于 **npm 12+**，
     可用 `npx -y npm@12 stage …`，注意会打 `EBADENGINE` 警告：npm 12 要求 node ^24.15.0，本机 24.13.0）。
   实测（2.4.18）：第一次 `npm publish` 报成功但 registry 无此版本；重发报 E409；**约 8 分钟后
   `https://registry.npmjs.org/@scope%2Fpkg/2.4.18` 返回 200、`dist-tags.latest` 跟上** —— 即暂存件被
   推广为正式版本，**无需重新发布**。结论：**发布后先用"版本级 URL"确认，别急着重发**；
   重发只会得到 409。真正需要人工介入（OTP/网页批准）时，npm 会明确要求 one-time password。
   - **2026-10-16 发布 2.4.31 复现同一现象，并定位到"误判来源"**：`npm publish` 报成功（`+ @scope/pkg@2.4.31`）后
     **`npm view <pkg>@2.4.31` 连续 11 次（约 3.5 分钟）都返回 E404，`npm view version` 也仍是上一版** —— 因为 `npm view` 读的是
     **本地 packument 缓存**。同一时刻 `curl.exe -s -o body -w "%{http_code}" -H "Cache-Control: no-cache"
     https://registry.npmjs.org/<scope>%2F<pkg>/2.4.31` 已返回 **200**、`dist-tags.latest` 已指向 2.4.31（发布到可见约 4 分钟）。
     结论：**核对一律用带 `Cache-Control: no-cache` 的 curl 直连注册表，不要用 `npm view`**（它会让你以为发布失败而重发，重发只会得到 409）。

7. **改文档/版本号一律用编辑器工具，不要用 PowerShell 做文本往返（2026-10-11 踩到，一次废掉两个 README）**：
   本机 DSH 的 `pwsh` 工具实际是 **Windows PowerShell 5.1**（`5.1.26100.9568`），它的
   `Get-Content -Raw` **对没有 BOM 的文件按 ANSI 代码页（中文机器 = GBK）解码** —— 仓库里所有
   `.md`/`.json` 都是 **UTF-8 无 BOM**，于是 `Get-Content -Raw` → `-replace` → `Set-Content -Encoding utf8`
   这条"顺手改个版本号"的链路会把整篇中文读成乱码再写回：README.md / README_EN.md 全篇变
   `锛?鈥?馃`，还额外带上 BOM（BOM 对 npm 无害，但**对裸 `JSON.parse` 的宿主是致命的**）。
   纪律：
   - 改文件用编辑器工具（`edit`/`write`，它们按 UTF-8 处理且有版本守卫）；**需要脚本批量替换时，
     显式指定编码**（`Get-Content -Encoding UTF8` / `Set-Content -Encoding UTF8NoBOM`，PS 5.1 写
     无 BOM 得用 `[System.IO.File]::WriteAllText($p,$t,(New-Object System.Text.UTF8Encoding($false)))`）。
   - **改完必须核验**：① `git diff --stat` 看改动行数是否离谱（整篇重写 = 编码事故的信号）；
     ② 文件头 3 字节不是 `EF BB BF`；③ 抽查是否出现 `锛|鈥|馃` 这类乱码样本。
   - 出事后**不要手工修补**：`git checkout -- <文件>` 回到 HEAD，再用编辑器重做那几行改动
     （本次 README 的两行改动就是这么重做的，实测 30 秒恢复干净）。

## 4. 归档会话的读取方法（以后还想翻历史）

```powershell
# 会话存于 <DSH_HOME>\sessions\<工作区目录>\<session-id>\session.jsonl.zstd
# DSH_HOME = C:\Users\Administrator\.dsh
zstd -d -f <file>.zstd -o out.jsonl   # zstd 位于 E:\ProgramData\anaconda3\Library\bin
```

- 本项目相关会话的目录名由**当时的 cwd** 派生（`C:\...\ChatGPTProProject` → `--C-Users-Administrator-Desktop-temp-ChatGPTProProject--`）。
  历史会话仍在该目录下：`session-d5dc5130`（主维护会话，2.1.7→2.3.9 全部发布史）、
  `session-996c0822`（AgentTeams 工程师子会话，含 awesome 投稿全过程）。
  **2026-10-17 仓库迁移到 `F:\MyAIProject\RemoteSSH\dsh-remote-ssh`**，此后从新路径起的会话会落在
  新的目录名（`--F-MyAIProject-RemoteSSH-dsh-remote-ssh--`）下；查老会话仍去老目录找。
- 每条 JSONL 行是一个事件；`assistant/message` 里的 reasoning 字段含当时的决策过程。

## 5. 维护备忘

- **📦 「在开发机上能解析」≠「官方打包形态能解析」（2026-10-12，issue #23 第二轮，最值得记的一条）**：
  2.4.24 用 `process.execPath` / 同目录 node 等五条候选修 wrapper 的 node 解析，本机实测通过、测试也过，
  但**官方打包版上五条全落空** —— 举报人对着产物逐条核对：主进程 `execPath` 是 `DeepSeek Harness.exe`、
  `DSH_DESKTOP_NODE_EXECUTABLE` 不在子进程环境里、同目录无 node。教训有两条：
  （a）**验收要造出目标形态的进程画像**，而不是只跑本机的真实值 —— `tests/wrapper-terminal.test.mjs`
  场景 11 现在就是这样：伪造 packaged Desktop 的 `execPath` + 清掉环境变量 + 无同目录 node，
  再断言兜底候选能解析到**真实存在**的文件，并留一条负向控制（全都不可用 → 空串 + 回退 PATH）。
  （b）**结论的措辞要跟代码能交付的范围对齐**：2.4.24 的 CHANGELOG/README 写了"不再依赖 PATH"，
  这对打包版是过强的 —— 2.4.25 把话收回来，并明确"在官方给出稳定 runtime 入口之前，插件侧到此为止"。
  CHANGELOG 里已经写下的过强结论，**要在下一版显式更正**，不能悄悄改文档了事。
  （c）2.4.25 加的两条兜底（⑥ `%DSH_HOME%\dsh-runtimes\*`、⑦ `<安装目录>\resources\runtime\*`）在
  **两台机器上都命中⑦、不是⑥** —— 插件所在进程的环境里**没有** `DSH_HOME`，所以⑥落空（DSH_HOME 是给
  子进程/终端设的，不是宿主主进程的）。⑦ 依赖"进程可执行文件旁边就是运行时"这个**安装期事实**，比环境变量稳，
  排序不该反过来。举报人还实测了：`…\resources\runtime\` 下有 `bin`/`cli`/`office-skills`/`pnpm`/`primary-runtime`
  **五个目录，只有 `primary-runtime` 含 node** —— 所以"探测该层 + 逐候选 `existsSync` 验证 + 实例名不写死"
  是必需的，硬编码任何实例名都会在下一次改名时脆掉。
- **⚖️ 覆盖类护栏的默认值：按代价不对称来定，并且必须留"作废"通道（2026-10-12，issue #24 护栏 B）**：
  写回前检查远端是否被改过（记录 `size:mtime`，不一致就不推、只报告）。定这条护栏时的几个判断可复用：
  ① **默认开** —— 漏报一次 = 远端内容被静默覆盖（不可逆），误报一次 = 模型多走一步 `remote_ssh_push`（可恢复）；
  ② **只在远端自己的时间轴上自比**，绝不与本地 mtime 比（跨机时钟偏移、tar/base64 重写让两边不可比）；
  ③ **"读不到"必须放行**（`stat` 失败/ssh 抖动归为"状态未知"，只留日志）—— 否则 flaky 连接就变成了拦截器；
  ④ **记录要能被显式操作作废**（`remote_ssh_push` / `remote_ssh_sync` 成功、以及显式写远端之后清记录），
  否则护栏会从"保护"变成"永久封锁"；⑤ 判据抽成纯函数（`freshnessVerdict`）单独测三态，而不是埋在 `apply()` 里。
- **🔌 新设置字段的"可达性"清单（2026-10-12，issue #24 第二轮举报人指出）**：加了设置字段但没进设置面板，
  对普通用户等于不存在（#23 的场景恰恰是"终端打不开、最需要自救"的那批人）。加字段时逐项过：
  `PrefsSchema`/`WorkspaceSchema` → **三个 settings face 的 `read()` 都要回它** → 写入口（`updatePrefs` 在三个
  face 都实现）→ 宿主端点（白名单字段）→ 客户端控件（`lib/client.js`）→ zh/en 双语键 → 测试
  （`tests/settings-ui-reachability.test.mjs` 就是这条清单的沉淀）。
  这里踩到的隐性 bug 值得单独记：`settingsFace.read()` 此前只回 `profiles`/`workspaces`，
  于是 `read().writeBackFailure` 永远是 `undefined` —— **用户把设置写成 `"log"` 也不生效，只有环境变量管用，
  而且不报任何错**。标量偏好要用 `prefsScalar`（注意 `false` 是合法取值，不能用 `||` 回退）。
- **🧾 包装脚本的每条分支都要有"实测"证据，而不是只有源码形状断言（2026-10-12，关 #23 前补测）**：
  举报人复测通过但如实标注"本轮**没有**重跑负向控制"，我这边补了三条分支的实测（PATH 里只留
  `System32` + `WindowsPowerShell\v1.0`，先确认 `where node` 退出码 1）：

  | 场景 | 期望 | 实测 |
  | --- | --- | --- |
  | 写死路径有效、PATH 无 node（正例） | 越过往后正常起步 | 退出码 **0**，真的开出了 `Windows PowerShell` |
  | 写死路径失效、PATH 无 node（负向控制） | 127 + 可操作提示 | 退出码 **127** + 那三行 `node not found` 提示 |
  | 写死路径失效、PATH 有 node（回退） | 回退成立 | 退出码 **0** |

  **踩到的坑（很容易被误读成产品 bug）**：造"写死路径失效"的副本时，我用
  `-replace 'set "DSH_NODE=.*?"'` 一次替换了**三处** —— 连 `set "DSH_NODE="`（清空那行）和
  `for /f … set "DSH_NODE=%%N"`（PATH 回退那行）也被换成了坏路径，于是脚本直接 `goto :run`
  去执行不存在的文件，得到 cmd 的 `The system cannot find the path specified` + 退出码 **3**。
  正确的做法是**只改那一行非空赋值**（按原编码读入 → `[string]::Replace` 精确替换那一行 → 按原编码写回；
  该文件是 **UTF-8 无 BOM + CRLF**）。教训：**对照实验的"注入"本身要先验证注入成功**（打印改后的文件），
  否则会把测量装置的故障当成被测对象的行为。
- **📋 尚未被"行为"覆盖的清单（据实登记，别当成已验证）**：① ~~写回桥 `writeBackFailure: "log"` 的写路径端到端~~
  —— **2026-10-12 已补（2.4.26）**：把护栏 B 的判定与处置抽成三个可注入的纯函数
  （`freshnessGuardPlan` / `applyFreshnessPlan` / `freshnessGuardCheck`），于是"log 模式被拦 → 不推送、不抛
  （工具返回成功）"从**源码形状**变成了 `applyFreshnessPlan` 的**返回值**，测试里直接断言（`fs-write-bridge`
  的 E5 段，98 → 121 条）。教训值得复用：**凡是"分支存在性"只能靠正则断言的地方，多半是这段逻辑埋在闭包里
  了 —— 把它抽成纯函数（依赖从参数进、结果从返回值出），行为断言自然就有了**；抽完接线只剩三行。
  抽的时候顺带发现一处实质缺陷：log 模式此前只记一行短提示，那份带补救步骤的长报告**只存在于被抛出的
  错误里** —— 也就是说"只报告、不推送"在该模式下退化成"连报告都没有"（改成长报告也写进日志）。
  ② 暂无。

- **🚦 DSH 0.2.0-rc.1 起的「插件兼容性门」（2026-09-28，最重要）**：harness 用插件自己声明的
  **DSH peer 版本范围**判定能否安装/激活；范围覆盖不到运行时版本时 `dsh plugin add` 直接拒绝
  （`Plugin <name>@<v> is incompatible with dsh <runtime>: peerDependencies …`），已装的 bundle 也
  **不会激活**（宿主里查不到该插件的 entry/tool），只能 `dsh plugin allow-version <pkg@ver> --dsh-version
  <runtime> --accept-risk` 逐版本豁免（官方警告可能崩溃/丢数据）。判定是**严格 npm semver**：预发布
  版本只被"元组相同且自身带预发布"的比较器接受 → **每条已验证版本线都要显式列出**，例如
  `"^0.1.0-rc.6 || ^0.1.5-rc.1 || ^0.1.7-rc.2 || ^0.2.0-rc.1"`（`dsh-cron` 用同样的写法）。
  `tests/manifest-compat.test.mjs` 用内置严格比较器守住这一点（`DSH_RUNTIME_VERSION` 可覆盖目标版本）。
  另外：运行时不再提供的客户端包要从 `dsh.client.inject` 移除（0.2.0-rc.1 起没有
  `@deepseek-ai/dsh-client-runtime`），否则客户端半边会去解析不存在的包。
- **🧪 升级前沙箱（2026-09-29 起已自动化，替代手工配方）**：内核升版前先在工作区跑
  `dsh-preupdate-sandbox\preupdate-sandbox.ps1`（默认取 `npm dist-tags.next`，并与桌面端
  nightly feed 的版本号对照）。它在**独立 `DSH_HOME`**
  （`C:\Users\Administrator\dsh-sandbox\<版本>\home`）里装候选内核 + 当前插件栈，逐个插件过
  兼容门禁、再真实启动一次自检，产出 `reports\<版本>\report.md`（PASS/BLOCKED + 逐插件结论 +
  准确的修复命令）。**豁免只写沙箱 profile，绝不写主 profile。**
  `-Upgrade <pkg@ver>` 用来验证「升级插件」这条治本路径；`-AllowRisk` 用来验证「豁免之后能不能
  起来」。**升级前还要跑 `-Stage grant`**：把目标内核需要的豁免写进主 profile 的
  `compatibility.json`（= 应用里点「接受风险」，但不需要应用能启动，带备份且幂等）——
  必须在升级**前**做，否则应用因门禁起不来时那个按钮也点不到（死锁）。该 JSON **必须 UTF-8
  无 BOM**（应用是裸 `JSON.parse`），所以用 `lib\grant-exemption.mjs` 写而不要手写/`Out-File`。
  实测结论（0.2.0-rc.2）：本插件 2.4.17 直接 OK（peer 已含 `^0.2.0-rc.1`）；
  被挡的是 better-sidebar 0.22.1（升到 0.24.1 即可，其 peer 已是 `^0.2.0-rc.1`）、
  agent-teams 0.1.21、skill-mcp-panel 2.1.2（peer 明确 `<0.2.0-0`）、dsh-cron 0.14.3。
- **🚫 cordis 的 `inject` 没有 optional：第三方 bundle 提供的服务绝不要写进 `exports.inject`（2026-09-29，issue #18）**：
  `Inject<M>` 只有两种形态 —— 字符串数组，或 `{ [K]: config|null }`（对象形态的 `null` 表示**拦截配置**，
  **不是**"可选"，`Inject.resolve()` 只产出 `{serviceName: config|null}`）。`Fiber._refresh()`（cordis 4.0.4
  `lib/index.js` L1317-1329）里 `for (const name of Object.keys(this.inject)) { if (!this._store[name]) { epoch = INACTIVE; break } }`
  —— **任何一个 inject 键对应的服务没注册，整个 fiber 就永久 pending**。前端 boot 会把 pending 的条目列出来并抛错：
  `web boot: N entr… did not activate` + `<插件>: pending (waiting for service: <服务>)`，桌面端还会弹「插件恢复」。
  实例：客户端半边曾写 `exports.inject = ["betterSidebar", "slots", "locale"]`，而 `betterSidebar` 只由
  `dsh-better-sidebar` 这个**可选** bundle 提供 → 没装它的用户整块前端起不来（宿主照旧只是打一条
  `patch: entry "better-sidebar" not found` 的 warn，很容易看漏）。**正确写法是子 fiber 软注入**：
  `ctx.inject(["betterSidebar"], (bsCtx) => { … bsCtx.effect(() => bs.registerTab(…)) })`（前端自身用
  `e.inject(["uiRenderer"], o => {…})`，本插件宿主半边软注入 `webRuntime` 同理）；`exports.inject` 只留内核**一定**
  提供的服务（`slots`/`locale`）。软注入回调在服务注册时执行，装与不装都安全。
- **🔬 复现「插件让前端起不来」这类问题的验证配方（2026-09-29 建，A/B/C 三例已跑通）**：
  ① 沙箱 profile 里按需增删依赖：`dsh plugin --profile sandbox remove <pkg>` / `add <pkg>@<ver>`（`dsh plugin`
  就是 pnpm 直通，`remove` 可用）；② 启动 `node <core>\lib\bin.js --profile sandbox --port <端口> --no-open`，
  从 stdout 抓 `dsh web: http://127.0.0.1:<端口>/?token=…`；③ **用无头 Chrome + CDP 读前端真实状态**，
  不要用 `--dump-dom --virtual-time-budget`（页面有长连接/定时器时**会挂死**，脚本卡到超时）：
  `chrome --headless=new --remote-debugging-port=9223 --user-data-dir=<空目录> about:blank`，再
  `http://127.0.0.1:9223/json/version` 取 `webSocketDebuggerUrl`，Playwright MCP `browser_connect_roxy` 连上去后
  `page.context().newCDPSession(page)` + `Network.setCacheDisabled` 再 `goto`（否则可能吃到旧 bundle），
  然后 `page.evaluate` 读 `document.body.innerText`（失败时整屏就是 `Failed to load plugins` + 原因）与插件自己设的全局。
  **判据别用 `window.__DSH_BOOT_READY__`：失败的场景里它同样是 `true`**（实测）；可靠判据是 ① DOM 里有没有
  `did not activate` 错误屏 ② 插件自己在 `apply` 里设的全局（如 `__dshRemoteSshGlobeStats`）在不在
  ③ 设置页里本插件的小节（如「远程连接」）出没出现。三例结论：已发布 2.4.17 + 无 better-sidebar = 整屏报错；
  修复版 + 无 better-sidebar = 干净引导 + 设置页有「远程连接」；修复版 + better-sidebar 0.24.1 = 行为不变。
- **🧷 better-sidebar 的 `fs.*` 契约是「逐端点」的：上游新增/改名端点必须同步注册 exact 路由（2026-09-29 实例，issue 现象＝「远程项目的侧边栏文件打开是本地目录」）**：
  本插件靠注册 `/sidebar/api/fs.*` 的 **exact 路由**抢在 better-sidebar 的 `/sidebar/api` prefix 之前拦截，
  **没注册的端点不会报错，而是静默回落到它自己的宿主实现（读本地 fs）** —— 表现就是"远程项目里看到本地目录"。
  实例：`dsh-better-sidebar` **0.23+ 把文件树从「逐层 `fs.tree`」改成「一次 `fs.trees` 批量列举可见集」**
  （工作区根 + 所有已展开目录，≤64 条；客户端按返回的 `level.path` 落缓存），0.24 又新增 `fs.mkdir`（新建目录）。
  2.4.17 只注册了 `fs.tree` → 0.24 的整棵树绕过拦截、读本地镜像；新建目录也只建在本地镜像里。2.4.18 已适配 9 端点。
  **同一个坑在「打开方式」上重演**：`open.external`（0.24 新增）宿主侧用本机打开器执行
  （`explorer.exe /select,<路径>` / `rundll32 url.dll,FileProtocolHandler <url>`），客户端传的仍是**镜像路径** →
  「在文件管理器中显示」打开本地镜像、「用 VS Code 打开」打开 `vscode://file/C:\…镜像…`。2.4.18 起拦截该端点，
  远程工作区改开 `vscode://vscode-remote/ssh-remote+<别名><远端路径>`（`reveal` = 打开所在远端目录）。
  别名必须**端口一致**才可用（非 22 端口 / 跳板机只能靠别名复用 ssh config 的 Port/User/IdentityFile/ProxyJump），
  匹配逻辑是纯函数 `remoteEditorAuthority()`；拿不到别名就回退本机行为 + warn。**注意 `openWith.sshHost` 是反例**：
  用户填了它，客户端会自行打开（宿主看不到），路径却仍是镜像路径 —— 文档里明确让人留空。
  **每次升级 better-sidebar 后必做对拍（1 分钟）**：把它的宿主 handler 键集合与我们的注册数组逐项比对 ——
  `node -e "const s=require('fs').readFileSync(process.argv[1],'utf8');console.log([...new Set([...s.matchAll(/\"(fs\.[a-zA-Z]+)\"/g)].map(m=>m[1]))].join(' '))" "<profile>\node_modules\dsh-better-sidebar\lib\index.js"`
  （客户端真实调用侧看同一包的 `lib/client.js` 里的 `call(\"fs.*\")`；`fs.tree` 仍要保留 —— 旧版客户端与编辑器侧栏都在用）。
  两条分支**都必须实现**：exact 路由会连本地会话一起抢占，只在远程分支处理会让本地工作区的该端点 404、反而弄坏原本正常的功能。
  **接管的不只是端点，还有路径语义**（2026-10-13 issue #25，实测复现）—— 被接管的原实现按**会话 cwd / worktree 根**
  解析相对路径（`ensureWorkspacePath(activeWorktreeRootOf(ctx, sessionId, sessionCwd), raw)`），本插件早期版本把
  `payload.path` 原样交给 `fs`，Node 于是按**插件宿主进程的 `process.cwd()`**（pnpm profile 目录）解析。在运行中的
  宿主上实测（2.4.26，只发只读请求）：
  ① `GET /sidebar/file?sessionId=<假>&path=tools/check_file_size.py` → `400 cannot read: ENOENT … stat '<profile>\tools\check_file_size.py'`（与举报人给的一字不差）；
  ② `POST /sidebar/api/fs.read {path:"package.json"}` → **200，返回的是 profile 自己的 `package.json`**（比 ENOENT 更坏：静默读到错文件，用户毫无察觉）；
  ③ `fs.tree {path:"."}` → 列出 profile 目录（`.plugin-manager`、`node_modules`…）；④ 同一文件换**绝对路径** → 200（所以"只有相对路径坏"，极难自查）。
  写操作同理：`fs.write` / `fs.remove` 拿到相对路径会在**插件宿主目录**里写/删（能覆盖 profile 里的同名文件）。
  **修法（2.4.27）**：模块级纯函数 `resolveSessionPath(raw, base)` + `unresolvedPathMessage()`，**每一处落点都过它**
  （`/sidebar/file`、`fs.read/tree/trees/write/rename/remove/mkdir/search` 的本地与远程分支、`git.*` 本地分支、`open.external`）；
  取不到会话 cwd 时**一律报错，绝不回退 `process.cwd()`** —— 那个兜底正是 bug 本身。`fs.trees` 逐条报错（一条坏路径不拖垮整棵树）。
  **测法（可直接复用）**：切片真实 handler + 假 `ctx/req/res`，把 `process.chdir()` 到一个"插件宿主目录"并放 **canary 文件**，
  断言相对路径落在会话 cwd 下、canary **既读不到也删不掉**、拿不到会话 cwd 时必须报错。
  并做**变异负向控制**（把修复点改回旧行为，确认测试真的会红）：本处两处变异分别让 12 条 / 2 条断言变红 ✓。
  **2026-10-14 实例：0.25.0 升级后对拍查出 6 个端点未接管（不是用户报的 issue）** —— 桌面 profile 被应用升到
  `dsh-better-sidebar@0.25.0`（0.24.1 → 0.25.0），照上面的规则比对「宿主 handler 键集合 vs 本插件注册集合」：
  fs 由 8 变 9（新增 `fs.createFile`），git 由 14 变 21（新增 `git.blame` / `commit-model` / `diff-head` / `models` /
  `pull` / `push` / `suggest-message`），而本插件只注册了 fs 8 / git 13。**判据是「这个端点碰不碰路径或仓库」**：
  必须接管的 6 个 —— `fs.createFile`（`cwdOf` + `createWorkspaceFile({cwd,path,name})`；不接管就只在镜像里建空文件，
  远端永远没有）、`git.blame` / `git.diff-head`（`ensureWorkspacePath` + `runGit(repoRoot(cwd))`）、
  `git.worktrees`（0.24.1 就有、此前也漏了）、`git.pull` / `git.push`（`runGit(repoRoot, ["pull","--ff-only"] /
  ["push"])`，会在镜像那个跟远端无关的仓库上动）；**不必接管**的 3 个 —— `git.models` 走 `ctx.get("llm")` 列
  provider、`git.commit-model` 只出现在客户端、`git.suggest-message` 虽然读 `status(cwd)` 但只用于生成提交信息
  （已知小瑕疵：它取的是镜像状态）。
  2.4.28 已接管这 6 个，并把对拍**自动化**：`tests/sidebar-0250-endpoints.test.mjs` 的 C8/C9 会读本机
  `~/.dsh/profiles/*/node_modules/dsh-better-sidebar/lib/index.js`（没装则 SKIP、不算失败），把宿主键集合与本插件
  注册集合逐项比对 —— **升级 better-sidebar 之后跑一次全量测试即可**，不必再手抄键名。同一个文件的 D 段还做
  **语义差分对拍**：把上游的 `assertCreatableFileName` / `isoWithOffset` / `parseBlamePorcelain` / `parseWorktreeList`
  用 `grabFn` 式切片抽出来，与本插件实现喂同一批输入、逐条比较（含拒绝文案）—— 注册齐了但语义走样同样会红。
  该测试还钉住三条容易重犯的事：
  ① 模型类端点**不许**进 `GIT_METHODS`（它们不碰路径，注册反而剥夺上游能力）；② `git.worktrees` 这类"每个条目各有
  自己的根"的端点必须用**条目自己的目录**跑命令（复用会话 cwd 的 `run` 会把 status 跑错目录）—— 断言 `runGitRemote`
  收到的是 `/remote/wt2` 而不是会话/镜像目录；③ "已存在"=409、"形状不对"=400+`bad-request`（本地分支曾一律给
  400 + `fs-error`，连自己的远程分支都不一致）。
  **远端建空文件用 `(set -C; : > <path>)`（noclobber）**：探测与创建之间若有人抢先建了同名文件，这里只会失败，
  不会清空别人的文件（对齐上游 `writeFile(…, {flag:"wx"})` 的语义）；本地分支用 `writeFile(dest, "", {flag:"wx"})`。
  `git.pull` 成功后要做两件事：整棵远端列举缓存失效（工作树可能变了）+ 清掉写回桥的**远端指纹**记录
  （`freshnessForgetProfile`）—— 那些记录描述的是 pull 之前的远端内容，留着会让下一次写回被误判成"远端已改动"而拒写。
  **🧭 真机验证 2.4.28 的实据（2026-10-14，宿主重启后进程全为 10:18:45 启动）**：直接对
  `POST http://127.0.0.1:<port>/sidebar/api/<method>` 发请求（body `{sessionId, cwd|path}`，与本插件注册的 exact 路由同形）：
  ① `git.worktrees`（真实 sessionId）→ `/data/run01/<user>/zfs/codex/DFS-Dev`、`current: true`、`changes: 27` ——
  **远端绝对路径**只可能来自远端分支（镜像里没有 `.git`，上游实现只会给 `[]`），这是"新端点已接管且跑在远端"的硬证据；
  ② `git.blame Project.toml 1-5` → 真实作者/时间（`+08:00` 偏移）/中文 summary，且同一 commit 的后 4 行复用首块信息
  （porcelain 语义在真实数据上成立）；③ `git.diff-head` 返回 `{diff:"\n"}` —— 与**既有** `git.diff` 对同一干净文件的返回
  完全一致，说明多出的那个换行是远端运行器的既有归一，不是 0.25.0 新端点引入的；④ `fs.createFile` 非法名 → 400 +
  `bad-request`（上游文案）；正常创建 → 200，文件**真的在远端**（SSH `stat` 0 字节）且**本地镜像里没有**（只写远端）；
  同名再建 → 409；⑤ `changes` 27→28→27 与**我用自己 SSH 数出来的 27/28/27 完全一致**（`countStatusEntries` 口径正确）；
  ⑥ `fs.remove` 往返后远端文件消失、镜像干净、git HEAD/分支/worktree 列表未动。
  **验证纪律**：插件报告 ≠ 事实 —— 写完必须用**自己的 SSH**独立核对，核对完清理到原状（远端 status 计数与
  `git rev-parse HEAD` 都要回到初始值）。
  **找"活的" sessionId 的办法**：`<DSH_HOME>\sessions\--<workspace-slug>--\` 下的目录名即历史 sessionId，
  但只有**宿主注册表里仍在的**才可用 —— 探测方式是发一次只读的 `git.worktrees`：能解析的返回远端路径，不能解析的
  **如实报错**（"无法确定会话工作目录…"），这本身也是 2.4.27"绝不猜 `process.cwd()`"的行为。
  **⚠️ 远端判定只认"正好放着 `.remote-ssh.json` 的那一级目录"（实测，未来加固的候选）**：
  `readRemoteInfoSync(p)` 的实现就是 `JSON.parse(readFileSync(join(p, ".remote-ssh.json")))` —— **不向上遍历**。
  真实客户端总带有效 `sessionId`，而会话 cwd 就是**镜像根**，所以永远命中；但**回退路径**（取不到会话 cwd 时改用
  `payload.path` 判定）只有当客户端给的正好是**工作区根**（或某个自带 `.remote-ssh.json` 的目录）时才命中。
  实测：假 sessionId + 绝对**文件**路径 → `fs.remove` 落进**本地分支**，报 `400 ENOENT … lstat '<镜像路径>'`
  （远端什么都没动 —— 是"删不掉"，不是"删错地方"）；换成真实 sessionId 后同一请求 → 200 且远端文件消失。
  风险点：若客户端带着**过期/未知** sessionId 发来镜像根**之下**的绝对路径，`fs.write` / `fs.remove` 会**静默作用于镜像**
  而不是报错 —— 与 2.4.27 修的那类"落到错误位置"同源。加固方向二选一：向上遍历找到工作区根，或在"绝对路径 + 无法确定
  会话 cwd + 该路径可能属于某个镜像"时**明确报错**；两者都要新的小版本 + 一轮真机回归。
  **✅ 2.4.29 已按"两个都做"加固（2026-10-14）**：新增 `remoteWorkspaceForPath(absPath)` —— 复用本来就有、
  只是没被 fs 判定用上的 `matchRemoteWorkspace`（它是**前缀**匹配）把任意绝对路径匹配到已注册工作区，再取该根下的
  `.remote-ssh.json`；fs 判定的两条路（会话 cwd / `payload.path`）与 `@` 引用补全都改走它。加上 `isUnderMirrorBase()`
  的明确报错分支（镜像根之下却不属于任何已注册工作区 → 读写都 400，绝不在镜像上动手）。**顺带修掉一个此前没被注意的
  映射 bug**：命中时必须以**工作区根**当 `remoteBase`，拿传进来那条更深的路径当基准会让 `localToRemote()` 少一段
  路径段（子目录会话 + 相对路径必然踩到）。教训有两条值得记住：①**同一件事有两套判定方式时，弱的那个迟早会被走到**
  （`gitContextOf` 一直用前缀匹配，fs 判定却用精确匹配，于是只有 fs 出问题）；②**"能命中"和"命中后基准对不对"是两件事**
  ——后者不会报错，只会静默把文件放到错位置，只能靠断言"远端命令里的完整远端路径"抓。测试见
  `tests/remote-workspace-root.test.mjs`（39 条断言 + 7 个变异全部被抓），判定相关的函数一律用**真实源码**、不 stub。
  **重构会让老的形状断言失效**：`fs-trees-contract` / `open-external-contract` 里 5 条断言指向被改掉的代码文本 ——
  这时要先判断"它保护的**契约**变了没有"（本次都没变，只是变量名/新增了归一这一步），再改断言指向新代码，
  **不要直接删**，也不要为了让测试变绿而放宽契约。
  **上游的路径阶梯要照抄语义**（2026-10-13 从装好的 `dsh-better-sidebar/lib/index.js` 里读出来的事实，
  举报人在 #25 的评论里也提供了同一事实）：
  `buildApi` 的 `cwdOf(payload)` 用 `requireString(payload, "sessionId")` —— **sessionId 是必填**，且把 `payload.cwd`
  当 `clientCwd` 传给 `sessionCwdOf(ctx, sessionId, clientCwd)`；阶梯是
  **会话注册表 `ctx.sessions.get(sessionId)?.header.cwd` → 客户端 cwd（`requireAbsolute()`，非绝对即 400）→
  `sessionPersistence` 持久化元数据 → `process.cwd()`**。`gitCwdOf = cwdOf + resolveWorktree(worktree)`（`worktree` 同样"从不直接采信"）；
  `ensureWorkspacePath(cwd, target)` 就是 `resolveTarget(cwd, target)`；**git 的 pathspec（`add/reset/checkout -- <path>`、
  `show <rev>:<path>`）是仓库相对路径，不按会话 cwd 归一**，别顺手"修"它们。
  两条可操作的结论：① 真实面板流量**一定带 sessionId**，所以"取不到会话 cwd 就报错"这条兜底不会影响正常客户端
  （它替换掉的 `process.cwd()` 尾级实际是死代码）；② **客户端给的 cwd / worktree 必须自己校验绝对性** ——
  `join(相对 base, 相对 path)` 拼出来仍是相对路径，fs 又会按 `process.cwd()` 解析，等于把 #25 放回来。
  本插件没有引入 `sessionPersistence` 那一级（需要上游内部 API），如实记为已知差异。
  `fs.trees` 的响应形状必须对齐上游：`{ levels: [{ path(回显客户端传入的路径，客户端拿它当缓存键), entries, truncated, error? }] }`，
  单层失败**不**让整批失败；远端批量列举用 `remoteListDirsBatch()`（`__DSH_LVL__` 标记分段，**一次 SSH 往返**列举 N 个目录，
  别退化成 N 次 SSH），命中 `treeCache` 的层 0 RTT。
  `open.external` 的宿主命令形状（三平台）与上游 `revealCommand`/`urlCommand` 逐字一致（纯函数 `openerCommand()`，
  argv 数组、不经 shell、`detached`+`unref`）；自动化验证用 **`DSH_REMOTE_SSH_NO_LAUNCH=1`** 干跑，避免测试真的弹出
  VS Code / 资源管理器窗口。远程打开要过三关：工作区归属（`matchRemoteWorkspace`，该端点**没有** sessionId/cwd）→
  ssh 别名（端口一致才可用）→ `~` 展开（URL 不过 shell；`printf %s "$HOME"` + 10 分钟缓存），任何一关不过都**回退本机 + warn**。
- **🧪 沙箱里装本地 tgz 做验证时：同版本 + 同路径不会重装（2026-09-29 踩到）**：`dsh plugin --profile sandbox add file:…tgz`
  对**已装的同一版本号**直接跳过（pnpm 认为已满足），于是"验证通过"其实是旧包在跑 —— 必须先断言包内确实有新代码，
  例如 `Select-String <profile>\node_modules\<pkg>\lib\index.js -Pattern '<新增函数名>'` 或把 tgz **换个文件名**（新的
  `file:` spec）再装。煞尾：改动后重打包 → 换名 → 装 → 断言符号存在 → 再启动实例验证。
- **🖥 desktop profile 只能由应用内插件管理器改（2026-09-28 起）**：`dsh plugin --profile desktop …`
  会被无条件拒绝（`profile "desktop" is managed exclusively by the Electron application`，
  `rejectElectronProfile` 无开关）。想手工升级只会遇到两个护栏：① profile 的 node_modules 由**特定
  版本**的 pnpm 建（`.modules.yaml` 里记 `packageManager`/`storeDir` 是 `store\v11`），换版本就
  `ERR_PNPM_UNEXPECTED_STORE`；② harness 给 pnpm 传了 `minimumReleaseAge` 供应链策略，**刚发布的版本
  在时限内会被拒**（`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`）。所以：让用户去应用的插件管理器更新，
  不要手工 pnpm / 直接改 package.json。用户自己装的版本若被兼容性门挡住，可让他点"接受风险"豁免（前提是
  该版本代码本身已适配，例如 2.4.15 与 2.4.16 的代码相同、只差 peer 声明）。
- **🔎 用运行中的宿主做接口对拍**：`cordis_inspect_list` → host `Service.listService`（不带参数出目录，
  带 `{service}` 出该服务契约）、`Config.listConfigs`（`{name: <包名>}` 查自己的 entry；`{entry}` 取投影
  schema）、`Tool.listTools`（插件是否真的注册了工具）、client `Slots.listSubTree`（客户端槽位是否存在）。
  0.2.0-rc.1 里 Config 目录用 `include:<patchId>` 命名，但 **patch 仍按 `patchId` 命中**（我们的
  `terminal-controller` patch 因此照旧生效）；`settings.describe()` 的 `ns` 也仍是 `remote-ssh` 这类 patchId。
  `webRuntime`（信任围栏的信任源）在 0.2.0-rc.1 已被移除 → 2.4.32 起改读 **`ctx.webStartup.trustedHosts`**
  （宿主 `dsh-web-app/lib/startup.js` 里 `ctx.provide("webStartup", …)`，"ordinary Cordis service"、无
  `isolate`，插件 entry 可注入；宿主自己的 `connection`/`webserver` 行也是 `inject: [webStartup]`）。
  两个服务都**软注入**：新宿主走 `webStartup`、老宿主走 `webRuntime`、都没有则退回 loopback-only
  （桌面端本身 `networkExposure: loopback`，功能无损失）。**注意**：宿主 0.2.1-rc.1 起 `/api` 围栏还多认
  "监听绑定 IP 字面量"（`webStartup.host`）这一例外，而本插件只认 loopback + trustedHosts ——
  这是**有意更严**（本插件的路由在宿主浏览器令牌认证栅栏之外，放宽会把远端的文件/终端能力暴露给同网段），
  需要远程访问时用 `--trusted-host` 显式授权。
- **🧩 DSH 0.1.7-rc.2 起的 settings 模型（2026-09-28 适配，issue #16）**：`settings` 服务
  **没有** `register(ns, schema)`，改为 `configure / describe / update / replace / mutate`；
  用户偏好存放在**本插件 loader 行的 Config**（命名空间 = **entry id / patchId**，我们 bundle 里是
  `remote-ssh`；而旧 settings 的 section 键是**包名** `dsh-remote-ssh` —— 这导致旧数据不会自动迁移）。
  三条硬约束：
  1. Config 字段必须 `.volatile()`，且**必须用 `@deepseek-ai/schemastery`**（公共 `schemastery`
     没有该实现 → Loader 的 volatile-commit 路径不提交 → 写入"报成功但值不变"）；
  2. 读：`describe({ redactSecrets: true }).find(d => d.ns === entryId).value`（实测 value 里是
     **已解析的普通数组**）；`apply(ctx, config)` 里同名字段是**带 `.get()` 的引用对象**，两者都要兼容；
  3. 写：`settings.update(entryId, patch, revision)`（revision 取自同一次 describe）。
  旧数据迁移：读 `$DSH_HOME/settings.yaml.imported`（退 `settings.yaml`）里旧 section，
  **仅当该 entry 用户层为空**时 `update` 导入；并把导入值放内存兜底，让升级后**第一次启动**就能看到。
- **🧪 兼容性验证配方（不打扰用户正在用的会话）**：把**目标版本的官方 CLI**装到临时目录
  （`npm i --prefix <tmp> @deepseek-ai/dsh@<版本>`；注意 PATH 上的 `dsh` 可能是很久以前装的全局版本，
  别用它，否则测的不是目标版本），用 shipped 模板建一次性 profile（复制 `profiles/web` 的
  `package.json`/`cordis.yml`/`cordis.patch.yml`/`pnpm-workspace.yaml`），
  `node <tmp>/node_modules/@deepseek-ai/dsh/lib/bin.js plugin --profile <one-shot> add file:<tgz>`，
  再 `node <tmp>/…/bin.js --profile <one-shot> --port <spare> --no-open`（后台跑），最后 curl 插件 API：
  `POST http://127.0.0.1:<spare>/remote-ssh/api/listProfiles` 带 `x-requested-with: XMLHttpRequest`。
  **注意响应是 `{ok, value:{…}}` 信封**（曾因只读顶层字段而误判"全空"）。验证完删掉该 profile 与临时
  CLI 目录。`DSH_REMOTE_SSH_DEBUG_SHAPE=1` 会让插件把 settings 形状探针写到 `$DSH_HOME`。
- **🚫 禁用状态记在 `desktopDeselectedBundles`**：profile 的 `package.json` 里
  `dsh.desktopDeselectedBundles` 列出的包即使仍在 dependencies 也不会挂载；
  `dsh plugin add` **不会**替你清掉它 —— 恢复启用要把它从该数组移除、并确认包在
  `dsh.profile.bundles` 里（顺序：本插件应在 `dsh-better-sidebar` 之后）。
- **🔒 公开产物里绝不出现真实主机 / 账号 / 项目 / 路径 / 镜像 ID（2026-09-20 用户明令）**：
  issue 回复、README、CHANGELOG、代码注释、测试夹具**一律用通用占位符**。曾把真实项目名、
  HPC 主机名、内网 IP、真实远程路径、镜像目录 ID 写进 issue 回复与仓库文档，属于信息泄露
  （本文件早先的版本甚至把这些真实名字当"例子"列了出来 —— 记录规则时也不要写具体值）。
  占位符约定：`proj-a` / `my-project` / `project-b`（项目）、`~/proj`、`~/work/my-project`（路径）、
  `hpc-a.example.com`（主机）、`192.0.2.10`（内网 IP，TEST-NET-1 文档网段）、
  `wmirror1`…（镜像 ID）、`solver`（查询词示例）。
  **发布前必查**（`gh-fix/scan-private.mjs` 同款逻辑，或直接 grep）：

  ```powershell
  node <scratch>\scan-private.mjs <repo>     # 枚举镜像 ID / 主机名 / 账号 / 真实路径 / 项目名 / 内网 IP
  ```

  唯一允许保留的私人字样是 README 七夕段落里的署名 `zhangyi`（刻意保留的私人寄语，见下条）。
  发布后若发现泄露：先改 issue 评论（`gh api -X PATCH .../issues/comments/<id> --input <payload.json>`）
  与仓库文件，再处理 npm 产物（`npm unpublish <pkg>@<ver>` 后重新发布同一版本，或发新补丁版）。
- **🚨 改完 `lib/index.js` 必须跑模块加载冒烟（2026-09-20 血的教训）**：曾把
  `const REMOTE_SEARCH_SKIP_DIRS = new Set([...REF_EXCLUDED_DIRS, …])` 写在
  `REF_EXCLUDED_DIRS` 定义**之前** —— 模块级 `const` 的展开会在模块求值期立即读取该绑定，
  于是抛 `ReferenceError: Cannot access 'REF_EXCLUDED_DIRS' before initialization`，
  整个插件树加载失败（`dsh-plugin-desktop: plugin tree failed to load`），
  **用户连桌面都进不去，只能卸载插件**。
  当时的测试全都只从源码里「提取函数/常量文本」再单独求值，所以完全测不出来。
  现在有 `tests/module-load.test.mjs` 兜底（两层：① 真实 `import()` 模块；
  ② 带花括号深度的静态扫描，只查模块级引用顺序），并且可以指定目标文件做上机前冒烟：

  ```powershell
  node tests/module-load.test.mjs                                    # 检查仓库源码
  $env:DSH_TEST_MODULE="$env:USERPROFILE\.dsh\profiles\desktop\node_modules\@zhangfengshun\dsh-remote-ssh\lib\index.js"
  node tests/module-load.test.mjs                                    # 检查「DSH 将要加载的那个文件」
  ```

  发布前请把上面两条都跑一遍（第二条是上机前最后一道闸）。
- **本地装包要用新文件名**：pnpm 会按 tarball 路径缓存 —— 用同一个文件名重复
  `dsh plugin --profile desktop add file:…tgz` 时可能**沿用旧内容**（现象：装完发现包内没有新代码）。
  重新打包后换个文件名（如 `-tdzfix.tgz`）或先 remove 再 add。
- **🚫 README 的「## ❤️ 七夕快乐」段落是固定内容，任何文档改版都不得删除、改写或移位**
  （`README.md` 中文版 + `README_EN.md` 的 `## ❤️ Happy Qixi` 对应段落，含
  「本项目是送给 **zhangyi** 的七夕礼物。」三行与落款日期 2026 年 8 月 18 日）。
  这是仓库作者对所有者的私人寄语，不是可裁剪的营销文案——新增章节一律插在它**上方**
  （「更新日志 / 许可证 / Star 引导」等尾部内容保持在其下方）。改动 README 后用
  `grep -n 七夕 README.md` 与 `grep -n Qixi README_EN.md` 自检，并确认 GitHub main
  与 npm 产物内均在。
- 桌面 profile 中插件顺序要求：`dsh-better-sidebar` 在
  `@zhangfengshun/dsh-remote-ssh` 之前（README 的先后要求），不要打乱。
- awesome-dsh-plugin 投稿已合并 PR #4268（2026-09-04）；列表 README 是自动生成的，
  后续若要改条目，改的是 `data/plugins/zhangfengshun__dsh-remote-ssh.yml`。
- DSH Market 评分（实用五维，权重 维护 30 / 实用 25 / 热度 20 / 便捷 15 / 信号 10）：
  - **信号质量**五项完备度 = description / license / topics / **homepage** / README
    ——GitHub 仓库 homepage 曾为空（2026-09-12 已补为 npm 页面），改仓库设置时不要清空；
  - **实用度**看 README 结构：安装 / 使用 / **代码示例** / 功能说明——新增功能时同步补示例；
  - **便捷度**要求「一条命令可装 + 无需 token/API Key」，不要引入需要额外配置的依赖；
  - **热度**由真实 star / fork 决定，无法通过文档操作提升。
- `screenshots.json`（storefront 展示图清单）与 `assets/` 截图在仓库里，发布
  README 变更时记得同步。
- **报错文案的第一性：掩埋一手证据等于把用户引向错误方向（issue #19，2026-10-04）**：
  腾讯云那台机器的失败原因其实只有一行 —— `Warning: Identity file … not accessible`（配置的私钥
  文件根本不存在），但它 ① 不是 `debug1:` 行，正好被 `testConnection` 的 `-v` 诊断过滤器漏掉；
  ② `/etc/ssh/banner.txt` 的**预认证登录横幅**（扫码二维码 ASCII 画）塞满了「原始信息」的 300 字
  截断窗口 —— 用户于是判断成"是扫码导致的连接失败"，把维护者也带偏。现在固化成五条纪律
  （实现：`stripLoginBanner` / `findMissingIdentityFile` / `offeredAuthMethods` / `sshExcerpt`）：
  1. **一手证据优先**：stderr 里能直接读出的确定事实（哪个私钥文件不存在、哪个端口被占）放在提示
     第一条，并**原样回显路径/端口**；泛泛的"公钥认证失败"必须让位。
  2. **诊断行白名单**：任何降噪都要先放行 `debug\d+:` / `Warning:` / `Permission denied` /
     `Authentications that can continue` / `Identity file` / `Connection …`，短行也保留。
  3. **截断按诊断取，不按位置取**：`slice(0, N)` 会被装饰性输出（横幅、二维码）吃光。
  4. **能力边界写进报错**：远端"允许"交互式认证 ≠ 插件"能用"—— 文件/工具能力是
     `BatchMode=yes` + `PreferredAuthentications=publickey` 的非交互通道，扫码/动态口令只能走内置
     「终端」页签（`ssh -tt`，wrapper 里不设 BatchMode）。凡"用户容易以为是 bug、其实是设计"的地方，
     都要在文案里点明并给替代路径。
  5. **回归 fixture 用举报人的真实 stderr（脱敏后）**：`tests/auth-error-diagnostics.test.mjs` 直接把
     #19 贴出的那段（二维码 + Warning + `Permission denied(…)`）喂进 `sshErrorHint`，比自造样例更能
     防住回归；并配一条"远端只提供公钥"的负向控制，防止提示越写越长。
- **🗑️ 「先删后取」+「静默失败 × 唯一通道」= 数据丢失（issue #20，2026-10-11；纪律级）**：
  `remoteSyncDown` 曾把顺序写成 `rm -rf 镜像 → tar 拉取`，于是**删除发生在任何成功证据之前**。
  单独看这只是"失败后镜像空了、重跑一次就好"；真正致命的是它旁边的**静默失败**：agent 的 `write`
  超过 `MAX_BYTES`（4 MiB）时**本地镜像写入已成功**、`remoteWriteFile` 拒绝推送，宿主侧只打一行
  `warn`（模型与用户都看不到）—— 于是镜像里躺着一份**只存在于本地**的成果，下一次 sync（哪怕随后
  失败）就把它永久删掉，而且全程没有任何提示。issue #20 的作者用一个 46 G 的"代码 + 数据集"混合根
  把这条路径讲透了（他还特意区分"真实函数 + 真实进程的实测"与"46 G 规模的推断"）。固化成六条纪律
  （实现：`probeRemoteBytes` / `swapMirrorDir` / `scanMirrorOnly` / `sweepStaleSyncDirs` / `runTarPipe`）：
  1. **破坏性操作排在最后**：删除/替换之前必须已经拿到了成功证据。这里的顺序是
     *体积哨兵 → 解包到临时目录 → 比对 → 原子替换*；任何一步失败都保留旧状态，错误信息里明说
     "本地镜像未改动"。**测试断言的是「rm 调用序列为空」**，不是"报错文案里有某句话"。
  2. **静默失败要有出口**：只在日志里 `warn` 的失败，必须在**模型可见**的地方留下痕迹（工具描述、
     下一次同工具调用的返回值、或写进镜像的说明文件）。"副作用已落地但调用方不知道"是最危险的状态。
  3. **唯一通道要当心**：镜像自 2.0.0 起是**单向出站缓冲区**（没有其它 remote→local 通道），
     于是 `sync` 成了唯一回拉手段，也成了唯一的删除入口 —— 唯一入口上的破坏性语义必须自带护栏。
  4. **量了再删**：`du -sb -c -- <本次范围>`（带预算）→ 超限/超时/不可解析一律拒绝 + `force` 逃生门。
     保守方向永远是"多要一个参数"，而不是"替用户决定删掉什么"。⚠️ 探测范围要**跟着 paths 走**，
     否则"我只想同步 src"会被整根的 46 G 误伤。
  5. **"本地独有"要能被识别**：整树替换前比对镜像与拉取结果，命中就拒绝并回传清单（`onlyMirror`），
     同时排除插件自有文件（`.remote-ssh.json` + 按**首行指纹**识别的占位 README）—— 否则每次同步都
     误报，护栏很快会被用户当成噪音而绕过。
  6. **回滚路径也要写清楚**：`swapMirrorDir` 失败会先删掉半成品再把旧目录 rename 回来，若连回滚都
     失败，错误信息必须给出旧目录的**绝对路径**（数据还在，只是挪了地方），不能只说"替换失败"。
  7. 附带一条实现经验的坑：**超时定时器不要 `unref()`** —— 这个 bug 是新测试抓到的：`unref` 过的
     定时器在事件循环空转时会被跳过，而"两端进程都卡住、没有其它句柄"恰恰是最需要它触发的场景
     （旧实现连墙钟预算都没有，46 G 拉取只能杀进程）。
  8. 举报人自己做了一版本地补丁（四个入口统一 deny-by-default + 环境变量放行）。回复时明确说明
     正式修复**不需要**那套环境变量（默认就有哨兵），并把他的思路（临时目录 + 原子替换、体积哨兵、
     范围下推、push 白名单）落进实现 —— 举报人给出可用方案时，优先评估并入而不是另起一套。
- **🧩 argv 是有语法的：`-o` 与它的取值之间不能插任何东西（issue #21，2026-10-11；纪律级）**：
  终端 wrapper 曾用**位置插入**给 ssh 加 ProxyJump ——
  `args.splice(2, 0, '-J', j.proxyJump)`，而索引 2 正好是 `-o`（索引 1）的下一个位置，于是命令行成了
  `ssh -tt -o -J jump-host StrictHostKeyChecking=no …`：ssh 把 `-J` 当成 `-o` 的关键字（关键字比较前
  小写化 → 报文里显示 `-j`）→ `command-line line 0: no argument after keyword "-j"` → **退出 255**，
  只要连接填了 ProxyJump，内置终端就永远打不开（2.4.18 起就坏了，一路发到 2.4.20）。四条纪律：
  1. **顺序构造，不要位置插入**：`push` 出一段一段的"选项 + 取值"（或 `[opt, val]` 数组再摊平），
     永远不要用 `splice(固定索引, …)` 往别人的对子里塞东西 —— 索引会随上下文漂移，而报错发生在
     ssh 那边、离现场很远（用户只看到 255 与一句让人摸不着头脑的 `no argument after keyword "-j"`）。
  2. **每个选项都要有配对断言**：`for (i) if (args[i] === '-o') assert(args[i+1] 含 '=' 且不以 '-' 开头)`。
     这类不变式写一次就能守住后续所有新增选项（本次同时覆盖了 `-J` / `-p` / `-i`）。
  3. **让真实工具当判据，而不是自己解释规则**：`ssh -G <argv>` 只解析命令行与 config、**不建立连接**，
     于是"这串 argv 合不合法、ProxyJump 有没有真的生效"可以在离线、无凭据、无网络的情况下由 ssh 自己回答
     —— 断言 `ssh -G` 的 exit 0 与转储里的 `proxyjump jump-host`；再配一条负向控制（把 `-J` 插回坏位置，
     同一判据必须失败并复现原报文），证明判据本身有牙齿。本机 `OpenSSH_for_Windows_9.5p2` 与举报人同版本，
     复现出的报文**逐字节相同**。
  4. **测试断言了文件 ≠ 覆盖了分支**：`tests/wrapper-terminal.test.mjs` 早就把 wrapper 的 argv 断言得
     很细（`-tt`、端口、密钥、`user@host`、远程命令），但**没有任何场景设置 `proxyJump`** —— 分支没被
     走过，坏形状就一路绿灯。凡"由输入组合决定的 argv"，每种组合都要有场景；缺哪种组合，就在测试里
     显式列出来（本次补了 3 个 proxyJump 场景 + 1 条结构不变式 + 1 条 ssh 离线判据）。
  5. 找同类问题的手法：`Select-String -Pattern "splice\(|'-o'|StrictHostKeyChecking"` 把全仓 argv
     拼接点列出来逐个核对 —— 本次确认插件自己的 `sshArgv()`（`opts.push("-o","ProxyJump="+…)`）写法正确，
     只有 wrapper 这一处坏了，这也正好解释了举报人"模型工具正常、只有终端不行"的观察。
- **🧷 同一个 helper 不能跨 shell 边界（issue #22，2026-10-11；纪律级，issue #21 的第二天又犯一次同类错）**：
  `syncTarExcludes()` 用 `shellQuote()` 把排除模式包成 POSIX 单引号。**sync 方向**这是对的（结果被拼进
  **远端命令字符串**，要由远端 shell 解释）；**push 方向**同样的字符串作为 **argv 元素**交给本地 tar，
  argv 不经 shell —— 引号成了模式的**字面字符**，于是 `--exclude='./x'` 匹配不到 `./x`，
  **所有排除静默失效**：`.remote-ssh.json`（含 host/user/keyPath/remotePath）与占位 `README.md`
  真被解到了用户远端根，2.4.20 CHANGELOG 里"连接信息绝不推到远端"的承诺当时是假的。
  举报人（SundaeYAGO）用真实 bsdtar + 插件生成的精确 argv 复现，还给了 A/B 对照与修法。六条纪律：
  1. **按语境分叉，不要"顺手复用"**：同一个逻辑产出物要喂给「shell 命令字符串」和「argv 数组」时，
     必须显式区分（`forShell` 开关之类），并在注释里写清哪边是哪边 —— 这是 issue #21（argv 位置）
     与 #22（argv 引号）连着两天踩到的同一类边界。
  2. **静默失效比报错危险得多**：`GNU tar` / `bsdtar` 对"不匹配任何成员"的 `--exclude` 都 **exit 0**、
     无任何提示；`ssh` 那边则是 255 + 一句看不懂的报文。凡"外部程序按自己的语法解释我们的字符串"的地方，
     都要有**真实工具端到端**的断言，而不是只断言我们拼出来的字符串。
  3. **冒烟测试必须消费"生成出来的 argv"**：2.4.20 我自己做过 tar 冒烟，但 argv 是**手打**的（正好写成
     正确形态），于是假阴性放行 —— 正确做法是捕获真实 spawn 的 argv 再喂给真实 tar（本次 H-A 段）。
  4. **断言产物 ≠ 断言行为（两天内第二次）**：#21 是"测试覆盖了文件却没覆盖分支"，#22 是"测试把 bug
     的形状一起断言了"（D/F 段原本断言 `--exclude='./x'` 带引号）。新写的断言要问一句：**如果这段代码
     坏了，这条断言会不会照样通过？** 会的话它就不是回归测试。
  5. **泄漏类缺陷必须配负向控制**：不仅要断言"现在不漏"，还要证明"判据能抓到漏"——把模式重新加引号，
     同一判据必须判失败并复现旧行为（本次实测 bsdtar 3.8.8 确实漏）。
  6. **善后要写进 release 与回复**：已经泄漏到用户远端根的文件不会自己消失，发布说明里要给"自查自清"
     步骤（对比 size、删掉多出来的两个文件），别只写"已修复"。
- **🔤 「同一份字节流，两端对名字该怎么解码」的默认假设不同（issue #22，2026-10-11；与上面那条互为姊妹篇）**：
  Windows 上的 `remote_ssh_sync` 把 `报告_2026Q1.csv` 拉成 `鎶ュ憡_2026Q1.csv` —— **内容完好、exit 0、
  stderr 为空**，七天后才被用户发现。三方各自都没写错代码：远端 GNU tar 对较短的非 ASCII 名写的是
  **纯 ustar 头**（`typeflag='0'`、GNU magic `"ustar  \0"`、名字字段直接放裸 UTF-8 字节，无 PAX、
  无字符集声明），Windows 自带的 bsdtar 3.8.8 按**本地 ANSI 代码页**（CP936）解码该字段，而那个构建
  **不支持 `--hdrcharset`**。修法是让远端改输出 PAX（`path=` 记录携带 UTF-8 名，bsdtar 会优先采用），
  并用**能力探针**（`tar <我们的参数> -cf /dev/null /dev/null`，exit 0 = 支持，不遍历任何目录、按 profile 缓存）
  而不是猜版本号。五条纪律：
  1. **"静默的字节级差异"只能靠真实工具链路复现**：这类 bug 不会报错、不会改变文件内容、本地
     tar↔tar 往返也测不出来（两边都用同一个"错"的假设就自洽了）。必须让**真实的两个版本的工具**
     各站一端（本次：WSL 里的 GNU tar 1.35 当远端、Windows 的 bsdtar 3.8.8 当本地），中间跑**真实实现**。
  2. **合成 fixture 可能是错的，真工具才是 oracle**：我先手搓过一个 PAX 头，记录长度算错（写成
     `recBytes + digits + 2`，正确是 `digits + 1 + recBytes`）导致 bsdtar 报错；改用**真 GNU tar 产出的
     归档**当素材后才得到可信结论。凡"我想验证某个格式"的场合，先问一句"能不能让真工具生成它"。
  3. **能力探测优于版本判断**：`--format=pax` 与 `--pax-option=...` 是两个独立能力（macOS 的 bsdtar
     有前者没有后者），所以探针是两级阶梯，逐级降级并缓存；探测失败时**明确告知后果**
     （Windows 上会乱码、请升级远端 GNU tar），而不是静默退回旧行为。
  4. **优化项要量，不要猜**：`--format=pax` 默认给每个文件都写 `mtime`/`atime` 记录（301 个 200 B 文件的
     树 +97%），但加上 `delete=atime,delete=ctime,delete=mtime` 后 GNU tar 只为**真正需要**的条目写扩展头
     —— 实测体积与 ustar 逐字节相同。没有这组测量，就会在"修乱码"与"膨胀一倍"之间做无谓取舍。
     同理，"只在 Windows 启用"这个门控也是**量出来的**而不是猜的：WSL 里 `LC_ALL=C tar xf` 解同一个
     GNU-magic 归档，名字字节仍是 `e6 8a a5 …`（原样透传），说明 Linux 的 GNU tar 不看 locale 转换字节 ——
     乱码需要一个**主动往遗留代码页转换的读者**（Windows 的 bsdtar），所以门控是 `process.platform === "win32"`
     而不是"非 UTF-8 locale 就启用"。想当然地按 locale 判断会白白给所有 Linux 用户改成 PAX。
  5. **旧数据要给出路，但不能借"修复"之名删东西**：乱码名是**已经存在**的镜像内容，识别它需要把
     "正确名 → GBK 改写"反过来配对（Node 没有 GBK 编码器，所以是**正向**算 `mojibake(新树名)` 再去镜像里找），
     且只在**本来就要拒绝**的那条路径上扫描（日常同步零成本）。删改必须显式（`repairNames: true`），
     且**只有全部**镜像独有文件都被证明是乱码名时才放行 —— 混着真·本地独有文件时依旧拒绝。
     另外：乱码名里可能出现**私用区字符**（本次实测 `\uE0BC`），别指望用户能手打或复制粘贴去改名，
     插件必须给出自动通道。
  6. **改了长期存在的命令形状要顺手纠正不规范处**：`tar cf -` 的"无横线旧式选项"只在**首参**生效，
     前面一旦有长选项（`--format=pax`），`cf` 会被当成文件名并报
     `You must specify one of the '-Acdtrux'…`（实测 1.35）。带横线的 `-cf` 才同时满足"可组合"与 POSIX 风格。
- **🪟 「宿主是进程内服务，不代表它的契约对我们透明」（issue #23 / #24，2026-10-11；同一个举报人连报两条）**：
  #23 是 wrapper 裸调 `node`（桌面端按设计不给子进程 PATH 装 node，于是集成终端 100% 打不开）；
  #24 是写回桥推送失败只有一行宿主日志（模型以为远端已有文件）。两条都不是"我们代码写错了"，
  而是**对宿主契约的假设没被验证**。五条纪律：
  1. **"裸名"就是隐含的 PATH 依赖，能换成绝对路径就换**：同一份 wrapper 里 `ssh` 早就用
     `sysSsh` 绝对路径 + 回退（理由是"避免解析到 MSYS2 的 ssh"），`node` 却一直裸名 —— 同类问题
     在同一文件里共存了十几个版本。`process.execPath`（**正在运行本插件的那个解释器**）是最可靠的
     来源，不需要任何宿主耦合；只在文件名形如 `node`/`node.exe` 时采用（Electron 主进程的 execPath
     指向 app 本体，拿它拉起只会再开一个 DSH 实例）。
  2. **不要猜宿主的私有目录**：举报人明确不建议"直接探测 DSH 自带 runtime 的绝对路径"（那要官方点头），
     正确形状是"用户显式给的路径 > 我们自己的解释器 > PATH"，再加一条**可操作的错误**（说明是本插件的
     终端、为什么桌面端没有 node、怎么配）与 127 退出码，而不是把 cmd 的原文糊给用户。
  3. **模型可见性是宿主契约问题，先查打包产物再设计修法**：举报人建议"在 `ctx.fs.writeText` 的返回值上
     附加字段"，听起来最干净 —— 但 `write` 工具的 output schema 是 `additionalProperties: false` 且只声明
     `path`/`operation`/`before`/`after`，`execute` 自己重建返回对象，成功渲染还是固定信封
     （`<path>/<type>/<content>`）。**结论：成功结果里塞不进任何警告**，本版唯一可用的通道就是工具报错。
     查法（不需要源码仓库）：`app.asar` 是文件不是目录，按 asar 格式读头部 JSON + 按 offset 切片即可
     （本次脚本在 `%TEMP%\asar-tool.mjs`）；`remediateFsError` / `sandbox.mapError` 对非 `FsError`
     **原样透传**，所以自定义 `Error` 的消息能一字不差地到模型。
  4. **确定性失败优先"消灭"，而不是"上报"**：`MAX_BYTES`（4 MiB）让写回桥在大文件上必然失败 ——
     与其把失败报给模型，不如按 3 MiB 分块（3 的倍数 → 非末块 base64 无 padding，可直接拼接；
     **先编码成 Buffer 再切字节**，按 JS 码元切会劈开代理对）追加 + `wc -c` 校验完事。
     上报留给真正不可预测的失败（断连、权限、配额）。
  5. **验收判据用"失败点后移"这类可判定的现象**：本次两条都好用 —— 终端那条是"给一个干净 PATH 直接跑
     **真实生成的产物**，失败点必须从『找不到 node』后移到 ssh（退出码 255）"，且配一条**负向控制**
     （把旧形状放回同一环境，必须复现 `'node' is not recognized`）；写回那条是"旧路径对 7 MiB 必须是
     确定性失败、新路径必须成功且拼接字节逐字节相同"。**别用"我构造的错误文本里有没有某个词"当断言** ——
     那只能证明测试写得对，证明不了实现（本次先犯了一次，改成断言源码里的真实文案）。
  6. **测试环境的两个坑，顺手记下**：`PATH=/nonexistent` 时 `#!/usr/bin/env bash` 自己就起不来
     （`env` 要靠 PATH 找 bash），所以验证"薄壳不依赖 PATH"要显式 `PATH=/nonexistent /bin/bash 脚本`；
     Windows 的 `ssh.exe` 在 stderr 是管道时会把报文写到**控制台**，`spawnSync` 捕获不到（真实终端是 pty，
     用户照常可见）—— 这类"测量方式造成的假象"要写在注释里，免得以后有人"顺手修好"。
- **📦 装给自己用也要走一遍沙箱（2026-10-11，2.4.24 发布后当场更新本机 desktop profile）**：
  发布 ≠ 能装。DSH Desktop 的插件管理器用自带 pnpm（本机 11.7.0）跑 profile 内的安装，且带
  **24 小时** `minimumReleaseAge` 供应链策略 —— 刚发布的版本必然被拒。四条纪律：
  1. **先沙箱，再动真 profile**：在 `~/.dsh/profiles/<临时名>` 里放一个只有该依赖的 `package.json`
     ＋ `pnpm-workspace.yaml`，用自带 node 跑 `runtime\pnpm\bin\pnpm.cjs install`（本机 787 ms 装完），
     确认版本、文件清单、以及**与仓库 HEAD 逐文件 SHA256 一致**，再动真 profile；事后删掉沙箱目录。
  2. **A/B 两组都要跑**："不加放行 → 必须被拒（`ERR_PNPM_NO_MATURE_MATCHING_VERSION`）"＋"加放行 → 必须装成"，
     否则无法区分"策略真的生效"与"策略根本没被应用"。本次 A 组的拒绝报文里的发布时间戳
     （`2026-10-11T15:05:29.155Z`）还顺手校对了 npm 的发布时刻。
  3. **`minimumReleaseAgeExclude` 的两种写法语义不同（pnpm 11.7 实测）**：`名@版本` 只被 **lockfile 校验**
     匹配（所以 profile 里那条 `…@2.4.19` 能通过启动校验），而**解析新版本**这条路径只认**纯包名**
     —— 钉住版本时，卸载旧版装新版会直接失败，日志看起来像"放行没写"。要么用纯包名（本次采用，
     代价是该包不再受 24 小时窗口保护），要么安装时用 `--config.minimumReleaseAge=0` 临时关掉策略。
  4. **收尾要按宿主的真实口径复验**：更新完再跑一次
     `pnpm install --frozen-lockfile --config.minimumReleaseAge=1440`（等价于 DSH 每次启动的校验），
     必须 `Already up to date` ＋ 退出码 0，否则下次启动会被策略拦下、插件直接不加载。
     另外：`resources\runtime\bin\node.cmd` 的内容就是 `"%DSH_DESKTOP_NODE_EXECUTABLE%"` ——
     那个环境变量在子进程里缺席时它展开成一对空引号（`'""' is not recognized`），
     这是 issue #23 的现场实证，也说明"用自己的 `process.execPath`"是唯一不依赖宿主私有约定的来源。
- **🕵️ 「本机绿」和「CI 绿」都可能是假象（2026-10-16，给本仓加 CI 的当天连踩两次）**：
  第一次流水线红在「找不到依赖: yaml」而**不是**断言失败 —— 根因是这两个测试按目录去找真实依赖，
  而**我这个会话的环境里有 `DSH_PROFILE_DIR` 兜底**，所以本机怎么"模拟 CI"都绿；把它清掉、
  同时把 `USERPROFILE` 指向空目录，才复现出与 CI 日志逐条一致的红。第二次绿了但断言数是 **1433**
  而不是本机的 1469 —— 差的 36 条全来自**需要 WSL 的场景**：`unicode-names` 整文件跳过（31 条）、
  `wrapper-terminal` 的 WSL 场景少 5 条。三条可复用的教训：
  （a）**"换个 HOME"不等于"换个环境"** —— 会话里的 `DSH_*` 变量会把真实机器状态悄悄带进模拟，
  模拟 CI 时必须显式清掉；
  （b）**聚合器不能把"跳过"算成"通过"** —— `tests/run-all.mjs` 现在把 0 断言的整文件跳过单列为
  `SKIP` 并打印测试自己给的原因，局部跳过标注条数；判定标准写成"失败为 0 **且** 跳过项都被解释"，
  而不是一个绿勾；
  （c）**断言数要逐文件对拍，别只看总数** —— 总数一致也可能此消彼长，总数变小更要问清少在哪。
