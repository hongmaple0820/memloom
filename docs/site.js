/* Memloom static site — zero dependencies, works from file:// */
(function () {
  "use strict";

  var PKG = "@hongmaple0820/memloom";
  var REPO_SLUG = "hongmaple0820/memloom";
  var REPO = "https://github.com/" + REPO_SLUG;
  var RAW_BASE = "https://raw.githubusercontent.com/" + REPO_SLUG + "/main";
  var VERSION_TAG = "v5.0.4";

  var PLATFORM_ASSETS = {
    antigravity: "memloom-antigravity",
    zcode: "memloom-zcode",
    dsh: "memloom-dsh",
    magpie: "memloom-magpie",
    "claude-code": "memloom-claude-code",
    codex: "memloom-codex",
    opencode: "memloom-opencode",
    codebuddy: "memloom-codebuddy",
    workbuddy: "memloom-codebuddy"
  };

  var SHOTS = [
    {
      src: "./screenshots/01-composable-board.jpg",
      titleEn: "1. Composable Memory Board",
      titleZh: "1. 可组合记忆系统面板（Composable Memory Board）",
      descEn: "Hot-switch between L0–L3 Tiered Memory and General On-Demand strategies without migrating data. Independently toggle 5 memory & skill sources, 7 capability enhancements, or add custom extensions.",
      descZh: "像搭积木一样热切换 L0–L3 分层记忆策略与通用按需策略（无需迁移数据）。可独立开关 5 类记忆与技能来源、7 项能力增强，并支持添加自定义扩展。"
    },
    {
      src: "./screenshots/02-tiered-memory.jpg",
      titleEn: "2. L0–L3 Tiered Memory Engine",
      titleZh: "2. L0–L3 四级分层记忆引擎",
      descEn: "Live byte-budget governance across L0 Core Persona, L1 Resident Hot Memory, L2 Warm Semantic Vault and L3 Cold Archive — with workspace code anchors, pin/promote/demote, and word-level lineage diff.",
      descZh: "按字节预算精确治理 L0 核心画像与约束、L1 常驻热记忆、L2 温层语义库与 L3 冷归档 —— 支持代码路径锚点、置顶/升降层、双时态演进修订与词级对比。"
    },
    {
      src: "./screenshots/03-spaces-starmap.jpg",
      titleEn: "3. Memory Spaces & Knowledge Star Map",
      titleZh: "3. 记忆空间、冷启动建库与认知星图",
      descEn: "Configure per-space recall & write-gate policies, trigger 1-click Workspace Cold-Start Bootstrap, inspect Entity Graphs, and explore cross-linked Spaces, Docs, Facts and Tasks on an interactive Star Map.",
      descZh: "为每个空间配置独立的召回开关与写入水位策略，一键扫描工作区冷启动建库，查看实体图谱，并在可拖拽缩放的认知星图中探索一跳关联。"
    },
    {
      src: "./screenshots/04-knowledge-vault.jpg",
      titleEn: "4. Structured Knowledge Vault",
      titleZh: "4. 结构化知识档案库",
      descEn: "Pure-text Markdown knowledge documents with [[wikilinks]], bidirectional backlink resolution, workspace code anchors, revision tracking and SHA-256 integrity checks across L2 Active and L3 Cold tiers.",
      descZh: "纯文本 Markdown 知识档案，原生支持 [[双向链接]]、双向反链追踪、代码路径锚点、修订版本与 SHA-256 内容校验，并支持 L2 活跃与 L3 冷归档无损切换。"
    },
    {
      src: "./screenshots/05-skills-hub.jpg",
      titleEn: "5. Cross-Platform Skills Hub & Skill Market 2.0",
      titleZh: "5. 跨平台技能中枢与 Skill Market 2.0",
      descEn: "Manage SKILL.md skills across Antigravity, Agents, Codex, Claude and DSH with memory crystallization, must/should non-regression eval gates, Open Skill Market installs and Skill Trash.",
      descZh: "跨平台管理 SKILL.md，支持记忆结晶、must/should 非退步评测门控、开放技能市场（SHA-256 校验安装）以及技能回收站。"
    },
    {
      src: "./screenshots/06-agents-sync.jpg",
      titleEn: "6. 12-Agent Switchboard & 4-Protocol E2EE Cloud Sync",
      titleZh: "6. 12 大 AI Agent 接入矩阵与四协议云同步",
      descEn: "One-click connect/disconnect for 12 AI coding agents, importers for Mnemon/Claude/Codex/DSH, and 4-protocol Cloud Sync (S3 Compatible, WebDAV, Git, Local Folder) with AES-256-GCM E2EE and 3-way diff.",
      descZh: "一键接入 12 个 AI 编程 Agent，内置 Mnemon/Claude/Codex/DSH 导入器，以及支持 scrypt + AES-256-GCM 端到端加密与三路预览的四协议云同步。"
    }
  ];

  /* ------------------------------------------------------------------ */
  /* i18n                                                               */
  /* ------------------------------------------------------------------ */
  var I18N = {
    en: {
      navShowcase: "Studio", navFeatures: "Features", navInstall: "Install",
      navAgents: "Agents", navCli: "CLI", navLicense: "License", navSponsor: "Support",

      heroEyebrow: "Local-first · Zero-SQLite · 100% dsh-mnemon compatible",
      heroTitle: "Tiered cognitive &amp; procedural memory OS",
      heroLede: "Unify declarative, episodic and procedural memory in a pure-file vault — with a modular Preact Studio, a 12-agent switchboard and 8 self-contained platform plugin bundles.",
      heroCta: "Get started", heroTour: "Studio tour", heroGithub: "View on GitHub", heroSite: "Author website",
      statRuntime: "Runtime", statAgents: "AI agents", statBundles: "Plugin bundles", statSqlite: "SQLite databases",

      showcaseTitle: "Memloom Studio v5.0 visual tour",
      showcaseSub: "Click any screenshot card or the stage image to open full-screen preview (← / → to browse).",
      zoomHint: "Zoom",
      shot1Title: "1. Composable Memory Board",
      shot1Short: "Hot-switch strategies, 5 sources &amp; 7 enhancements",
      shot2Title: "2. L0–L3 Tiered Memory Engine",
      shot2Short: "Byte-budget governance, code anchors &amp; lineage diff",
      shot3Title: "3. Spaces &amp; Knowledge Star Map",
      shot3Short: "Cold-start bootstrap, policy isolation &amp; graph zoom",
      shot4Title: "4. Structured Knowledge Vault",
      shot4Short: "Markdown notes, [[wikilinks]] &amp; SHA-256 verification",
      shot5Title: "5. Skills Hub &amp; Skill Market 2.0",
      shot5Short: "Eval non-regression gate, crystallization &amp; marketplace",
      shot6Title: "6. 12-Agent Switchboard &amp; E2EE Sync",
      shot6Short: "1-click agent wiring, importers &amp; 4-protocol cloud sync",

      featuresTitle: "Core architecture",
      featuresSub: "Six building blocks that keep memory fast, portable and honest.",
      f1Title: "Pure-file vault",
      f1Body: "Zero SQLite. Reads and writes strict v1 <code>runtime/memories.json</code>, <code>USER.md</code> / <code>MEMORY.md</code> and frontmatter Markdown, with 1-click scope switching.",
      f2Title: "3-tier hybrid recall",
      f2Body: "Incremental BM25 + CJK bigrams + local vectors + wikilink spreading activation, with optional Ollama / OpenAI embeddings and pluggable remote providers.",
      f3Title: "Modular Preact Studio",
      f3Body: "Single-file CSP-clean Studio with a composable memory board, extension widgets, live SSE turn feed, bilingual i18n and light / dark / system themes.",
      f4Title: "Skill Market 2.0",
      f4Body: "Ledger, evals, 30-snapshot versioning and a non-regression gate, plus an open market with SHA-256 verification and multi-agent deployment.",
      f5Title: "Sync &amp; team packs",
      f5Body: "Base-ancestor 3-way merge over S3 SigV4, WebDAV, Git (plain or AES-256-GCM E2EE) and cloud folders, plus read-only <code>.mnemon/team/</code> packs.",
      f6Title: "Anti-Rot &amp; auto-update",
      f6Body: "Verifies paths, symbol anchors and Git churn, pauses stale projections, and keeps everything current through a configurable Auto-Update Center.",

      installTitle: "Interactive install",
      installSub: "Four installation modes: npx zero-install, npm global CLI, GitHub Releases / offline ZIP, or build from source.",
      mNpxTitle: "npx Zero-Install", mNpxSub: "Run directly without cloning",
      mNpmTitle: "npm Global CLI", mNpmSub: "Permanent CLI + auto-updates",
      mGhTitle: "GitHub Releases / Offline ZIP", mGhSub: "Prebuilt SHA-256 bundles",
      mSrcTitle: "Build from Source", mSrcSub: "Full clone, test &amp; customize",

      installPick: "1. Choose your AI host",
      chipAll: "all (auto-detect)",
      installNpxOpts: "2. Registry source",
      optNpxGithub: "Include direct GitHub repo fallback (works before npm publish)",
      optNpxStudio: "Also launch Web Studio",
      installNpmOpts: "2. Global CLI options",
      optNpmGithub: "Install directly from GitHub via npm",
      optNpmSetup: "Run memloom setup to connect detected agents",
      installOs: "2. Operating system",
      installOfflineMode: "3. Delivery mode",
      delivOffline: "Offline local ZIP",
      delivOnline: "Online GitHub Release",
      installOptions: "2. Build options",
      optBuild: "Build core, UI &amp; 8 bundles",
      optTest: "Run the test suite",
      optSetup: "Run one-click onboarding",
      optPackage: "Package offline release ZIPs",
      codeTitle: "Terminal",
      copy: "Copy",

      agentsTitle: "12-agent ecosystem",
      agentsSub: "One memory vault, every coding agent you use.",
      thHost: "Host", thBundle: "Bundle / integration", thSurface: "UI surface &amp; capabilities",
      rowAnti: "Native MCP Apps embedded Studio + hooks + rules + skill",
      rowZ: "Native <code>.zcode-plugin/plugin.json</code> surfaces + MCP + hooks",
      rowDsh: "Cordis sidebar bridge + <code>srcDoc</code> iframe transport",
      rowMagpie: "Dual-tool ESM plugin + offline native page + MCP library",
      rowOpen: "ESM tools &amp; lifecycle plugin + MCP + browser Studio fallback",
      rowClaude: "<code>.claude-plugin</code> + hooks + MCP + browser Studio fallback",
      rowCodex: "MCP + hooks + browser Studio fallback",
      rowBuddy: "Hooks + MCP + browser Studio fallback",
      switchboard: "1-click Agent Switchboard",
      rowOthers: "Automated MCP / hook wiring + browser Studio fallback",
      rowTrae: "Automated MCP wiring + browser Studio fallback",

      cliTitle: "CLI reference",
      cliSub: "Everything is a command — and every command is copyable.",
      cliNpx: "Zero-install plugin", cliOfflineZip: "Offline ZIP install",
      cliBuild: "Build &amp; package", cliStudio: "Web Studio",
      cliScope: "Storage scope", cliPack: "Mnemon pack",
      cliUpdate: "Auto update", cliUninstall: "Safe uninstall",

      licenseTitle: "Memloom Community License v1.0",
      licenseSub: "Noncommercial use is free. Commercial use needs a paid license from the author.",
      licFreeTitle: "✅ Free for noncommercial use",
      licFree1: "Study, research, experiments and personal projects",
      licFree2: "Classroom teaching and nonprofit organizations",
      licFree3: "Non-profit public demos, forks and modifications",
      licPaidTitle: "💼 Commercial use requires a license",
      licPaid1: "Selling, SaaS, paid hosting or bundling into paid products",
      licPaid2: "Ad or donation revenue sharing, paid training and client work",
      licPaid3: "Production deployment by any commercial organization",
      licAttr: "Mandatory attribution — keep the LICENSE file and credit the original author and upstream repository in at least two prominent places.",
      readLicense: "Read the full license",
      requestLicense: "Request a commercial license",

      sponsorTitle: "Community &amp; Sponsorship",
      sponsorSub: "Voluntary sponsorship, Knowledge Planet deep-dive community, and direct author contacts.",
      sponsorCardPill: "Voluntary",
      sponsorCardTitle: "Buy the author a coffee",
      sponsorCardDesc: "Completely voluntary — never affects your rights under the noncommercial license.",
      sponsorWechat: "WeChat Pay", sponsorAlipay: "Alipay",
      qrZoomHint: "Scan with WeChat · Click to zoom",
      qrZoomHintAli: "Scan with Alipay · Click to zoom",
      qrZoomHintZsxq: "Scan to join · Click to zoom",
      planetCommunityName: "枫琳agent社群",
      planetPill: "¥99 / year",
      planetTitle: "Knowledge Planet",
      planetDesc: "Grow together with serious AI coding developers — templates, deep dives and direct Q&amp;A.",
      planetPerk1: "Exclusive skill packs and configuration templates",
      planetPerk2: "Deep real-world case study breakdowns",
      planetPerk3: "1v1 Q&amp;A with community experts",
      planetPerk4: "Early access to new features",
      planetCta: "Join Knowledge Planet ↗",
      oaPill: "WeChat Official Account",
      oaTitle: "鸿枫技术栈 (Hongmaple Tech Stack)",
      oaDesc: "Follow the official WeChat account for AI coding engineering notes, Memloom &amp; SCALE release updates, and real-world architecture breakdowns.",
      oaBrand: "鸿枫技术栈",
      qrZoomHintOa: "Scan to follow · Click to zoom",
      contactEmail: "Email (Commercial)", contactWechat: "WeChat (Click to copy)",
      contactPersonalQq: "QQ (Click to copy)", contactSite: "Author Website",
      contactQq: "QQ Group", contactPlanet: "Knowledge Planet",
      contactX: "X (Twitter)", contactBilibili: "Bilibili",
      qqNote: "The QQ group is for technical discussion only — for commercial licensing use email, the website, or contact the author via WeChat (mapleCx330) / QQ (2496155694).",

      faqTitle: "FAQ",
      faq1Q: "Does Memloom really avoid SQLite?",
      faq1A: "Yes. Everything lives in plain files: JSON indexes, Markdown notes with YAML frontmatter, and state folders. You can read, diff, back up and version the whole vault with ordinary tools.",
      faq2Q: "Can it coexist with dsh-mnemon?",
      faq2A: "It is designed for 100% compatibility. Memloom auto-mounts <code>~/.mnemon</code> when present and reads and writes the strict v1 runtime, documents and body formats while keeping its own state under <code>state/memloom/</code>.",
      faq3Q: "Do I need an API key?",
      faq3A: "No. Level-1 recall is fully local and key-free. Dense vectors and the background LLM worker are optional and work with a local Ollama instance or any OpenAI-compatible endpoint.",
      faq4Q: "How can I install Memloom in an air-gapped / offline environment?",
      faq4A: "Download the platform ZIP bundle and <code>SHA256SUMS.txt</code> from GitHub Releases (or build them via <code>npm run package:release</code>), then run <code>install.ps1 -Platform &lt;host&gt; -ZipPath .\\memloom-&lt;host&gt;-v5.0.0.zip</code>, <code>install.sh &lt;host&gt; --zip ...</code>, or <code>memloom install-plugin &lt;host&gt; --from-zip ...</code>.",
      faq5Q: "Can I use Memloom at work?",
      faq5A: "Commercial use requires a paid license. Email 2496155694@qq.com with your entity, use case, deployment model, expected revenue and license term.",

      footerNote: "Local-first tiered cognitive &amp; procedural memory OS. Built by 鸿枫 (hongmaple).",
      footerPlanet: "Knowledge Planet",

      hints: {
        all: "Automatically detects installed AI hosts on your machine and wires them in one pass.",
        antigravity: "Installs the native MCP Apps bundle with embedded Studio, hooks, rules and skill.",
        zcode: "Installs the native ZCode plugin manifest with UI surfaces, MCP and hooks.",
        dsh: "Installs the Cordis sidebar bridge plugin used by DeepSeek Harness.",
        magpie: "Installs the dual-tool ESM plugin with an offline native page.",
        opencode: "Installs the OpenCode ESM tools and lifecycle plugin.",
        "claude-code": "Installs the Claude Code plugin with hooks and MCP (also supports /plugin marketplace add hongmaple0820/memloom).",
        codex: "Installs the Codex CLI MCP and hooks integration.",
        codebuddy: "Installs the CodeBuddy hooks and MCP integration.",
        workbuddy: "Installs the WorkBuddy hooks and MCP integration."
      },
      extraNpx: "Tip: After publishing to npm, the scoped command runs directly; until then, enable the GitHub repo option above (uses scripts/prepare-dist.mjs automatically).",
      extraNpm: "Tip: Global CLI installs memloom, memloom-mcp and memloom-hook into PATH so Studio Auto-Update can sync all plugins.",
      extraGhOffline: "Offline mode works with zero internet: download the ZIP + SHA256SUMS.txt from GitHub Releases or generate them locally with npm run package:release.",
      extraGhOnline: "Online GitHub Releases require a published release tag on GitHub; if none is published yet, switch to Offline local ZIP or npx GitHub repo.",
      extraSource: "Source build compiles core TypeScript, the single-file Preact Studio, and all 8 self-contained platform plugin bundles."
    },

    zh: {
      navShowcase: "界面展示", navFeatures: "特性", navInstall: "安装",
      navAgents: "Agent 支持", navCli: "命令行", navLicense: "许可", navSponsor: "赞赏与星球",

      heroEyebrow: "本地优先 · 零 SQLite · 100% 兼容 dsh-mnemon",
      heroTitle: "分层认知与程序性记忆 OS",
      heroLede: "在纯文件保险库中统一陈述性、情景与程序性记忆 —— 模块化 Preact Studio、12 个 Agent 切换台与 8 个自包含平台插件包。",
      heroCta: "开始安装", heroTour: "界面预览", heroGithub: "在 GitHub 查看", heroSite: "作者官网",
      statRuntime: "运行环境", statAgents: "AI Agent", statBundles: "插件包", statSqlite: "SQLite 数据库",

      showcaseTitle: "Memloom Studio v5.0 界面展示",
      showcaseSub: "点击下方任意截图卡片或上方主图即可全屏放大预览（支持 ← / → 方向键切换）。",
      zoomHint: "放大",
      shot1Title: "1. 可组合记忆系统面板",
      shot1Short: "热切换策略、5 类来源与 7 项增强",
      shot2Title: "2. L0–L3 四级分层记忆引擎",
      shot2Short: "字节预算治理、代码锚点与演进对比",
      shot3Title: "3. 记忆空间与认知星图",
      shot3Short: "冷启动建库、空间隔离与星图缩放",
      shot4Title: "4. 结构化知识档案库",
      shot4Short: "Markdown 笔记、[[双向链接]]与 SHA-256 校验",
      shot5Title: "5. 跨平台技能中枢与市场 2.0",
      shot5Short: "非退步评测门控、记忆结晶与技能市场",
      shot6Title: "6. 12 Agent 矩阵与 E2EE 云同步",
      shot6Short: "一键接入、会话导入与四协议云同步",

      featuresTitle: "核心架构",
      featuresSub: "六个让记忆保持快速、可迁移且可信的构建模块。",
      f1Title: "纯文件保险库",
      f1Body: "零 SQLite。读写严格的 v1 <code>runtime/memories.json</code>、<code>USER.md</code> / <code>MEMORY.md</code> 与带 frontmatter 的 Markdown，并支持一键作用域切换。",
      f2Title: "三层混合召回",
      f2Body: "增量 BM25 + 中日韩二元组 + 本地向量 + wikilink 扩散激活，可选 Ollama / OpenAI 向量与可插拔远程提供方。",
      f3Title: "模块化 Preact Studio",
      f3Body: "单文件 CSP 干净的 Studio，含可组合记忆看板、扩展组件、实时 SSE 回合流、中英双语与亮/暗/跟随系统主题。",
      f4Title: "Skill Market 2.0",
      f4Body: "台账、评测、30 快照版本与非回归门控，并提供 SHA-256 校验与多 Agent 部署的开放技能市场。",
      f5Title: "云同步与团队包",
      f5Body: "基于基线祖先的三向合并，支持 S3 SigV4、WebDAV、Git（明文或 AES-256-GCM E2EE）与云文件夹，以及只读 <code>.mnemon/team/</code> 团队包。",
      f6Title: "Anti-Rot 与自动更新",
      f6Body: "校验路径、符号锚点与 Git 变更，暂停过期投影，并通过可配置的自动更新中心保持最新。",

      installTitle: "交互式安装",
      installSub: "支持四种安装方式：npx 零安装、npm 全局 CLI、GitHub Releases / 离线 ZIP 包，或从源码编译。",
      mNpxTitle: "npx 零安装", mNpxSub: "无需克隆仓库直接运行",
      mNpmTitle: "npm 全局 CLI", mNpmSub: "全局命令 + 自动更新",
      mGhTitle: "GitHub Releases / 离线 ZIP", mGhSub: "预构建包 + SHA-256 校验",
      mSrcTitle: "源码构建安装", mSrcSub: "完整克隆、测试与定制",

      installPick: "1. 选择 AI 宿主",
      chipAll: "all（自动检测）",
      installNpxOpts: "2. 包源选项",
      optNpxGithub: "附带 GitHub 仓库直装命令（未发 npm 前也可用）",
      optNpxStudio: "同时打开 Web Studio",
      installNpmOpts: "2. 全局安装选项",
      optNpmGithub: "直接从 GitHub 仓库通过 npm 安装",
      optNpmSetup: "运行 memloom setup 自动连接本机 Agent",
      installOs: "2. 操作系统",
      installOfflineMode: "3. 获取方式",
      delivOffline: "离线本地 ZIP 包",
      delivOnline: "在线 GitHub Release",
      installOptions: "2. 构建选项",
      optBuild: "构建核心、Studio 与 8 个插件包",
      optTest: "运行测试套件",
      optSetup: "运行一键引导",
      optPackage: "打包离线 Release ZIP",
      codeTitle: "终端",
      copy: "复制",

      agentsTitle: "12 Agent 生态",
      agentsSub: "一个记忆保险库，覆盖你使用的所有编程 Agent。",
      thHost: "宿主", thBundle: "插件包 / 集成", thSurface: "UI 界面与能力",
      rowAnti: "原生 MCP Apps 内嵌 Studio + Hooks + Rules + Skill",
      rowZ: "原生 <code>.zcode-plugin/plugin.json</code> 界面 + MCP + Hooks",
      rowDsh: "Cordis 侧边栏桥 + <code>srcDoc</code> iframe 传输",
      rowMagpie: "双工具 ESM 插件 + 离线原生页 + MCP 库",
      rowOpen: "ESM 工具与生命周期插件 + MCP + 浏览器 Studio 降级",
      rowClaude: "<code>.claude-plugin</code> + Hooks + MCP + 浏览器 Studio 降级",
      rowCodex: "MCP + Hooks + 浏览器 Studio 降级",
      rowBuddy: "Hooks + MCP + 浏览器 Studio 降级",
      switchboard: "一键 Agent 切换台",
      rowOthers: "自动配置 MCP / Hook + 浏览器 Studio 降级",
      rowTrae: "自动配置 MCP + 浏览器 Studio 降级",

      cliTitle: "命令行参考",
      cliSub: "一切皆命令 —— 每条命令都可一键复制。",
      cliNpx: "npx 一行安装", cliOfflineZip: "离线 ZIP 安装",
      cliBuild: "构建与离线打包", cliStudio: "Web Studio",
      cliScope: "存储作用域", cliPack: "Mnemon 包",
      cliUpdate: "自动更新", cliUninstall: "安全卸载",

      licenseTitle: "Memloom 社区许可协议 v1.0",
      licenseSub: "非商业用途免费。商业用途需向作者取得付费授权。",
      licFreeTitle: "✅ 非商业用途免费",
      licFree1: "学习、研究、实验与个人项目",
      licFree2: "课堂教学与非营利组织",
      licFree3: "不盈利的公开演示、分支与修改",
      licPaidTitle: "💼 商业用途需授权",
      licPaid1: "售卖、SaaS、付费托管或打包进付费产品",
      licPaid2: "广告或打赏分成、收费培训与付费项目交付",
      licPaid3: "任何商业组织将其部署于生产环境",
      licAttr: "强制署名 —— 保留 LICENSE 文件，并在至少两处显著位置注明原作者与上游仓库。",
      readLicense: "阅读完整协议",
      requestLicense: "申请商业授权",

      sponsorTitle: "社群与赞赏支持",
      sponsorSub: "完全自愿的赞赏支持、知识星球进阶社群与作者直连渠道。",
      sponsorCardPill: "完全自愿",
      sponsorCardTitle: "自愿赞赏支持",
      sponsorCardDesc: "赞赏完全自愿，绝不影响你在非商业许可下享有的任何权利。",
      sponsorWechat: "微信赞赏", sponsorAlipay: "支付宝赞赏",
      qrZoomHint: "微信扫码 · 点击放大",
      qrZoomHintAli: "支付宝扫码 · 点击放大",
      qrZoomHintZsxq: "微信扫码加入 · 点击放大",
      planetCommunityName: "枫琳agent社群",
      planetPill: "¥99 / 年",
      planetTitle: "知识星球 · 进阶社群",
      planetDesc: "和认真的 AI 编码开发者一起成长，获取体系化资料与实战支持。",
      planetPerk1: "专属技能包和配置模板",
      planetPerk2: "深度实战案例拆解",
      planetPerk3: "社区专家 1v1 答疑",
      planetPerk4: "新功能优先体验权",
      planetCta: "加入知识星球 ↗",
      oaPill: "微信公众号",
      oaTitle: "微信公众号 · 鸿枫技术栈",
      oaDesc: "关注「鸿枫技术栈」获取 AI 编码工程实践、Memloom / SCALE 版本动态与深度架构拆解。",
      oaBrand: "鸿枫技术栈",
      qrZoomHintOa: "微信扫码关注 · 点击放大",
      contactEmail: "邮箱（商业授权）", contactWechat: "作者微信（点击复制）",
      contactPersonalQq: "作者 QQ（点击复制）", contactSite: "作者官网",
      contactQq: "QQ 技术交流群", contactPlanet: "知识星球",
      contactX: "X (Twitter)", contactBilibili: "B 站（Bilibili）",
      qqNote: "QQ 群仅限技术交流 —— 商业授权请走邮箱、官网或联系作者微信（mapleCx330）/ QQ（2496155694）。",

      faqTitle: "常见问题",
      faq1Q: "Memloom 真的不用 SQLite 吗？",
      faq1A: "是的。一切都以纯文件保存：JSON 索引、带 YAML frontmatter 的 Markdown 笔记与状态目录。你可以用普通工具读取、对比、备份和版本化整个保险库。",
      faq2Q: "能与 dsh-mnemon 共存吗？",
      faq2A: "它专为 100% 兼容而设计。存在 <code>~/.mnemon</code> 时自动挂载，并读写严格的 v1 运行时、文档与正文格式，同时把自己的状态保存在 <code>state/memloom/</code> 下。",
      faq3Q: "需要 API Key 吗？",
      faq3A: "不需要。第一层召回完全本地且零密钥。稠密向量与后台 LLM Worker 是可选项，可使用本地 Ollama 或任意 OpenAI 兼容端点。",
      faq4Q: "如何在断网或内网环境下离线安装？",
      faq4A: "从 GitHub Releases 下载对应平台的 ZIP 包与 <code>SHA256SUMS.txt</code>（或本地通过 <code>npm run package:release</code> 生成），然后运行 <code>install.ps1 -Platform &lt;host&gt; -ZipPath .\\memloom-&lt;host&gt;-v5.0.0.zip</code>、<code>install.sh &lt;host&gt; --zip ...</code> 或 <code>memloom install-plugin &lt;host&gt; --from-zip ...</code>。",
      faq5Q: "可以在公司里使用吗？",
      faq5A: "商业用途需要付费授权。请发送邮件至 2496155694@qq.com，说明使用主体、使用场景、部署形态、预期营收与授权期限。",

      footerNote: "本地优先的分层认知与程序性记忆 OS。由 鸿枫 (hongmaple) 构建。",
      footerPlanet: "知识星球",

      hints: {
        all: "自动检测本机已安装的 AI 宿主并一次性完成插件安装与接入配置。",
        antigravity: "安装原生 MCP Apps 插件包，含内嵌 Studio、Hooks、Rules 与 Skill。",
        zcode: "安装原生 ZCode 插件清单，含 UI 界面、MCP 与 Hooks。",
        dsh: "安装 DeepSeek Harness 使用的 Cordis 侧边栏桥插件。",
        magpie: "安装双工具 ESM 插件，含离线原生页。",
        opencode: "安装 OpenCode ESM 工具与生命周期插件。",
        "claude-code": "安装 Claude Code 插件，含 Hooks 与 MCP（也支持 /plugin marketplace add hongmaple0820/memloom）。",
        codex: "安装 Codex CLI 的 MCP 与 Hooks 集成。",
        codebuddy: "安装 CodeBuddy 的 Hooks 与 MCP 集成。",
        workbuddy: "安装 WorkBuddy 的 Hooks 与 MCP 集成。"
      },
      extraNpx: "提示：发布到 npm 后可直接用作用域包名运行；尚未发布到 npm 前，勾选上方「GitHub 仓库直装」即可直接通过 GitHub 运行（自动触发 prepare 构建）。",
      extraNpm: "提示：全局安装会把 memloom、memloom-mcp、memloom-hook 加入 PATH，方便自动更新中心统一同步各宿主插件。",
      extraGhOffline: "完全离线可用：从 GitHub Releases 下载对应 ZIP 与 SHA256SUMS.txt（或由 npm run package:release 生成）即可在无网环境完成安装。",
      extraGhOnline: "在线一键脚本依赖 GitHub Releases 已发布的版本包；若尚未发布 Release，请切换为「离线本地 ZIP 包」或使用 npx GitHub 仓库安装。",
      extraSource: "源码构建将编译核心引擎、单文件 Preact Studio 与全部 8 个自包含平台插件包。"
    }
  };

  var state = {
    lang: "en",
    method: "npx",
    platform: "antigravity",
    os: "win",
    delivery: "offline",
    shotIdx: 0,
    lbMode: "gallery",
    opts: {
      npxGithub: false,
      npxStudio: false,
      npmGithub: false,
      npmSetup: true,
      build: true,
      test: true,
      setup: true,
      pkg: false
    }
  };

  function store(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* file:// or private mode */ }
  }
  function load(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  /* ------------------------------------------------------------------ */
  /* Showcase + Lightbox                                                */
  /* ------------------------------------------------------------------ */
  function renderShot(idx) {
    var total = SHOTS.length;
    state.shotIdx = ((idx % total) + total) % total;
    var shot = SHOTS[state.shotIdx];
    var isZh = state.lang === "zh";

    var img = document.getElementById("stageImg");
    var title = document.getElementById("stageTitle");
    var count = document.getElementById("stageCount");
    var caption = document.getElementById("stageCaption");

    if (img) {
      delete img.dataset.fb;
      img.src = shot.src;
      img.alt = isZh ? shot.titleZh : shot.titleEn;
    }
    if (title) title.textContent = isZh ? shot.titleZh : shot.titleEn;
    if (count) count.textContent = (state.shotIdx + 1) + " / " + total;
    if (caption) caption.textContent = isZh ? shot.descZh : shot.descEn;

    var cards = document.querySelectorAll("#galleryGrid .shot-card");
    for (var i = 0; i < cards.length; i++) {
      if (i === state.shotIdx) cards[i].classList.add("active");
      else cards[i].classList.remove("active");
    }
  }

  function setLightboxImageSrc(img, src, fallbackRel) {
    delete img.dataset.fb;
    img.onerror = function () {
      if (this.dataset.fb) return;
      this.dataset.fb = "1";
      var rel = fallbackRel || String(src || "").replace(/^\.\//, "");
      if (rel && !/^https?:\/\//i.test(rel)) {
        this.src = RAW_BASE + "/docs/" + rel.replace(/^\//, "");
      }
    };
    img.src = src;
  }

  function openLightbox(mode, src, captionText, fallbackRel) {
    var lb = document.getElementById("lightbox");
    var img = document.getElementById("lightboxImg");
    var cap = document.getElementById("lightboxCaption");
    var prev = document.getElementById("lightboxPrev");
    var next = document.getElementById("lightboxNext");
    if (!lb || !img) return;

    state.lbMode = mode;
    if (mode === "gallery") {
      var shot = SHOTS[state.shotIdx];
      var isZh = state.lang === "zh";
      var stageEl = document.getElementById("stageImg");
      var thumbEl = document.querySelector('#galleryGrid .shot-card[data-shot="' + state.shotIdx + '"] img');
      var bestSrc = (stageEl && stageEl.currentSrc) || (thumbEl && thumbEl.currentSrc) || shot.src;
      setLightboxImageSrc(img, bestSrc, shot.src.replace(/^\.\//, ""));
      img.alt = isZh ? shot.titleZh : shot.titleEn;
      if (cap) cap.textContent = (isZh ? shot.titleZh : shot.titleEn) + " — " + (state.shotIdx + 1) + " / " + SHOTS.length;
      if (prev) prev.classList.remove("hidden");
      if (next) next.classList.remove("hidden");
    } else {
      setLightboxImageSrc(img, src, fallbackRel);
      img.alt = captionText || "";
      if (cap) cap.textContent = captionText || "";
      if (prev) prev.classList.add("hidden");
      if (next) next.classList.add("hidden");
    }

    document.body.style.overflow = "hidden";
    lb.classList.add("open");
    lb.setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    var lb = document.getElementById("lightbox");
    if (!lb) return;
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function bindShowcase() {
    var cards = document.querySelectorAll("#galleryGrid .shot-card");
    for (var i = 0; i < cards.length; i++) {
      cards[i].addEventListener("click", function () {
        var idx = parseInt(this.getAttribute("data-shot"), 10) || 0;
        renderShot(idx);
        openLightbox("gallery");
      });
    }

    var prevBtn = document.getElementById("stagePrev");
    var nextBtn = document.getElementById("stageNext");
    var zoomBtn = document.getElementById("stageZoom");
    var stageFrame = document.getElementById("stageFrame");

    if (prevBtn) prevBtn.addEventListener("click", function () { renderShot(state.shotIdx - 1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { renderShot(state.shotIdx + 1); });
    if (zoomBtn) zoomBtn.addEventListener("click", function () { openLightbox("gallery"); });
    if (stageFrame) stageFrame.addEventListener("click", function () { openLightbox("gallery"); });

    var qrCards = document.querySelectorAll("#sponsor .qr-card");
    for (var q = 0; q < qrCards.length; q++) {
      (function (card) {
        var qrImg = card.querySelector("img[data-zoom-src]");
        if (!qrImg) return;
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");
        function openQr() {
          var rawTitle = qrImg.getAttribute("data-zoom-title");
          var titleKey =
            rawTitle === "Alipay" ? "sponsorAlipay" :
            (rawTitle === "Knowledge Planet" ? "planetTitle" :
            (rawTitle === "WeChat Official Account" ? "oaTitle" : "sponsorWechat"));
          var label = I18N[state.lang][titleKey] || rawTitle;
          var fallbackRel = (qrImg.getAttribute("data-zoom-src") || "").replace(/^\.\//, "");
          var src = qrImg.currentSrc || qrImg.getAttribute("src") || qrImg.getAttribute("data-zoom-src");
          openLightbox("single", src, label, fallbackRel);
        }
        card.addEventListener("click", openQr);
        card.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openQr();
          }
        });
      })(qrCards[q]);
    }

    var lbClose = document.getElementById("lightboxClose");
    var lbBack = document.getElementById("lightboxBackdrop");
    var lbPrev = document.getElementById("lightboxPrev");
    var lbNext = document.getElementById("lightboxNext");
    if (lbClose) lbClose.addEventListener("click", closeLightbox);
    if (lbBack) lbBack.addEventListener("click", closeLightbox);
    if (lbPrev) lbPrev.addEventListener("click", function () {
      if (state.lbMode === "gallery") { renderShot(state.shotIdx - 1); openLightbox("gallery"); }
    });
    if (lbNext) lbNext.addEventListener("click", function () {
      if (state.lbMode === "gallery") { renderShot(state.shotIdx + 1); openLightbox("gallery"); }
    });

    document.addEventListener("keydown", function (e) {
      var lb = document.getElementById("lightbox");
      if (!lb || !lb.classList.contains("open")) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft" && state.lbMode === "gallery") { renderShot(state.shotIdx - 1); openLightbox("gallery"); }
      else if (e.key === "ArrowRight" && state.lbMode === "gallery") { renderShot(state.shotIdx + 1); openLightbox("gallery"); }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Apply language                                                     */
  /* ------------------------------------------------------------------ */
  function applyLang(lang) {
    state.lang = lang === "zh" ? "zh" : "en";
    var dict = I18N[state.lang];
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      if (Object.prototype.hasOwnProperty.call(dict, key)) {
        nodes[i].innerHTML = dict[key];
      }
    }

    var langBtn = document.getElementById("langToggle");
    if (langBtn) langBtn.textContent = state.lang === "zh" ? "EN" : "中文";

    store("memloom.lang", state.lang);
    renderShot(state.shotIdx);
    renderInstall();
  }

  /* ------------------------------------------------------------------ */
  /* Installer                                                          */
  /* ------------------------------------------------------------------ */
  function assetFor(platform) {
    return PLATFORM_ASSETS[platform] || "memloom-antigravity";
  }

  function buildCommand() {
    var p = state.platform;
    var lines = [];

    if (state.method === "npx") {
      if (state.opts.npxGithub) {
        lines.push("# Run directly from GitHub repo (no clone, auto-builds on install)");
        lines.push("npx -y github:" + REPO_SLUG + " install-plugin " + p);
        lines.push("");
        lines.push("# Or once published to npm:");
      }
      lines.push("npx -y " + PKG + " install-plugin " + p);
      if (state.opts.npxStudio) {
        var studioPkg = state.opts.npxGithub ? ("github:" + REPO_SLUG) : PKG;
        lines.push("npx -y " + studioPkg + " studio --no-open");
      }
      if (p === "claude-code" || p === "all") {
        lines.push("");
        lines.push("# Claude Code native marketplace:");
        lines.push("# /plugin marketplace add " + REPO_SLUG);
      }
      return lines.join("\n");
    }

    if (state.method === "npm") {
      if (state.opts.npmGithub) {
        lines.push("npm install -g github:" + REPO_SLUG);
      } else {
        lines.push("npm install -g " + PKG);
      }
      if (state.opts.npmSetup) lines.push("memloom setup");
      lines.push("memloom install-plugin " + p);
      lines.push("memloom version --remote");
      return lines.join("\n");
    }

    if (state.method === "github-offline") {
      var zipName = assetFor(p) + "-" + VERSION_TAG + ".zip";
      if (state.delivery === "offline") {
        lines.push("# 1. Download from " + REPO + "/releases (or run: npm run package:release)");
        if (state.os === "win") {
          if (p === "all") {
            lines.push(".\\scripts\\install.ps1 -Platform all -OfflineDir .\\release");
            lines.push("# Or via CLI: memloom install-plugin all --offline-dir .\\release");
          } else {
            lines.push("# Files needed: " + zipName + " + SHA256SUMS.txt");
            lines.push(".\\scripts\\install.ps1 -Platform " + p + " -ZipPath .\\" + zipName);
            lines.push("# Or via CLI: memloom install-plugin " + p + " --from-zip .\\" + zipName);
          }
        } else {
          if (p === "all") {
            lines.push("bash ./scripts/install.sh all --offline-dir ./release");
            lines.push("# Or via CLI: memloom install-plugin all --offline-dir ./release");
          } else {
            lines.push("# Files needed: " + zipName + " + SHA256SUMS.txt");
            lines.push("bash ./scripts/install.sh " + p + " --zip ./" + zipName);
            lines.push("# Or via CLI: memloom install-plugin " + p + " --from-zip ./" + zipName);
          }
        }
      } else {
        if (state.os === "win") {
          lines.push("& ([scriptblock]::Create((irm " + RAW_BASE + "/scripts/install.ps1))) -Platform " + p);
        } else {
          lines.push("curl -fsSL " + RAW_BASE + "/scripts/install.sh | bash -s -- " + p);
        }
        if (p === "claude-code" || p === "all") {
          lines.push("");
          lines.push("# Claude Code native plugin marketplace:");
          lines.push("# /plugin marketplace add " + REPO_SLUG);
        }
      }
      return lines.join("\n");
    }

    // source
    lines.push("git clone " + REPO + ".git");
    lines.push("cd memloom");
    lines.push("npm install");
    if (state.opts.build) lines.push("npm run build");
    if (state.opts.test) lines.push("npm test");
    if (state.opts.pkg) lines.push("npm run package:release");
    if (state.opts.setup) lines.push("node dist/cli.js setup");
    lines.push("node dist/cli.js install-plugin " + p);
    return lines.join("\n");
  }

  function updateMethodPanels() {
    var map = {
      npx: "panelNpx",
      npm: "panelNpm",
      "github-offline": "panelGithubOffline",
      source: "panelSource"
    };
    for (var k in map) {
      if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
      var el = document.getElementById(map[k]);
      if (!el) continue;
      if (k === state.method) el.classList.remove("hidden");
      else el.classList.add("hidden");
    }
  }

  function renderInstall() {
    updateMethodPanels();

    var codeEl = document.getElementById("installCode");
    if (codeEl) codeEl.textContent = buildCommand();

    var dict = I18N[state.lang];
    var hint = document.getElementById("installHint");
    if (hint) {
      hint.textContent = (dict.hints && dict.hints[state.platform]) || "";
    }

    var extra = document.getElementById("installExtra");
    if (extra) {
      if (state.method === "npx") extra.textContent = dict.extraNpx;
      else if (state.method === "npm") extra.textContent = dict.extraNpm;
      else if (state.method === "github-offline") {
        extra.textContent = state.delivery === "offline" ? dict.extraGhOffline : dict.extraGhOnline;
      } else {
        extra.textContent = dict.extraSource;
      }
    }
  }

  function bindGroup(selector, attr, onChange) {
    var els = document.querySelectorAll(selector);
    for (var i = 0; i < els.length; i++) {
      els[i].addEventListener("click", function () {
        for (var j = 0; j < els.length; j++) els[j].classList.remove("active");
        this.classList.add("active");
        onChange(this.getAttribute(attr));
        renderInstall();
      });
    }
  }

  function bindOpt(id, key) {
    var el = document.getElementById(id);
    if (!el) return;
    state.opts[key] = el.checked;
    el.addEventListener("change", function () {
      state.opts[key] = el.checked;
      renderInstall();
    });
  }

  function bindInstaller() {
    bindGroup("#methodTabs .method-tab", "data-method", function (v) { state.method = v; });
    bindGroup("#platformChips .chip", "data-platform", function (v) { state.platform = v; });
    bindGroup("#osChips .chip", "data-os", function (v) { state.os = v; });
    bindGroup("#deliveryChips .chip", "data-delivery", function (v) { state.delivery = v; });

    bindOpt("optNpxGithub", "npxGithub");
    bindOpt("optNpxStudio", "npxStudio");
    bindOpt("optNpmGithub", "npmGithub");
    bindOpt("optNpmSetup", "npmSetup");
    bindOpt("optBuild", "build");
    bindOpt("optTest", "test");
    bindOpt("optSetup", "setup");
    bindOpt("optPackage", "pkg");
  }

  /* ------------------------------------------------------------------ */
  /* Copy                                                               */
  /* ------------------------------------------------------------------ */
  function copyText(text, button) {
    function done() {
      if (!button) return;
      var original = button.textContent;
      button.textContent = state.lang === "zh" ? "已复制" : "Copied";
      button.classList.add("copied");
      setTimeout(function () {
        button.textContent = original;
        button.classList.remove("copied");
      }, 1400);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(text, done); });
    } else {
      fallback(text, done);
    }
  }

  function fallback(text, done) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(area);
    done();
  }

  function bindCopy() {
    var installBtn = document.getElementById("copyInstall");
    if (installBtn) {
      installBtn.addEventListener("click", function () {
        var codeEl = document.getElementById("installCode");
        copyText(codeEl ? codeEl.textContent : "", installBtn);
      });
    }

    var buttons = document.querySelectorAll(".btn-copy[data-copy]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        copyText(this.getAttribute("data-copy"), this);
      });
    }

    var contactBtns = document.querySelectorAll(".contact-copy[data-copy]");
    for (var j = 0; j < contactBtns.length; j++) {
      contactBtns[j].addEventListener("click", function () {
        var card = this;
        var val = card.getAttribute("data-copy") || "";
        var valueEl = card.querySelector("em");
        function onCopied() {
          if (valueEl) valueEl.textContent = state.lang === "zh" ? "已复制 ✓" : "Copied ✓";
          card.classList.add("copied");
          clearTimeout(card._copyTimer);
          card._copyTimer = setTimeout(function () {
            if (valueEl) valueEl.textContent = val;
            card.classList.remove("copied");
          }, 1600);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(val).then(onCopied, function () { fallback(val, onCopied); });
        } else {
          fallback(val, onCopied);
        }
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Theme                                                              */
  /* ------------------------------------------------------------------ */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme === "light" ? "light" : "dark");
    store("memloom.theme", theme);
  }

  function initTheme() {
    var saved = load("memloom.theme");
    if (saved === "light" || saved === "dark") {
      applyTheme(saved);
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      applyTheme("light");
    } else {
      applyTheme("dark");
    }

    var btn = document.getElementById("themeToggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var current = document.documentElement.getAttribute("data-theme");
        applyTheme(current === "light" ? "dark" : "light");
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */
  function boot() {
    initTheme();
    bindShowcase();
    bindInstaller();
    bindCopy();

    var langBtn = document.getElementById("langToggle");
    if (langBtn) {
      langBtn.addEventListener("click", function () {
        applyLang(state.lang === "zh" ? "en" : "zh");
      });
    }

    var savedLang = load("memloom.lang");
    applyLang(savedLang === "zh" ? "zh" : "en");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
