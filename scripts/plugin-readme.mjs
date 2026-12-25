/**
 * Platform plugin README generator (single source of truth).
 *
 * Every platform plugin bundle under dist/ gets a bilingual, image-rich,
 * version-synced README.md (English) + README.zh-CN.md (简体中文).
 * `scripts/build-plugin.mjs` calls writePluginReadmes() after building bundles,
 * `scripts/release.mjs` refreshes them right after a version bump, and
 * `scripts/docs-health.mjs` fails the gate if any generated README drifts.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, "..");

export const REPO_SLUG = "hongmaple0820/memloom";
export const REPO_URL = `https://github.com/${REPO_SLUG}`;
export const RAW_BASE = `https://raw.githubusercontent.com/${REPO_SLUG}/main`;
export const SITE_URL = "https://hongmaple0820.github.io/memloom/";
export const AUTHOR_NAME = "鸿枫 (hongmaple)";
export const AUTHOR_URL = "https://scale-os.hongmaple.top/";
export const AUTHOR_EMAIL = "2496155694@qq.com";
export const AUTHOR_WECHAT = "mapleCx330";
export const AUTHOR_QQ = "2496155694";
export const AUTHOR_QQ_GROUP = "628043364";
export const AUTHOR_X = "https://x.com/hongmaple0820";
export const AUTHOR_BILIBILI = "https://space.bilibili.com/435181713";
export const AUTHOR_MP = "鸿枫技术栈";

export const PLUGIN_ASSETS = [
  { name: "logo.svg", source: "docs/assets/logo.svg" },
  { name: "memloom-flow.svg", source: "docs/assets/memloom-flow.svg" },
  { name: "studio-board.jpg", source: "docs/screenshots/01-composable-board.jpg" },
  { name: "agents-sync.jpg", source: "docs/screenshots/06-agents-sync.jpg" },
  { name: "wechat-public.jpg", source: "docs/assets/wechat-public.jpg" },
];

const IMG = {
  logo: `${RAW_BASE}/docs/assets/logo.svg`,
  flow: `${RAW_BASE}/docs/assets/memloom-flow.svg`,
  board: `${RAW_BASE}/docs/screenshots/01-composable-board.jpg`,
  agents: `${RAW_BASE}/docs/screenshots/06-agents-sync.jpg`,
  wechat: `${RAW_BASE}/docs/assets/wechat-public.jpg`,
};

const CLI = "npx -y @hongmaple0820/memloom";

const offlineZip = (platform, version) => `memloom-${platform.assetPrefix}-v${version}.zip`;

const commonHighlights = [
  {
    en: "**Zero-SQLite pure-file vault** — Markdown + JSON under `~/.mnemon` / `~/.memloom`; no database, no daemon, no API key required. 100% compatible with `dsh-mnemon`.",
    zh: "**零 SQLite 纯文件记忆库** —— 数据以 Markdown + JSON 落在 `~/.mnemon` / `~/.memloom`，无需数据库、无需常驻守护、无需 API Key，100% 兼容 `dsh-mnemon`。",
  },
  {
    en: "**L0–L3 tiered memory + 4-way hybrid recall** — core profile & hard rules, hot working memory, semantic library, and cold archive governed by byte budgets; BM25 + local semantic vectors + `[[wikilink]]` graph expansion + Ebbinghaus decay.",
    zh: "**L0–L3 分层记忆 + 四路混合召回** —— 核心画像与红线、热工作记忆、温层语义库、冷归档按字节预算治理；BM25 + 本地语义向量 + `[[wikilink]]` 图谱扩散 + 艾宾浩斯衰减。",
  },
  {
    en: "**One shared brain across 13 agents** — install Memloom in any supported host and every agent reads and writes the same vault; no per-tool silo.",
    zh: "**13 个 Agent 共用同一个记忆库** —— 在任意受支持宿主中安装 Memloom，所有 Agent 读写同一份记忆，不再各自为政。",
  },
  {
    en: "**Anti-Rot 2.0 self-healing** — continuously verifies file-path anchors, `#Symbol` anchors and Git churn hotspots; batch-heal stale paths and govern the review inbox in one click.",
    zh: "**Anti-Rot 2.0 防腐自愈** —— 持续校验文件路径锚点、`#Symbol` 符号锚点与 Git 高频变更热点，支持批量自愈与收件箱批量治理。",
  },
  {
    en: "**Skill Market 2.0 + eval-gated evolution** — manage `SKILL.md` skills across hosts, backtest changes with non-regressing evals, and install market skills with SHA-256 verification.",
    zh: "**技能市场 2.0 + 评测门控自进化** —— 跨宿主管理 `SKILL.md` 技能，用非退步评测回测改动，并对接开放市场做 SHA-256 校验安装。",
  },
  {
    en: "**Studio + sync + safe lifecycle** — Composable Memory Board, cognitive star map, knowledge vault, E2EE cloud sync (S3 / WebDAV / Git / folder), `Mnemon Pack (.zip)` export/import, auto-update, and data-preserving uninstall.",
    zh: "**Studio + 同步 + 安全生命周期** —— 可组合记忆面板、认知星图、知识档案库、三路端到端加密云同步（S3 / WebDAV / Git / 本地文件夹）、`Mnemon Pack (.zip)` 导入导出、自动更新与默认保留数据的卸载。",
  },
];

const commonTools = [
  ["memloom_remember", "Write a durable fact, preference, decision or pitfall into L0–L3; ambiguous revisions route to the review inbox.", "将长期事实、偏好、决策或踩坑写入 L0–L3；含糊修订自动进入待审收件箱。"],
  ["memloom_search", "Search memories and knowledge documents with hybrid recall.", "四路混合召回记忆与知识档案。"],
  ["memloom_compile_view", "Compile a budgeted context view / handoff for the current task or project.", "按预算编译当前任务或项目的上下文视图 / 交接。"],
  ["memloom_inbox_add", "Queue an item for review instead of writing directly.", "把待确认内容加入收件箱，而不是直接写入。"],
  ["memloom_fact_supersede", "Evolve an outdated fact while preserving bi-temporal lineage and word-level diffs.", "演进过时事实，保留双时态谱系与词级差异。"],
  ["memloom_task_upsert", "Track cross-agent tasks, status and next steps.", "跟踪跨 Agent 任务、状态与下一步。"],
  ["memloom_handoff_save", "Save a session handoff so the next agent can continue cleanly.", "保存会话交接，让下一个 Agent 无缝接手。"],
  ["memloom_handoff_export", "Export a handoff document to Markdown.", "将交接文档导出为 Markdown。"],
  ["memloom_open_workbench", "Open Memloom Studio — native panel where supported, otherwise a loopback browser Studio.", "打开 Memloom Studio —— 支持原生面板的宿主直接内嵌，否则拉起回环浏览器 Studio。"],
  ["memloom_status", "Inspect runtime status, active scope and storage health.", "查看运行时状态、当前作用域与存储健康度。"],
  ["memloom_pack_action", "Inspect or switch storage scope, export/import Mnemon Pack, update embedding provider, backfill vectors.", "查看/切换存储作用域、导入导出 Mnemon Pack、更新向量提供方、回填向量。"],
  ["memloom_anti_rot", "Scan, heal, acknowledge or send feedback on stale memory anchors.", "扫描、自愈、确认或反馈失效的记忆锚点。"],
  ["memloom_skill_evolve", "Suggest, draft, backtest, adopt and market-install `SKILL.md` skills.", "对 `SKILL.md` 技能做建议、草稿、回测、采纳与市场安装。"],
  ["memloom_sync_run", "Run encrypted cloud sync across S3 / WebDAV / Git / local folder.", "执行 S3 / WebDAV / Git / 本地文件夹的加密云同步。"],
  ["memloom_bootstrap", "Cold-start a workspace: scan files and seed initial L1/L2 memories.", "工作区冷启动：扫描文件并播种初始 L1/L2 记忆。"],
  ["memloom_agents_detect", "Detect locally installed agent hosts and their connection state.", "探测本机已安装的 Agent 宿主及其接入状态。"],
];

const commonFaq = [
  {
    q: { en: "Which Node.js version is required?", zh: "需要什么 Node.js 版本？" },
    a: {
      en: "Node.js **>= 20** on Windows, macOS or Linux. Check with `node -v`; no database or native build toolchain is needed.",
      zh: "需要 **Node.js >= 20**（Windows / macOS / Linux）。用 `node -v` 检查；不需要数据库或原生编译工具链。",
    },
  },
  {
    q: { en: "The agent does not list Memloom tools after installation", zh: "安装后 Agent 里没有出现 Memloom 工具？" },
    a: {
      en: "Restart the host application so it reloads MCP servers and hooks, then run `npx -y @hongmaple0820/memloom doctor` to inspect the detected config path and health.",
      zh: "重启宿主应用以重新加载 MCP 与 Hooks，然后运行 `npx -y @hongmaple0820/memloom doctor` 查看识别到的配置路径与健康状态。",
    },
  },
  {
    q: { en: "Where does the Studio panel appear?", zh: "Studio 面板从哪里打开？" },
    a: {
      en: "Call the `memloom_open_workbench` tool (or ask the agent to open the memory workbench). Hosts with native surfaces render it inline; others open a single-instance loopback Web Studio in your browser.",
      zh: "调用 `memloom_open_workbench` 工具（或直接让 Agent 打开记忆工作台）。支持原生面板的宿主会内嵌显示，其余宿主会在浏览器拉起单实例回环 Web Studio。",
    },
  },
  {
    q: { en: "Where is my data stored, and is it safe to uninstall?", zh: "数据存在哪里？卸载会丢记忆吗？" },
    a: {
      en: "Memories live as plain files in `~/.mnemon` (preferred when present) or `~/.memloom`, or in the workspace scope you selected. Uninstall disconnects the plugin and keeps personal data by default; only `--purge-data --yes` removes it.",
      zh: "记忆以纯文件保存在 `~/.mnemon`（存在时优先）或 `~/.memloom`，也可以是你选择的工作区作用域。卸载默认只断开插件并保留个人数据；只有显式 `--purge-data --yes` 才会清除。",
    },
  },
  {
    q: { en: "Can I install without internet access?", zh: "断网环境可以安装吗？" },
    a: {
      en: `Download the offline ZIP, \`SHA256SUMS.txt\` and \`manifest.json\` from GitHub Releases, then install with \`${CLI} install-plugin <platform> --from-zip ./memloom-{platform}-v{version}.zip\`.`,
      zh: `从 GitHub Releases 下载离线 ZIP、\`SHA256SUMS.txt\` 与 \`manifest.json\`，然后执行 \`${CLI} install-plugin <platform> --from-zip ./memloom-{platform}-v{version}.zip\`。`,
    },
  },
];

/**
 * Per-platform documentation metadata.
 * `install` entries: { title: {en, zh}, code: string, note?: {en, zh} }
 */
