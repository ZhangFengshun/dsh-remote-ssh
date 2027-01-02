/**
 * @zhangfengshun/dsh-remote-ssh — Client 半边（静态 DSH Web 插件，浏览器 bundle）
 *
 * 远程文件与远程终端已合并到内置「文件」和「终端」页签：
 *   - 远程文件：内置「文件」页签通过 fs.* 拦截直接 SSH 读写远程文件，无需同步。
 *     远程终端由内置「终端」页签提供（shell wrapper 自动 SSH）。
 *   - 远程终端：shell wrapper 自动检测工作区 .remote-ssh.json，在远程工作区中打开 SSH 终端。
 *     需在 better-sidebar 设置中将 shell 指向 wrapper 脚本（见 README）。
 * 仍保留隐藏的 remssh:editor 页签用于远程文件编辑器。
 * 在 DSH 设置页注册「远程连接」小节管理连接配置和远程工作区；
 * 同时接管原生「添加工作区」流程提供「本地目录 / 远程目录」两选。
 */
window.__ModuleLoader__.load({
  id: "@zhangfengshun/dsh-remote-ssh",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
    var primitives = require("@deepseek-ai/dsh-client-ui-primitives");
    var Modal = primitives.Modal;

    function h(tag, props) {
      var args = [tag, props];
      for (var i = 2; i < arguments.length; i++) args.push(arguments[i]);
      return React.createElement.apply(React, args);
    }

    var CSS =
      // 颜色全部使用 DSH 主题 token（--dsw-alias-*），跟随 body[data-ds-dark-theme] 自动切换明暗主题。
      /* ---- 设置页：照 DSH 设置页的行模式（与「模型 / 插件」设置页同一套规格）---- * 卡片 = settings-card 材质（xl 圆角 + 0.5px 描边）；名称 14/22 500、次要信息 12/18； * 按钮与宿主 Button 同规格（sm 28px / md 36px；secondary / primary / danger / link）； * 输入框 32px、md 圆角、layer-1 底、聚焦主色描边；内嵌编辑面用模块底色。 * 设置面板宽 800px、左边导航约占 190px，内容列只有 ~560px：行头允许换行，名称列最窄 200px。 */
      ".rssh-set{display:flex;flex-direction:column;gap:12px;box-sizing:border-box;max-width:760px;padding:8px 0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}"
      + ".rssh-set-heading{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}"
      + ".rssh-set-intro{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-tertiary)}"
      + ".rssh-set-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin-top:4px}"
      + ".rssh-set-title{margin:0;font-size:14px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary)}"
      + ".rssh-set-count{margin-left:6px;font-size:12px;line-height:18px;font-weight:400;color:var(--dsw-alias-label-tertiary)}"
      + ".rssh-list{display:flex;flex-direction:column;gap:12px;margin:0;padding:0;list-style:none}"
      + ".rssh-rowcard{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;min-width:0;padding:12px 14px;border:0.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill)}"
      + ".rssh-rowhead{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;min-width:0}"
      + ".rssh-rowmain{display:flex;flex:1 1 200px;flex-direction:column;gap:2px;min-width:200px}"
      + ".rssh-rowname{font-size:14px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      + ".rssh-rowsub{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      + ".rssh-dot{box-sizing:border-box;flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-label-dimmed)}"
      + ".rssh-dot-ok{background:var(--dsw-alias-state-success-primary)}"
      + ".rssh-dot-err{background:var(--dsw-alias-state-error-primary)}"
      + ".rssh-dot-run{background:var(--dsw-alias-state-business-primary);animation:rssh-pulse 1s ease-in-out infinite}"
      + "@keyframes rssh-pulse{0%,100%{opacity:1}"
      + "50%{opacity:.35}"
      + "}"
      + ".rssh-tag{box-sizing:border-box;flex:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 6px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xs);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}"
      + ".rssh-tag-dirty{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary)}"
      + ".rssh-rowactions{display:inline-flex;flex:none;align-items:center;gap:4px;margin-left:auto}"
      + ".rssh-rownote{margin:0;padding:4px 10px;border-radius:var(--dsw-radius-md);font-size:12px;line-height:18px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary)}"
      + ".rssh-rownote-btn{display:flex;align-items:flex-start;gap:6px;box-sizing:border-box;width:100%;padding:0;border:0;border-radius:4px;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}"
      + ".rssh-rownote-text{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}"
      + ".rssh-rownote-chevron{flex:none;box-sizing:border-box;width:6px;height:6px;margin-top:6px;border-right:1.5px solid currentcolor;border-bottom:1.5px solid currentcolor;transform:rotate(-45deg);transition:transform 120ms ease}"
      + ".rssh-rownote-btn[aria-expanded=\"true\"] .rssh-rownote-chevron{transform:rotate(45deg)}"
      + ".rssh-rownote-body{box-sizing:border-box;max-height:240px;margin-top:4px;padding:6px 0 0;border-top:0.5px solid var(--dsw-alias-border-l2);overflow:auto;font-family:Consolas,monospace;font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere}"
      + ".rssh-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:28px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;white-space:nowrap;cursor:pointer}"
      + ".rssh-btn:disabled{opacity:.4;cursor:default}"
      + ".rssh-btn-md{height:36px;padding:0 14px;border-radius:var(--dsw-radius-md);font-size:14px;line-height:22px}"
      + ".rssh-btn-primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font-weight:500;min-width:72px}"
      + ".rssh-btn-danger{border-color:transparent;background:transparent;color:var(--dsw-alias-state-error-primary)}"
      + ".rssh-btn-link{border-color:transparent;background:transparent;color:var(--dsw-alias-label-tertiary)}"
      + ".rssh-btn:focus-visible,.rssh-add:focus-visible,.rssh-foldsum:focus-visible,.rssh-pwbtn:focus-visible,.rssh-rownote-btn:focus-visible,.rssh-check:focus-visible{outline:none;box-shadow:0 0 0 var(--dsw-focus-ring-width,2px) var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}"
      + ".rssh-add{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:44px;padding:0 14px;border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-lg);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14px;line-height:22px;cursor:pointer}"
      + ".rssh-add:disabled{opacity:.4;cursor:default}"
      + ".rssh-empty-set{margin:0;padding:4px 2px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary)}"
      + ".rssh-fold{margin:0}"
      + ".rssh-foldsum{box-sizing:border-box;display:flex;align-items:center;gap:6px;width:fit-content;max-width:100%;padding:2px 6px 2px 4px;margin-left:-4px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;font:inherit;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary);cursor:pointer;list-style:none}"
      + ".rssh-foldsum::-webkit-details-marker{display:none}"
      + ".rssh-foldsum::before{content:'';flex:none;box-sizing:border-box;width:5px;height:5px;border-right:1.5px solid currentcolor;border-bottom:1.5px solid currentcolor;transform:rotate(-45deg) translate(-1px,-1px);transition:transform 120ms ease}"
      + ".rssh-fold[open] > .rssh-foldsum::before{transform:rotate(45deg) translate(-1px,-1px)}"
      + ".rssh-foldbody{display:flex;flex-direction:column;gap:12px;padding-top:12px;border-top:0.5px solid var(--dsw-alias-border-l2)}"
      + ".rssh-editor{box-sizing:border-box;display:flex;flex-direction:column;gap:14px;padding:14px 16px;border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform)}"
      + ".rssh-editor .rssh-select{max-width:240px}"
      + ".rssh-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}"
      + ".rssh-span2{grid-column:1 / -1}"
      + ".rssh-field{display:flex;flex-direction:column;gap:6px;min-width:0}"
      + ".rssh-label{display:inline-flex;align-items:center;gap:10px;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary)}"
      + ".rssh-row > .rssh-label{display:flex;margin-bottom:2px}"
      + ".rssh-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}"
      + ".rssh-errtext{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary)}"
      + ".rssh-input,.rssh-select{box-sizing:border-box;width:100%;height:32px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);font:inherit;font-size:14px;line-height:22px;background-color:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}"
      + ".rssh-select{appearance:none;-webkit-appearance:none;padding-right:32px;cursor:pointer}"
      /* 自绘下拉箭头（与宿主设置页同一个 12px 箭头；data-URI 里的描边色无法引用变量，取两种主题通用的说明文字灰） */
      + ".rssh-select{background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='%2381858C' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\");background-repeat:no-repeat;background-position:right 12px center;background-size:12px 12px}"
      + ".rssh-input:focus,.rssh-select:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}"
      + ".rssh-input::placeholder{color:var(--dsw-alias-label-dimmed)}"
      + ".rssh-input:disabled,.rssh-select:disabled{opacity:.6;cursor:default}"
      + ".rssh-pwwrap{position:relative}"
      + ".rssh-pwwrap .rssh-input{padding-right:48px}"
      + ".rssh-pwbtn{position:absolute;inset:1px 1px 1px auto;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:40px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm);background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}"
      + ".rssh-toggle{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary);cursor:pointer}"
      + ".rssh-toggle-text{display:flex;flex:1 1 0;flex-direction:column;gap:2px;min-width:0}"
      + ".rssh-check{box-sizing:border-box;flex:none;width:16px;height:16px;margin:2px 0 0;cursor:pointer;accent-color:var(--dsw-alias-brand-primary)}"
      + ".rssh-divider{margin:0;border:0;border-top:0.5px solid var(--dsw-alias-border-l2)}"
      + ".rssh-subhead{margin:0;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary)}"
      + ".rssh-formwrap{display:flex;flex-direction:column;gap:14px;min-width:0}"
      + ".rssh-formactions,.rssh-dialogactions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}"
      /* 弹窗底部：两颗按钮都是 36px（与宿主对话框一致），危险按钮带红色细描边 */
      + ".rssh-dialogactions .rssh-btn{height:36px;padding:0 14px;border-radius:var(--dsw-radius-md);font-size:14px;line-height:22px}"
      + ".rssh-dialogactions .rssh-btn-danger{box-shadow:inset 0 0 0 0.5px var(--dsw-alias-state-error-primary)}"
      + ".rssh-inline-note{margin-right:auto;font-size:12px;line-height:18px;overflow-wrap:anywhere}"
      + ".rssh-note{box-sizing:border-box;margin:0;padding:8px 12px;border-radius:var(--dsw-radius-md);font-size:12px;line-height:18px;overflow-wrap:anywhere;white-space:pre-wrap;max-height:160px;overflow:auto;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary)}"
      + ".rssh-note-ok{color:var(--dsw-alias-state-success-primary)}"
      + ".rssh-note-err{color:var(--dsw-alias-state-error-primary)}"
      + ".rssh-confirm{width:min(480px,100%)!important}"
      + ".rssh-confirmbody{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}"
      + ".rssh-form-dialog{width:min(600px,94vw)!important}"
      + ".rssh-pick{display:flex;flex-direction:column;gap:2px;box-sizing:border-box;max-height:320px;margin:0;padding:0;overflow:auto;list-style:none}"
      + ".rssh-pick-row{display:flex;align-items:center;gap:10px;box-sizing:border-box;padding:8px 10px;border-radius:var(--dsw-radius-md);cursor:pointer}"
      + ".rssh-pick-main{display:flex;flex:1 1 0;flex-direction:column;gap:2px;min-width:0}"
      /* ---- 其余页签（远程文件 / 终端 / 目录选择）共用的控件：换成同一套按钮、输入框 ---- */
      + ".rssh-pathbar .rssh-btn,.rssh-terminal-input-row .rssh-btn,.rssh-terminal-bar .rssh-btn{height:32px;border-radius:var(--dsw-radius-md);font-size:13px;line-height:20px}"
      + ".rssh-row{margin:6px 0}"
      + ".rssh-card{box-sizing:border-box;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);margin:8px 0;background:var(--dsw-alias-bg-layer-2)}"
      + ".rssh-title{font-weight:600;font-size:13px}"
      + ".rssh-sub{color:var(--dsw-alias-label-tertiary);font-size:11px}"
      + ".rssh-actions{margin-top:6px;display:flex;gap:5px;flex-wrap:wrap}"
      + ".rssh-tree-item{display:flex;align-items:center;gap:5px;padding:3px 5px;cursor:pointer;border-radius:3px}"
      + ".rssh-tree-dir{color:var(--dsw-alias-state-business-primary)}"
      + ".rssh-tree-file{color:var(--dsw-alias-label-primary)}"
      + ".rssh-tree-size{color:var(--dsw-alias-label-caption);font-size:11px;margin-left:auto}"
      + ".rssh-pathbar{display:flex;gap:4px;align-items:center;margin:4px 0}"
      + ".rssh-pathbar .rssh-input{flex:1;margin:0}"
      + ".rssh-content{white-space:pre-wrap;font-family:Consolas,monospace;font-size:12px;background:var(--dsw-alias-markdown-code-block);color:var(--dsw-alias-label-primary);padding:8px;border-radius:4px;margin-top:6px;max-height:400px;overflow:auto}"
      + ".rssh-terminal{background:var(--dsw-alias-markdown-code-block);color:var(--dsw-alias-label-primary);border-radius:4px;padding:6px;margin-top:8px;font-family:Consolas,monospace;font-size:12px}"
      + ".rssh-terminal-out{white-space:pre-wrap;max-height:320px;overflow:auto;min-height:120px;line-height:1.4}"
      + ".rssh-terminal-bar{display:flex;gap:5px;align-items:center;margin-bottom:4px}"
      + ".rssh-terminal-input-row{display:flex;gap:4px;margin-top:5px}"
      + ".rssh-terminal-input-row .rssh-input{flex:1}"
      + ".rssh-ok{color:var(--dsw-alias-state-success-primary)}"
      + ".rssh-err{color:var(--dsw-alias-state-error-primary)}"
      + ".rssh-muted{color:var(--dsw-alias-label-tertiary);font-size:12px;padding:6px 0}"
      + ".rssh-empty{padding:12px;text-align:center;color:var(--dsw-alias-label-tertiary);font-size:12px}"
      + ".rssh-flow-dialog{width:690px!important;max-width:94vw!important;min-width:460px;resize:horizontal;overflow:auto!important}"
      + ".rssh-seg{display:flex;gap:0;margin-bottom:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;overflow:hidden}"
      + ".rssh-seg-btn{flex:1;padding:7px 12px;text-align:center;cursor:pointer;font-size:12px;font-weight:500;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);border:none;transition:background .15s}"
      + ".rssh-seg-btn.active{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-foreground)}"
      + ".rssh-pick-tree{border:1px solid var(--dsw-alias-border-l1);border-radius:4px;max-height:240px;overflow-y:auto;margin-top:4px;background:var(--dsw-alias-bg-layer-2)}"
      + ".rssh-pick-empty{padding:12px;text-align:center;color:var(--dsw-alias-label-tertiary);font-size:11px}"
      /* 悬停效果只在支持悬停的设备上给（触屏上点一下会卡在 :hover 态）—— 与宿主写法一致 */
      + "@media (hover: hover){"
      + ".rssh-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-solid)}"
      + ".rssh-btn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}"
      + ".rssh-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}"
      + ".rssh-btn-danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger)}"
      + ".rssh-btn-link:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}"
      + ".rssh-add:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}"
      + ".rssh-foldsum:hover{color:var(--dsw-alias-label-primary)}"
      + ".rssh-pwbtn:hover{color:var(--dsw-alias-label-primary)}"
      + ".rssh-pick-row:hover{background:var(--dsw-alias-interactive-bg-hover)}"
      + ".rssh-tree-item:hover{background:var(--dsw-alias-interactive-bg-hover)}"
      + ".rssh-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}"
      + "}"
      + "@media (prefers-reduced-motion: reduce){"
      + ".rssh-dot-run{animation:none}"
      + ".rssh-foldsum::before,.rssh-rownote-chevron{transition:none}"
      + "}"
      // ---- 远程工作区的 DSH 内置「文件」页签（dsh-client-ui-sidebar-files，未装 better-sidebar 时）----
      // 仅对打了 data-rssh-remote-files="1" / data-rssh-remote-path="1" 的节点生效（由脚本按 listWorkspaces
      // 的镜像路径判定）；本地工作区完全不受影响。
      // PathLabel 根部加「远程」徽标（文案来自 data-rssh-badge，跟随语言），名称段加粗；
      // 文件树文件夹图标改暖橙色、行距略放松，观感向 better-sidebar 靠拢。
      + "[data-path-label][data-rssh-remote-path='1']{align-items:center}"
      + "[data-path-label][data-rssh-remote-path='1']::before{content:attr(data-rssh-badge);flex:none;align-self:center;margin-right:6px;padding:0 5px;height:16px;line-height:15px;border-radius:4px;font-size:10px;font-weight:600;letter-spacing:.04em;white-space:nowrap;color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-tertiary);border:.5px solid var(--dsw-alias-state-warn-primary)}"
      + "[data-path-label][data-rssh-remote-path='1'] > span > span:last-child{font-weight:600}"
      + "[data-files-navigator][data-rssh-remote-files='1'] [data-files-body] li[data-files-entry='directory'] > div > button > svg:first-child{color:var(--dsw-alias-state-warn-primary)}"
      + "[data-files-navigator][data-rssh-remote-files='1'] [data-files-body] li[data-files-entry] > div > button{padding:6px 10px;gap:7px}"
      + "[data-files-navigator][data-rssh-remote-files='1'] [data-files-body] li[data-files-entry='directory'] > div > button{font-weight:500}";

    // ---- 国际化（跟随 DSH 设置中的语言自动切换）----
    var NS = "dsh-remote-ssh";
    var zh = {
      "tabs.files": "远程文件",
      "tabs.term": "远程终端",
      "settings.nav": "远程连接",
      "settings.desc": "管理 SSH 连接和远程工作区。连接保存并测试通过后，在「添加工作区」里选「远程目录」，就能打开远端上的项目。",
      "settings.empty": "还没有连接。点下面的「添加连接」，或从 ~/.ssh/config 导入。",
      "settings.add": "添加连接",
      "settings.workspaces": "远程工作区",
      "settings.name": "名称",
      "settings.namePlaceholder": "如：我的超算",
      "settings.host": "主机",
      "settings.hostPlaceholder": "login.example.com",
      "settings.port": "端口",
      "settings.user": "用户名",
      "settings.userPlaceholder": "your-username",
      "settings.auth": "认证方式",
      "settings.key": "SSH 密钥（推荐）",
      "settings.password": "密码",
      "settings.keyPath": "私钥路径",
      "settings.keyPathPlaceholder": "~/.ssh/id_rsa",
      "settings.passwordField": "密码",
      "settings.remoteRoot": "默认远程目录",
      "settings.proxyJump": "跳板机（可选）",
      "settings.edit": "编辑",
      "settings.saveEdit": "保存修改",
      "settings.cancelEdit": "取消编辑",
      "env.remotePath": "远端路径",
      "env.localMirror": "本地镜像",
      "env.localDir": "本地目录",
      "env.copy": "复制",
      "env.copied": "已复制",
      "settings.editTitle": "编辑连接",
      "settings.editingHint": "改完点「保存修改」——工作区和已有会话都挂在这个连接下，不用重建。",
      "settings.test": "测试连接",
      "settings.saved": "已保存",
      "settings.connOk": "连接成功",
      "settings.connFail": "连接失败: ",
      "settings.errSave": "保存失败",
      "settings.guards": "写回与终端（进阶）",
      "settings.guardsHint": "集成终端起不来时，在最下面填 node 的路径；另外两项决定 agent 的 write / edit 推送失败时要不要让模型看见、推送前要不要先检查远端。",
      "settings.nodePath": "node 路径",
      "settings.writeBackFailure": "写回推送失败时",
      "settings.wbError": "让模型看见（工具报错，推荐）",
      "settings.wbLog": "只写日志（不打扰模型）",
      "settings.writeBackFreshness": "推送前检查远端是否被改过",
      "settings.wsWriteBack": "启用写回",
      "settings.wsWriteBackExclude": "写回排除",
      "settings.saveGuards": "保存",
      "settings.wsSyncPaths": "同步范围",
      "settings.wsSyncExclude": "同步排除",
      "settings.wsSyncMaxBytes": "体积上限（GiB）",
      "settings.syncScope": "新工作区的默认同步范围",
      "settings.syncScopeHint": "只同步需要的子路径。远程目录很大（比如整个 ~）时尤其重要：整树同步会先被体积上限拦下。留空 = 整个目录。",
      "settings.defaultSyncPaths": "默认同步范围",
      "settings.defaultSyncExclude": "默认同步排除",
      "settings.defaultSyncMaxBytes": "默认体积上限（GiB）",
      "settings.connections": "连接",
      "settings.testing": "测试中…",
      "settings.notTested": "还没有测试过",
      "settings.lastTestOk": "上次测试：连接成功",
      "settings.lastTestFail": "上次测试：连接失败",
      "settings.authKeyShort": "密钥",
      "settings.authPwdShort": "密码",
      "settings.viaJump": "经 {name}",
      "settings.show": "显示",
      "settings.hide": "隐藏",
      "settings.advanced": "高级设置",
      "settings.writeBackSync": "写回与同步",
      "settings.wsWriteBackHint": "agent 的 write / edit 会同步写到远端文件。",
      "settings.wsWriteBackOn": "写回已开启",
      "settings.wsWriteBackOff": "写回已关闭",
      "settings.wsScopeAll": "整树同步",
      "settings.wsScopeN": "同步 {n} 项",
      "settings.unsaved": "未保存",
      "settings.wsEmpty": "还没有远程工作区。在侧边栏或对话顶部的「添加工作区」里选「远程目录」。",
      "settings.listHint": "逗号或换行分隔",
      "settings.listSep": "、",
      "settings.nodePathHint": "留空 = 自动解析。",
      "settings.writeBackFreshnessHint": "发现远端被别处改过就不推送、并报告。推荐保持开启。",
      "settings.saveAndTest": "保存并测试",
      "settings.pwKeepHint": "留空 = 保留已保存的密码。",
      "settings.errRequired": "主机和用户名必须填写。",
      "settings.errPort": "端口应是 1–65535 之间的数字。",
      "settings.errLoad": "读取连接列表失败：",
      "settings.errDelete": "删除失败：",
      "settings.deleteBlockedSync": "这个连接下的工作区正在同步，等它结束再删。",
      "settings.confirmDeleteTitle": "删除连接？",
      "settings.confirmDeleteBody": "「{name}」会被删除。{detail}远端上的文件不受影响；此操作不能撤销。",
      "settings.confirmDeleteCascade": "它下面的 {n} 个远程工作区也会一并移除，本机的镜像目录会被删除：{names}。",
      "settings.confirmDeleteWsTitle": "删除工作区？",
      "settings.confirmDeleteWsBody": "「{name}」的本机记录会被移除，镜像目录一并删除 —— 镜像里还没推送到远端的改动会丢失，正在使用它的工作区会失效。远端上的文件不受影响。",
      "settings.doImport": "导入",
      "settings.importNone": "先勾选要导入的主机。",
      "settings.importPartial": "导入了 {ok} 个，{fail} 个失败：",
      "common.cancel": "取消",
      "sync.upDone": "推送完成",
      "sync.upFail": "推送失败: ",
      "common.selectProfile": "— 选择连接 —",
      "common.profile": "连接配置",
      "common.save": "保存",
      "common.open": "打开",
      "common.close": "关闭",
      "common.noEntries": "（无子目录）",
      "common.delete": "删除",
      "common.up": "⬆ 上级",
      "common.loading": "加载中…",
      "common.processing": "处理中…",
      "common.errList": "读取目录失败",
      "files.workspace": "远程工作区",
      "files.selectWorkspace": "— 选择工作区 —",
      "files.orProfile": "或直接选连接配置",
      "files.defaultDir": "默认目录（打开该工作区时进入的远程目录）",
      "files.reading": "读取中…",
      "files.errRead": "读取失败",
      "files.errSave": "保存失败",
      "files.errSaveDefaultDir": "保存默认目录失败",
      "files.binary": "二进制文件，无法预览",
      "files.remoteBadge": "远程",
      "files.remotePathHint": "远程工作区路径（由 dsh-remote-ssh 显示）",
      "term.title": "终端 {id}",
      "term.exited": " (已退出)",
      "term.connecting": "正在连接…",
      "term.noOutput": "(无输出)",
      "term.inputPlaceholder": "输入命令后回车…",
      "term.send": "发送",
      "term.needProfile": "请先选择连接配置",
      "term.newTerminal": "+ 新建终端",
      "term.emptyHint": "从上面的连接配置新建一个终端，直接操作远程环境。",
      "term.errSpawn": "启动终端失败",
      "picker.dir": "目录",
      "picker.choose": "选择此目录",
      "picker.errNameEmpty": "目录名不能为空",
      "picker.errNameBad": "目录名不能包含 / 或 \\，也不能是 . 或 ..",
      "flow.localTitle": "选择本地目录",
      "flow.remoteTitle": "选择远程目录",
      "flow.localDir": "本地目录",
      "flow.remoteDir": "远程目录",
      "flow.addWsTitle": "添加工作区",
      "flow.localSeg": "📁 本地目录",
      "flow.remoteSeg": "🌐 远程目录",
      "flow.syncPaths": "同步范围（可选，留空 = 全局默认/整树）",
      "flow.browse": "浏览",
      "flow.chooseRemote": "选择远程目录…",
      "flow.backLocal": "← 选择本地目录",
      "flow.errCreate": "创建远程工作区失败",
      "flow.errMkdir": "新建目录失败",
      "settings.importSshConfig": "从 ~/.ssh/config 导入…",
      "settings.importTitle": "导入 ~/.ssh/config 主机",
      "settings.noneFound": "未在 ~/.ssh/config 中发现可用主机",
      "settings.imported": "已导入 {n} 个连接",
      "sync.down": "↓ 同步到本地",
      "sync.up": "↑ 推送到远端",
      "sync.syncing": "同步中…",
      "sync.pushing": "推送中…",
      "sync.done": "同步完成",
      "sync.fail": "同步失败: ",
      "ops.search": "🔍 搜索",
      "ops.find": "按名查找",
      "ops.searchPh": "正则或关键词…",
      "ops.globPh": "*.py",
      "ops.newDir": "📁 新建目录",
      "ops.newDirPh": "目录名",
      "ops.rename": "✏ 重命名/移动",
      "ops.renamePh": "目标路径",
      "ops.delete": "🗑 删除",
      "ops.confirmDel": "确认删除远程文件/目录？（不可恢复）",
      "ops.grepTitle": "远程内容搜索 (grep)",
      "ops.globTitle": "按文件名查找 (glob)",
      "ops.mkdirTitle": "新建远程目录",
      "ops.moveTitle": "移动/重命名",
      "ops.deleteTitle": "删除远程文件/目录",
      "ops.noMatch": "无匹配",
      "ops.done": "操作完成",
      "ops.fail": "操作失败"
    };
    var en = {
      "tabs.files": "Remote Files",
      "tabs.term": "Remote Terminal",
      "settings.nav": "Remote Connections",
      "settings.desc": "Manage SSH connections and remote workspaces. Once a connection is saved and passes the test, choose “Remote directory” under “Add workspace” to open a project on the remote.",
      "settings.empty": "No connections yet. Click Add Connection below, or import from ~/.ssh/config.",
      "settings.add": "Add Connection",
      "settings.workspaces": "Remote Workspaces",
      "settings.name": "Name",
      "settings.namePlaceholder": "e.g. My HPC",
      "settings.host": "Host",
      "settings.hostPlaceholder": "login.example.com",
      "settings.port": "Port",
      "settings.user": "User",
      "settings.userPlaceholder": "your-username",
      "settings.auth": "Authentication",
      "settings.key": "Key (recommended)",
      "settings.password": "Password",
      "settings.keyPath": "Private key path",
      "settings.keyPathPlaceholder": "~/.ssh/id_rsa",
      "settings.passwordField": "Password",
      "settings.remoteRoot": "Default remote directory",
      "settings.proxyJump": "Jump host (optional)",
      "settings.edit": "Edit",
      "settings.saveEdit": "Save Changes",
      "settings.cancelEdit": "Cancel",
      "env.remotePath": "Remote path",
      "env.localMirror": "Local mirror",
      "env.localDir": "Local directory",
      "env.copy": "Copy",
      "env.copied": "Copied",
      "settings.editTitle": "Edit Connection",
      "settings.editingHint": "Save when done — workspaces and existing sessions stay attached to this connection.",
      "settings.test": "Test Connection",
      "settings.saved": "Saved",
      "settings.connOk": "Connected",
      "settings.connFail": "Connection failed: ",
      "settings.errSave": "Save failed",
      "settings.guards": "Write-back & terminal (advanced)",
      "settings.guardsHint": "If the integrated terminal cannot start, set the path to node at the bottom. The other two decide whether a failed write-back push is surfaced to the model, and whether to check the remote before pushing.",
      "settings.nodePath": "Path to node",
      "settings.writeBackFailure": "When a write-back push fails",
      "settings.wbError": "Make it visible to the model (tool error, recommended)",
      "settings.wbLog": "Log only (do not disturb the model)",
      "settings.writeBackFreshness": "Check the remote before pushing",
      "settings.wsWriteBack": "Enable write-back",
      "settings.wsWriteBackExclude": "Write-back excludes",
      "settings.saveGuards": "Save",
      "settings.wsSyncPaths": "Sync scope",
      "settings.wsSyncExclude": "Sync excludes",
      "settings.wsSyncMaxBytes": "Size limit (GiB)",
      "settings.syncScope": "Default sync scope for new workspaces",
      "settings.syncScopeHint": "Sync only the sub-paths you need. This matters most for large remote directories such as the whole home directory: a whole-tree sync is refused by the size limit first. Empty = the whole directory.",
      "settings.defaultSyncPaths": "Default sync scope",
      "settings.defaultSyncExclude": "Default sync excludes",
      "settings.defaultSyncMaxBytes": "Default size limit (GiB)",
      "settings.connections": "Connections",
      "settings.testing": "Testing…",
      "settings.notTested": "Not tested yet",
      "settings.lastTestOk": "Last test: connected",
      "settings.lastTestFail": "Last test: failed",
      "settings.authKeyShort": "Key",
      "settings.authPwdShort": "Password",
      "settings.viaJump": "via {name}",
      "settings.show": "Show",
      "settings.hide": "Hide",
      "settings.advanced": "Advanced",
      "settings.writeBackSync": "Write-back & sync",
      "settings.wsWriteBackHint": "The agent's write / edit tools also write the file on the remote.",
      "settings.wsWriteBackOn": "Write-back on",
      "settings.wsWriteBackOff": "Write-back off",
      "settings.wsScopeAll": "Whole tree",
      "settings.wsScopeN": "Sync {n} path(s)",
      "settings.unsaved": "Unsaved",
      "settings.wsEmpty": "No remote workspaces yet. Choose “Remote directory” under “Add workspace” in the sidebar or above the conversation.",
      "settings.listHint": "Comma or newline separated",
      "settings.listSep": ", ",
      "settings.nodePathHint": "Empty = auto-resolve.",
      "settings.writeBackFreshnessHint": "Skip the push and report when the remote changed elsewhere. Recommended on.",
      "settings.saveAndTest": "Save and test",
      "settings.pwKeepHint": "Leave blank to keep the saved password.",
      "settings.errRequired": "Host and user are required.",
      "settings.errPort": "Port must be a number from 1 to 65535.",
      "settings.errLoad": "Failed to load connections: ",
      "settings.errDelete": "Delete failed: ",
      "settings.deleteBlockedSync": "A workspace on this connection is syncing. Wait for it to finish.",
      "settings.confirmDeleteTitle": "Delete connection?",
      "settings.confirmDeleteBody": "“{name}” will be deleted. {detail}Files on the remote are not touched; this cannot be undone.",
      "settings.confirmDeleteCascade": "Its {n} remote workspace(s) are removed as well, together with their local mirror folders: {names}. ",
      "settings.confirmDeleteWsTitle": "Delete workspace?",
      "settings.confirmDeleteWsBody": "The local record of “{name}” is removed together with its mirror folder. Changes in the mirror that were never pushed are lost, and sessions using this workspace stop working. Files on the remote are not touched.",
      "settings.doImport": "Import",
      "settings.importNone": "Select the hosts to import first.",
      "settings.importPartial": "Imported {ok}, {fail} failed: ",
      "common.cancel": "Cancel",
      "sync.upDone": "Push complete",
      "sync.upFail": "Push failed: ",
      "common.selectProfile": "— Select profile —",
      "common.profile": "Profile",
      "common.save": "Save",
      "common.open": "Open",
      "common.close": "Close",
      "common.noEntries": "(no subdirectories)",
      "common.delete": "Delete",
      "common.up": "⬆ Up",
      "common.loading": "Loading…",
      "common.processing": "Processing…",
      "common.errList": "Failed to list directory",
      "files.workspace": "Remote Workspace",
      "files.selectWorkspace": "— Select workspace —",
      "files.orProfile": "or pick a profile directly",
      "files.defaultDir": "Default directory (entered when opening this workspace)",
      "files.reading": "Reading…",
      "files.errRead": "Failed to read",
      "files.errSave": "Failed to save",
      "files.errSaveDefaultDir": "Failed to save default directory",
      "files.binary": "Binary file — preview not available",
      "files.remoteBadge": "REMOTE",
      "files.remotePathHint": "Remote workspace path (shown by dsh-remote-ssh)",
      "term.title": "Terminal {id}",
      "term.exited": " (exited)",
      "term.connecting": "Connecting…",
      "term.noOutput": "(no output)",
      "term.inputPlaceholder": "Type a command and press Enter…",
      "term.send": "Send",
      "term.needProfile": "Select a profile first",
      "term.newTerminal": "+ New terminal",
      "term.emptyHint": "Create a terminal from the profile above to operate the remote environment.",
      "term.errSpawn": "Failed to start terminal",
      "picker.dir": "Directory",
      "picker.choose": "Choose this directory",
      "picker.errNameEmpty": "Folder name cannot be empty",
      "picker.errNameBad": "Folder name cannot contain / or \\, nor be . or ..",
      "flow.localTitle": "Select Local Directory",
      "flow.remoteTitle": "Select Remote Directory",
      "flow.localDir": "Local directory",
      "flow.remoteDir": "Remote directory",
      "flow.addWsTitle": "Add Workspace",
      "flow.localSeg": "📁 Local",
      "flow.remoteSeg": "🌐 Remote",
      "flow.syncPaths": "Sync scope (optional, empty = global default / whole tree)",
      "flow.browse": "Browse",
      "flow.chooseRemote": "Choose remote directory…",
      "flow.backLocal": "← Choose local directory",
      "flow.errCreate": "Failed to create remote workspace",
      "flow.errMkdir": "Failed to create the folder",
      "settings.importSshConfig": "Import from ~/.ssh/config…",
      "settings.importTitle": "Import ~/.ssh/config hosts",
      "settings.noneFound": "No usable hosts found in ~/.ssh/config",
      "settings.imported": "Imported {n} connection(s)",
      "sync.down": "↓ Sync from remote",
      "sync.up": "↑ Push to remote",
      "sync.syncing": "Syncing…",
      "sync.pushing": "Pushing…",
      "sync.done": "Sync complete",
      "sync.fail": "Sync failed: ",
      "ops.search": "🔍 Search",
      "ops.find": "Find by name",
      "ops.searchPh": "regex or keyword…",
      "ops.globPh": "*.py",
      "ops.newDir": "📁 New dir",
      "ops.newDirPh": "dir name",
      "ops.rename": "✏ Rename/Move",
      "ops.renamePh": "target path",
      "ops.delete": "🗑 Delete",
      "ops.confirmDel": "Confirm delete remote file/dir? (irreversible)",
      "ops.grepTitle": "Remote content search (grep)",
      "ops.globTitle": "Find by name (glob)",
      "ops.mkdirTitle": "Create remote directory",
      "ops.moveTitle": "Move/Rename",
      "ops.deleteTitle": "Delete remote file/dir",
      "ops.noMatch": "No match",
      "ops.done": "Done",
      "ops.fail": "Operation failed"
    };
    var i18n = {
      t: function (key) { return key; },
      subscribe: function () { return function () {}; },
      getSnapshot: function () { return 0; }
    };
    function useT() {
      var state = React.useState(0);
      var force = state[1];
      React.useEffect(function () {
        return i18n.subscribe(function () { force(function (n) { return n + 1; }); });
      }, []);
      return i18n.t;
    }

    // ---- 跨会话切换的状态记忆（按 sessionId 分桶，模块级存活，页面刷新即失效）----
    var memoryBySession = {};
    function useSessionMemory(sessionId, key, initial) {
      var sid = sessionId || "global";
      var bucket = memoryBySession[sid] || (memoryBySession[sid] = {});
      var state = React.useState(function () {
        if (Object.prototype.hasOwnProperty.call(bucket, key)) return bucket[key];
        var init = typeof initial === "function" ? initial() : initial;
        return bucket[key] = init;
      });
      var value = state[0], setValue = state[1];
      React.useEffect(function () { bucket[key] = value; }, [value]);
      return [value, setValue];
    }

    // ---- 与 Host 半边的 JSON RPC ----
    async function api(method, args) {
      try {
        var r = await fetch("/remote-ssh/api/" + method, {
          method: "POST",
          headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest" },
          body: JSON.stringify(args || {})
        });
        var j = await r.json();
        if (j && j.ok) return j.value;
        return { ok: false, error: (j && j.error && j.error.message) || ("HTTP " + r.status) };
      } catch (e) {
        return { ok: false, error: String(e && e.message ? e.message : e) };
      }
    }

    // ---- 跨页签「打开工作区」的轻量共享选择 ----
    var sel = { workspaceId: null };
    var selListeners = [];
    function setSelWorkspace(id) { sel.workspaceId = id; selListeners.forEach(function (fn) { fn(); }); }
    function subscribeSel(fn) { selListeners.push(fn); return function () { var i = selListeners.indexOf(fn); if (i >= 0) selListeners.splice(i, 1); }; }

    // ---- 通用：拉取连接配置（refreshKey 变化时重新拉取，避免缓存过期）----
    function useProfiles(refreshKey) {
      var state = React.useState([]);
      var profiles = state[0], setProfiles = state[1];
      React.useEffect(function () {
        api("listProfiles").then(function (r) { if (r && r.ok) setProfiles(r.profiles || []); });
      }, [refreshKey]);
      return profiles;
    }

    /** 字段：标签 + 输入框（+ 一行说明）。wide = 在两列网格里占满一行；required = 必填（只做标记与无障碍声明，校验在提交处统一做）。 */
    function Field(props) {
      var id = React.useId ? React.useId() : null;
      var hintId = props.hint && id ? id + "h" : null;
      return h("div", { className: "rssh-field" + (props.wide ? " rssh-span2" : "") },
        h("label", { className: "rssh-label", htmlFor: id }, props.label),
        h("input", { id: id, className: "rssh-input", type: props.type || "text", value: props.value, placeholder: props.placeholder,
          autoFocus: props.autoFocus, autoComplete: "off", spellCheck: false, inputMode: props.inputMode,
          "aria-required": props.required ? "true" : undefined, "aria-describedby": hintId || undefined,
          onChange: function (e) { props.onChange(e.target.value); } }),
        props.hint ? h("p", { id: hintId, className: "rssh-hint" }, props.hint) : null
      );
    }
    /** 字段：标签 + 下拉框。options: [{ value, text }]。 */
    function SelectField(props) {
      var id = React.useId ? React.useId() : null;
      var hintId = props.hint && id ? id + "h" : null;
      return h("div", { className: "rssh-field" + (props.wide ? " rssh-span2" : "") },
        h("label", { className: "rssh-label", htmlFor: id }, props.label),
        h("select", { id: id, className: "rssh-select", value: props.value, "aria-describedby": hintId || undefined,
          onChange: function (e) { props.onChange(e.target.value); } },
          (props.options || []).map(function (o) { return h("option", { key: o.value, value: o.value }, o.text); })
        ),
        props.hint ? h("p", { id: hintId, className: "rssh-hint" }, props.hint) : null
      );
    }
    /** 密码字段：右侧有「显示 / 隐藏」。 */
    function SecretField(props) {
      var id = React.useId ? React.useId() : null;
      var hintId = props.hint && id ? id + "h" : null;
      var st = React.useState(false);
      var show = st[0], setShow = st[1];
      return h("div", { className: "rssh-field" + (props.wide ? " rssh-span2" : "") },
        h("label", { className: "rssh-label", htmlFor: id }, props.label),
        h("div", { className: "rssh-pwwrap" },
          h("input", { id: id, className: "rssh-input", type: show ? "text" : "password", value: props.value, placeholder: props.placeholder,
            autoComplete: "new-password", spellCheck: false, "aria-describedby": hintId || undefined,
            onChange: function (e) { props.onChange(e.target.value); } }),
          h("button", { type: "button", className: "rssh-pwbtn", onClick: function () { setShow(!show); } }, show ? props.hideText : props.showText)
        ),
        props.hint ? h("p", { id: hintId, className: "rssh-hint" }, props.hint) : null
      );
    }

    // ---- 同步范围输入框 ↔ 宿主要的数据形状（issue #28）----
    // 输入框统一是「逗号或换行分隔」的文本，宿主存数组；体积上限界面按 GiB 填、宿主存字节。
    // 拆分语义要与宿主 normalizeSyncList 一致（逗号/换行/分号都认，去空白、丢空串）。

    /** 「逗号或换行分隔」的列表文本 → 数组。 */
    function splitList(value) {
      return String(value == null ? "" : value).split(/[\n,;]/).map(function (s) { return s.trim(); }).filter(Boolean);
    }

    /** 字节数 → GiB 文本（空 = 用宿主内置默认上限）。 */
    function bytesToGibText(bytes) {
      var n = Number(bytes) || 0;
      if (!n) return "";
      return String(Math.round((n / 1073741824) * 100) / 100);
    }

    /** GiB 文本 → 字节；空/非法 → 0（= 用宿主内置默认上限）。 */
    function gibTextToBytes(text) {
      var n = parseFloat(String(text == null ? "" : text).replace(/[^0-9.]/g, ""));
      if (!isFinite(n) || n <= 0) return 0;
      return Math.round(n * 1073741824);
    }

    /** 宿主返回的偏好 → 界面状态（数组转文本，字节转 GiB）。 */
    function prefsForUi(p) {
      var v = p || {};
      return {
        nodePath: String(v.nodePath || ""),
        writeBackFailure: String(v.writeBackFailure || "error"),
        writeBackFreshness: v.writeBackFreshness !== false,
        defaultSyncPaths: (v.defaultSyncPaths || []).join(", "),
        defaultSyncExclude: (v.defaultSyncExclude || []).join(", "),
        defaultSyncMaxBytes: bytesToGibText(v.defaultSyncMaxBytes)
      };
    }

    // ======================================================================
    // 远程操作弹窗（grep / glob / mkdir / move / delete）
    // ======================================================================
    function OpsModal(props) {
      var d = props.opsDlg;
      var t = props.t;
      var patchOps = props.patchOps;
      var runOps = props.runOps;
      var title = ({
        grep: t("ops.grepTitle"), glob: t("ops.globTitle"), mkdir: t("ops.mkdirTitle"),
        move: t("ops.moveTitle"), delete: t("ops.deleteTitle")
      })[d.type] || "";
      var isGrep = d.type === "grep";
      var isGlob = d.type === "glob";
      var isMove = d.type === "move";
      var isDel = d.type === "delete";
      // 结果渲染
      var resultEl = null;
      if (d.result) {
        var r = d.result;
        if (isGrep) {
          var ms = r.matches || [];
          resultEl = h("div", { style: { maxHeight: 260, overflow: "auto", marginTop: 8, fontSize: 11, whiteSpace: "pre-wrap", fontFamily: "monospace" } },
            !r.ok ? h("div", { className: "rssh-err" }, r.error || t("ops.fail")) :
            ms.length === 0 ? h("div", { className: "rssh-muted" }, t("ops.noMatch")) :
            ms.map(function (m, i) { return h("div", { key: i }, m.file + ":" + m.line + ": " + m.content); }),
            r.truncated ? h("div", { className: "rssh-muted" }, "…") : null
          );
        } else if (isGlob) {
          var fs2 = r.files || [];
          resultEl = h("div", { style: { maxHeight: 260, overflow: "auto", marginTop: 8, fontSize: 11, whiteSpace: "pre-wrap", fontFamily: "monospace" } },
            !r.ok ? h("div", { className: "rssh-err" }, r.error || t("ops.fail")) :
            fs2.length === 0 ? h("div", { className: "rssh-muted" }, t("ops.noMatch")) :
            fs2.map(function (f, i) { return h("div", { key: i }, f); })
          );
        } else {
          // exec 结果（mkdir/move/delete）
          resultEl = h("div", { style: { marginTop: 8 } },
            r.ok ? h("div", { className: "rssh-ok" }, t("ops.done") + (r.stderr ? "  " + String(r.stderr).slice(0, 200) : "")) :
            h("div", { className: "rssh-err" }, (r.error || r.stderr || t("ops.fail")))
          );
        }
      }
      return h(Modal, { open: true, onClose: props.close, title: title, closeLabel: t("common.close"), className: "rssh-flow-dialog" },
        h("div", { style: { display: "flex", flexDirection: "column", gap: 6 } },
          h("input", { className: "rssh-input", value: d.p1, onChange: function (e) { patchOps({ p1: e.target.value }); }, placeholder: isGrep ? t("ops.searchPh") : (isGlob ? t("ops.globPh") : t("ops.newDirPh")) }),
          isGrep ? h("input", { className: "rssh-input", value: d.p2, onChange: function (e) { patchOps({ p2: e.target.value }); }, placeholder: "*.py (include)" }) : null,
          isMove ? h("input", { className: "rssh-input", value: d.p2, onChange: function (e) { patchOps({ p2: e.target.value }); }, placeholder: t("ops.renamePh") }) : null,
          h("div", { className: "rssh-actions" },
            h("button", { className: "rssh-btn", onClick: runOps, disabled: d.busy }, d.busy ? t("common.processing") : (isDel ? t("ops.delete") : t("common.save"))),
            h("button", { className: "rssh-btn", onClick: props.close, disabled: d.busy }, t("common.close"))
          ),
          resultEl
        )
      );
    }

    // ======================================================================
    // 远程文件页签
    // ======================================================================
    function FilesTab(props) {
      var t = useT();
      var sessionId = props.sessionId;
      var betterSidebar = props.betterSidebar;
      var [workspaces, setWorkspaces] = React.useState([]);
      var profiles = useProfiles();
      var [wsId, setWsId] = useSessionMemory(sessionId, "wsId", sel.workspaceId);
      var [profileId, setProfileId] = useSessionMemory(sessionId, "profileId", "");
      var [path, setPath] = useSessionMemory(sessionId, "path", "");
      var [entries, setEntries] = useSessionMemory(sessionId, "entries", []);
      var [err, setErr] = React.useState(null);
      var [loading, setLoading] = React.useState(false);
      var [defaultDir, setDefaultDir] = useSessionMemory(sessionId, "defaultDir", "");
      var [opsDlg, setOpsDlg] = React.useState(null); // { type, p1, p2, result, busy }

      React.useEffect(function () {
        api("listWorkspaces").then(function (r) { if (r && r.ok) setWorkspaces(r.workspaces || []); });
        return subscribeSel(function () { setWsId(sel.workspaceId); });
      }, []);

      function load(targetProfile, targetPath) {
        setLoading(true); setErr(null);
        api("listDir", { profileId: targetProfile, path: targetPath }).then(function (r) {
          setLoading(false);
          if (r && r.ok) { setEntries(r.entries || []); setPath(r.path || targetPath); }
          else setErr((r && r.error) || t("common.errList"));
        });
      }

      // 工作区/配置选择变化时进入对应目录
      React.useEffect(function () {
        if (!wsId && !profileId) return;
        var pid = profileId;
        var rootPath = "";
        if (wsId) {
          var ws = workspaces.find(function (w) { return w.id === wsId; });
          if (ws) { pid = ws.profileId; rootPath = ws.remotePath; }
        }
        if (!pid) return;
        setProfileId(pid);
        load(pid, rootPath || undefined);
      }, [wsId, profileId, workspaces]);

      // 选中工作区时，把「默认目录」输入框同步为该工作区的 remotePath。
      React.useEffect(function () {
        if (wsId) {
          var ws = workspaces.find(function (w) { return w.id === wsId; });
          if (ws) setDefaultDir(ws.remotePath || "");
        }
      }, [wsId, workspaces]);

      function saveDefaultDir() {
        if (!wsId) return;
        api("updateWorkspace", { id: wsId, remotePath: defaultDir }).then(function (r) {
          if (r && r.ok) { setWorkspaces(r.workspaces || []); setErr(null); }
          else setErr((r && r.error) || t("files.errSaveDefaultDir"));
        });
      }

      function activeProfileId() {
        if (wsId) {
          var ws = workspaces.find(function (w) { return w.id === wsId; });
          if (ws) return ws.profileId;
        }
        return profileId;
      }
      function opsBase() {
        if (wsId) {
          var ws = workspaces.find(function (w) { return w.id === wsId; });
          if (ws) return ws.remotePath || path || "~";
        }
        return path || "~";
      }
      function openOps(type) {
        var init = { type: type, p1: "", p2: "", result: null, busy: false };
        if (type === "mkdir") init.p1 = path ? (path.replace(/\/+$/, "") + "/") : "";
        if (type === "move") { init.p1 = path ? (path.replace(/\/+$/, "") + "/") : ""; init.p2 = path ? (path.replace(/\/+$/, "") + "/") : ""; }
        if (type === "delete") init.p1 = path ? (path.replace(/\/+$/, "") + "/") : "";
        setOpsDlg(init);
      }
      function patchOps(patch) {
        setOpsDlg(function (d) { var n = {}; for (var k in d) n[k] = d[k]; for (var k2 in patch) n[k2] = patch[k2]; return n; });
      }
      function runOps() {
        if (!opsDlg) return;
        var pid = activeProfileId();
        if (!pid) { patchOps({ result: { ok: false, msg: t("ops.fail") }, busy: false }); return; }
        var base = opsBase();
        var d = opsDlg;
        patchOps({ busy: true, result: null });
        function resolveP(p) {
          if (!p) return p;
          var c = String(p).charAt(0);
          if (c === "/" || c === "~") return p;
          if (/^[A-Za-z]:[\\/]/.test(String(p))) return p; // 远端为 Windows 时的盘符绝对路径：已是绝对路径，不拼接
          return base.replace(/\/+$/, "") + "/" + p;
        }
        if (d.type === "grep") {
          api("grep", { profileId: pid, pattern: d.p1, path: base, include: d.p2 || undefined }).then(function (r) {
            patchOps({ busy: false, result: r });
          });
        } else if (d.type === "glob") {
          api("glob", { profileId: pid, pattern: d.p1, path: base }).then(function (r) {
            patchOps({ busy: false, result: r });
          });
        } else if (d.type === "mkdir") {
          api("mkdir", { profileId: pid, path: resolveP(d.p1) }).then(function (r) {
            patchOps({ busy: false, result: r });
            if (r && r.ok) { setErr(null); load(pid, path); }
          });
        } else if (d.type === "move") {
          api("move", { profileId: pid, src: resolveP(d.p1), dst: resolveP(d.p2) }).then(function (r) {
            patchOps({ busy: false, result: r });
            if (r && r.ok) { setErr(null); load(pid, path); }
          });
        } else if (d.type === "delete") {
          api("deleteFile", { profileId: pid, path: resolveP(d.p1) }).then(function (r) {
            patchOps({ busy: false, result: r });
            if (r && r.ok) { setErr(null); load(pid, path); }
          });
        }
      }

      function openEntry(e) {
        var base = path ? (path.replace(/\/+$/, "") + "/" + e.name) : e.name;
        if (e.type === "directory") {
          setPath(base);
          load(profileId, base);
        } else {
          // 用独立页签预览远程文件（与内置「文件」页签一致），而非在文件树下方预览。
          if (betterSidebar && betterSidebar.openTab) {
            betterSidebar.openTab({
              type: "remssh:editor",
              id: "remssh:editor:" + profileId + ":" + base,
              title: e.name,
              path: base,
              meta: { profileId: profileId, remotePath: base }
            }, { sessionId: sessionId });
          }
        }
      }

      function goUp() {
        if (!path) return;
        var parts = path.replace(/\/+$/, "").split("/");
        parts.pop();
        var up = parts.join("/") || "/";
        setPath(up);
        load(profileId, up);
      }

      return h("div", { style: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0, overflow: "hidden" } },
        h("div", { style: { flex: "none" } },
          h("div", { className: "rssh-row" },
            h("span", { className: "rssh-label" }, t("files.workspace")),
            h("select", { className: "rssh-select", value: wsId || "", onChange: function (e) { setWsId(e.target.value); setProfileId(""); } },
              h("option", { value: "" }, t("files.selectWorkspace")),
              workspaces.map(function (w) { return h("option", { key: w.id, value: w.id }, w.title); })
            )
          ),
          h("div", { className: "rssh-row" },
            h("span", { className: "rssh-label" }, t("files.orProfile")),
            h("select", { className: "rssh-select", value: profileId, onChange: function (e) { setProfileId(e.target.value); setWsId(""); } },
              h("option", { value: "" }, t("common.selectProfile")),
              profiles.map(function (p) { return h("option", { key: p.id, value: p.id }, p.name); })
            )
          ),
          wsId ? h("div", { className: "rssh-row" },
            h("span", { className: "rssh-label" }, t("files.defaultDir")),
            h("div", { className: "rssh-pathbar" },
              h("input", { className: "rssh-input", value: defaultDir, onChange: function (e) { setDefaultDir(e.target.value); }, placeholder: "/home/user/project" }),
              h("button", { className: "rssh-btn", onClick: saveDefaultDir }, t("common.save"))
            )
          ) : null,
          h("div", { className: "rssh-pathbar" },
            h("input", { className: "rssh-input", value: path, onChange: function (e) { setPath(e.target.value); }, placeholder: "/home/user" }),
            h("button", { className: "rssh-btn", onClick: function () { load(profileId, path); } }, t("common.open")),
            h("button", { className: "rssh-btn", onClick: goUp }, t("common.up"))
          ),
          wsId ? h("div", { className: "rssh-pathbar", style: { flexWrap: "wrap" } },
            h("button", { className: "rssh-btn", onClick: function () { openOps("grep"); } }, t("ops.search")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("glob"); } }, t("ops.find")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("mkdir"); } }, t("ops.newDir")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("move"); } }, t("ops.rename")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("delete"); } }, t("ops.delete"))
          ) : (wsId || profileId) ? h("div", { className: "rssh-pathbar", style: { flexWrap: "wrap" } },
            h("button", { className: "rssh-btn", onClick: function () { openOps("grep"); } }, t("ops.search")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("glob"); } }, t("ops.find")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("mkdir"); } }, t("ops.newDir")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("move"); } }, t("ops.rename")),
            h("button", { className: "rssh-btn", onClick: function () { openOps("delete"); } }, t("ops.delete"))
          ) : null,
          loading ? h("div", { className: "rssh-muted" }, t("common.loading")) : null,
          err ? h("div", { className: "rssh-err", style: { whiteSpace: "pre-wrap" } }, err) : null,
          opsDlg ? h(OpsModal, { opsDlg: opsDlg, patchOps: patchOps, runOps: runOps, close: function () { setOpsDlg(null); }, t: t }) : null
        ),
        h("div", { style: { flex: 1, minHeight: 0, overflowY: "auto", marginTop: 6 } },
          entries.map(function (e) {
            return h("div", { key: e.name, className: "rssh-tree-item", onClick: function () { openEntry(e); } },
              h("span", { className: e.type === "directory" ? "rssh-tree-dir" : "rssh-tree-file" }, e.type === "directory" ? "📁 " + e.name : "📄 " + e.name),
              e.type === "file" ? h("span", { className: "rssh-tree-size" }, String(e.size)) : null
            );
          })
        )
      );
    }

    // ======================================================================
    // 远程文件编辑器页签：点击文件树中的文件后单开一栏预览/编辑（与内置「文件」页签一致）
    // ======================================================================
    function RemoteEditor(props) {
      var t = useT();
      var tab = props.tab || {};
      var ctx = props.ctx;
      var meta = tab.meta || {};
      var profileId = meta.profileId || "";
      var remotePath = tab.path || meta.remotePath || "";
      var [data, setData] = React.useState({ loading: true, content: "", binary: false, dirty: false, error: null });

      React.useEffect(function () {
        var alive = true;
        setData({ loading: true, content: "", binary: false, dirty: false, error: null });
        api("readFile", { profileId: profileId, path: remotePath }).then(function (r) {
          if (!alive) return;
          if (r && r.ok) setData({ loading: false, content: r.content || "", binary: !!r.binary, dirty: false, error: null });
          else setData({ loading: false, content: "", binary: false, dirty: false, error: (r && r.error) || t("files.errRead") });
        });
        return function () { alive = false; };
      }, [profileId, remotePath]);

      function save() {
        api("writeFile", { profileId: profileId, path: remotePath, content: data.content }).then(function (r) {
          if (r && r.ok) setData(Object.assign({}, data, { dirty: false, error: null }));
          else setData(Object.assign({}, data, { error: (r && r.error) || t("files.errSave") }));
        });
      }

      function close() {
        if (ctx && ctx.betterSidebar && tab.id) ctx.betterSidebar.closeTab(tab.id);
      }

      if (data.loading) return h("div", { className: "rssh-muted", style: { padding: 8 } }, t("files.reading"));
      if (data.error) return h("div", { className: "rssh-err", style: { padding: 8, whiteSpace: "pre-wrap" } }, data.error);
      if (data.binary) return h("div", { className: "rssh-muted", style: { padding: 8 } }, t("files.binary"));

      return h("div", { style: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0, padding: 8, overflow: "hidden" } },
        h("div", { className: "rssh-pathbar", style: { flex: "none" } },
          h("span", { className: "rssh-title", style: { flex: 1, wordBreak: "break-all" } }, remotePath),
          h("button", { className: "rssh-btn", onClick: save }, t("common.save")),
          h("button", { className: "rssh-btn", onClick: close }, t("common.close"))
        ),
        h("textarea", { className: "rssh-content", style: { flex: 1, minHeight: 0, maxHeight: "none", width: "100%", boxSizing: "border-box", background: "var(--dsw-alias-markdown-code-block)", color: "var(--dsw-alias-label-primary)", border: "1px solid var(--dsw-alias-border-l2)" },
          value: data.content, onChange: function (e) { setData(Object.assign({}, data, { content: e.target.value, dirty: true })); } })
      );
    }

    // ======================================================================
    // 远程终端页签
    // ======================================================================
    function TerminalView(props) {
      var t = useT();
      var [data, setData] = React.useState("");
      var [status, setStatus] = React.useState("running");
      var [input, setInput] = React.useState("");
      var endRef = React.useRef(null);

      React.useEffect(function () {
        var timer = setInterval(function () {
          api("terminalRead", { id: props.id }).then(function (r) {
            if (r && r.ok) {
              if (r.data) setData(function (d) { return d + r.data; });
              if (r.status) setStatus(r.status);
            }
          });
        }, 200);
        return function () { clearInterval(timer); };
      }, [props.id]);

      React.useEffect(function () {
        if (endRef.current) endRef.current.scrollTop = endRef.current.scrollHeight;
      }, [data]);

      function send() {
        if (!input) return;
        api("terminalWrite", { id: props.id, data: input + "\r" });
        setInput("");
      }

      return h("div", { className: "rssh-terminal" },
        h("div", { className: "rssh-terminal-bar" },
          h("span", { style: { flex: 1, color: status === "running" ? "var(--dsw-alias-state-success-primary)" : "var(--dsw-alias-state-error-primary)" } }, t("term.title", { id: props.id }) + (status === "exited" ? t("term.exited") : "")),
          h("button", { className: "rssh-btn", onClick: function () { props.onClose(props.id); } }, t("common.close"))
        ),
        h("div", { className: "rssh-terminal-out", ref: endRef }, data || (status === "running" ? t("term.connecting") : t("term.noOutput"))),
        h("div", { className: "rssh-terminal-input-row" },
          h("input", { className: "rssh-input", value: input,
            onChange: function (e) { setInput(e.target.value); },
            onKeyDown: function (e) { if (e.key === "Enter") send(); },
            placeholder: t("term.inputPlaceholder") }),
          h("button", { className: "rssh-btn", onClick: send }, t("term.send"))
        )
      );
    }

    function TerminalTab(props) {
      var t = useT();
      var sessionId = props.sessionId;
      var profiles = useProfiles();
      var [profileId, setProfileId] = useSessionMemory(sessionId, "profileId", "");
      var [terms, setTerms] = useSessionMemory(sessionId, "terms", []);
      var [err, setErr] = React.useState(null);

      function spawn() {
        if (!profileId) { setErr(t("term.needProfile")); return; }
        setErr(null);
        api("spawnTerminal", { profileId: profileId }).then(function (r) {
          if (r && r.ok) setTerms(function (list) { return list.concat([{ id: r.id }]); });
          else setErr((r && r.error) || t("term.errSpawn"));
        });
      }

      function close(id) {
        api("terminalClose", { id: id });
        setTerms(function (list) { return list.filter(function (x) { return x.id !== id; }); });
      }

      return h("div", null,
        h("div", { className: "rssh-row" },
          h("span", { className: "rssh-label" }, t("common.profile")),
          h("select", { className: "rssh-select", value: profileId, onChange: function (e) { setProfileId(e.target.value); } },
            h("option", { value: "" }, t("common.selectProfile")),
            profiles.map(function (p) { return h("option", { key: p.id, value: p.id }, p.name); })
          )
        ),
        h("button", { className: "rssh-btn", onClick: spawn }, t("term.newTerminal")),
        err ? h("div", { className: "rssh-err", style: { marginTop: 6 } }, err) : null,
        terms.length === 0 ? h("div", { className: "rssh-empty" }, t("term.emptyHint")) : null,
        terms.map(function (term) { return h(TerminalView, { key: term.id, id: term.id, onClose: close }); })
      );
    }

    // ======================================================================
    // 目录选择器（供「添加工作区」弹窗流程使用：本地 browse / 远程 SSH）
    // ======================================================================
    // 本地目录列举：走 DSH browse 能力（无原生对话框时替代 pickDirectory）。
    function localListFn(workspaces, p) {
      // 走 better-sidebar 的 fs.tree 端点（已被本插件拦截，本地工作区走本地 fs）
      // 不依赖 workspaces.listDirectory（需要 browse capability，可能被禁用）
      return fetch("/sidebar/api/fs.tree", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: "", path: p || "" })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ok) return { ok: false, error: (j && j.error && j.error.message) || "list failed" };
        var v = j.value || {};
        return {
          ok: true,
          path: v.path || p || "",
          entries: (v.entries || []).filter(function (e) { return e.isDir; }).map(function (e) { return { name: e.name, type: "directory", path: e.path }; })
        };
      }).catch(function (e) {
        return { ok: false, error: String(e && e.message ? e.message : e) };
      });
    }

    // 远程目录列举：走本插件 SSH API，并为每条记录补全绝对 path。
    function remoteListFn(profileId, p) {
      return api("listDir", { profileId: profileId, path: p }).then(function (r) {
        if (!(r && r.ok)) return r;
        var parent = r.path || "";
        var entries = (r.entries || []).map(function (e) {
          return { name: e.name, type: e.type, path: (parent ? parent.replace(/\/+$/, "") + "/" : "") + e.name };
        });
        return { ok: true, path: r.path, entries: entries };
      });
    }

    // 计算父目录，兼容 Windows(\\) 与 POSIX(/) 分隔符。
    function parentOf(path) {
      if (!path) return null;
      var str = String(path).replace(/[\/\\]+$/, "");
      if (str === "") return null;
      var idx = Math.max(str.lastIndexOf("/"), str.lastIndexOf("\\"));
      if (idx < 0) return null;
      var parent = str.slice(0, idx);
      if (/^[A-Za-z]:$/.test(parent)) return parent + "\\";
      if (parent === "") return "/";
      return parent;
    }

    // 新建目录名校验（issue #11）：返回 i18n 键，合法则返回 null。
    // 只接受单个路径段——分隔符会让「在 path 下新建」变成任意位置写入。
    function newDirNameError(name) {
      var s = String(name == null ? "" : name).trim();
      if (!s) return "picker.errNameEmpty";
      if (s === "." || s === "..") return "picker.errNameBad";
      if (s.indexOf("/") >= 0 || s.indexOf("\\") >= 0) return "picker.errNameBad";
      return null;
    }

    // 把子目录名拼到基路径之后：沿用基路径的分隔符（Windows 反斜杠 / POSIX 斜杠），
    // 并保留根路径语义（"/" + name、"C:\" + name）。
    function joinChild(base, name) {
      var raw = String(base == null ? "" : base);
      var b = raw.replace(/[\/\\]+$/, "");
      if (!b) return (raw.charAt(0) === "/" ? "/" : "") + String(name);
      var sep = (b.indexOf("\\") >= 0 && b.indexOf("/") < 0) || /^[A-Za-z]:$/.test(b) ? "\\" : "/";
      return b + sep + String(name);
    }

    // 通用目录选择器：listFn(path) 返回 {ok, path, entries:[{name,type,path}]}。
    // resetKey 变化（如远程切换连接）时从根目录重新加载。
    // createFn(path, name)（可选）：在当前目录下新建子目录，远程/本地由调用方分流（issue #11）。
    function DirPicker(props) {
      var t = useT();
      var [path, setPath] = React.useState("");
      var [entries, setEntries] = React.useState([]);
      var [err, setErr] = React.useState(null);
      var [loading, setLoading] = React.useState(false);
      var [newDir, setNewDir] = React.useState(null); // { name, busy, error } | null

      var listFnRef = React.useRef(props.listFn);
      listFnRef.current = props.listFn;

      function load(p) {
        setLoading(true); setErr(null);
        listFnRef.current(p).then(function (r) {
          setLoading(false);
          if (r && r.ok) { setEntries(r.entries || []); setPath(r.path || p || ""); }
          else setErr((r && r.error) || t("common.errList"));
        });
      }
      React.useEffect(function () { load(undefined); }, [props.resetKey]);

      function enterDir(e) { load(e.path); }
      function goUp() {
        var up = parentOf(path);
        if (up !== null) load(up);
      }

      // 打开按钮：按输入框路径加载该路径下的文件树。空路径时打开主目录。
      function open() {
        load(path || undefined);
      }

      // 在当前 path 下新建子目录（远程/本地由 createFn 分流），成功后进入该目录，
      // 便于紧接着点「选择此目录」——对齐 VSCode「新建文件夹」的交互预期（issue #11）。
      function submitNewDir() {
        if (!newDir || !props.createFn) return;
        var name = String(newDir.name || "").trim();
        var invalid = newDirNameError(name);
        if (invalid) { setNewDir({ name: name, busy: false, error: t(invalid) }); return; }
        setNewDir({ name: name, busy: true, error: null });
        Promise.resolve(props.createFn(path, name)).then(function (r) {
          if (r && r.ok) {
            setNewDir(null);
            load((r && r.path) || joinChild(path, name));
          } else {
            setNewDir({ name: name, busy: false, error: (r && r.error) || t("common.errList") });
          }
        }).catch(function (e) {
          setNewDir({ name: name, busy: false, error: String(e && e.message ? e.message : e) });
        });
      }

      // 路径栏：输入框（回车导航）+ 打开按钮（紧挨在右侧）+ 上级
      return h("div", null,
        h("div", { className: "rssh-pathbar" },
          h("input", { className: "rssh-input", value: path,
            onChange: function (e) { setPath(e.target.value); },
            onKeyDown: function (e) { if (e.key === "Enter") { e.preventDefault(); open(); } },
            placeholder: props.placeholder || t("picker.dir") }),
          h("button", { className: "rssh-btn", onClick: open, disabled: loading }, t("common.open")),
          h("button", { className: "rssh-btn", onClick: goUp }, t("common.up"))
        ),
        // 新建目录输入行（点底部「新建目录」按钮后出现）
        newDir ? h("div", { className: "rssh-pathbar", style: { marginTop: 6 } },
          h("input", { className: "rssh-input", value: newDir.name, autoFocus: true,
            placeholder: t("ops.newDirPh"),
            onChange: function (e) { setNewDir({ name: e.target.value, busy: false, error: null }); },
            onKeyDown: function (e) { if (e.key === "Enter") { e.preventDefault(); submitNewDir(); } } }),
          h("button", { className: "rssh-btn", onClick: submitNewDir, disabled: newDir.busy }, newDir.busy ? t("common.processing") : t("common.save")),
          h("button", { className: "rssh-btn", onClick: function () { setNewDir(null); }, disabled: newDir.busy }, t("common.close"))
        ) : null,
        newDir && newDir.error ? h("div", { className: "rssh-err" }, newDir.error) : null,
        loading ? h("div", { className: "rssh-muted" }, t("common.loading")) : null,
        err ? h("div", { className: "rssh-err" }, err) : null,
        // 当前路径下的文件树（仅目录可进入）
        h("div", { className: "rssh-pick-tree" },
          (entries.filter(function (e) { return e.type === "directory"; })).length === 0 && !loading
            ? h("div", { className: "rssh-pick-empty" }, t("common.noEntries"))
            : entries.filter(function (e) { return e.type === "directory"; }).map(function (e) {
              return h("div", { key: e.path || e.name, className: "rssh-tree-item", onClick: function () { enterDir(e); } },
                h("span", { className: "rssh-tree-dir" }, "📁 " + e.name));
            })
        ),
        h("div", { className: "rssh-actions", style: { marginTop: 8 } },
          h("button", { className: "rssh-btn", disabled: !path || props.disabled, onClick: function () { props.onChoose(path); } }, t("picker.choose")),
          props.createFn ? h("button", { className: "rssh-btn",
            disabled: !path || loading || props.disabled || !!(newDir && newDir.busy),
            onClick: function () { setNewDir({ name: "", busy: false, error: null }); } }, t("ops.newDir")) : null
        )
      );
    }

    function RemoteWorkspaceFlow(props) {
      var t = useT();
      var [mode, setMode] = React.useState("local");
      var profiles = useProfiles(props.open);
      var [profileId, setProfileId] = React.useState("");
      var [creating, setCreating] = React.useState(false);
      // 同步范围（issue #28 第 2 条）：建区时就能定，留空 = 全局默认（再留空 = 整树）。
      var [syncPaths, setSyncPaths] = React.useState("");

      // 每次打开流程时重置为「本地目录」起始界面。
      React.useEffect(function () {
        if (props.open) { setMode("local"); setProfileId(""); setSyncPaths(""); }
      }, [props.open]);

      if (!props.open) return null;

      function chooseLocal(p) { props.onPicked(p); }

      function chooseRemote(remotePath) {
        setCreating(true);
        // 同步范围（issue #28）：非空才传，空 = 让宿主用「全局默认」兜底（再空 = 整树）
        var payload = { profileId: profileId, remotePath: remotePath };
        var scope = splitList(syncPaths);
        if (scope.length) payload.syncPaths = scope;
        api("createRemoteWorkspace", payload).then(function (r) {
          setCreating(false);
          if (r && r.ok && r.mirrorPath) props.onPicked(r.mirrorPath);
          else props.onError((r && r.error) || t("flow.errCreate"));
        });
      }

      var canClose = !creating && !props.busy;
      var isRemote = mode === "remote";

      // 统一弹窗：上方本地/远程分段切换 → 远程时显示连接选择 → 路径栏（浏览按钮紧挨右侧）→ 文件树
      return h(Modal, { open: true, onClose: function () { if (canClose) props.onCancel(); }, title: t("flow.addWsTitle"), closeLabel: t("common.close"), className: "rssh-flow-dialog" },
        h("div", { style: { padding: 8 } },
          creating || props.busy ? h("div", { className: "rssh-muted" }, t("common.processing")) : null,
          // 分段切换：本地 / 远程
          h("div", { className: "rssh-seg" },
            h("button", { className: "rssh-seg-btn" + (isRemote ? "" : " active"), onClick: function () { setMode("local"); }, disabled: !!props.busy || creating }, t("flow.localSeg")),
            h("button", { className: "rssh-seg-btn" + (isRemote ? " active" : ""), onClick: function () { setMode("remote"); }, disabled: !!props.busy || creating }, t("flow.remoteSeg"))
          ),
          // 远程模式：连接配置选择
          isRemote ? h("div", { className: "rssh-row" },
            h("span", { className: "rssh-label" }, t("common.profile")),
            h("select", { className: "rssh-select", value: profileId, onChange: function (e) { setProfileId(e.target.value); }, disabled: creating },
              h("option", { value: "" }, t("common.selectProfile")),
              profiles.map(function (p) { return h("option", { key: p.id, value: p.id }, p.name); })
            )
          ) : null,
          // 远程模式：同步范围（issue #28 第 2 条）——留空走全局默认，避免建完再手工补一遍
          isRemote ? h(Field, { label: t("flow.syncPaths"), value: syncPaths, onChange: setSyncPaths, placeholder: ".dsh" }) : null,
          // 目录选择器：远程需选好连接后才显示。
          // createFn：在当前目录下新建子目录（远程走 SSH 的 mkdir -p，本地走宿主 mkdirLocal），
          // 两个 tab 都提供——新建远程项目目录是本 issue 的痛点，本地顺手补齐（issue #11）。
          isRemote
            ? (profileId ? h(DirPicker, { resetKey: profileId, placeholder: t("flow.remoteDir"),
                 listFn: function (p) { return remoteListFn(profileId, p); },
                 createFn: function (p, name) {
                   var target = joinChild(p, name);
                   return api("mkdir", { profileId: profileId, path: target }).then(function (r) {
                     return (r && r.ok) ? { ok: true, path: target } : { ok: false, error: (r && r.error) || t("flow.errMkdir") };
                   });
                 },
                 onChoose: chooseRemote, disabled: creating })
               : h("div", { className: "rssh-pick-empty" }, t("common.selectProfile")))
            : h(DirPicker, { resetKey: "local", placeholder: t("flow.localDir"),
                listFn: function (p) { return localListFn(props.workspaces, p); },
                createFn: function (p, name) {
                  var target = joinChild(p, name);
                  return api("mkdirLocal", { path: target }).then(function (r) {
                    return (r && r.ok) ? { ok: true, path: target } : { ok: false, error: (r && r.error) || t("flow.errMkdir") };
                  });
                },
                onChoose: chooseLocal })
        )
      );
    }

    // ======================================================================
    // 设置页小节（连接配置管理）
    // ======================================================================
    /** 每条连接最近一次「测试连接」的结果：profileId → { ok, msg, at, warn }。只存在本机浏览器里，重开设置页还在。 */
    var TESTS_KEY = "dsh-remote-ssh:test-results";
    function loadTestResults() {
      try {
        if (typeof localStorage === "undefined") return {};
        var raw = localStorage.getItem(TESTS_KEY);
        var obj = raw ? JSON.parse(raw) : null;
        return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
      } catch (e) { return {}; }
    }
    function saveTestResults(obj) {
      try { if (typeof localStorage !== "undefined") localStorage.setItem(TESTS_KEY, JSON.stringify(obj || {})); } catch (e) {}
    }
    /** 测试输出只露第一行；完整内容点一下展开（输出可能有几十行）。 */
    function firstLine(text) {
      var lines = String(text == null ? "" : text).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      return lines.length ? lines[0] : "";
    }
    /** 今天的时间只写「时:分」，以前的带上日期。 */
    function clockText(at) {
      try {
        var d = new Date(at), now = new Date();
        var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
        var hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return sameDay ? hm : d.toLocaleDateString() + " " + hm;
      } catch (e) { return ""; }
    }
    /** 两个「逗号 / 换行分隔」的列表文本，归一化之后是否相同（判断草稿有没有改）。 */
    function sameList(a, b) { return splitList(a).join("\n") === splitList(b).join("\n"); }

    // ---- 手动同步的互斥锁放在模块级：设置页卸载再挂回来（切到别的设置页再切回）锁还在，
    //      正在跑的那次同步结束时也一定能解锁（不然按钮会一直灰着）。 ----
    var syncLock = { id: "", act: "" };
    var syncListeners = [];
    function setSyncLock(id, act) {
      syncLock.id = id || "";
      syncLock.act = act || "";
      syncListeners.slice().forEach(function (fn) { try { fn(); } catch (e) {} });
    }
    function subscribeSync(fn) {
      syncListeners.push(fn);
      return function () { var i = syncListeners.indexOf(fn); if (i >= 0) syncListeners.splice(i, 1); };
    }

    function SettingsSection(props) {
      var t = useT();
      var [profiles, setProfiles] = React.useState([]);
      var [workspaces, setWorkspaces] = React.useState([]);
      var [form, setForm] = React.useState({ id: "", name: "", host: "", port: "22", user: "", authMethod: "key", keyPath: "", password: "", remoteRoot: "~", proxyJump: "" });
      var [result, setResult] = React.useState(null);        // 连接的保存 / 导入 / 删除结果：紧跟在连接列表下面
      var [loadErr, setLoadErr] = React.useState("");        // 连接列表没读出来（别拿「还没有连接」冒充）
      var [busy, setBusy] = React.useState(false);           // 保存连接 / 导入进行中
      var [importDlg, setImportDlg] = React.useState(null);
      // 进阶设置（issue #23/#24 的可达性）：nodePath / writeBackFailure / writeBackFreshness
      // + issue #28 的全局默认同步范围（新建工作区时取作初始值）
      var [prefs, setPrefs] = React.useState(prefsForUi(null));
      var [guards, setGuards] = React.useState({});   // wsId → { writeBack, exclude, syncPaths, syncExclude, syncMaxBytes }
      // 操作反馈各自贴着出处：进阶设置的保存在它自己的按钮旁，工作区的护栏保存 / 同步结果在这张卡片上
      var [advMsg, setAdvMsg] = React.useState(null);
      var [guardMsg, setGuardMsg] = React.useState(null);    // { id, ok, msg }
      var [syncMsg, setSyncMsg] = React.useState(null);      // { id, ok, msg }（ok:null = 进行中）
      var [syncState, setSyncState] = React.useState(function () { return { id: syncLock.id, act: syncLock.act }; });
      var syncId = syncState.id, syncAct = syncState.act;
      // 界面状态：添加 / 编辑弹窗、删除确认、每条连接最近一次「测试连接」的结果
      var [formOpen, setFormOpen] = React.useState(false);
      var [confirm, setConfirm] = React.useState(null);        // { kind: "profile" | "workspace", id, name }
      var [deleting, setDeleting] = React.useState(false);
      var [tests, setTests] = React.useState(loadTestResults);
      var [openNote, setOpenNote] = React.useState("");
      var set = function (k, v) { setForm(function (f) { var n = {}; for (var key in f) n[key] = f[key]; n[k] = v; return n; }); };
      var setPref = function (k, v) { setPrefs(function (p) { var n = {}; for (var key in p) n[key] = p[key]; n[k] = v; return n; }); };
      var setGuard = function (id, k, v) { setGuards(function (g) { var n = {}; for (var key in g) n[key] = g[key]; n[id] = Object.assign({}, n[id] || {}, { [k]: v }); return n; }); };

      React.useEffect(function () { return subscribeSync(function () { setSyncState({ id: syncLock.id, act: syncLock.act }); }); }, []);

      /** 已保存的工作区记录 → 这张卡片的草稿。 */
      function guardDraft(w) {
        return {
          writeBack: w.writeBack !== false,
          exclude: (w.writeBackExclude || []).join(", "),
          // 同步范围（issue #28）：整树同步的排除、只同步的子路径、体积上限
          syncPaths: (w.syncPaths || []).join(", "),
          syncExclude: (w.syncExclude || []).join(", "),
          syncMaxBytes: bytesToGibText(w.syncMaxBytes)
        };
      }
      function loadProfiles() {
        api("listProfiles").then(function (r) {
          if (r && r.ok) { setProfiles(r.profiles || []); setLoadErr(""); }
          else setLoadErr(t("settings.errLoad") + ((r && r.error) || ""));
        });
      }
      /** 工作区列表：只给新出现的 id 建草稿 —— 别处没保存的修改不会被「保存了另一张」冲掉。 */
      function mergeWorkspaces(list, resetId) {
        setWorkspaces(list);
        setGuards(function (g) {
          var n = {};
          list.forEach(function (w) { n[w.id] = (w.id === resetId || !g[w.id]) ? guardDraft(w) : g[w.id]; });
          return n;
        });
      }
      function loadWorkspaces() {
        api("listWorkspaces").then(function (r) { if (r && r.ok) mergeWorkspaces(r.workspaces || []); });
      }
      function loadPrefs() {
        api("getPrefs").then(function (r) { if (r && r.ok && r.prefs) setPrefs(prefsForUi(r.prefs)); });
      }
      function reload() { loadProfiles(); loadWorkspaces(); loadPrefs(); }
      React.useEffect(reload, []);
      React.useEffect(function () { saveTestResults(tests); }, [tests]);

      /** 保存全局偏好（nodePath 是 #23 的逃生舱，writeBack* 是 #24 的开关，defaultSync* 是 #28 的默认范围）。 */
      function savePrefs() {
        setAdvMsg(null);
        api("savePrefs", {
          nodePath: String(prefs.nodePath || ""),
          writeBackFailure: String(prefs.writeBackFailure || "error"),
          writeBackFreshness: prefs.writeBackFreshness !== false,
          // 默认同步范围（issue #28）：空 = 整树（旧行为）
          defaultSyncPaths: splitList(prefs.defaultSyncPaths),
          defaultSyncExclude: splitList(prefs.defaultSyncExclude),
          defaultSyncMaxBytes: gibTextToBytes(prefs.defaultSyncMaxBytes)
        }).then(function (r) {
          if (r && r.ok) { if (r.prefs) setPrefs(prefsForUi(r.prefs)); setAdvMsg({ ok: true, msg: t("settings.saved") }); }
          else setAdvMsg({ ok: false, msg: (r && r.error) || t("settings.errSave") });
        });
      }

      /** 保存单个工作区的写回护栏 + 同步范围（issue #24 护栏 A / issue #28）。 */
      function saveGuard(ws) {
        var g = guards[ws.id] || { writeBack: true, exclude: "", syncPaths: "", syncExclude: "", syncMaxBytes: "" };
        setGuardMsg({ id: ws.id, ok: null, msg: t("common.processing") });
        api("updateWorkspaceGuards", {
          id: ws.id,
          writeBack: g.writeBack !== false,
          writeBackExclude: splitList(g.exclude),
          // 同步范围（issue #28）：空数组 = 整树（旧行为）
          syncPaths: splitList(g.syncPaths),
          syncExclude: splitList(g.syncExclude),
          syncMaxBytes: gibTextToBytes(g.syncMaxBytes)
        }).then(function (r) {
          if (r && r.ok) {
            // 只重置这一张的草稿；别的卡片里没保存的修改原样保留
            if (r.workspaces) mergeWorkspaces(r.workspaces, ws.id); else loadWorkspaces();
            setGuardMsg({ id: ws.id, ok: true, msg: t("settings.saved") });
          } else setGuardMsg({ id: ws.id, ok: false, msg: (r && r.error) || t("settings.errSave") });
        });
      }

      /** 手动同步（issue #28 第 4 条）：复用已有的 syncDown / syncUp 端点，走该工作区的持久化范围。 */
      function runSync(ws, action) {
        if (syncId) return;   // 已有同步在跑：别让两次同步在同一镜像目录里抢
        var down = action === "syncDown";
        setSyncLock(ws.id, down ? "down" : "up");
        setSyncMsg({ id: ws.id, ok: null, msg: t(down ? "sync.syncing" : "sync.pushing") });
        api(action, { id: ws.id }).then(function (r) {
          setSyncLock("", "");
          if (r && r.ok) setSyncMsg({ id: ws.id, ok: true, msg: t(down ? "sync.done" : "sync.upDone") });
          else setSyncMsg({ id: ws.id, ok: false, msg: t(down ? "sync.fail" : "sync.upFail") + ((r && r.error) || "") });
        });
      }

      function profileName(id) {
        var p = profiles.find(function (x) { return x.id === id; });
        return p ? p.name : id;
      }
      function setTest(id, entry) {
        setTests(function (m) { var n = {}; for (var k in m) n[k] = m[k]; n[id] = entry; return n; });
      }
      /** 连接改过之后旧的测试结果就不作数了。 */
      function forgetTest(id) {
        setTests(function (m) {
          if (!Object.prototype.hasOwnProperty.call(m, id)) return m;
          var n = {}; for (var k in m) if (k !== id) n[k] = m[k];
          return n;
        });
      }
      /** 测试结果记在这条连接自己名下（ok:null = 测试中）。 */
      function test(p) {
        setTest(p.id, { ok: null, msg: "", at: Date.now() });
        api("testConnection", { id: p.id }).then(function (r) {
          if (r && r.ok) setTest(p.id, { ok: true, warn: !!r.warning, msg: t("settings.connOk") + "\n" + (r.warning ? r.warning + "\n" : "") + (r.stdout || ""), at: Date.now() });
          else setTest(p.id, { ok: false, msg: t("settings.connFail") + ((r && r.error) || (r && r.stderr) || ""), at: Date.now() });
        });
      }
      function save(andTest) {
        // 宿主同样要求主机和用户名；端口先在界面这边拦一下，免得 "abc" 被当成 22
        if (!String(form.host || "").trim() || !String(form.user || "").trim()) { setResult({ ok: false, msg: t("settings.errRequired") }); return; }
        var portNum = parseInt(form.port, 10);
        if (!/^\d+$/.test(String(form.port).trim()) || portNum < 1 || portNum > 65535) { setResult({ ok: false, msg: t("settings.errPort") }); return; }
        setBusy(true); setResult(null);
        api("saveProfile", Object.assign({}, form, { port: parseInt(form.port, 10) || 22 })).then(function (r) {
          setBusy(false);
          if (r && r.ok) {
            setProfiles(r.profiles || []);
            setForm({ id: "", name: "", host: "", port: "22", user: "", authMethod: "key", keyPath: "", password: "", remoteRoot: "~", proxyJump: "" });
            setResult({ ok: true, msg: t("settings.saved") });
            setFormOpen(false);
            if (r.id) forgetTest(r.id);
            if (andTest && r.id) test({ id: r.id });
          } else setResult({ ok: false, msg: (r && r.error) || t("settings.errSave") });
        });
      }
      // issue #43：编辑已保存的连接（端口每次开机变、或换了私钥路径），id 保持不变，
      // 挂在这个连接下的工作区与会话就不用重建。表单在弹窗里打开：字段就在眼前，不用在长页面里找。
      function edit(p) {
        setResult(null);
        setForm({
          id: p.id,
          name: p.name || "",
          host: p.host || "",
          port: String(p.port || 22),
          user: p.user || "",
          authMethod: p.authMethod || "key",
          keyPath: p.keyPath || "",
          password: "",
          remoteRoot: p.remoteRoot || "~",
          proxyJump: p.proxyJump || ""
        });
        setFormOpen(true);
      }
      /** 取消：只清表单、关弹窗，不动已存条目。 */
      function cancelEdit() {
        setResult(null);
        setForm({ id: "", name: "", host: "", port: "22", user: "", authMethod: "key", keyPath: "", password: "", remoteRoot: "~", proxyJump: "" });
        setFormOpen(false);
      }
      function addNew() { cancelEdit(); setFormOpen(true); }
      function closeForm() { if (!busy) cancelEdit(); }
      // 删除不可撤销：先在弹窗里确认，写明删的是哪一条、会连带什么
      function askDelete(p) { setConfirm({ kind: "profile", name: p.name || ((p.user || "") + "@" + (p.host || "")), id: p.id }); }
      function askDeleteWs(ws) { setConfirm({ kind: "workspace", id: ws.id, name: ws.title || ws.id }); }
      function confirmBody(c) {
        if (c.kind !== "profile") return t("settings.confirmDeleteWsBody").replace("{name}", c.name);
        var kids = workspaces.filter(function (w) { return w.profileId === c.id; });
        var detail = kids.length ? t("settings.confirmDeleteCascade").replace("{n}", String(kids.length))
          .replace("{names}", kids.map(function (w) { return w.title || w.id; }).join(t("settings.listSep"))) : "";
        return t("settings.confirmDeleteBody").replace("{name}", c.name).replace("{detail}", detail);
      }
      /** 确认之后才发请求；请求回来了才关弹窗（失败要让人看见）。 */
      function doConfirm() {
        var c = confirm;
        if (!c || deleting) return;
        setDeleting(true);
        var req = (c.kind === "profile") ? api("deleteProfile", { id: c.id }) : api("deleteWorkspace", { id: c.id });
        req.then(function (r) {
          setDeleting(false);
          setConfirm(null);
          if (r && r.ok) {
            if (c.kind === "profile") { setProfiles(r.profiles || []); forgetTest(c.id); loadWorkspaces(); }
            else mergeWorkspaces(r.workspaces || []);
          } else setResult({ ok: false, msg: t("settings.errDelete") + ((r && r.error) || "") });
        });
      }

      function openImport() {
        setImportDlg({ loading: true, hosts: [], selected: {} });
        api("listSshConfigHosts").then(function (r) {
          // 弹窗可能已经被关掉：关掉了就别再打开（loading 态被清掉 = 用户关了）
          setImportDlg(function (d) {
            if (!d || !d.loading) return d;
            if (!(r && r.ok)) return { loading: false, hosts: [], selected: {}, error: (r && r.error) || t("settings.noneFound") };
            var hosts = r.hosts || [];
            var sel = {};
            hosts.forEach(function (hh) {
              // 已经添加过的主机默认不勾（没有 id 的保存 = 新增，勾上就会出现两条一样的）
              var dup = profiles.some(function (p) {
                return p.host === hh.hostName && String(p.port || 22) === String(hh.port || 22) && (p.user || "") === (hh.user || "");
              });
              sel[hh.name + "|" + hh.hostName] = !dup;
            });
            return { loading: false, hosts: hosts, selected: sel };
          });
        });
      }
      function toggleImport(key) {
        setImportDlg(function (d) {
          var sel = {}; for (var k in d.selected) sel[k] = d.selected[k];
          sel[key] = !sel[key];
          return Object.assign({}, d, { selected: sel, error: "" });
        });
      }
      function doImport() {
        if (!importDlg) return;
        var picked = importDlg.hosts.filter(function (hh) { return importDlg.selected[hh.name + "|" + hh.hostName]; });
        if (picked.length === 0) { setImportDlg(Object.assign({}, importDlg, { error: t("settings.importNone") })); return; }
        setBusy(true);
        var i = 0, failed = [];
        function next(prev) {
          if (prev && !prev.ok) failed.push(prev.name);
          if (i >= picked.length) {
            setBusy(false); setImportDlg(null);
            setResult(failed.length
              ? { ok: false, msg: t("settings.importPartial").replace("{ok}", String(picked.length - failed.length)).replace("{fail}", String(failed.length)) + failed.join(t("settings.listSep")) }
              : { ok: true, msg: t("settings.imported").replace("{n}", String(picked.length)) });
            loadProfiles();
            return;
          }
          var hh = picked[i++];
          api("saveProfile", {
            name: hh.name, host: hh.hostName, port: hh.port || 22, user: hh.user || "",
            authMethod: "key", keyPath: hh.identityFile || "", password: "", remoteRoot: "~", proxyJump: hh.proxyJump || ""
          }).then(function (r) { next(r && r.ok ? r : { ok: false, name: hh.name }); });
        }
        next();
      }

      // ---- 渲染 ----

      /** 一行操作反馈（保存 / 删除 / 导入的结果），贴在触发它的那一块下面。 */
      function note(msg, kind) {
        return h("p", { className: "rssh-note " + (kind === "ok" ? "rssh-note-ok" : (kind === "err" ? "rssh-note-err" : "")), role: kind === "err" ? "alert" : "status" }, msg);
      }

      /** 连接卡片：状态点 + 名称 / 地址 + 认证方式标签；操作是「编辑 / 测试连接 / 删除」。 */
      function profileRow(p) {
        var tr = tests[p.id];
        var running = !!tr && tr.ok === null;
        var dot = running ? "rssh-dot rssh-dot-run" : (!tr ? "rssh-dot" : (tr.ok ? "rssh-dot rssh-dot-ok" : "rssh-dot rssh-dot-err"));
        var dotText = running ? t("settings.testing") : (!tr ? t("settings.notTested") : t(tr.ok ? "settings.lastTestOk" : "settings.lastTestFail"));
        var addr = (p.user || "?") + "@" + (p.host || "") + ((p.port && p.port !== 22) ? ":" + p.port : "");
        // 这个连接下有工作区正在同步 / 推送时先别删（删连接会连带删掉那个工作区的镜像目录）
        var pSyncing = !!syncId && workspaces.some(function (w) { return w.id === syncId && w.profileId === p.id; });
        return h("div", { key: p.id, className: "rssh-rowcard" },
          h("div", { className: "rssh-rowhead" },
            h("span", { className: dot, title: dotText, "aria-label": dotText, role: "img" }),
            h("div", { className: "rssh-rowmain" },
              h("div", { className: "rssh-rowname", title: p.name + (p.remoteRoot ? "\n" + t("settings.remoteRoot") + ": " + p.remoteRoot : "") }, p.name),
              h("div", { className: "rssh-rowsub", title: addr }, addr)
            ),
            h("span", { className: "rssh-tag" }, p.authMethod === "password" ? t("settings.authPwdShort") : t("settings.authKeyShort")),
            p.proxyJump ? h("span", { className: "rssh-tag", title: t("settings.proxyJump") + ": " + p.proxyJump }, t("settings.viaJump").replace("{name}", p.proxyJump)) : null,
            h("div", { className: "rssh-rowactions" },
              h("button", { className: "rssh-btn", onClick: function () { edit(p); }, disabled: busy || running }, t("settings.edit")),
              h("button", { className: "rssh-btn", onClick: function () { test(p); }, disabled: busy || running }, running ? t("settings.testing") : t("settings.test")),
              h("button", { className: "rssh-btn rssh-btn-danger", onClick: function () { askDelete(p); }, disabled: busy || running || pSyncing,
                title: pSyncing ? t("settings.deleteBlockedSync") : undefined }, t("common.delete"))
            )
          ),
          tr && !running ? testNote(p.id, tr) : null
        );
      }

      /** 测试结果：首行摘要 + 时间；点一下展开完整输出。 */
      function testNote(id, tr) {
        var open = openNote === id;
        var tone = tr.ok ? (tr.warn ? "rssh-rownote-warn" : "rssh-rownote-ok") : "rssh-rownote-err";
        var lines = String(tr.msg || "").split(/\r?\n/);
        var head = (firstLine(tr.msg) || t(tr.ok ? "settings.connOk" : "settings.connFail")) + (tr.at ? " · " + clockText(tr.at) : "");
        var rest = lines.slice(1).join("\n").replace(/^\s+/, "");
        return h("div", { className: "rssh-rownote " + tone },
          h("button", { type: "button", className: "rssh-rownote-btn", "aria-expanded": open, onClick: function () { setOpenNote(open ? "" : id); } },
            h("span", { className: "rssh-rownote-text" }, head),
            rest ? h("span", { className: "rssh-rownote-chevron", "aria-hidden": "true" }) : null
          ),
          open && rest ? h("div", { className: "rssh-rownote-body" }, rest) : null
        );
      }

      /** 工作区卡片：名称 / 连接 → 远端路径；「同步 / 推送 / 删除」；写回与同步范围收在折叠区里。 */
      function wsRow(ws) {
        var g = guards[ws.id] || guardDraft(ws);
        // 标签说的是「已保存」的状态；草稿改了还没保存时另加一个「未保存」
        var base = guardDraft(ws);
        var dirty = base.writeBack !== g.writeBack || !sameList(base.exclude, g.exclude) ||
          !sameList(base.syncPaths, g.syncPaths) || !sameList(base.syncExclude, g.syncExclude) || String(base.syncMaxBytes) !== String(g.syncMaxBytes).trim();
        var scope = splitList(ws.syncPaths);
        var syncing = syncId === ws.id;
        var sub = profileName(ws.profileId) + " → " + (ws.remotePath || "");
        var gm = (guardMsg && guardMsg.id === ws.id) ? guardMsg : null;
        var sm = (syncMsg && syncMsg.id === ws.id) ? syncMsg : null;
        return h("div", { key: ws.id, className: "rssh-rowcard" },
          h("div", { className: "rssh-rowhead" },
            h("div", { className: "rssh-rowmain" },
              h("div", { className: "rssh-rowname", title: ws.title || ws.id }, ws.title || ws.id),
              h("div", { className: "rssh-rowsub", title: sub }, sub)
            ),
            h("span", { className: "rssh-tag" }, ws.writeBack !== false ? t("settings.wsWriteBackOn") : t("settings.wsWriteBackOff")),
            h("span", { className: "rssh-tag" }, scope.length ? t("settings.wsScopeN").replace("{n}", String(scope.length)) : t("settings.wsScopeAll")),
            dirty ? h("span", { className: "rssh-tag rssh-tag-dirty" }, t("settings.unsaved")) : null,
            h("div", { className: "rssh-rowactions" },
              h("button", { className: "rssh-btn", onClick: function () { runSync(ws, "syncDown"); }, disabled: !!syncId }, (syncing && syncAct === "down") ? t("sync.syncing") : t("sync.down")),
              h("button", { className: "rssh-btn", onClick: function () { runSync(ws, "syncUp"); }, disabled: !!syncId }, (syncing && syncAct === "up") ? t("sync.pushing") : t("sync.up")),
              h("button", { className: "rssh-btn rssh-btn-danger", onClick: function () { askDeleteWs(ws); }, disabled: !!syncId }, t("common.delete"))
            )
          ),
          sm ? note(sm.msg, sm.ok === null ? "info" : (sm.ok ? "ok" : "err")) : null,
          h("details", { className: "rssh-fold" },
            h("summary", { className: "rssh-foldsum" }, t("settings.writeBackSync")),
            h("div", { className: "rssh-foldbody" },
              h("div", { className: "rssh-editor" },
                h("label", { className: "rssh-toggle" },
                  h("span", { className: "rssh-toggle-text" },
                    h("span", null, t("settings.wsWriteBack")),
                    h("span", { className: "rssh-hint" }, t("settings.wsWriteBackHint"))
                  ),
                  h("input", { className: "rssh-check", type: "checkbox", checked: g.writeBack !== false, onChange: function (e) { setGuard(ws.id, "writeBack", !!e.target.checked); } })
                ),
                h(Field, { label: t("settings.wsWriteBackExclude"), hint: t("settings.listHint"), value: g.exclude, onChange: function (v) { setGuard(ws.id, "exclude", v); }, placeholder: "_patch/, *.log, wbdeep/**" }),
                h("p", { className: "rssh-hint" }, t("settings.syncScopeHint")),
                h("div", { className: "rssh-form" },
                  h(Field, { label: t("settings.wsSyncPaths"), value: g.syncPaths, onChange: function (v) { setGuard(ws.id, "syncPaths", v); }, placeholder: ".dsh" }),
                  h(Field, { label: t("settings.wsSyncExclude"), value: g.syncExclude, onChange: function (v) { setGuard(ws.id, "syncExclude", v); }, placeholder: "data/, *.log" }),
                  h(Field, { label: t("settings.wsSyncMaxBytes"), value: g.syncMaxBytes, onChange: function (v) { setGuard(ws.id, "syncMaxBytes", v); }, placeholder: "2" })
                ),
                h("div", { className: "rssh-formactions" },
                  gm ? h("span", { className: "rssh-inline-note " + (gm.ok ? "rssh-note-ok" : (gm.ok === false ? "rssh-note-err" : "")), role: "status" }, gm.msg) : null,
                  h("button", { className: "rssh-btn", onClick: function () { saveGuard(ws); } }, t("settings.saveGuards"))
                )
              )
            )
          )
        );
      }

      /** 进阶设置（默认收起）：写回与终端 + 新工作区的默认同步范围。 */
      function advancedPanel() {
        return h("div", { className: "rssh-editor" },
          h("h4", { className: "rssh-subhead" }, t("settings.guards")),
          h("p", { className: "rssh-hint" }, t("settings.guardsHint")),
          h(SelectField, { label: t("settings.writeBackFailure"), value: prefs.writeBackFailure || "error",
            onChange: function (v) { setPref("writeBackFailure", v); },
            options: [{ value: "error", text: t("settings.wbError") }, { value: "log", text: t("settings.wbLog") }] }),
          h("label", { className: "rssh-toggle" },
            h("span", { className: "rssh-toggle-text" },
              h("span", null, t("settings.writeBackFreshness")),
              h("span", { className: "rssh-hint" }, t("settings.writeBackFreshnessHint"))
            ),
            h("input", { className: "rssh-check", type: "checkbox", checked: prefs.writeBackFreshness !== false, onChange: function (e) { setPref("writeBackFreshness", !!e.target.checked); } })
          ),
          h("hr", { className: "rssh-divider" }),
          h("h4", { className: "rssh-subhead" }, t("settings.syncScope")),
          h("div", { className: "rssh-form" },
            h(Field, { label: t("settings.defaultSyncPaths"), hint: t("settings.listHint"), value: prefs.defaultSyncPaths, onChange: function (v) { setPref("defaultSyncPaths", v); }, placeholder: ".dsh" }),
            h(Field, { label: t("settings.defaultSyncExclude"), hint: t("settings.listHint"), value: prefs.defaultSyncExclude, onChange: function (v) { setPref("defaultSyncExclude", v); }, placeholder: "data/, *.log" }),
            h(Field, { label: t("settings.defaultSyncMaxBytes"), value: prefs.defaultSyncMaxBytes, onChange: function (v) { setPref("defaultSyncMaxBytes", v); }, placeholder: "2" })
          ),
          h("hr", { className: "rssh-divider" }),
          h(Field, { label: t("settings.nodePath"), hint: t("settings.nodePathHint"), value: prefs.nodePath, onChange: function (v) { setPref("nodePath", v); }, placeholder: "C:\\Program Files\\nodejs\\node.exe" }),
          h("div", { className: "rssh-formactions" },
            advMsg ? h("span", { className: "rssh-inline-note " + (advMsg.ok ? "rssh-note-ok" : "rssh-note-err"), role: "status" }, advMsg.msg) : null,
            h("button", { className: "rssh-btn", onClick: savePrefs }, t("common.save"))
          )
        );
      }

      return h("div", { className: "rssh-set" },
        h("h2", { className: "rssh-set-heading" }, t("settings.nav")),
        h("p", { className: "rssh-set-intro" }, t("settings.desc")),

        // ---- 连接 ----
        h("div", { className: "rssh-set-head" },
          h("h3", { className: "rssh-set-title" }, t("settings.connections"),
            h("span", { className: "rssh-set-count" }, String(profiles.length))),
          h("button", { className: "rssh-btn rssh-btn-link", onClick: openImport, disabled: busy }, t("settings.importSshConfig"))
        ),
        h("div", { className: "rssh-list" },
          loadErr ? note(loadErr, "err") : null,
          profiles.map(function (p) { return profileRow(p); }),
          (!loadErr && profiles.length === 0) ? h("p", { className: "rssh-empty-set" }, t("settings.empty")) : null,
          h("button", { className: "rssh-add", onClick: addNew, disabled: busy }, "+ " + t("settings.add"))
        ),
        result ? note(result.msg, result.ok ? "ok" : "err") : null,

        // ---- 工作区（一条也没有时照样显示：这里告诉用户去哪儿建） ----
        h(React.Fragment, { key: "ws" },
          h("div", { className: "rssh-set-head" },
            h("h3", { className: "rssh-set-title" }, t("settings.workspaces"),
              h("span", { className: "rssh-set-count" }, String(workspaces.length)))
          ),
          workspaces.length > 0
            ? h("div", { className: "rssh-list" }, workspaces.map(function (ws) { return wsRow(ws); }))
            : h("p", { className: "rssh-empty-set" }, t("settings.wsEmpty"))
        ),

        // ---- 进阶设置（默认收起） ----
        h("details", { className: "rssh-fold" },
          h("summary", { className: "rssh-foldsum" }, t("settings.advanced")),
          h("div", { className: "rssh-foldbody" }, advancedPanel())
        ),

        // ---- 添加 / 编辑连接 ----
        formOpen ? h(Modal, { open: true, onClose: closeForm, title: form.id ? t("settings.editTitle") : t("settings.add"), closeLabel: t("common.close"), className: "rssh-form-dialog" },
          h("form", { className: "rssh-formwrap", id: "rssh-profile-form", onSubmit: function (e) { e.preventDefault(); save(false); } },
            form.id ? h("p", { className: "rssh-hint" }, t("settings.editingHint")) : null,
            h("div", { className: "rssh-form" },
              h(Field, { wide: true, label: t("settings.name"), value: form.name, onChange: function (v) { set("name", v); }, placeholder: t("settings.namePlaceholder"), autoFocus: true }),
              h(Field, { wide: true, label: t("settings.host") + " *", required: true, value: form.host, onChange: function (v) { set("host", v); }, placeholder: t("settings.hostPlaceholder") }),
              h(Field, { label: t("settings.port"), inputMode: "numeric", value: form.port, onChange: function (v) { set("port", v); } }),
              h(Field, { label: t("settings.user") + " *", required: true, value: form.user, onChange: function (v) { set("user", v); }, placeholder: t("settings.userPlaceholder") }),
              h(SelectField, { wide: true, label: t("settings.auth"), value: form.authMethod, onChange: function (v) { set("authMethod", v); },
                options: [{ value: "key", text: t("settings.key") }, { value: "password", text: t("settings.password") }] }),
              form.authMethod === "key" ? h(Field, { wide: true, label: t("settings.keyPath"), value: form.keyPath, onChange: function (v) { set("keyPath", v); }, placeholder: t("settings.keyPathPlaceholder") }) : null,
              form.authMethod === "password" ? h(SecretField, { wide: true, label: t("settings.passwordField"), value: form.password, onChange: function (v) { set("password", v); },
                hint: form.id ? t("settings.pwKeepHint") : undefined, showText: t("settings.show"), hideText: t("settings.hide") }) : null,
              h(Field, { label: t("settings.remoteRoot"), value: form.remoteRoot, onChange: function (v) { set("remoteRoot", v); }, placeholder: "~/project" }),
              h(Field, { label: t("settings.proxyJump"), value: form.proxyJump, onChange: function (v) { set("proxyJump", v); }, placeholder: "bastion.example.com" })
            ),
            result ? note(result.msg, result.ok ? "ok" : "err") : null,
            h("div", { className: "rssh-dialogactions" },
              form.id ? h("button", { className: "rssh-btn", onClick: cancelEdit, type: "button", disabled: busy }, t("settings.cancelEdit"))
                : h("button", { className: "rssh-btn", onClick: cancelEdit, type: "button", disabled: busy }, t("common.cancel")),
              h("button", { type: "button", className: "rssh-btn", onClick: function () { save(true); }, disabled: busy }, t("settings.saveAndTest")),
              h("button", { type: "submit", className: "rssh-btn rssh-btn-primary", disabled: busy }, busy ? t("common.processing") : (form.id ? t("settings.saveEdit") : t("common.save")))
            )
          )
        ) : null,

        // ---- 删除确认 ----
        confirm ? h(Modal, { open: true, onClose: function () { if (!deleting) setConfirm(null); }, closeLabel: t("common.close"), className: "rssh-confirm",
            title: confirm.kind === "profile" ? t("settings.confirmDeleteTitle") : t("settings.confirmDeleteWsTitle") },
          h("p", { className: "rssh-confirmbody" }, confirmBody(confirm)),
          h("div", { className: "rssh-dialogactions" },
            h("button", { className: "rssh-btn", onClick: function () { setConfirm(null); }, autoFocus: true, disabled: deleting }, t("common.cancel")),
            h("button", { className: "rssh-btn rssh-btn-danger", onClick: doConfirm, disabled: deleting }, deleting ? t("common.processing") : t("common.delete"))
          )
        ) : null,

        // ---- 从 ~/.ssh/config 导入 ----
        importDlg ? h(Modal, { open: true, onClose: function () { if (!busy) setImportDlg(null); }, title: t("settings.importTitle"), closeLabel: t("common.close"), className: "rssh-form-dialog" },
          importDlg.loading ? h("p", { className: "rssh-hint" }, t("common.loading")) :
          importDlg.error && importDlg.hosts.length === 0 ? h("p", { className: "rssh-errtext" }, importDlg.error) :
          (importDlg.hosts.length === 0 ? h("p", { className: "rssh-hint" }, t("settings.noneFound")) :
            h("div", { className: "rssh-formwrap" },
              importDlg.error ? h("p", { className: "rssh-errtext", role: "alert" }, importDlg.error) : null,
              h("div", { className: "rssh-pick" },
                importDlg.hosts.map(function (hh) {
                  var key = hh.name + "|" + hh.hostName;
                  return h("label", { key: key, className: "rssh-pick-row" },
                    h("input", { className: "rssh-check", type: "checkbox", checked: !!importDlg.selected[key], onChange: function () { toggleImport(key); } }),
                    h("span", { className: "rssh-pick-main" },
                      h("span", { className: "rssh-rowname" }, hh.name),
                      h("span", { className: "rssh-rowsub" }, (hh.user || "?") + "@" + hh.hostName + ":" + (hh.port || 22) + (hh.proxyJump ? "  →  " + hh.proxyJump : ""))
                    )
                  );
                })
              ),
              h("div", { className: "rssh-dialogactions" },
                h("button", { className: "rssh-btn", onClick: function () { setImportDlg(null); }, disabled: busy }, t("common.cancel")),
                h("button", { className: "rssh-btn rssh-btn-primary", onClick: doImport, disabled: busy }, busy ? t("common.processing") : t("settings.doImport"))
              )
            ))
        ) : null
      );
    }

    // ======================================================================
    // apply
    // ======================================================================
    /**
     * 会话面板「环境」区的 `project` 行（DSH 0.3）：把远程连接与**远端路径**摆出来。
     *
     * 内置那一行显示的是**会话工作目录**；远程工作区在本机只是一个镜像目录，所以它看起来就是个
     * 本地文件夹（`<工作区 id> · C:\...\remote-workspaces\<id>`）。这里**接管**该行
     * （同一个 id + 更低的 priority 遮蔽内置行；见 apply 里注册处的说明）：
     *   · 远程会话 → 主行 `user@host` + 远端路径；本地镜像降为次要说明（不再喧宾夺主）；
     *   · 本地会话 → 照旧显示工作目录 —— 接管之后必须自己画，绝不能让它消失。
     *
     * 代价（已知）：宿主原生那一行的「在文件夹显示 / 复制文件夹路径」菜单没有了，这里只提供复制。
     */
    var envRowCache = {}; // sessionId -> 上次结果，切回会话时不再闪一下
    function EnvRemoteRow(props) {
      var t = useT();
      var sessionId = props && props.sessionId;
      var infoState = React.useState(sessionId && envRowCache[sessionId] ? envRowCache[sessionId] : null);
      var info = infoState[0];
      var setInfo = infoState[1];
      var copiedState = React.useState("");
      var copied = copiedState[0];
      var setCopied = copiedState[1];
      React.useEffect(function () {
        var alive = true;
        if (!sessionId) { setInfo({ ok: true, remote: false, cwd: "" }); return function () { alive = false; }; }
        api("envForSession", { sessionId: sessionId }).then(function (r) {
          if (!alive) return;
          var v = (r && r.ok) ? r : { ok: true, remote: false, cwd: "" };
          envRowCache[sessionId] = v;
          setInfo(v);
        }).catch(function () { if (alive) setInfo({ ok: true, remote: false, cwd: "" }); });
        return function () { alive = false; };
      }, [sessionId]);
      // 还没拿到结果：先不画（避免显示错的路径）。注意**加载完成后任何情况都要画** ——
      // 这一行是我们接管的，本地会话也必须有。
      if (!info) return null;
      var copyBtn = function (text, key) {
        return h("button", {
          className: "rssh-btn",
          title: t("env.copy"),
          style: { marginLeft: 6, fontSize: 11, height: 20, padding: "0 6px", flex: "0 0 auto" },
          onClick: function () {
            try { if (navigator && navigator.clipboard) navigator.clipboard.writeText(String(text || "")); } catch (e) {}
            setCopied(key);
            setTimeout(function () { setCopied(""); }, 1500);
          }
        }, copied === key ? t("env.copied") : t("env.copy"));
      };
      var rowStyle = { display: "flex", alignItems: "center", gap: 6, minWidth: 0 };
      var textStyle = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
      var subStyle = { fontSize: 12, opacity: 0.75, wordBreak: "break-all" };
      if (info.remote) {
        return h("div", { className: "rssh-env-remote", style: { display: "flex", flexDirection: "column", gap: 2, padding: "2px 0" } },
          h("div", { style: rowStyle },
            h("span", { style: { width: 6, height: 6, borderRadius: 3, background: "#3fb950", display: "inline-block", flex: "0 0 auto" } }),
            h("span", { style: Object.assign({ fontWeight: 500 }, textStyle) }, String(info.user || "") + "@" + String(info.host || "")),
            copyBtn(info.remotePath, "remote")
          ),
          h("div", { className: "rssh-muted", style: subStyle }, t("env.remotePath") + " " + String(info.remotePath || "")),
          info.mirrorPath ? h("div", { className: "rssh-muted", style: Object.assign({}, subStyle, { opacity: 0.55 }) },
            t("env.localMirror") + " " + String(info.mirrorPath)) : null
        );
      }
      // 本地会话：照旧显示工作目录（本插件接管了 project 行，不画就等于把它删了）
      if (!info.cwd) return null;
      return h("div", { className: "rssh-env-local", style: { display: "flex", flexDirection: "column", gap: 2, padding: "2px 0" } },
        h("div", { style: rowStyle },
          h("span", { style: { width: 6, height: 6, borderRadius: 3, background: "#8b949e", display: "inline-block", flex: "0 0 auto" } }),
          h("span", { style: textStyle, title: String(info.cwd || "") }, String(info.cwd || "")),
          copyBtn(info.cwd, "local")
        ),
        h("div", { className: "rssh-muted", style: subStyle }, t("env.localDir"))
      );
    }

    function apply(ctx) {
      var slots = ctx.slots;
      var locale = ctx.locale;

      // 兼容 DSH Desktop ≥2.0.4：shell 不再把客户端模块系统挂到
      // globalThis.__DSH_MODULES__，而 dsh-better-sidebar 0.15+ 的懒加载
      // chunk（editor 等）会回退到该全局——缺失时侧边栏面板打不开、报
      // "chunk ... client module system unavailable"。这里用内核提供的
      // modules 服务补挂该全局；better-sidebar 已注入则保持原值。
      try {
        if (typeof globalThis !== "undefined") {
          var fallbackModules = null;
          try { if (ctx.modules && typeof ctx.modules.import === "function") fallbackModules = ctx.modules; } catch (e) {}
          if (!fallbackModules && ctx.get && typeof ctx.get === "function") {
            try { fallbackModules = ctx.get("modules"); } catch (e) { fallbackModules = null; }
          }
          // 定期兜底：better-sidebar 若把本插件应用时间之后的模块系统清掉，也补回。
          if (globalThis.__DSH_MODULES__ === undefined && fallbackModules === null) {
            var waitModules = 0;
            var waitTimer = setInterval(function () {
              waitModules += 1;
              try {
                var ms = (ctx.get && typeof ctx.get === "function") ? ctx.get("modules") : null;
                if (ms && typeof ms.import === "function") {
                  globalThis.__DSH_MODULES__ = ms;
                  clearInterval(waitTimer);
                }
              } catch (e) {}
              if (globalThis.__DSH_MODULES__ !== undefined || waitModules > 40) clearInterval(waitTimer);
            }, 250);
          }
          if (!globalThis.__DSH_MODULES__ && fallbackModules && typeof fallbackModules.import === "function") {
            globalThis.__DSH_MODULES__ = fallbackModules;
          }
        }
      } catch (e) {}

      // 注册中英文词典并绑定当前语言；locale 切换时 i18n.subscribe 触发组件重渲染。
      if (locale) {
        ctx.effect(function () { return locale.register(NS, { zh: zh, en: en }); }, "dsh-remote-ssh: dictionaries");
        i18n.t = locale.bind(NS);
        i18n.subscribe = function (cb) { return locale.subscribe(cb); };
        i18n.getSnapshot = function () { return locale.getSnapshot(); };
      }

      ctx.effect(function () {
        var el = document.createElement("style");
        el.textContent = CSS;
        document.head.appendChild(el);
        return function () { if (el.parentNode) el.parentNode.removeChild(el); };
      });

      // ---- 设置导航「远程连接」条目：把壳层默认齿轮换成真实显示器 SVG 图标 ----
      // 壳层对未知 settings.section 一律渲染齿轮图标（IconSettingsOutline16 兜底），
      // 且 settings.section 插槽契约暂不接受自定义图标（壳层注释：Desktop-owned display
      // glyph kept local until the upstream slot accepts icons），导航 CSS 类名是构建期哈希
      // 每版会变。这里沿既有 DOM 方案：按条目文本（settings.nav）定位设置导航按钮，把
      // 兜底齿轮 svg 原位替换为显示器图标（与 🖥️ 语义最接近的真实 SVG，非文字表情）。
      // replaceChild 后 React 只会对已脱离文档的旧齿轮节点做属性更新（无冲突），
      // 设置面板按需挂载、语言切换、React 重渲染由 MutationObserver + 1s 幂等复检兜底。
      if (slots) {
        function monitorIconSvg() {
          var NS = "http://www.w3.org/2000/svg";
          var svg = document.createElementNS(NS, "svg");
          svg.setAttribute("viewBox", "0 0 16 16");
          svg.setAttribute("width", "16");
          svg.setAttribute("height", "16");
          svg.setAttribute("fill", "none");
          svg.setAttribute("data-rssh-monitor", "1");
          function add(name, attrs) {
            var n = document.createElementNS(NS, name);
            for (var k in attrs) n.setAttribute(k, attrs[k]);
            svg.appendChild(n);
          }
          // 桌面显示器：圆角屏幕外框 + 支架 + 底座（轮廓线风格，与 DSH 原语一致）
          add("rect", { x: "1.5", y: "2.5", width: "13", height: "9", rx: "1", stroke: "currentColor", "stroke-width": "1.3" });
          add("path", { d: "M8 11.5v3", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round" });
          add("path", { d: "M5.5 14.5h5", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round" });
          return svg;
        }
        function checkCell(btn) {
          var label = i18n.t("settings.nav");
          var text = (btn.textContent || "").trim();
          if (text !== label.trim() || text === "") return false;
          var icon = btn.querySelector("svg");
          if (!icon) return false;
          if (icon.getAttribute("data-rssh-monitor") === "1") return true; // 已替换：幂等
          try { icon.parentNode.replaceChild(monitorIconSvg(), icon); } catch (e) {}
          return true;
        }
        function checkCellIn(root) {
          try {
            if (root.tagName && String(root.tagName).toLowerCase() === "button") checkCell(root);
            var cells = root.querySelectorAll("button");
            for (var i = 0; i < cells.length; i++) checkCell(cells[i]);
          } catch (e) {}
        }
        function applyRemoteNavIcon() {
          try {
            var buttons = document.querySelectorAll("button");
            for (var i = 0; i < buttons.length; i++) checkCell(buttons[i]);
          } catch (e) {}
        }
        // ---- 远程工作区图标：单个「地球角标文件夹」SVG 替换壳层默认纯文件夹图标 ----
        // 壳层工作区行的文件夹图标是固定原语（IconFolderOpen16/Close16），无 per-workspace
        // 图标 API；旧方案在标题里塞 🌐 emoji 造成「文件夹 + 地球」双重标识。现按标题文本
        // 定位远程工作区行，找到行首 slot.folder 槽位（标题的前兄弟），向其中的 svg
        // 追加地球经纬线组 —— 文件夹本体保持壳层默认原语几何，零改写零对账风险。
        var remoteTitles = new Set();  // 远程工作区标题（旧壳层按标题匹配时用，也用于诊断）
        var remoteRowKeys = new Set(); // `workspace:<原生工作区 id>`：issue #31 起的精确对齐依据
        var watchedRows = [];          // 已加角标的行：定时幂等复检，抵消 React 重渲染对图标的还原
        var remoteWorkspaceCount = 0;  // 远程工作区条目数（诊断用）
        var decoratedRows = 0;         // 已加角标的行数（诊断用）
        /** 归一化标题文本：折叠空白（壳层可能插入换行/多空格），供匹配与诊断共用。 */
        function normTitle(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
        /** 镜像目录 basename → { label: 远程目录 basename, remotePath }（issue #9）。 */
        var rootLabels = {};
        function refreshRemoteTitles() {
          api("listWorkspaces").then(function (r) {
            if (!(r && r.ok && Array.isArray(r.workspaces))) return;
            var next = new Set();
            var keys = new Set();
            remoteWorkspaceCount = r.workspaces.length;
            for (var i = 0; i < r.workspaces.length; i++) {
              var w = r.workspaces[i] || {};
              var t = normTitle(w.title);
              if (t) { next.add(t); next.add("🌐 " + t); } // 兼容自愈前的旧前缀标题
              // issue #31：壳层每个工作区行都带 data-row-key="workspace:<原生 id>"。存下这个
              // id 才能**精确**认行 —— 只按标题文本会把「与远程同名」的本地项目也标上地球。
              // 旧记录没有该字段时，由宿主侧 listWorkspaces 按镜像路径回填（见 reconcileShellWorkspaceIds）。
              var sid = normTitle(w.shellWorkspaceId);
              if (sid) keys.add("workspace:" + sid);
            }
            remoteTitles = next;
            remoteRowKeys = keys;
            refreshRootLabels(r.workspaces);
            swapWorkspaceIconsIn(document.body); // 标题集就绪后补一次全量替换
            applyRootLabelsIn(document.body);    // 树根标签同样补一次全量替换
          }).catch(function () {});
        }
        /** 地球经纬线组（右下角、无圆盘底色）：线色**跟随主题**（取文件夹 svg 自身的计算色，
         *  取不到时退回 currentColor）；文件夹本体完全保留壳层默认原语（IconFolderOpen16/Close16
         *  原始路径与几何，零改写），仅向 svg 追加本组 —— appendChild 不触碰 React 管理的子节点。
         *  ⚠️ 此前这里硬编码 `stroke="#ffffff"`：在**浅色主题**下白线落在浅色侧边栏上几乎不可见，
         *  是"换一台电脑就看不到地球角标"的一个真实成因（与本文件里的显示器图标统一用 currentColor）。 */
        function globeGridElement(color) {
          var NS = "http://www.w3.org/2000/svg";
          var g = document.createElementNS(NS, "g");
          g.setAttribute("data-rssh-globe", "1");
          g.setAttribute("fill", "none");
          g.setAttribute("stroke", color || "currentColor");
          g.setAttribute("stroke-width", "0.9");
          function add(name, attrs) {
            var n = document.createElementNS(NS, name);
            for (var k in attrs) n.setAttribute(k, attrs[k]);
            g.appendChild(n);
          }
          add("circle", { cx: "11.6", cy: "11.9", r: "3.4" });             // 地球轮廓
          add("ellipse", { cx: "11.6", cy: "11.9", rx: "1.6", ry: "3.4" }); // 经线
          add("path", { d: "M8.2 11.9h6.8" });                             // 赤道（纬线）
          add("path", { d: "M8.7 9.6c0.9 0.65 1.85 0.97 2.9 0.97s2-0.32 2.9-0.97" });  // 北纬弧
          add("path", { d: "M8.7 14.2c0.9-0.65 1.85-0.97 2.9-0.97s2 0.32 2.9 0.97" }); // 南纬弧
          return g;
        }
        /** 取文件夹 svg 的**计算颜色**作为角标颜色：与图标本体同色 → 浅色/深色主题都可见。
         *  透明/取不到时返回 null（由 globeGridElement 退回 currentColor 继承行文本色）。 */
        function iconInkOf(el) {
          try {
            var win = el && el.ownerDocument && el.ownerDocument.defaultView;
            if (!win || !win.getComputedStyle) return null;
            var c = win.getComputedStyle(el).color;
            if (!c) return null;
            if (/^(transparent|rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/i.test(String(c).trim())) return null;
            return c;
          } catch (e) {
            return null;
          }
        }
        /** 幂等应用：React 还原/重建子节点会清掉本组 —— 以 [data-rssh-globe] 子节点
         *  存在性为状态判据（覆盖属性级还原与节点重建），缺席即追加。 */
        function applyFolderGlobe(slotSvg) {
          if (slotSvg.querySelector("[data-rssh-globe]")) return;
          slotSvg.setAttribute("data-rssh-folder-globe", "1");
          slotSvg.appendChild(globeGridElement(iconInkOf(slotSvg)));
          decoratedRows += 1;
        }
        /** 反向自愈（issue #31）：不是远程工作区的行若还带着角标（升级前按标题误标），摘掉它。
         *  否则用户升级后仍会看到本地项目上的地球，只有等 React 重渲染才会消失。 */
        function removeFolderGlobe(slotSvg) {
          try {
            if (!slotSvg || !slotSvg.querySelector) return;
            var g = slotSvg.querySelector("[data-rssh-globe]");
            if (!g) return;
            if (typeof slotSvg.removeChild === "function") slotSvg.removeChild(g);
            else if (g.parentNode && typeof g.parentNode.removeChild === "function") g.parentNode.removeChild(g);
            if (typeof slotSvg.removeAttribute === "function" && slotSvg.getAttribute("data-rssh-folder-globe") === "1") {
              slotSvg.removeAttribute("data-rssh-folder-globe");
            }
            decoratedRows = Math.max(0, decoratedRows - 1);
          } catch (e) {}
        }
        /** 行首槽位里的文件夹 svg（`row > span.slot.folder > svg`）。 */
        function folderSvgOfRow(row) {
          var first = row && row.children && row.children[0];
          return first && first.querySelector ? first.querySelector("svg") : null;
        }
        /** 行 → 原生工作区键（`workspace:<id>`）；旧壳层没有该属性时返回 null。 */
        function rowKeyOfRow(row) {
          try {
            var k = row && row.getAttribute ? row.getAttribute("data-row-key") : null;
            return k && String(k).indexOf("workspace:") === 0 ? String(k) : null;
          } catch (e) { return null; }
        }
        /** 工作区行集合（root 自身是行时也算进来 —— MutationObserver 常把行本身当新增节点）。 */
        function workspaceRowsIn(root) {
          var list = [];
          try {
            if (!root || !root.querySelectorAll) return list;
            var found = root.querySelectorAll('[data-row-key^="workspace:"]');
            for (var i = 0; i < found.length; i++) list.push(found[i]);
            var selfKey = rowKeyOfRow(root);
            if (selfKey && list.indexOf(root) < 0) list.unshift(root);
          } catch (e) {}
          return list;
        }
        /** 行首 svg 加/摘角标；返回 true 表示这一行加上了。 */
        function markRow(row, want) {
          var svg = folderSvgOfRow(row);
          if (!svg) return false;
          if (want) { applyFolderGlobe(svg); return true; }
          removeFolderGlobe(svg);
          return false;
        }
        /** 精确路径（issue #31）：按 data-row-key 与 remoteRowKeys 对齐。
         *  同名本地项目行键不同 → 不会被标；曾误标的行会在这里被摘掉（自愈）。 */
        function applyRowGlobes(rows) {
          if (!rows || !rows.length) return 0;
          var applied = 0;
          for (var i = 0; i < rows.length; i++) {
            var key = rowKeyOfRow(rows[i]);
            var want = !!key && remoteRowKeys.has(key);
            if (markRow(rows[i], want)) applied += 1;
            if (want) watchRow(rows[i]);
          }
          return applied;
        }
        /** 向上 ≤4 层找到"行"元素（其首个子元素槽位里有 svg）—— 旧壳层回退用。 */
        function ownerRowOf(el) {
          var holder = el;
          for (var hop = 0; hop < 4 && holder && holder.parentElement; hop++) {
            var row = holder.parentElement;
            var first = row.children && row.children[0];
            if (first && first.querySelector && first.querySelector("svg")) return row;
            holder = row;
          }
          return null;
        }
        /** 旧壳层回退：没有 data-row-key 时只能按标题匹配。
         *  ⚠️ 同名行不止一行时**都不标** —— 无法区分哪一行是远程的，宁可漏标也不误标（issue #31）。 */
        function applyByTitle(root) {
          if (!remoteTitles.size) return;
          try {
            var nodes = root.querySelectorAll("span,div,button,a,p,[title],[aria-label]");
            var rowsSeen = [];
            var titlesSeen = [];
            for (var i = 0; i < nodes.length; i++) {
              var el = nodes[i];
              if (el.childElementCount > 2) continue;
              var text = normTitle(el.textContent);
              var hit = remoteTitles.has(text);
              if (!hit) {
                // 容错：部分壳层/主题把标题放在 title / aria-label 属性上，文本另有装饰
                var attr = el.getAttribute ? (el.getAttribute("title") || el.getAttribute("aria-label")) : null;
                hit = !!attr && remoteTitles.has(normTitle(attr));
              }
              if (!hit) continue;
              var row = ownerRowOf(el);
              if (!row || rowsSeen.indexOf(row) >= 0) continue;
              rowsSeen.push(row);
              titlesSeen.push(normTitle(row.textContent));
            }
            for (var r = 0; r < rowsSeen.length; r++) {
              var same = 0;
              for (var q = 0; q < titlesSeen.length; q++) { if (titlesSeen[q] === titlesSeen[r]) same += 1; }
              if (same > 1) continue; // 同名（本地 + 远程）→ 不标
              if (markRow(rowsSeen[r], true)) watchRow(rowsSeen[r]);
            }
          } catch (e) {}
        }
        function watchRow(row) {
          for (var i = 0; i < watchedRows.length; i++) { if (watchedRows[i] === row) return; }
          watchedRows.push(row);
        }
        function recheckWatched() {
          // 精确路径：整份行集合复检（顺带把曾误标的行摘干净），行数通常 <20，1s 一次成本可忽略
          if (remoteRowKeys.size) {
            var rows = workspaceRowsIn(document.body);
            if (rows.length) { applyRowGlobes(rows); return; }
          }
          // 旧壳层：没有行键，只能按记录的标题元素复检
          for (var i = watchedRows.length - 1; i >= 0; i--) {
            var row = watchedRows[i];
            if (!row || !row.isConnected) { watchedRows.splice(i, 1); continue; }
            var svg = folderSvgOfRow(row);
            if (svg) applyFolderGlobe(svg);
          }
        }
        /** 该壳层是否支持行键（首次见到工作区行即置 true，之后永不再按标题猜）。 */
        var shellHasRowKeys = false;
        function swapWorkspaceIconsIn(root) {
          if (!remoteTitles.size && !remoteRowKeys.size) return;
          var rows = workspaceRowsIn(root);
          if (rows.length) { shellHasRowKeys = true; applyRowGlobes(rows); return; } // 2.4.37+：按行键精确对齐
          // 局部子树（例如标题 span 重渲染）里没有行 —— 但壳层本身支持行键时必须"什么都不做"，
          // 否则会退回按标题猜，把同名本地项目的这一小块重新标上（issue #31 的坑）。
          if (!shellHasRowKeys) {
            var probe = workspaceRowsIn(document.body);
            if (probe.length) { shellHasRowKeys = true; applyRowGlobes(probe); return; }
          }
          if (shellHasRowKeys) return;
          applyByTitle(root); // 仅旧壳层（根本没有 data-row-key）才走标题回退
        }

        // ---- 角标自检：把"该有却没有"的情形直接打到控制台，便于在别的机器上定位 ----
        // 控制台可随时执行 window.__dshRemoteSshGlobeStats() 查看详情。
        var globeHealthWarned = false;
        function globeStats(withTitles) {
          var inDom = 0;
          try { inDom = document.querySelectorAll("[data-rssh-globe]").length; } catch (e) {}
          var s = {
            loaded: true,
            remoteWorkspaces: remoteWorkspaceCount,
            decoratedRows: decoratedRows,
            globesInDom: inDom,
            watchedRows: watchedRows.length,
            titleKeys: remoteTitles.size,
            // issue #31：rowKeyKeys > 0 表示走的是「按行键精确对齐」，标题只是回退路径
            rowKeyKeys: remoteRowKeys.size,
            matchedBy: remoteRowKeys.size ? "rowKey" : "title",
          };
          if (withTitles) {
            try { s.titleSamples = Array.prototype.slice.call(remoteTitles).slice(0, 6); } catch (e) {}
            try { s.rowKeySamples = Array.prototype.slice.call(remoteRowKeys).slice(0, 6); } catch (e) {}
          }
          return s;
        }
        function checkGlobeHealth(verbose) {
          try {
            var s = globeStats(true);
            if (s.remoteWorkspaces === 0) {
              if (verbose) console.info("[dsh-remote-ssh] 宿主未返回远程工作区：地球角标与远程功能都未生效（请检查插件版本与 harness 兼容性，或先创建/迁移远程工作区）", s);
              return s;
            }
            if (s.globesInDom === 0 && !globeHealthWarned) {
              globeHealthWarned = true;
              console.warn("[dsh-remote-ssh] 有 " + s.remoteWorkspaces + " 个远程工作区，但工作区行上没找到可加角标的图标：可能是壳层 DOM 结构变化。执行 window.__dshRemoteSshGlobeStats(true) 查看详情", s);
            }
          } catch (e) {}
          return null;
        }
        // 自检入口（命名空间隔离，不影响宿主）
        try {
          if (typeof window !== "undefined") {
            window.__dshRemoteSshGlobeStats = function (withTitles) {
              var s = globeStats(withTitles === true);
              var health = checkGlobeHealth(true);
              console.info("[dsh-remote-ssh] 地球角标自检", s, health ? health : "");
              return s;
            };
          }
        } catch (e) {}

        // ---- 文件树根标签：显示远程目录名，而不是本地镜像目录 ID（issue #9）----
        // better-sidebar「文件」页签的树根标签取自会话 cwd（= 本地镜像路径）的 basename，
        // 于是显示成镜像目录 ID（如 wmirror3）。这条链路不经过任何 fs.* 路由，
        // 而 Host 侧 session.cwd 虽然已返回 root 字段，客户端只消费 cwd
        // （client-registry 的 api.sessionCwd(...).then(r => setFetchedCwd(r.cwd))，
        // 另有 useSessionCwd 直接读客户端会话列表的 cwd），因此只能在渲染层替换文本。
        // 定位不依赖构建期哈希类名：根行是树里唯一带内联 padding-left:6px 的行，
        // 仅当该行内的纯文本节点 === 某远程工作区的镜像 basename 时才替换（幂等、可自愈）。
        var watchedRootLabels = []; // 已替换的标签元素：1s 幂等复检，抵消 React 重渲染
        function refreshRootLabels(workspaces) {
          var next = {};
          for (var i = 0; i < (workspaces || []).length; i++) {
            var w = workspaces[i] || {};
            var mirror = String(w.mirrorPath || "").replace(/[\\/]+$/, "");
            var remote = String(w.remotePath || "").replace(/[\\/]+$/, "");
            if (!mirror || !remote) continue;
            var mb = mirror.split(/[\\/]/).pop();
            var rb = remote.split(/[\\/]/).pop();
            if (mb && rb && mb !== rb) next[mb] = { label: rb, remotePath: remote };
          }
          rootLabels = next;
        }
        /** 根行判据：自身或 ≤3 层祖先带内联 padding-left:6px（better-sidebar 根行样式）。 */
        function isRootRow(el) {
          var node = el;
          for (var hop = 0; hop < 3 && node; hop++) {
            var style = node.getAttribute ? node.getAttribute("style") : null;
            if (style && /padding-left:\s*6px/i.test(String(style))) return true;
            node = node.parentElement;
          }
          return false;
        }
        /** 单个标签替换：纯文本 + 命中镜像 basename + 位于根行 → 换成远程目录名。 */
        function fixRootLabel(el) {
          var text = (el.textContent || "").trim();
          if (!text) return false;
          var hit = rootLabels[text];
          if (hit === undefined) {
            // 文本已是远程目录名（上一轮替换过）→ 幂等成功；否则与本插件无关
            return el.getAttribute && el.getAttribute("data-rssh-root-label") === "1";
          }
          if (el.childElementCount > 0) return false; // 只改纯文本节点
          if (!isRootRow(el)) return false;           // 非根行（例如同名子条目）不动
          el.textContent = hit.label;
          if (el.setAttribute) {
            el.setAttribute("data-rssh-root-label", "1");
            el.setAttribute("title", hit.remotePath); // 悬停可见完整远程路径
          }
          watchRootLabel(el);
          return true;
        }
        function watchRootLabel(el) {
          for (var i = 0; i < watchedRootLabels.length; i++) { if (watchedRootLabels[i] === el) return; }
          watchedRootLabels.push(el);
        }
        function recheckRootLabels() {
          for (var i = watchedRootLabels.length - 1; i >= 0; i--) {
            var el = watchedRootLabels[i];
            if (!el || !el.isConnected) { watchedRootLabels.splice(i, 1); continue; }
            fixRootLabel(el);
          }
        }
        function applyRootLabelsIn(root) {
          if (!root || !root.querySelectorAll) return;
          try {
            var nodes = root.querySelectorAll("span,div");
            for (var i = 0; i < nodes.length; i++) fixRootLabel(nodes[i]);
            if (root.nodeType === 1) fixRootLabel(root);
          } catch (e) {}
        }

        // ---- 内置「文件」页签（dsh-client-ui-sidebar-files）：远端路径标签 + 观感优化（2.4.71）----
        // 没有 dsh-better-sidebar 时，DSH 0.4 的内置文件页签显示的根路径取自会话 cwd，也就是本地镜像
        // 路径（...\.dsh\remote-workspaces\<id>），页面上没有任何「这是远程」的提示，观感也朴素。
        // cwd 是壳层投影，不能改（本地 fs、终端、agent 工具都以它为准），因此与 better-sidebar 树根标签
        // （issue #9）同路：在渲染层把 PathLabel（[data-path-label]）的可见文本换成远端 ——
        // 目录段 "user@host:/远端/目录/"，名称段 "项目名"，title 为完整远端路径 + 说明；同时给导航器与
        // 页面打 data-rssh-remote-files="1"（CSS 只对远程工作区生效：远程徽标、橙色文件夹图标、略松行距），
        // 并在远程工作区的文件页自动展开内置搜索框（模仿 better-sidebar 的常驻搜索；用户亲手收起后不再自动展开）。
        // 只改文本节点/属性，不插入或删除 React 管理的节点；React 重渲染由 scoped MutationObserver
        // （characterData/childList/title）同步自愈，另有 1s 幂等复检兜底。
        var remoteFilesMeta = []; // [{ key, remotePath, hostLabel, label }]，key 已归一化并按长度降序
        function normLocalPath(p) {
          var s = String(p == null ? "" : p).replace(/\\/g, "/").replace(/\/+$/, "");
          if (/^[A-Za-z]:\//.test(s)) s = s.toLowerCase();
          return s;
        }
        /** 拉取远程工作区 + 连接配置，构建「本地镜像路径 → 远端路径/host」映射。 */
        function refreshRemoteFilesMeta() {
          Promise.all([api("listWorkspaces"), api("listProfiles")]).then(function (res) {
            var wsRes = res[0], pfRes = res[1];
            if (!(wsRes && wsRes.ok && Array.isArray(wsRes.workspaces))) return;
            var profiles = {};
            if (pfRes && pfRes.ok && Array.isArray(pfRes.profiles)) {
              for (var i = 0; i < pfRes.profiles.length; i++) {
                var p = pfRes.profiles[i] || {};
                if (p.id) profiles[String(p.id)] = p;
              }
            }
            var next = [];
            for (var j = 0; j < wsRes.workspaces.length; j++) {
              var w = wsRes.workspaces[j] || {};
              var mirror = String(w.mirrorPath || "").replace(/[\\/]+$/, "");
              var remote = String(w.remotePath || "").replace(/\\/g, "/").replace(/\/+$/, "");
              if (!mirror || !remote) continue;
              var prof = profiles[String(w.profileId || "")] || null;
              var hostLabel = "";
              if (prof) {
                var host = String(prof.host || "");
                var user = String(prof.user || "");
                if (host) hostLabel = user ? user + "@" + host : host;
              }
              next.push({ key: normLocalPath(mirror), remotePath: remote, hostLabel: hostLabel, label: String((prof && prof.name) || w.title || "") });
            }
            next.sort(function (a, b) { return b.key.length - a.key.length; });
            remoteFilesMeta = next;
            applyRemoteFilesIn(document.body);
          }).catch(function () {});
        }
        /** 本地绝对路径 → 远程映射；不在任何远程工作区镜像内返回 null。 */
        function lookupRemoteFilesPath(absPath) {
          var norm = normLocalPath(absPath);
          if (!norm || !remoteFilesMeta.length) return null;
          for (var i = 0; i < remoteFilesMeta.length; i++) {
            var m = remoteFilesMeta[i];
            if (norm === m.key) return { meta: m, suffix: "" };
            if (norm.indexOf(m.key + "/") === 0) {
              var raw = String(absPath == null ? "" : absPath).replace(/\\/g, "/").replace(/\/+$/, "");
              return { meta: m, suffix: raw.slice(m.key.length + 1) };
            }
          }
          return null;
        }
        /** PathLabel 的目录/名称两段文本：目录段带 user@host: 前缀，名称段是远端 basename。 */
        function remotePathParts(hit) {
          var prefix = hit.meta.hostLabel ? hit.meta.hostLabel + ":" : "";
          var full = hit.meta.remotePath + (hit.suffix ? "/" + hit.suffix : "");
          var slash = full.lastIndexOf("/");
          var dir = slash >= 0 ? full.slice(0, slash + 1) : "";
          var name = slash >= 0 ? full.slice(slash + 1) : full;
          if (!name) { name = full || "/"; dir = ""; }
          return { display: prefix + full, directory: prefix + dir, name: name };
        }
        var REMOTE_LABEL_OBS = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["title", "data-files-path"] };
        var watchedRemoteLabels = []; // [{ el, obs }]
        var watchedRemotePages = [];  // [Element]
        var searchAuto = {};          // paneId -> { state: "opened"|"closed"|"opening", tries, at }
        function remoteLabelSpans(el) {
          var textEl = el.firstElementChild;
          if (!textEl) return null;
          var kids = textEl.children || [];
          if (kids.length >= 2) return { dir: kids[0], name: kids[1], single: null };
          if (kids.length === 1) return { dir: null, name: null, single: kids[0] };
          return null;
        }
        function watchRemoteLabel(el) {
          for (var i = 0; i < watchedRemoteLabels.length; i++) { if (watchedRemoteLabels[i].el === el) return watchedRemoteLabels[i]; }
          var rec = { el: el, obs: null };
          watchedRemoteLabels.push(rec);
          return rec;
        }
        function observeRemoteLabel(rec) {
          try {
            if (rec.obs || typeof MutationObserver === "undefined") return;
            var el = rec.el;
            rec.obs = new MutationObserver(function () {
              try { rec.obs.disconnect(); } catch (e) {}
              if (!el.isConnected) { rec.obs = null; return; }
              fixRemotePathLabel(el);
              if (el.isConnected && el.getAttribute("data-rssh-remote-path") === "1") {
                try { rec.obs.observe(el, REMOTE_LABEL_OBS); } catch (e) { rec.obs = null; }
              }
            });
            rec.obs.observe(el, REMOTE_LABEL_OBS);
          } catch (e) { rec.obs = null; }
        }
        /**
         * PathLabel 对应的本地路径。真实 DOM 里 FilesBody 写的是 JSX 布尔属性 `data-files-path`
         * （React 渲染成字符串 "true"，不是路径），路径只存在于 PathLabel 的 title 属性里；
         * 而我们打完补丁后 title 会换成远端展示串，所以已打补丁的标签认 data-rssh-remote-for。
         */
        function localPathOfLabel(el) {
          var titleAttr = el.getAttribute("title") || "";
          var dfpAttr = el.getAttribute("data-files-path") || "";
          var marker = el.getAttribute("data-rssh-remote-path") === "1";
          var stored = el.getAttribute("data-rssh-remote-for") || "";
          var shown = el.getAttribute("data-rssh-display") || "";
          if (marker && stored && (titleAttr === shown || titleAttr === stored)) return stored;
          if (titleAttr && titleAttr !== "true") return titleAttr;
          if (dfpAttr && dfpAttr !== "true") return dfpAttr;
          return "";
        }
        /** 单个 PathLabel：在远程映射内 → 文本换成远端路径 + 远程徽标；映射失效 → 还原原文并摘标。 */
        function fixRemotePathLabel(el) {
          if (!el || el.nodeType !== 1 || !el.getAttribute) return false;
          if (el.getAttribute("data-path-label") === null) return false;
          var raw = localPathOfLabel(el);
          var hit = lookupRemoteFilesPath(raw);
          if (!hit) {
            if (el.getAttribute("data-rssh-remote-path") === "1") {
              var oDir = el.getAttribute("data-rssh-orig-dir");
              var oName = el.getAttribute("data-rssh-orig-name");
              var sp0 = remoteLabelSpans(el);
              if (sp0) {
                if (sp0.single) sp0.single.textContent = oName || "";
                else {
                  if (sp0.dir && oDir !== null) sp0.dir.textContent = oDir;
                  if (sp0.name && oName !== null) sp0.name.textContent = oName;
                }
              }
              var oTitle = el.getAttribute("data-rssh-orig-title");
              if (oTitle !== null) el.setAttribute("title", oTitle);
              el.removeAttribute("data-rssh-remote-path");
              el.removeAttribute("data-rssh-remote-for");
              el.removeAttribute("data-rssh-display");
              el.removeAttribute("data-rssh-badge");
              el.removeAttribute("data-rssh-orig-dir");
              el.removeAttribute("data-rssh-orig-name");
              el.removeAttribute("data-rssh-orig-title");
            }
            return false;
          }
          var spans = remoteLabelSpans(el);
          if (!spans) return false;
          var parts = remotePathParts(hit);
          var badge = (i18n.t && i18n.t("files.remoteBadge")) || "远程";
          var hint = (i18n.t && i18n.t("files.remotePathHint")) || "";
          var wantTitle = hint ? parts.display + " · " + hint : parts.display;
          var wantDir = spans.single ? null : parts.directory;
          var wantName = spans.single ? parts.display : parts.name;
          var patchedThisPath = el.getAttribute("data-rssh-remote-path") === "1" && el.getAttribute("data-rssh-remote-for") === raw;
          if (patchedThisPath && el.getAttribute("data-rssh-badge") === badge && el.getAttribute("data-rssh-display") === wantTitle
            && el.getAttribute("title") === wantTitle
            && (spans.single
              ? (spans.single.textContent || "") === wantName
              : (!spans.dir || (spans.dir.textContent || "") === wantDir) && (!spans.name || (spans.name.textContent || "") === wantName))) {
            observeRemoteLabel(watchRemoteLabel(el));
            return true;
          }
          // 首次打补丁，或 React 已把路径换成新的本地路径：记下当前原文，供映射失效时还原。
          if (!patchedThisPath) {
            if (spans.single) el.setAttribute("data-rssh-orig-name", spans.single.textContent || "");
            else {
              el.setAttribute("data-rssh-orig-dir", spans.dir ? (spans.dir.textContent || "") : "");
              el.setAttribute("data-rssh-orig-name", spans.name ? (spans.name.textContent || "") : "");
            }
            // 原文 title：React 换路径后 title 是新本地路径；只是文本被还原时 title 还是展示串，
            // 此时远端路径仍是 raw（data-rssh-remote-for），还原时就还给它。
            var curTitle = el.getAttribute("title") || "";
            var shownBefore = el.getAttribute("data-rssh-display") || "";
            el.setAttribute("data-rssh-orig-title", (!patchedThisPath && shownBefore && curTitle === shownBefore) ? raw : curTitle);
          }
          if (spans.single) {
            if ((spans.single.textContent || "") !== wantName) spans.single.textContent = wantName;
          } else {
            if (spans.dir && (spans.dir.textContent || "") !== wantDir) spans.dir.textContent = wantDir;
            if (spans.name && (spans.name.textContent || "") !== wantName) spans.name.textContent = wantName;
          }
          if (el.getAttribute("title") !== wantTitle) el.setAttribute("title", wantTitle);
          el.setAttribute("data-rssh-remote-path", "1");
          el.setAttribute("data-rssh-remote-for", raw);
          el.setAttribute("data-rssh-display", wantTitle);
          el.setAttribute("data-rssh-badge", badge);
          // 路径变长/变短后重算 PathLabel 的左侧渐隐（它原本只在 path 变化或尺寸变化时 update）
          try {
            var outer = el, inner = el.firstElementChild;
            if (outer && inner && typeof inner.offsetWidth === "number" && outer.clientWidth > 0) {
              if (inner.offsetWidth > outer.clientWidth) outer.setAttribute("data-path-clipped", "");
              else outer.removeAttribute("data-path-clipped");
            }
          } catch (e) {}
          observeRemoteLabel(watchRemoteLabel(el));
          return true;
        }
        /** 页面/预览导航器是否属于某个远程工作区（看导航器 data-files-root 或文件页头部 PathLabel）。 */
        function pageIsRemote(page) {
          try {
            var nav = page.querySelector("[data-files-navigator]");
            if (nav && lookupRemoteFilesPath(nav.getAttribute("data-files-root") || "")) return true;
            var hdr = page.querySelector("[data-path-label][data-files-path]") || page.querySelector("[data-path-label]");
            if (hdr && lookupRemoteFilesPath(localPathOfLabel(hdr))) return true;
          } catch (e) {}
          return false;
        }
        function watchRemotePage(el) {
          for (var i = 0; i < watchedRemotePages.length; i++) { if (watchedRemotePages[i] === el) return; }
          watchedRemotePages.push(el);
        }
        /** 远程工作区的文件页自动展开搜索框（一次；用户亲手收起后不再展开）。 */
        function ensureRemoteSearchBar(page) {
          try {
            if (!page || !page.isConnected || page.getAttribute("data-rssh-remote-files") !== "1") return;
            var nav = page.querySelector("[data-files-navigator]");
            var paneKey = nav ? (nav.getAttribute("data-files-navigator") || "") : "";
            if (!paneKey) return;
            var st = searchAuto[paneKey];
            var input = page.querySelector("[data-files-search]");
            if (input) {
              if (!st || st.state !== "closed") searchAuto[paneKey] = { state: "opened", tries: 0, at: 0 };
              return;
            }
            if (st && st.state === "closed") return;
            if (st && st.state === "opening" && Date.now() - st.at < 1200) return;
            var tries = st ? (st.tries || 0) : 0;
            if (tries >= 3) return;
            var toggle = page.querySelector("[data-files-search-toggle]");
            if (!toggle || typeof toggle.click !== "function") return;
            if (!toggle.__rsshSearchHook) {
              toggle.__rsshSearchHook = true;
              // 捕获阶段先于 React 的 onClick：此刻输入框还在 → 这是用户亲手收起
              toggle.addEventListener("click", function () {
                try {
                  var host = toggle.closest ? toggle.closest("[data-files-page]") : null;
                  if (host && host.querySelector("[data-files-search]")) searchAuto[paneKey] = { state: "closed", tries: 0, at: 0 };
                } catch (e) {}
              }, true);
            }
            searchAuto[paneKey] = { state: "opening", tries: tries + 1, at: Date.now() };
            toggle.click();
          } catch (e) {}
        }
        /** 扫描子树：修 PathLabel、按镜像路径给导航器/页面打远程标记、处理自动展开搜索框。 */
        function applyRemoteFilesIn(root) {
          if (!root || root.nodeType !== 1) return;
          try {
            if (root.getAttribute && root.getAttribute("data-path-label") !== null) fixRemotePathLabel(root);
            var labels = root.querySelectorAll ? root.querySelectorAll("[data-path-label]") : [];
            for (var i = 0; i < labels.length; i++) fixRemotePathLabel(labels[i]);
            var navs = root.querySelectorAll ? root.querySelectorAll("[data-files-navigator]") : [];
            if (root.getAttribute && root.getAttribute("data-files-navigator") !== null) navs = Array.prototype.slice.call(navs).concat([root]);
            for (var j = 0; j < navs.length; j++) {
              var remote = lookupRemoteFilesPath(navs[j].getAttribute("data-files-root") || "");
              if (remote) { navs[j].setAttribute("data-rssh-remote-files", "1"); if (!navs[j].closest || !navs[j].closest("[data-files-page]")) watchRemotePage(navs[j]); }
              else if (navs[j].getAttribute("data-rssh-remote-files") === "1" && !(navs[j].closest && navs[j].closest("[data-files-page]"))) navs[j].removeAttribute("data-rssh-remote-files");
            }
            var pages = root.querySelectorAll ? root.querySelectorAll("[data-files-page]") : [];
            if (root.getAttribute && root.getAttribute("data-files-page") !== null) pages = Array.prototype.slice.call(pages).concat([root]);
            for (var k = 0; k < pages.length; k++) {
              if (pageIsRemote(pages[k])) {
                pages[k].setAttribute("data-rssh-remote-files", "1");
                watchRemotePage(pages[k]);
                ensureRemoteSearchBar(pages[k]);
              } else if (pages[k].getAttribute("data-rssh-remote-files") === "1") {
                pages[k].removeAttribute("data-rssh-remote-files");
              }
            }
          } catch (e) {}
        }
        /** 1s 幂等复检：被 React 还原的标签重打补丁，仍连接的远程页/预览导航器保持标记并兜底展开搜索框。 */
        function recheckRemoteFiles() {
          for (var i = watchedRemoteLabels.length - 1; i >= 0; i--) {
            var rec = watchedRemoteLabels[i];
            if (!rec.el || !rec.el.isConnected) {
              if (rec.obs) { try { rec.obs.disconnect(); } catch (e) {} }
              watchedRemoteLabels.splice(i, 1);
              continue;
            }
            fixRemotePathLabel(rec.el);
          }
          for (var j = watchedRemotePages.length - 1; j >= 0; j--) {
            var page = watchedRemotePages[j];
            if (!page || !page.isConnected) { watchedRemotePages.splice(j, 1); continue; }
            if (page.getAttribute("data-files-page") !== null) {
              if (page.getAttribute("data-rssh-remote-files") === "1") ensureRemoteSearchBar(page);
              else applyRemoteFilesIn(page);
            } else {
              if (lookupRemoteFilesPath(page.getAttribute("data-files-root") || "")) page.setAttribute("data-rssh-remote-files", "1");
              else page.removeAttribute("data-rssh-remote-files");
            }
          }
        }

        ctx.effect(function () {
          if (typeof document === "undefined") return;
          applyRemoteNavIcon();
          refreshRemoteTitles();
          refreshRemoteFilesMeta();
          // 角标自检：等界面稳定后再判（避免行还没渲染就误报）；仅在"有远程工作区却没有角标"时告警一次
          setTimeout(function () { checkGlobeHealth(false); }, 8000);
          setTimeout(function () { checkGlobeHealth(false); }, 25000);
          var titleTimer = setInterval(function () { refreshRemoteTitles(); refreshRemoteFilesMeta(); }, 30000);
          var recheckTimer = setInterval(function () { recheckWatched(); recheckRootLabels(); recheckRemoteFiles(); }, 1000); // 抵消 React 属性还原
          var timer = null;
          var pendingRoots = null;
          var schedule = function (root) {
            if (root && root.nodeType === 1) (pendingRoots || (pendingRoots = [])).push(root);
            if (timer) return;
            timer = setTimeout(function () {
              timer = null;
              var roots = pendingRoots;
              pendingRoots = null;
              if (document.hidden) return; // 后台页签零开销
              if (roots && roots.length) {
                // 只扫新增子树：流式聊天期间不做全文档扫描（稳态成本≈0）
                // （设置导航图标与树根标签已在 MutationObserver 回调里同步替换，这里只补工作区角标）
                for (var i = 0; i < roots.length; i++) {
                  if (roots[i].isConnected) swapWorkspaceIconsIn(roots[i]);
                }
              } else {
                applyRemoteNavIcon(); // 语言切换等无根场景全量扫一次
                swapWorkspaceIconsIn(document.body);
                applyRootLabelsIn(document.body);
                applyRemoteFilesIn(document.body);
              }
            }, 500);
          };
          var mo = new MutationObserver(function (muts) {
            for (var i = 0; i < muts.length; i++) {
              var added = muts[i].addedNodes;
              for (var j = 0; j < added.length; j++) {
                var node = added[j];
                // 设置导航图标：同步原位替换。MutationObserver 回调是微任务，
                // 在浏览器绘制前执行 —— 齿轮刚插入 DOM 就被换成显示器图标，
                // 用户看到的第一帧就是最终图标（2.4.2 修复齿轮闪现）。
                if (node && node.nodeType === 1 && node.isConnected) {
                  checkCellIn(node);
                  // 树根标签同样同步替换：微任务内、绘制前完成，避免先闪一下镜像目录 ID
                  applyRootLabelsIn(node);
                  // 内置文件页签的远端路径标签/远程标记/搜索框同样在绘制前处理
                  applyRemoteFilesIn(node);
                }
                // 工作区地球角标依赖异步 remoteTitles，仍走防抖批量路径
                schedule(node);
              }
            }
          });
          mo.observe(document.body, { childList: true, subtree: true });
          var off = i18n.subscribe(function () { schedule(null); });
          return function () {
            mo.disconnect();
            if (off) off();
            if (timer) clearTimeout(timer);
            clearInterval(titleTimer);
            clearInterval(recheckTimer);
          };
        }, "dsh-remote-ssh: settings nav monitor icon + tree root label + remote workspace folder-globe icon");
      }

      // better-sidebar 0.15+ 的文件上传 UI 把原始字节流 POST 到 /sidebar/upload。
      // 远程工作区会话的文件树显示的是本地镜像目录，better-sidebar 会把上传写进
      // 本地镜像而不会到达远程。这里包装 fetch：目标目录位于某个远程工作区镜像
      // 目录内时，把该上传请求重定向到 /remote-ssh/upload（走 SSH 上传到远端）。
      ctx.effect(function () {
        if (typeof window === "undefined" || typeof window.fetch !== "function") return;
        var nativeFetch = window.fetch.bind(window);
        var mirrors = [];
        function refreshMirrors() {
          api("listWorkspaces").then(function (r) {
            if (r && r.ok && Array.isArray(r.workspaces)) {
              mirrors = r.workspaces.map(function (w) {
                return String(w && w.mirrorPath || "").replace(/\\/g, "/").replace(/\/+$/g, "").toLowerCase();
              }).filter(Boolean);
            }
          }).catch(function () {});
        }
        refreshMirrors();
        var timer = setInterval(refreshMirrors, 30000);
        function patchedFetch(input, init) {
          var raw = typeof input === "string" ? input : (input && input.url);
          if (typeof raw === "string") {
            try {
              var u = new URL(raw, window.location.origin);
              // better-sidebar 0.25+ 的保存走原始路由 POST /sidebar/write?sessionId&path[&cwd][&expectedMtimeMs]，
              // 请求体就是全文（LF）。远程工作区里 path 是**镜像路径**：不接管就会写进本地镜像，
              // 远端文件没变（issue #37 的「保存不上」）。这里把保存改投本插件端点，本地工作区原样透传。
              if (u.pathname === "/sidebar/write") {
                var wpath = (u.searchParams.get("path") || "").replace(/\\/g, "/").toLowerCase();
                var wbody = init && init.body;
                if (typeof wbody === "string") {
                  for (var wi = 0; wi < mirrors.length; wi++) {
                    var wm = mirrors[wi];
                    if (wpath === wm || wpath.indexOf(wm + "/") === 0) {
                      var wpayload = {
                        sessionId: u.searchParams.get("sessionId") || "",
                        cwd: u.searchParams.get("cwd") || "",
                        path: u.searchParams.get("path") || "",
                        content: wbody
                      };
                      var emRaw = u.searchParams.get("expectedMtimeMs");
                      if (emRaw !== null && emRaw !== "") wpayload.expectedMtimeMs = Number(emRaw);
                      return nativeFetch(new URL("/remote-ssh/write", window.location.origin).toString(), {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify(wpayload)
                      });
                    }
                  }
                }
              }
              if (u.pathname === "/sidebar/upload") {
                var dir = (u.searchParams.get("dir") || "").replace(/\\/g, "/").replace(/\/+$/g, "").toLowerCase();
                var cwd = (u.searchParams.get("cwd") || "").replace(/\\/g, "/").replace(/\/+$/g, "").toLowerCase();
                for (var i = 0; i < mirrors.length; i++) {
                  var m = mirrors[i];
                  var hit = (dir && (dir === m || dir.indexOf(m + "/") === 0)) || (cwd && (cwd === m || cwd.indexOf(m + "/") === 0));
                  if (hit) {
                    var target = new URL("/remote-ssh/upload" + u.search, window.location.origin);
                    return nativeFetch(target.toString(), init);
                  }
                }
              }
            } catch (e) {}
          }
          return nativeFetch(input, init);
        }
        window.fetch = patchedFetch;
        return function () {
          clearInterval(timer);
          if (window.fetch === patchedFetch) window.fetch = nativeFetch;
        };
      }, "dsh-remote-ssh: redirect remote-workspace uploads and editor saves");

      // dsh-better-sidebar 是**可选**依赖，绝不能放进 exports.inject：
      // cordis 的 fiber 只要有一个 inject 键对应的服务没注册就整体停在 pending，
      // 前端会报 `web boot: 1 entry did not activate` / `pending (waiting for service: betterSidebar)`，
      // DSH Desktop 还会弹「插件恢复」——即使没装 better-sidebar 时内核自带侧边栏照常可用。
      // 因此改用子 fiber 软注入（前端自身也用 e.inject(["uiRenderer"], …) 这一招）：
      // 装了 better-sidebar 就注册远程文件编辑器页签，没装就静默降级 ——
      // 宿主半边的 fs.*/终端拦截、设置页与模型工具都不依赖它。
      ctx.inject(["betterSidebar"], function (bsCtx) {
        var bs = bsCtx.betterSidebar;
        if (!bs || typeof bs.registerTab !== "function") return;
        // 远程文件编辑器页签（隐藏页签，仅由代码打开，每个远程文件单开一栏）。
        // remssh:files 和 remssh:term 已移除：远程文件由内置「文件」页签直接 SSH 读写，
        // 远程终端由内置「终端」页签提供（shell wrapper 自动 SSH）。
        bsCtx.effect(function () {
          return bs.registerTab({
            id: "remssh:editor",
            title: function () { return i18n.t("tabs.files"); },
            hidden: true,
            dedupeKey: function (tab) { return (tab && tab.meta && tab.meta.profileId || "") + "\u0000" + (tab && tab.path || ""); },
            icon: function () { return h("span", null, "📄"); },
            component: function (props) {
              return h(RemoteEditor, { tab: props && props.tab, ctx: props && props.ctx, scope: props && props.scope });
            }
          });
        });
      });

      if (slots) {
        slots.inject("settings.section", function () {
          return slots.register({
            name: "settings.section",
            id: "remote-ssh",
            order: 200,
            label: function () { return i18n.t("settings.nav"); },
            locale: NS
          }, SettingsSection);
        });

        // 接管原生「添加工作区」流程：用明显更低的优先级覆盖内置的本地目录选择器，
        // 弹窗内提供「本地目录（DSH browse）/ 远程目录（SSH）」两种浏览。
        var flowInject = function () { return { workspaces: ctx.get("workspaces") }; };
        ctx.effect(function () {
          return slots.inject("conversation.hero.workspace.directoryFlow", function () {
            return slots.register({ name: "conversation.hero.workspace.directoryFlow", priority: -100, inject: flowInject }, RemoteWorkspaceFlow);
          });
        });
        ctx.effect(function () {
          return slots.inject("sidebar.workspaces.directoryFlow", function () {
            return slots.register({ name: "sidebar.workspaces.directoryFlow", priority: -100, inject: flowInject }, RemoteWorkspaceFlow);
          });
        });

        // 会话面板「环境」区接管内置 project 行（DSH 0.3 的槽位；老版本没有该槽位，注入失败就跳过）。
        // DSH 0.3.0-rc.4 的 SlotCore：list 槽位同一 id 必须在**不同的 priority** 才能共存 ——
        // 内置行用默认 0，这里同用 0 会抛 `already has an entry with id "project" at priority 0`；
        // 用更低的 priority（-100，与 directoryFlow 的遮蔽同款）先渲染，同 id 只留第一个（entriesOfSlot），
        // 于是内置行被遮蔽、卸载后自动露出原行。
        try {
          if (typeof slots.inject === "function") {
            ctx.effect(function () {
              return slots.inject("conversation.session.panel.environment.row", function () {
                return slots.register({
                  name: "conversation.session.panel.environment.row",
                  id: "project",
                  priority: -100,
                  order: 0
                }, EnvRemoteRow);
              });
            });
          }
        } catch (e) {}
      }
    }

    exports.apply = apply;
    // 只声明内核一定提供的服务；betterSidebar（第三方 bundle dsh-better-sidebar）
    // 走 apply 内的 ctx.inject 软注入 —— 放进这里会让未安装它的用户 web boot 直接失败（issue #18）。
    exports.inject = ["slots", "locale"];
    return module.exports;
  }
});