export const PLUGIN_README_PLATFORMS = [
  {
    id: "antigravity",
    bundleDir: "dist/plugin-bundle",
    assetPrefix: "antigravity",
    badge: "Google_Antigravity",
    platformName: { en: "Google Antigravity", zh: "Google Antigravity" },
    tagline: {
      en: "Native Antigravity plugin with an embedded MCP Apps Studio panel, MCP server, SessionStart / Stop hooks, rules and workflow skill.",
      zh: "Antigravity 原生插件：内嵌 MCP Apps Studio 面板、MCP 服务、SessionStart / Stop 生命周期 Hooks、规则与工作流技能。",
    },
    uiNote: {
      en: "Antigravity renders **Memloom Studio inline** via MCP Apps (`ui/workbench.html`); no browser hop required.",
      zh: "Antigravity 通过 MCP Apps 内嵌渲染 **Memloom Studio**（`ui/workbench.html`），无需跳转浏览器。",
    },
    summary: {
      en: "This bundle is the self-contained Antigravity plugin for Memloom. It registers the Memloom MCP server, wires lifecycle hooks, ships the `AGENTS.md` rule set and the `memloom` workflow skill, and embeds the full Studio UI as an MCP Apps panel backed by the shared cross-agent vault.",
      zh: "本包是 Memloom 面向 Antigravity 的自包含原生插件：注册 Memloom MCP 服务、接入生命周期 Hooks、附带 `AGENTS.md` 规则与 `memloom` 工作流技能，并以 MCP Apps 面板内嵌完整 Studio，底层共用跨 Agent 记忆库。",
    },
    install: [
      {
        title: { en: "Recommended — Memloom CLI", zh: "推荐 —— Memloom CLI 一键安装" },
        code: `${CLI} install-plugin antigravity`,
        note: {
          en: "Installs the bundle into `~/.gemini/config/plugins/memloom`. Then open Antigravity Customizations (`customization://memloom`) and make sure Memloom is enabled.",
          zh: "安装到 `~/.gemini/config/plugins/memloom`，随后在 Antigravity Customizations（`customization://memloom`）中确认 Memloom 已启用。",
        },
      },
      {
        title: { en: "Interactive wizard", zh: "交互式向导" },
        code: CLI,
        note: {
          en: "Detects installed agents, lets you pick Antigravity, storage scope, hooks and whether to open Studio.",
          zh: "自动探测本机 Agent，勾选 Antigravity、存储作用域、Hooks 以及是否打开 Studio。",
        },
      },
      {
        title: { en: "Global CLI shortcut", zh: "全局 CLI 快捷命令" },
        code: "memloom install-antigravity",
        note: { en: "Available after `npm install -g @hongmaple0820/memloom`.", zh: "需先执行 `npm install -g @hongmaple0820/memloom`。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin antigravity --from-zip ./memloom-antigravity-v{version}.zip`,
        note: {
          en: "Grab the ZIP, `SHA256SUMS.txt` and `manifest.json` from GitHub Releases; verify hashes before installing on air-gapped machines.",
          zh: "从 GitHub Releases 获取 ZIP、`SHA256SUMS.txt` 与 `manifest.json`，内网机器安装前先校验哈希。",
        },
      },
    ],
    configPaths: [
      { en: "Plugin directory: `~/.gemini/config/plugins/memloom`", zh: "插件目录：`~/.gemini/config/plugins/memloom`" },
      { en: "MCP config: `mcp_config.json` inside the plugin directory", zh: "MCP 配置：插件目录内的 `mcp_config.json`" },
      { en: "Hooks: `hooks.json` (`SessionStart` / `Stop` run `bin/memloom-hook.mjs`)", zh: "Hooks：`hooks.json`（`SessionStart` / `Stop` 调用 `bin/memloom-hook.mjs`）" },
    ],
    contents: [
      ["plugin.json", { en: "Plugin manifest with display name, logo and suggested prompts", zh: "插件清单：名称、Logo 与建议提示词" }],
      ["mcp_config.json", { en: "Declarative MCP server config (`bin/memloom-mcp.mjs --agent antigravity`)", zh: "声明式 MCP 服务配置（`bin/memloom-mcp.mjs --agent antigravity`）" }],
      ["hooks.json", { en: "Lifecycle hooks for session start context injection and stop capture", zh: "生命周期 Hooks：会话开始注入上下文、结束时提炼捕获" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["bin/memloom-hook.mjs", { en: "Bundled lifecycle hook runner", zh: "打包好的生命周期 Hook 运行器" }],
      ["ui/workbench.html", { en: "Single-file CSP-clean Studio UI for the MCP Apps panel", zh: "单文件 CSP 洁净 Studio UI（MCP Apps 面板）" }],
      ["rules/AGENTS.md", { en: "Always-on rules that teach the agent how to use shared memory", zh: "常驻规则：指导 Agent 正确使用共享记忆" }],
      ["skills/memloom/SKILL.md", { en: "Workflow skill describing the closed-loop memory operations", zh: "工作流技能：描述记忆闭环操作" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
  {
    id: "zcode",
    bundleDir: "dist/zcode-plugin",
    assetPrefix: "zcode",
    badge: "ZCode",
    platformName: { en: "ZCode (Z.ai)", zh: "ZCode（Z.ai）" },
    tagline: {
      en: "Native ZCode UI plugin: `.zcode-plugin` surface panel, bundled MCP server, skills and shared cross-agent vault.",
      zh: "ZCode 原生 UI 插件：`.zcode-plugin` 界面面板、内置 MCP 服务、技能与跨 Agent 共享记忆库。",
    },
    uiNote: {
      en: "ZCode opens **Memloom Studio** as a native surface (`ui://memloom/workbench.html`) registered in `.zcode-plugin/plugin.json`.",
      zh: "ZCode 通过 `.zcode-plugin/plugin.json` 注册原生界面（`ui://memloom/workbench.html`）直接打开 **Memloom Studio**。",
    },
    summary: {
      en: "This bundle is the self-contained ZCode plugin for Memloom. It declares a native UI surface, starts the bundled MCP server with `--agent zcode`, ships the `memloom` skill, and reads/writes the same shared vault as every other Memloom host.",
      zh: "本包是 Memloom 面向 ZCode 的自包含插件：声明原生 UI Surface，以 `--agent zcode` 启动内置 MCP 服务，附带 `memloom` 技能，并与其他 Memloom 宿主读写同一份共享记忆库。",
    },
    install: [
      {
        title: { en: "Recommended — Memloom CLI", zh: "推荐 —— Memloom CLI 一键安装" },
        code: `${CLI} install-plugin zcode`,
        note: {
          en: "Copies the bundle into `~/.zcode/plugins/memloom` and connects the MCP entry.",
          zh: "复制到 `~/.zcode/plugins/memloom` 并接入 MCP 配置。",
        },
      },
      {
        title: { en: "Global CLI shortcut", zh: "全局 CLI 快捷命令" },
        code: "memloom install-zcode",
        note: { en: "Available after `npm install -g @hongmaple0820/memloom`.", zh: "需先执行 `npm install -g @hongmaple0820/memloom`。" },
      },
      {
        title: { en: "Interactive wizard", zh: "交互式向导" },
        code: CLI,
        note: { en: "Select ZCode in the detected-agent checklist.", zh: "在探测到的 Agent 列表中勾选 ZCode。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin zcode --from-zip ./memloom-zcode-v{version}.zip`,
        note: { en: "Verify `SHA256SUMS.txt` / `manifest.json` from GitHub Releases first.", zh: "先用 GitHub Releases 的 `SHA256SUMS.txt` / `manifest.json` 校验。" },
      },
    ],
    configPaths: [
      { en: "Plugin directory: `~/.zcode/plugins/memloom`", zh: "插件目录：`~/.zcode/plugins/memloom`" },
      { en: "MCP config: `~/.zcode/mcp.json` (managed by `install-plugin`)", zh: "MCP 配置：`~/.zcode/mcp.json`（由 `install-plugin` 维护）" },
      { en: "Native UI manifest: `.zcode-plugin/plugin.json` inside the plugin directory", zh: "原生 UI 清单：插件目录内的 `.zcode-plugin/plugin.json`" },
    ],
    contents: [
      [".zcode-plugin/plugin.json", { en: "Native ZCode manifest with `ui.surfaces` and MCP server declaration", zh: "ZCode 原生清单：`ui.surfaces` 与 MCP 服务声明" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server (`--agent zcode`)", zh: "打包好的零依赖 MCP 服务（`--agent zcode`）" }],
      ["ui/workbench.html", { en: "Single-file Studio UI served as `ui://memloom/workbench.html`", zh: "单文件 Studio UI，作为 `ui://memloom/workbench.html` 提供" }],
      ["skills/memloom/SKILL.md", { en: "Closed-loop memory workflow skill", zh: "记忆闭环工作流技能" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
      ["README.md / README.zh-CN.md", { en: "Bilingual documentation (this file and its Chinese counterpart)", zh: "中英双语文档（本文件与中文版）" }],
    ],
  },
  {
    id: "dsh",
    bundleDir: "dist/dsh-plugin",
    assetPrefix: "dsh",
    badge: "DeepSeek_Harness",
    pkgName: "@hongmaple0820/dsh-memloom",
    platformName: { en: "DeepSeek Harness (DSH)", zh: "DeepSeek Harness（DSH）" },
    tagline: {
      en: "Cordis sidebar shell for DeepSeek Harness: Memloom Studio in the sidebar over `/memloom-studio` RPC plus shared memory tools.",
      zh: "DeepSeek Harness 的 Cordis 侧边栏壳：通过 `/memloom-studio` RPC 在侧边栏嵌入 Memloom Studio，并注册共享记忆工具。",
    },
    uiNote: {
      en: "DSH renders **Memloom Studio in the sidebar** through a thin Cordis shell and `srcDoc` iframe `postMessage` bridge.",
      zh: "DSH 通过极薄 Cordis 壳与 `srcDoc` iframe `postMessage` 桥接，在侧边栏内嵌 **Memloom Studio**。",
    },
    summary: {
      en: "This package is the standalone DSH plugin `@hongmaple0820/dsh-memloom`. It registers a Cordis sidebar entry, exposes the `/memloom-studio` RPC bridge, bundles the MCP server and Studio UI, and shares the same cross-agent vault.",
      zh: "本包是独立的 DSH 插件 `@hongmaple0820/dsh-memloom`：注册 Cordis 侧边栏入口、提供 `/memloom-studio` RPC 桥接、内置 MCP 服务与 Studio UI，并共用跨 Agent 记忆库。",
    },
    install: [
      {
        title: { en: "Recommended — DSH Plugin Manager", zh: "推荐 —— DSH 插件管理器" },
        code: "@hongmaple0820/dsh-memloom",
        note: {
          en: "Install directly from DeepSeek Harness Plugin Manager, then restart the desktop profile to reload the sidebar bundle.",
          zh: "在 DeepSeek Harness 插件管理器中直接安装，随后重启桌面配置以加载侧边栏包。",
        },
      },
      {
        title: { en: "Memloom CLI", zh: "Memloom CLI" },
        code: `${CLI} install-plugin dsh`,
        note: { en: "Registers the Cordis bundle patch and MCP server for the current DSH profile.", zh: "为当前 DSH 配置注册 Cordis bundle patch 与 MCP 服务。" },
      },
      {
        title: { en: "npm install", zh: "npm 安装" },
        code: "npm install @hongmaple0820/dsh-memloom",
        note: { en: "Requires DSH >= `0.2.0-rc.2` and Node.js >= 20.", zh: "需要 DSH >= `0.2.0-rc.2` 与 Node.js >= 20。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin dsh --from-zip ./memloom-dsh-v{version}.zip`,
        note: { en: "Verify hashes from GitHub Releases before installing.", zh: "安装前先用 GitHub Releases 的哈希校验。" },
      },
    ],
    configPaths: [
      { en: "Plugin package: `@hongmaple0820/dsh-memloom` (bundled patch: `cordis.patch.yml`)", zh: "插件包：`@hongmaple0820/dsh-memloom`（补丁：`cordis.patch.yml`）" },
      { en: "Sidebar RPC channel: `/memloom-studio`; MCP runs `bin/memloom-mcp.mjs --agent dsh`", zh: "侧边栏 RPC 通道：`/memloom-studio`；MCP 以 `bin/memloom-mcp.mjs --agent dsh` 运行" },
      { en: "Shared vault: `~/.mnemon` / `~/.memloom` (same as all other agents)", zh: "共享记忆库：`~/.mnemon` / `~/.memloom`（与其他 Agent 一致）" },
    ],
    contents: [
      ["package.json", { en: "NPM manifest with `dsh.bundle` / `dsh.client` declarations", zh: "NPM 清单：`dsh.bundle` / `dsh.client` 声明" }],
      ["cordis.patch.yml", { en: "Cordis patch that inserts the Memloom sidebar plugin", zh: "Cordis 补丁：插入 Memloom 侧边栏插件" }],
      ["lib/index.js", { en: "Host-side RPC bridge and tool registration", zh: "宿主侧 RPC 桥接与工具注册" }],
      ["lib/client.js", { en: "Sidebar client module loaded by DSH UI", zh: "DSH UI 加载的侧边栏客户端模块" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["ui/workbench.html", { en: "Single-file Studio UI embedded in the sidebar", zh: "单文件 Studio UI，嵌入侧边栏" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
  {
    id: "claude-code",
    bundleDir: "dist/claude-plugin",
    assetPrefix: "claude-code",
    badge: "Claude_Code",
    platformName: { en: "Claude Code", zh: "Claude Code" },
    tagline: {
      en: "Native Claude Code plugin marketplace bundle: hooks, MCP server, skill and automatic browser Studio fallback.",
      zh: "Claude Code 原生插件市场包：Hooks、MCP 服务、技能与自动浏览器 Studio 降级。",
    },
    uiNote: {
      en: "Claude Code uses the **browser Studio fallback**: calling `memloom_open_workbench` launches a single-instance loopback Studio and returns its URL.",
      zh: "Claude Code 采用**浏览器 Studio 降级**：调用 `memloom_open_workbench` 会拉起单实例回环 Studio 并返回访问地址。",
    },
    summary: {
      en: "This bundle is the self-contained Claude Code plugin for Memloom. It ships the `.claude-plugin` manifest, `.mcp.json`, SessionStart / Stop hooks, the `memloom` skill, and the full Studio UI served by the loopback fallback.",
      zh: "本包是 Memloom 面向 Claude Code 的自包含插件：包含 `.claude-plugin` 清单、`.mcp.json`、SessionStart / Stop Hooks、`memloom` 技能，以及由回环服务提供的完整 Studio UI。",
    },
    install: [
      {
        title: { en: "Recommended — Claude Code plugin marketplace", zh: "推荐 —— Claude Code 插件市场" },
        code: `/plugin marketplace add ${REPO_SLUG}\n/plugin install memloom@memloom-marketplace`,
        note: {
          en: "Adds this repository as a native marketplace source and installs the `memloom` plugin.",
          zh: "把本仓库添加为原生插件市场源，并安装 `memloom` 插件。",
        },
      },
      {
        title: { en: "Memloom CLI", zh: "Memloom CLI" },
        code: `${CLI} install-plugin claude-code`,
        note: {
          en: "Patches `~/.claude.json` (MCP), `~/.claude/settings.json` (hooks) and `~/.claude/CLAUDE.md` (rules).",
          zh: "自动写入 `~/.claude.json`（MCP）、`~/.claude/settings.json`（Hooks）与 `~/.claude/CLAUDE.md`（规则）。",
        },
      },
      {
        title: { en: "Interactive wizard", zh: "交互式向导" },
        code: CLI,
        note: { en: "Pick Claude Code in the checklist.", zh: "在列表中勾选 Claude Code。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin claude-code --from-zip ./memloom-claude-code-v{version}.zip`,
        note: { en: "Verify `SHA256SUMS.txt` / `manifest.json` first.", zh: "先校验 `SHA256SUMS.txt` / `manifest.json`。" },
      },
    ],
    configPaths: [
      { en: "MCP config: `~/.claude.json`", zh: "MCP 配置：`~/.claude.json`" },
      { en: "Hooks: `~/.claude/settings.json` (SessionStart / Stop call `bin/memloom-hook.mjs --agent claude-code`)", zh: "Hooks：`~/.claude/settings.json`（SessionStart / Stop 调用 `bin/memloom-hook.mjs --agent claude-code`）" },
      { en: "Rules: `~/.claude/CLAUDE.md` (fenced Memloom block)", zh: "规则：`~/.claude/CLAUDE.md`（带围栏的 Memloom 规则块）" },
    ],
    contents: [
      [".claude-plugin/plugin.json", { en: "Claude Code plugin manifest", zh: "Claude Code 插件清单" }],
      [".mcp.json", { en: "MCP server declaration using `${CLAUDE_PLUGIN_ROOT}`", zh: "使用 `${CLAUDE_PLUGIN_ROOT}` 的 MCP 服务声明" }],
      ["hooks/hooks.json", { en: "SessionStart and Stop lifecycle hooks", zh: "SessionStart 与 Stop 生命周期 Hooks" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["bin/memloom-hook.mjs", { en: "Bundled lifecycle hook runner", zh: "打包好的生命周期 Hook 运行器" }],
      ["ui/workbench.html", { en: "Single-file Studio UI used by the browser fallback", zh: "浏览器降级使用的单文件 Studio UI" }],
      ["skills/memloom/SKILL.md", { en: "Closed-loop memory workflow skill", zh: "记忆闭环工作流技能" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
  {
    id: "codex",
    bundleDir: "dist/codex-plugin",
    assetPrefix: "codex",
    badge: "OpenAI_Codex",
    platformName: { en: "OpenAI Codex", zh: "OpenAI Codex" },
    tagline: {
      en: "Codex plugin bundle with MCP server, skills, bundled hooks support and browser Studio fallback.",
      zh: "Codex 插件包：内置 MCP 服务、技能、Hooks 支持与浏览器 Studio 降级。",
    },
    uiNote: {
      en: "Codex uses the **browser Studio fallback**: `memloom_open_workbench` launches a loopback Studio in your default browser.",
      zh: "Codex 采用**浏览器 Studio 降级**：`memloom_open_workbench` 会在默认浏览器拉起回环 Studio。",
    },
    summary: {
      en: "This bundle is the self-contained Codex plugin for Memloom. It ships both `plugin.json` and `.codex-plugin/plugin.json`, the `mcp.json` declaration, the `memloom` skill, and the Studio UI for the browser fallback.",
      zh: "本包是 Memloom 面向 Codex 的自包含插件：包含 `plugin.json` 与 `.codex-plugin/plugin.json`、`mcp.json` 声明、`memloom` 技能，以及用于浏览器降级的 Studio UI。",
    },
    install: [
      {
        title: { en: "Recommended — Memloom CLI", zh: "推荐 —— Memloom CLI 一键安装" },
        code: `${CLI} install-plugin codex`,
        note: {
          en: "Writes `[mcp_servers.memloom]` into `~/.codex/config.toml` and injects the shared memory rules into `~/.codex/AGENTS.md`.",
          zh: "将 `[mcp_servers.memloom]` 写入 `~/.codex/config.toml`，并把共享记忆规则注入 `~/.codex/AGENTS.md`。",
        },
      },
      {
        title: { en: "Interactive wizard", zh: "交互式向导" },
        code: CLI,
        note: { en: "Select Codex in the checklist.", zh: "在列表中勾选 Codex。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin codex --from-zip ./memloom-codex-v{version}.zip`,
        note: { en: "Verify `SHA256SUMS.txt` / `manifest.json` first.", zh: "先校验 `SHA256SUMS.txt` / `manifest.json`。" },
      },
    ],
    configPaths: [
      { en: "MCP config: `~/.codex/config.toml` (`[mcp_servers.memloom]`)", zh: "MCP 配置：`~/.codex/config.toml`（`[mcp_servers.memloom]`）" },
      { en: "Rules: `~/.codex/AGENTS.md` (fenced Memloom block)", zh: "规则：`~/.codex/AGENTS.md`（带围栏的 Memloom 规则块）" },
      { en: "Plugin manifest: `plugin.json` / `.codex-plugin/plugin.json`, MCP: `mcp.json`", zh: "插件清单：`plugin.json` / `.codex-plugin/plugin.json`，MCP：`mcp.json`" },
    ],
    contents: [
      ["plugin.json / .codex-plugin/plugin.json", { en: "Codex plugin manifests with display name and category", zh: "Codex 插件清单：显示名称与分类" }],
      ["mcp.json", { en: "MCP server declaration (`bin/memloom-mcp.mjs --agent codex`)", zh: "MCP 服务声明（`bin/memloom-mcp.mjs --agent codex`）" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["ui/workbench.html", { en: "Single-file Studio UI for the browser fallback", zh: "浏览器降级使用的单文件 Studio UI" }],
      ["skills/memloom/SKILL.md", { en: "Closed-loop memory workflow skill", zh: "记忆闭环工作流技能" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
  {
    id: "codebuddy",
    bundleDir: "dist/codebuddy-plugin",
    assetPrefix: "codebuddy",
    badge: "CodeBuddy_WorkBuddy",
    platformName: { en: "CodeBuddy / WorkBuddy", zh: "CodeBuddy / WorkBuddy" },
    tagline: {
      en: "CodeBuddy and WorkBuddy plugin bundle: MCP server, SessionStart / Stop hooks, skill and browser Studio fallback.",
      zh: "CodeBuddy 与 WorkBuddy 插件包：MCP 服务、SessionStart / Stop Hooks、技能与浏览器 Studio 降级。",
    },
    uiNote: {
      en: "CodeBuddy and WorkBuddy use the **browser Studio fallback**; `memloom_open_workbench` returns a local loopback Studio URL.",
      zh: "CodeBuddy 与 WorkBuddy 采用**浏览器 Studio 降级**；`memloom_open_workbench` 返回本地回环 Studio 地址。",
    },
    summary: {
      en: "This bundle is the self-contained CodeBuddy / WorkBuddy plugin for Memloom. It ships the `.codebuddy-plugin` manifest, `.mcp.json`, hooks, the `memloom` skill and the Studio UI for the browser fallback.",
      zh: "本包是 Memloom 面向 CodeBuddy / WorkBuddy 的自包含插件：包含 `.codebuddy-plugin` 清单、`.mcp.json`、Hooks、`memloom` 技能以及浏览器降级用的 Studio UI。",
    },
    install: [
      {
        title: { en: "Recommended — CodeBuddy", zh: "推荐 —— CodeBuddy" },
        code: `${CLI} install-plugin codebuddy`,
        note: {
          en: "Writes `~/.codebuddy/mcp.json` and hooks in `~/.codebuddy/settings.json`.",
          zh: "写入 `~/.codebuddy/mcp.json` 与 `~/.codebuddy/settings.json` 中的 Hooks。",
        },
      },
      {
        title: { en: "WorkBuddy", zh: "WorkBuddy" },
        code: `${CLI} install-plugin workbuddy`,
        note: {
          en: "Uses the same plugin bundle with `~/.workbuddy/mcp.json` and `~/.workbuddy/settings.json`.",
          zh: "复用同一插件包，配置写入 `~/.workbuddy/mcp.json` 与 `~/.workbuddy/settings.json`。",
        },
      },
      {
        title: { en: "Interactive wizard", zh: "交互式向导" },
        code: CLI,
        note: { en: "Select CodeBuddy / WorkBuddy in the checklist.", zh: "在列表中勾选 CodeBuddy / WorkBuddy。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin codebuddy --from-zip ./memloom-codebuddy-v{version}.zip`,
        note: { en: "Verify `SHA256SUMS.txt` / `manifest.json` first.", zh: "先校验 `SHA256SUMS.txt` / `manifest.json`。" },
      },
    ],
    configPaths: [
      { en: "CodeBuddy: `~/.codebuddy/mcp.json` + `~/.codebuddy/settings.json`", zh: "CodeBuddy：`~/.codebuddy/mcp.json` + `~/.codebuddy/settings.json`" },
      { en: "WorkBuddy: `~/.workbuddy/mcp.json` + `~/.workbuddy/settings.json`", zh: "WorkBuddy：`~/.workbuddy/mcp.json` + `~/.workbuddy/settings.json`" },
      { en: "Plugin manifest: `.codebuddy-plugin/plugin.json`; MCP: `.mcp.json`; hooks: `hooks/hooks.json`", zh: "插件清单：`.codebuddy-plugin/plugin.json`；MCP：`.mcp.json`；Hooks：`hooks/hooks.json`" },
    ],
    contents: [
      [".codebuddy-plugin/plugin.json", { en: "CodeBuddy / WorkBuddy plugin manifest", zh: "CodeBuddy / WorkBuddy 插件清单" }],
      [".mcp.json", { en: "MCP server declaration (`bin/memloom-mcp.mjs --agent codebuddy`)", zh: "MCP 服务声明（`bin/memloom-mcp.mjs --agent codebuddy`）" }],
      ["hooks/hooks.json", { en: "SessionStart and Stop lifecycle hooks", zh: "SessionStart 与 Stop 生命周期 Hooks" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["bin/memloom-hook.mjs", { en: "Bundled lifecycle hook runner", zh: "打包好的生命周期 Hook 运行器" }],
      ["ui/workbench.html", { en: "Single-file Studio UI for the browser fallback", zh: "浏览器降级使用的单文件 Studio UI" }],
      ["skills/memloom/SKILL.md", { en: "Closed-loop memory workflow skill", zh: "记忆闭环工作流技能" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
  {
    id: "opencode",
    bundleDir: "dist/opencode-plugin",
    assetPrefix: "opencode",
    badge: "OpenCode",
    pkgName: "@hongmaple0820/opencode-memloom",
    platformName: { en: "OpenCode", zh: "OpenCode" },
    tagline: {
      en: "OpenCode ESM plugin: tools, L0/L1 context injection, skills and automatic browser Studio fallback.",
      zh: "OpenCode ESM 插件：工具集、L0/L1 上下文注入、技能与自动浏览器 Studio 降级。",
    },
    uiNote: {
      en: "OpenCode uses the **browser Studio fallback** plus lifecycle hooks for context injection and turn capture.",
      zh: "OpenCode 采用**浏览器 Studio 降级**，并通过生命周期 Hooks 做上下文注入与回合捕获。",
    },
    summary: {
      en: "This package is the standalone OpenCode plugin `@hongmaple0820/opencode-memloom`. It bundles the ESM plugin entry, MCP server, skills and Studio UI, and registers itself into `opencode.json` via `install-plugin`.",
      zh: "本包是独立的 OpenCode 插件 `@hongmaple0820/opencode-memloom`：打包 ESM 插件入口、MCP 服务、技能与 Studio UI，并通过 `install-plugin` 自动注册到 `opencode.json`。",
    },
    install: [
      {
        title: { en: "Recommended — Memloom CLI", zh: "推荐 —— Memloom CLI 一键安装" },
        code: `${CLI} install-plugin opencode`,
        note: {
          en: "Adds `@hongmaple0820/opencode-memloom@latest` to the `plugin` array, registers `mcp.memloom`, and injects rules into `~/.config/opencode/AGENTS.md`.",
          zh: "把 `@hongmaple0820/opencode-memloom@latest` 加入 `plugin` 数组、注册 `mcp.memloom`，并写入 `~/.config/opencode/AGENTS.md` 规则。",
        },
      },
      {
        title: { en: "npm install", zh: "npm 安装" },
        code: "npm install @hongmaple0820/opencode-memloom",
        note: { en: "Then add `@hongmaple0820/opencode-memloom@latest` to `plugin` in your OpenCode config.", zh: "然后在 OpenCode 配置的 `plugin` 中加入 `@hongmaple0820/opencode-memloom@latest`。" },
      },
      {
        title: { en: "Interactive wizard", zh: "交互式向导" },
        code: CLI,
        note: { en: "Select OpenCode in the checklist.", zh: "在列表中勾选 OpenCode。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin opencode --from-zip ./memloom-opencode-v{version}.zip`,
        note: { en: "Verify `SHA256SUMS.txt` / `manifest.json` first.", zh: "先校验 `SHA256SUMS.txt` / `manifest.json`。" },
      },
    ],
    configPaths: [
      { en: "OpenCode config: `~/.config/opencode/opencode.json` (or `.jsonc`)", zh: "OpenCode 配置：`~/.config/opencode/opencode.json`（或 `.jsonc`）" },
      { en: "Rules: `~/.config/opencode/AGENTS.md`", zh: "规则：`~/.config/opencode/AGENTS.md`" },
      { en: "Plugin entry: `index.mjs`; MCP: `bin/memloom-mcp.mjs --agent opencode`", zh: "插件入口：`index.mjs`；MCP：`bin/memloom-mcp.mjs --agent opencode`" },
    ],
    contents: [
      ["package.json", { en: "NPM manifest for `@hongmaple0820/opencode-memloom`", zh: "`@hongmaple0820/opencode-memloom` 的 NPM 清单" }],
      ["index.mjs", { en: "Bundled ESM plugin: tools, context injection and lifecycle hooks", zh: "打包好的 ESM 插件：工具、上下文注入与生命周期 Hooks" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["ui/workbench.html", { en: "Single-file Studio UI for the browser fallback", zh: "浏览器降级使用的单文件 Studio UI" }],
      ["skills/memloom/SKILL.md", { en: "Closed-loop memory workflow skill", zh: "记忆闭环工作流技能" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
  {
    id: "magpie",
    bundleDir: "dist/magpie-plugin",
    assetPrefix: "magpie",
    badge: "Magpie",
    pkgName: "@hongmaple0820/magpie-memloom",
    platformName: { en: "Magpie", zh: "Magpie" },
    tagline: {
      en: "Magpie native dashboard page (`magpie.page` + `magpie.hooks`) with Studio on port 19621, plus shared memory tools and MCP.",
      zh: "Magpie 原生离线面板页（`magpie.page` + `magpie.hooks`），Studio 运行在 19621 端口，并附带共享记忆工具与 MCP。",
    },
    uiNote: {
      en: "Magpie opens **Memloom Studio** as a native page (`page/index.html`) with a local Studio service on port `19621` (configurable via `studioPort`).",
      zh: "Magpie 以原生页面（`page/index.html`）打开 **Memloom Studio**，本地 Studio 服务监听 `19621` 端口（可通过 `studioPort` 配置）。",
    },
    summary: {
      en: "This package is the standalone Magpie plugin `@hongmaple0820/magpie-memloom`. It provides a native dashboard page, hooks module, ESM tools plugin, MCP server, skills and Studio UI, all backed by the shared cross-agent vault.",
      zh: "本包是独立的 Magpie 插件 `@hongmaple0820/magpie-memloom`：提供原生面板页、Hooks 模块、ESM 工具插件、MCP 服务、技能与 Studio UI，底层共用跨 Agent 记忆库。",
    },
    install: [
      {
        title: { en: "Recommended — Memloom CLI", zh: "推荐 —— Memloom CLI 一键安装" },
        code: `${CLI} install-plugin magpie`,
        note: {
          en: "Registers the Magpie plugin spec, writes `mcp.memloom` into `~/.config/magpie/library.json`, and installs the page bundle.",
          zh: "注册 Magpie 插件规格，将 `mcp.memloom` 写入 `~/.config/magpie/library.json`，并安装页面包。",
        },
      },
      {
        title: { en: "Magpie plugin manager", zh: "Magpie 插件管理器" },
        code: "@hongmaple0820/magpie-memloom@latest",
        note: { en: "Install directly inside Magpie, then enable the Memloom Studio page.", zh: "在 Magpie 内直接安装，然后启用 Memloom Studio 页面。" },
      },
      {
        title: { en: "npm install", zh: "npm 安装" },
        code: "npm install @hongmaple0820/magpie-memloom",
        note: { en: "Requires Magpie >= `0.1.1318` and Node.js >= 20.", zh: "需要 Magpie >= `0.1.1318` 与 Node.js >= 20。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin magpie --from-zip ./memloom-magpie-v{version}.zip`,
        note: { en: "Verify `SHA256SUMS.txt` / `manifest.json` first.", zh: "先校验 `SHA256SUMS.txt` / `manifest.json`。" },
      },
    ],
    configPaths: [
      { en: "MCP config: `~/.config/magpie/library.json` (`mcp[].name = memloom`)", zh: "MCP 配置：`~/.config/magpie/library.json`（`mcp[].name = memloom`）" },
      { en: "Plugin install directory: `~/.config/magpie/memloom-plugin`", zh: "插件安装目录：`~/.config/magpie/memloom-plugin`" },
      { en: "Native page service: port `19621` (option `studioPort`), page entry `page/index.html`", zh: "原生页面服务：端口 `19621`（选项 `studioPort`），页面入口 `page/index.html`" },
    ],
    contents: [
      ["package.json", { en: "NPM manifest with `magpie.page`, `magpie.hooks` and options", zh: "NPM 清单：`magpie.page`、`magpie.hooks` 与选项" }],
      ["index.mjs", { en: "Bundled ESM tools plugin", zh: "打包好的 ESM 工具插件" }],
      ["memloom.hooks.mjs", { en: "Magpie lifecycle hooks module", zh: "Magpie 生命周期 Hooks 模块" }],
      ["page/index.html + style.css + app.js + icon.svg", { en: "Native offline dashboard page assets", zh: "原生离线面板页资源" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["ui/workbench.html", { en: "Single-file Studio UI", zh: "单文件 Studio UI" }],
      ["skills/memloom/SKILL.md", { en: "Closed-loop memory workflow skill", zh: "记忆闭环工作流技能" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
  {
    id: "orca",
    bundleDir: "dist/orca-plugin",
    assetPrefix: "orca",
    badge: "Orca",
    platformName: { en: "Orca (Agent IDE)", zh: "Orca（Agent IDE）" },
    tagline: {
      en: "Orca v2 native plugin: sidebar Studio panel, trusted-worker RPC bridge, declarative MCP server and skills.",
      zh: "Orca v2 原生插件：侧边栏 Studio 面板、trusted-worker RPC 桥接、声明式 MCP 服务与技能。",
    },
    uiNote: {
      en: "Orca renders **Memloom Studio** in its native sidebar panel (`panel/index.html`) bridged over a `trusted-worker` RPC worker.",
      zh: "Orca 在原生侧边栏面板（`panel/index.html`）中渲染 **Memloom Studio**，通过 `trusted-worker` RPC Worker 桥接。",
    },
    summary: {
      en: "This bundle is the self-contained Orca v2 plugin for Memloom. It declares a native sidebar panel, runs a trusted-worker bridge, registers a declarative MCP server, and ships the `memloom` skill.",
      zh: "本包是 Memloom 面向 Orca v2 的自包含插件：声明原生侧边栏面板、运行 trusted-worker 桥接、注册声明式 MCP 服务，并附带 `memloom` 技能。",
    },
    install: [
      {
        title: { en: "Recommended — Memloom CLI", zh: "推荐 —— Memloom CLI 一键安装" },
        code: `${CLI} install-plugin orca`,
        note: {
          en: "Copies the bundle to `~/.orca/plugins/memloom`, patches the MCP command to your local Node runtime, then reload Orca.",
          zh: "复制到 `~/.orca/plugins/memloom`，将 MCP 命令指向本机 Node 运行时，然后重载 Orca。",
        },
      },
      {
        title: { en: "Interactive wizard", zh: "交互式向导" },
        code: CLI,
        note: { en: "Select Orca in the checklist.", zh: "在列表中勾选 Orca。" },
      },
      {
        title: { en: "Offline ZIP install", zh: "离线 ZIP 安装" },
        code: `${CLI} install-plugin orca --from-zip ./memloom-orca-v{version}.zip`,
        note: { en: "Verify `SHA256SUMS.txt` / `manifest.json` first.", zh: "先校验 `SHA256SUMS.txt` / `manifest.json`。" },
      },
    ],
    configPaths: [
      { en: "Plugin directory: `~/.orca/plugins/memloom`", zh: "插件目录：`~/.orca/plugins/memloom`" },
      { en: "Manifest: `orca-plugin.json` (`manifestVersion: 2`, `execution: trusted-worker`)", zh: "清单：`orca-plugin.json`（`manifestVersion: 2`，`execution: trusted-worker`）" },
      { en: "Panel entry: `panel/index.html`; worker bridge: `worker/main.mjs`", zh: "面板入口：`panel/index.html`；Worker 桥接：`worker/main.mjs`" },
    ],
    contents: [
      ["orca-plugin.json", { en: "Orca v2 plugin manifest with panel and MCP declarations", zh: "Orca v2 插件清单：面板与 MCP 声明" }],
      ["worker/main.mjs", { en: "Trusted-worker RPC bridge", zh: "trusted-worker RPC 桥接" }],
      ["panel/index.html + style.css + app.js", { en: "Native sidebar Studio panel assets", zh: "原生侧边栏 Studio 面板资源" }],
      ["bin/memloom-mcp.mjs", { en: "Bundled zero-dependency MCP server", zh: "打包好的零依赖 MCP 服务" }],
      ["ui/workbench.html", { en: "Single-file Studio UI", zh: "单文件 Studio UI" }],
      ["skills/memloom/SKILL.md", { en: "Closed-loop memory workflow skill", zh: "记忆闭环工作流技能" }],
      ["assets/", { en: "Logo, workflow diagram, Studio screenshots and author QR", zh: "Logo、闭环示意图、Studio 截图与作者二维码" }],
    ],
  },
];

export const PLUGIN_README_IDS = PLUGIN_README_PLATFORMS.map((p) => p.id);

function fillVersion(text, version, platform) {
  return text
    .replaceAll("{version}", version)
    .replaceAll("<version>", version)
    .replaceAll("{platform}", platform.id)
    .replaceAll("<platform>", platform.id);
}

function installBlockEn(platform, version) {
  return platform.install
    .map((item) => {
      const note = item.note?.en ? `\n\n> ${item.note.en}` : "";
      return `### ${item.title.en}\n\n\`\`\`bash\n${fillVersion(item.code, version, platform)}\n\`\`\`${note}`;
    })
    .join("\n\n");
}

function installBlockZh(platform, version) {
  return platform.install
    .map((item) => {
      const note = item.note?.zh ? `\n\n> ${item.note.zh}` : "";
      return `### ${item.title.zh}\n\n\`\`\`bash\n${fillVersion(item.code, version, platform)}\n\`\`\`${note}`;
    })
    .join("\n\n");
}

function contentsTable(platform, lang) {
  const head = lang === "en" ? "| File / Directory | Purpose |\n| :--- | :--- |" : "| 文件 / 目录 | 作用 |\n| :--- | :--- |";
  const rows = platform.contents
    .map(([file, desc]) => `| \`${file}\` | ${desc[lang]} |`)
    .join("\n");
  return `${head}\n${rows}`;
}

function toolsTable(lang) {
  const head = lang === "en" ? "| Tool | What it does |\n| :--- | :--- |" : "| 工具 | 作用 |\n| :--- | :--- |";
  return `${head}\n${commonTools.map(([name, en, zh]) => `| \`${name}\` | ${lang === "en" ? en : zh} |`).join("\n")}`;
}

function highlightsList(lang) {
  return commonHighlights.map((item) => `- ${item[lang]}`).join("\n");
}

function faqList(lang, version, platform) {
  return commonFaq
    .map((item) => `### ${item.q[lang]}\n\n${fillVersion(item.a[lang], version, platform)}`)
    .join("\n\n");
}

function heroBadges(platform, version, lang) {
  const enc = (s) => encodeURIComponent(s).replace(/-/g, "--");
  const starBadge = `[![GitHub Stars](https://img.shields.io/github/stars/${REPO_SLUG}?style=social)](${REPO_URL}/stargazers)`;
  const versionBadge = `[![Version](https://img.shields.io/badge/version-${version}-2563eb)](${REPO_URL}/releases)`;
  const nodeBadge = `[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-3c873a)](https://nodejs.org/)`;
  const licenseBadge = `[![License](https://img.shields.io/badge/license-Memloom%20Community%20License%20v2.0-f59e0b)](LICENSE)`;
  const platformBadge = `[![Platform](https://img.shields.io/badge/platform-${enc(platform.badge)}-0ea5e9)](${REPO_URL})`;
  const npmBadge = platform.pkgName
    ? `[![npm](https://img.shields.io/npm/v/${platform.pkgName}?color=cb3837)](https://www.npmjs.com/package/${platform.pkgName})`
    : "";
  return [starBadge, versionBadge, nodeBadge, licenseBadge, platformBadge, npmBadge].filter(Boolean).join(" ");
}

function authorSection(lang, version) {
  const title = lang === "en" ? "## Author" : "## 作者";
  if (lang === "en") {
    return `${title}

**${AUTHOR_NAME}** — creator of Memloom, building local-first memory infrastructure for AI agents.

- 🌐 Author website: <${AUTHOR_URL}>
- 🐙 GitHub: <https://github.com/hongmaple0820>
- ✉️ Commercial licensing & partnerships: **${AUTHOR_EMAIL}**
- 💚 WeChat: **${AUTHOR_WECHAT}** · 🐧 QQ: **${AUTHOR_QQ}** · 💬 QQ Group: **${AUTHOR_QQ_GROUP}** (technical discussion only; for commercial licensing please use email, website, WeChat or QQ)
- 🐦 X (Twitter): <${AUTHOR_X}>
- 📺 Bilibili: <${AUTHOR_BILIBILI}>
- 📰 WeChat Official Account: **${AUTHOR_MP}**

<p align="center">
  <img src="${IMG.wechat}" alt="WeChat Official Account: ${AUTHOR_MP}" width="180" />
  <br />
  <sub>Scan to follow <strong>${AUTHOR_MP}</strong> on WeChat</sub>
</p>`;
  }
  return `${title}

**${AUTHOR_NAME}** —— Memloom 作者，专注为 AI Agent 构建本地优先的记忆基础设施。

- 🌐 作者官网：<${AUTHOR_URL}>
- 🐙 GitHub：<https://github.com/hongmaple0820>
- ✉️ 商业授权与合作：**${AUTHOR_EMAIL}**
- 💚 作者微信：**${AUTHOR_WECHAT}** · 🐧 作者 QQ：**${AUTHOR_QQ}** · 💬 QQ 群：**${AUTHOR_QQ_GROUP}**（仅限技术交流；商业授权请走邮箱、官网或联系作者微信/QQ）
- 🐦 X (Twitter)：<${AUTHOR_X}>
- 📺 B 站（Bilibili）：<${AUTHOR_BILIBILI}>
- 📰 微信公众号：**${AUTHOR_MP}**

<p align="center">
  <img src="${IMG.wechat}" alt="微信公众号：${AUTHOR_MP}" width="180" />
  <br />
  <sub>扫码关注微信公众号 <strong>${AUTHOR_MP}</strong></sub>
</p>`;
}

function starSection(lang) {
  if (lang === "en") {
    return `## ⭐ Star

**If Memloom saves you time, a Star means a lot** — [click Star on GitHub](${REPO_URL}/stargazers). Every Star helps more agent users discover the project and tells us what to keep building. Starring is free and unlocks nothing extra.

Why developers star it:

- **Zero-SQLite, local-first memory OS** — tiered memory, knowledge vault, eval-gated skills and E2EE sync, running entirely on your machine with no API key required.
- **One vault, many hosts** — the same memory works across Antigravity, Claude Code, Codex, DSH, CodeBuddy, ZCode, OpenCode, Magpie and Orca.
- **Actively maintained** — releases ship against a public roadmap and changelog, with data-preserving uninstall.

After starring, three small things you can do next:

1. **Pick up something to work on** — filter [open issues by \`good first issue\`](${REPO_URL}/issues?q=is%3Aissue+label%3A%22good+first+issue%22), or [open an issue](${REPO_URL}/issues/new) with a use case you want supported; real usage shapes the next release.
2. **Follow new releases** — choose **Watch → Custom → Releases only** on the repository, or bookmark the [changelog](${REPO_URL}/blob/main/CHANGELOG.md); new versions land there first.
3. **Pass the support on** — send the [live docs](${SITE_URL}) to a teammate or your group chat; the [community section](${SITE_URL}#community) lists author channels and voluntary sponsorship options — always optional and never changes the license.

> Thank you for using Memloom — every Star, issue and idea counts.

[![GitHub Stars](https://img.shields.io/github/stars/${REPO_SLUG}?style=social)](${REPO_URL}/stargazers)`;
  }
  return `## ⭐ Star

**如果 Memloom 帮你省了时间，欢迎点个 Star** —— [在 GitHub 一键 Star](${REPO_URL}/stargazers)。每个 Star 都会让更多 Agent 用户发现它，也是我们继续迭代的最直接信号。Star 免费，且不解锁任何功能。

为什么值得点一个 Star：

- **零 SQLite 的本地优先记忆 OS** —— 分层记忆、知识档案、Eval 门控技能与端到端加密同步，全部在本机运行，无需任何 API Key。
- **一个记忆库，多个宿主** —— 同一份记忆可在 Antigravity、Claude Code、Codex、DSH、CodeBuddy、ZCode、OpenCode、Magpie 与 Orca 之间共享。
- **持续维护** —— 按公开路线图与更新日志发版，卸载默认 100% 保留个人数据。

点完 Star 后，还有三件小事可以顺手做：

1. **认领一件事做** —— 筛选 [\`good first issue\` 开放 Issue](${REPO_URL}/issues?q=is%3Aissue+label%3A%22good+first+issue%22)，或 [新开 Issue](${REPO_URL}/issues/new) 提你想要的使用场景；真实需求决定下一个版本。
2. **跟进新版本** —— 在仓库选择 **Watch → Custom → Releases only**，或收藏 [更新日志](${REPO_URL}/blob/main/CHANGELOG.md)，新版本第一时间可见。
3. **把帮助传下去** —— 把 [在线文档](${SITE_URL}) 转给同事或群聊；[社区章节](${SITE_URL}#community) 列出了作者渠道与自愿赞助方式 —— 完全可选，且不影响许可证。

> 感谢使用 Memloom —— 每一个 Star、Issue 与想法都算数。

[![GitHub Stars](https://img.shields.io/github/stars/${REPO_SLUG}?style=social)](${REPO_URL}/stargazers)`;
}

function licenseSection(lang) {
  if (lang === "en") {
    return `## License & Links

Released under the **[Memloom Community License v2.0](LICENSE)** — using the published artifacts (npm packages, release ZIPs, plugins) is free, including commercial use. Forking or modifying the source for commercial purposes requires a paid written license (contact **${AUTHOR_EMAIL}**). Attribution to **鸿枫 (hongmaple)** and the upstream repository must be preserved.

- 🌐 Official site & docs: <${SITE_URL}>
- 🐙 Source & issues: <${REPO_URL}> · <${REPO_URL}/issues>
- 📝 Changelog: <${REPO_URL}/blob/main/CHANGELOG.md> · 🗺️ Roadmap: <${REPO_URL}/blob/main/ROADMAP.md>
- 📚 Tutorials: <${REPO_URL}/blob/main/TUTORIALS.md> · ❓ FAQ: <${REPO_URL}/blob/main/FAQ.md>
- 📦 Releases & offline ZIPs: <${REPO_URL}/releases>
- ⚖️ Third-party notices: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)`;
  }
  return `## 开源协议与链接

本项目依据 **[Memloom 社区许可协议 v2.0](LICENSE)** 授权 —— 使用发布的制品（npm 包、Release 离线包、插件包）免费，包含商业使用；为商业目的 fork 或改造源码需取得付费书面授权（联系 **${AUTHOR_EMAIL}**）。必须保留对 **鸿枫 (hongmaple)** 与上游仓库的署名。

- 🌐 官网与文档：<${SITE_URL}>
- 🐙 源码与问题反馈：<${REPO_URL}> · <${REPO_URL}/issues>
- 📝 更新日志：<${REPO_URL}/blob/main/CHANGELOG.md> · 🗺️ 更新路线图：<${REPO_URL}/blob/main/ROADMAP.md>
- 📚 教程：<${REPO_URL}/blob/main/TUTORIALS.md> · ❓ 常见问题：<${REPO_URL}/blob/main/FAQ.md>
- 📦 Releases 与离线 ZIP：<${REPO_URL}/releases>
- ⚖️ 第三方组件声明：[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)`;
}

export function renderPluginReadme(platform, lang, ctx = {}) {
  const version = String(ctx.version || "5.0.0");
  const zh = lang === "zh";
  const title = zh
    ? `Memloom for ${platform.platformName.zh}`
    : `Memloom for ${platform.platformName.en}`;
  const tagline = platform.tagline[lang];
  const summary = platform.summary[lang];
  const langSwitch = zh
    ? `[English](README.md) | **简体中文**`
    : `**English** | [简体中文](README.zh-CN.md)`;
  const metaLine = zh
    ? `> **版本 ${version}** · 需要 **Node.js >= 20** · 作者：**${AUTHOR_NAME}** · [官网](${SITE_URL}) · [源码](${REPO_URL})`
    : `> **Version ${version}** · Requires **Node.js >= 20** · Author: **${AUTHOR_NAME}** · [Website](${SITE_URL}) · [Source](${REPO_URL})`;

  const previewTitle = zh ? "## 界面预览" : "## Preview";
  const preview = `${previewTitle}

![Memloom Studio — Composable Memory Board](${IMG.board})

![Memloom — 13-agent switchboard & E2EE sync](${IMG.agents})

![Memloom workflow: install → remember → recall → maintain](${IMG.flow})`;

  const whatTitle = zh ? "## Memloom 是什么？" : "## What is Memloom?";
  const whatBody = zh
    ? `Memloom 是一个**零 SQLite、本地优先的分层认知与程序性记忆操作系统**，为 AI 编码 Agent 提供长期记忆、知识档案、技能与可视化工作台。它把**陈述性记忆**（L0–L3 纯文件事实与知识档案）、**情景记忆**（任务与会话交接）和**程序性记忆**（评测门控的 \`SKILL.md\` 技能）统一到同一个跨 Agent 记忆库中。

${summary}

${platform.uiNote.zh}`
    : `Memloom is a **zero-SQLite, local-first tiered cognitive & procedural memory OS** for AI coding agents. It unifies **declarative memory** (L0–L3 pure-file facts and knowledge documents), **episodic memory** (tasks and session handoffs) and **procedural memory** (eval-gated \`SKILL.md\` skills) in one shared cross-agent vault.

${summary}

${platform.uiNote.en}`;

  const highlightsTitle = zh ? "## 核心亮点" : "## Highlights";
  const reqTitle = zh ? "## 环境要求" : "## Requirements";
  const reqBody = zh
    ? `- **Node.js >= 20**（用 \`node -v\` 检查）
- 支持的操作系统：Windows、macOS、Linux
- 无需数据库、无需 API Key；本地召回零密钥可用
- 可选：Ollama 或 OpenAI 兼容接口用于稠密向量 / 后台小模型工作流`
    : `- **Node.js >= 20** (check with \`node -v\`)
- Supported OS: Windows, macOS, Linux
- No database and no API key required; local recall works with zero keys
- Optional: Ollama or an OpenAI-compatible endpoint for dense vectors / background LLM workflows`;

  const installTitle = zh ? "## 安装" : "## Installation";
  const installIntro = zh
    ? `面向 **${platform.platformName.zh}** 的安装方式如下（任选其一，推荐第一种）：`
    : `Pick one of the installation paths for **${platform.platformName.en}** (the first one is recommended):`;
  const offlineNote = zh
    ? `\n\n> **离线安装**：从 [GitHub Releases](${REPO_URL}/releases) 下载 \`${offlineZip(platform, version)}\`、\`SHA256SUMS.txt\` 与 \`manifest.json\`，校验后通过 \`install-plugin ${platform.id} --from-zip ./${offlineZip(platform, version)}\` 安装。`
    : `\n\n> **Offline install**: download \`${offlineZip(platform, version)}\`, \`SHA256SUMS.txt\` and \`manifest.json\` from [GitHub Releases](${REPO_URL}/releases), verify the checksums, then run \`install-plugin ${platform.id} --from-zip ./${offlineZip(platform, version)}\`.`;

  const quickTitle = zh ? "## 快速上手" : "## Quick Start";
  const quickSteps = zh
    ? `1. **安装插件** —— 执行上方任一安装命令，按提示确认。
2. **验证接入** —— 运行 \`${CLI} doctor\`，确认 ${platform.platformName.zh} 显示为已检测、已接入、健康；如提示需要重启，请重启宿主应用。

   \`\`\`bash
   ${CLI} doctor
   \`\`\`

3. **写入第一条记忆** —— 在 ${platform.platformName.zh} 里直接对 Agent 说「记住：这个项目使用 pnpm，发布前必须跑 docs:health」，或使用 CLI：

   \`\`\`bash
   ${CLI} remember "这个项目使用 pnpm，发布前必须跑 docs:health" --project demo --importance 0.8
   \`\`\`

   预期：返回记忆 id 与落盘层级（L0/L1/L2），数据写入共享记忆库。

4. **召回与上下文编译** —— 让 Agent 调用 \`memloom_search\` / \`memloom_compile_view\`，或使用 CLI：

   \`\`\`bash
   ${CLI} search "发布前检查" --project demo --limit 5
   \`\`\`

   预期：返回刚才写入的记忆，并附带匹配分数与锚点。

5. **打开 Studio** —— 让 Agent 调用 \`memloom_open_workbench\`，或运行：

   \`\`\`bash
   ${CLI} studio
   \`\`\`

   ${platform.uiNote.zh}

6. **生成交接文档** —— 让下一个 Agent 无缝接手：

   \`\`\`bash
   ${CLI} handoff demo --out ./HANDOFF.md
   \`\`\`

   预期：当前目录生成 \`HANDOFF.md\`，包含项目上下文、待办与关键决策。`
    : `1. **Install the plugin** — run any installation command above and confirm the prompts.
2. **Verify the connection** — run \`${CLI} doctor\` and confirm ${platform.platformName.en} is detected, connected and healthy; restart the host app if prompted.

   \`\`\`bash
   ${CLI} doctor
   \`\`\`

3. **Write your first memory** — ask the agent in ${platform.platformName.en} to remember something ("Remember: this project uses pnpm and must run docs:health before release"), or use the CLI:

   \`\`\`bash
   ${CLI} remember "This project uses pnpm and must run docs:health before release" --project demo --importance 0.8
   \`\`\`

   Expected: a memory id and target tier (L0/L1/L2) are returned and stored in the shared vault.

4. **Recall and compile context** — ask the agent to call \`memloom_search\` / \`memloom_compile_view\`, or use the CLI:

   \`\`\`bash
   ${CLI} search "pre-release checks" --project demo --limit 5
   \`\`\`

   Expected: the memory written in step 3 is returned with match score and anchors.

5. **Open Studio** — ask the agent to call \`memloom_open_workbench\`, or run:

   \`\`\`bash
   ${CLI} studio
   \`\`\`

   ${platform.uiNote.en}

6. **Save a handoff** — let the next agent continue cleanly:

   \`\`\`bash
   ${CLI} handoff demo --out ./HANDOFF.md
   \`\`\`

   Expected: \`HANDOFF.md\` is written in the current directory with context, open tasks and key decisions.`;

  const packageTitle = zh ? "## 本包内容" : "## What's in this package";
  const toolsTitle = zh ? "## MCP 工具" : "## MCP Tools";
  const toolsIntro = zh
    ? "安装后，Agent 可直接调用以下核心 MCP 工具（完整列表随运行时版本演进）："
    : "Once installed, agents can call these core MCP tools directly (the full list evolves with runtime releases):";
  const configTitle = zh ? "## 配置与数据位置" : "## Configuration & Data";
  const configIntro = zh
    ? `- **默认记忆库**：优先 \`~/.mnemon\`（若已存在），否则 \`~/.memloom\`；可用环境变量 \`MNEMON_HOME\` 覆盖；工作区作用域为 \`.mnemon/\`。
- **无损切换作用域**：\`${CLI} scope\` 查看，\`${CLI} scope workspace --path <dir>\` 切换。
- **团队记忆包**：\`.mnemon/team/\` 可随仓库 Git 共享，不污染个人记忆库。
- **${platform.platformName.zh} 专属配置**：`
    : `- **Default vault**: \`~/.mnemon\` when it already exists, otherwise \`~/.memloom\`; override with the \`MNEMON_HOME\` environment variable. Workspace scope is \`.mnemon/\`.
- **Lossless scope switching**: inspect with \`${CLI} scope\`, switch with \`${CLI} scope workspace --path <dir>\`.
- **Team memory pack**: \`.mnemon/team/\` can be committed with a repository without polluting the personal vault.
- **${platform.platformName.en}-specific paths**:`;
  const configPaths = platform.configPaths.map((item) => `  - ${item[lang]}`).join("\n");

  const lifecycleTitle = zh ? "## 更新与卸载" : "## Update & Uninstall";
  const lifecycleBody = zh
    ? `\`\`\`bash
# 查看当前版本与远端最新版本
${CLI} version --remote
${CLI} update --check-only

# 确认后同步运行时与插件
${CLI} update --auto

# 卸载前先预览（默认保留全部个人记忆数据）
${CLI} uninstall --dry-run
${CLI} uninstall

# 仅移除指定平台插件
${CLI} uninstall-plugin ${platform.id}
\`\`\`

> 卸载默认 **100% 保留** 个人记忆库；只有显式传入 \`--purge-data --yes\` 才会清除数据，且不可撤销。`
    : `\`\`\`bash
# Check current and latest versions
${CLI} version --remote
${CLI} update --check-only

# Sync runtime and plugins after confirmation
${CLI} update --auto

# Preview before uninstalling (keeps all personal memory data by default)
${CLI} uninstall --dry-run
${CLI} uninstall

# Remove only this platform plugin
${CLI} uninstall-plugin ${platform.id}
\`\`\`

> Uninstall **keeps 100% of your personal vault** by default; data is removed only when you explicitly pass \`--purge-data --yes\`, which is irreversible.`;

  const troubleTitle = zh ? "## 常见问题" : "## Troubleshooting";

  const footer = zh
    ? `<p align="center"><sub>Memloom · 由 ${AUTHOR_NAME} 构建 · <a href="${REPO_URL}">GitHub</a> · <a href="${SITE_URL}">官网</a> · <a href="${AUTHOR_URL}">作者官网</a></sub></p>`
    : `<p align="center"><sub>Memloom · Built by ${AUTHOR_NAME} · <a href="${REPO_URL}">GitHub</a> · <a href="${SITE_URL}">Website</a> · <a href="${AUTHOR_URL}">Author</a></sub></p>`;

  return [
    `<p align="center">\n  <img src="${IMG.logo}" alt="Memloom" width="88" />\n</p>`,
    `# ${title}\n\n> ${tagline}\n\n${langSwitch}\n\n${heroBadges(platform, version, lang)}\n\n${metaLine}`,
    preview,
    `${whatTitle}\n\n${whatBody}`,
    `${highlightsTitle}\n\n${highlightsList(lang)}`,
    `${reqTitle}\n\n${reqBody}`,
    `${installTitle}\n\n${installIntro}\n\n${zh ? installBlockZh(platform, version) : installBlockEn(platform, version)}${offlineNote}`,
    `${quickTitle}\n\n${quickSteps}`,
    `${packageTitle}\n\n${contentsTable(platform, lang)}`,
    `${toolsTitle}\n\n${toolsIntro}\n\n${toolsTable(lang)}`,
    `${configTitle}\n\n${configIntro}\n${configPaths}`,
    `${lifecycleTitle}\n\n${lifecycleBody}`,
    `${troubleTitle}\n\n${faqList(lang, version, platform)}`,
    authorSection(lang, version),
    starSection(lang),
    licenseSection(lang),
    footer,
  ].join("\n\n") + "\n";
}

export function validatePluginReadmeDefinitions(platforms = PLUGIN_README_PLATFORMS) {
  const issues = [];
  if (!Array.isArray(platforms) || platforms.length < 9) {
    issues.push(`expected at least 9 platform definitions, got ${platforms?.length ?? 0}`);
    return issues;
  }
  const seen = new Set();
  for (const p of platforms) {
    for (const field of ["id", "bundleDir", "assetPrefix", "badge", "platformName", "tagline", "summary", "uiNote"]) {
      if (!p[field]) issues.push(`${p.id || "?"}: missing ${field}`);
    }
    if (seen.has(p.id)) issues.push(`duplicate platform id:${p.id}`);
    seen.add(p.id);
    if (!Array.isArray(p.install) || p.install.length === 0) issues.push(`${p.id}: no install methods`);
    if (!Array.isArray(p.contents) || p.contents.length === 0) issues.push(`${p.id}: no package contents`);
    if (!Array.isArray(p.configPaths) || p.configPaths.length === 0) issues.push(`${p.id}: no config paths`);
    for (const lang of ["en", "zh"]) {
      const md = renderPluginReadme(p, lang, { version: "9.9.9" });
      if (md.includes("undefined") || md.includes("{{")) issues.push(`${p.id}/${lang}: unrendered placeholder`);
      const images = [...md.matchAll(/!\[[^\]]*\]\([^)]+\)/g)].length;
      if (images < 5) issues.push(`${p.id}/${lang}: expected >= 5 images, got ${images}`);
      for (const needle of [AUTHOR_NAME, AUTHOR_URL, AUTHOR_EMAIL, AUTHOR_WECHAT, AUTHOR_QQ, AUTHOR_QQ_GROUP, AUTHOR_X, AUTHOR_BILIBILI, AUTHOR_MP]) {
        if (!md.includes(needle)) issues.push(`${p.id}/${lang}: missing author info ${needle}`);
      }
      if (!md.includes("⭐") || !md.includes(REPO_URL)) issues.push(`${p.id}/${lang}: missing gentle star CTA`);
      if (!md.includes("9.9.9")) issues.push(`${p.id}/${lang}: version placeholder not rendered`);
      if (lang === "en" && !md.includes("README.zh-CN.md")) issues.push(`${p.id}/en: missing Chinese README link`);
      if (lang === "zh" && !md.includes("](README.md)")) issues.push(`${p.id}/zh: missing English README link`);
    }
  }
  return issues;
}

export function syncPluginAssets(bundleDir, rootDir = REPO_ROOT) {
  const assetsDir = join(bundleDir, "assets");
  mkdirSync(assetsDir, { recursive: true });
  for (const asset of PLUGIN_ASSETS) {
    const src = join(rootDir, asset.source);
    if (!existsSync(src)) throw new Error(`Missing README asset source: ${src}`);
    copyFileSync(src, join(assetsDir, asset.name));
  }
}

export function writePluginReadmes(rootDir = REPO_ROOT, options = {}) {
  const pkg = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"));
  const version = String(options.version || pkg.version || "5.0.0");
  const written = [];
  for (const platform of PLUGIN_README_PLATFORMS) {
    const bundleDir = join(rootDir, platform.bundleDir);
    if (!existsSync(bundleDir)) continue;
    syncPluginAssets(bundleDir, rootDir);
    const notices = join(rootDir, "THIRD-PARTY-NOTICES.md");
    if (existsSync(notices)) copyFileSync(notices, join(bundleDir, "THIRD-PARTY-NOTICES.md"));
    const en = renderPluginReadme(platform, "en", { version });
    const zh = renderPluginReadme(platform, "zh", { version });
    writeFileSync(join(bundleDir, "README.md"), en, "utf8");
    writeFileSync(join(bundleDir, "README.zh-CN.md"), zh, "utf8");
    written.push(platform.bundleDir);
  }
  return written;
}

if (process.argv[1] && process.argv[1].endsWith("plugin-readme.mjs")) {
  const written = writePluginReadmes();
  console.log(`Wrote bilingual READMEs for ${written.length} platform bundles:\n${written.map((d) => `  - ${d}`).join("\n")}`);
}
