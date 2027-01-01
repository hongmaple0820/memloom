/* Memloom static site — zero dependencies, works from file:// */
(function () {
  "use strict";

  var PKG = "@hongmaple0820/memloom";
  var REPO_SLUG = "hongmaple0820/memloom";
  var REPO = "https://github.com/" + REPO_SLUG;
  var RAW_BASE = "https://raw.githubusercontent.com/" + REPO_SLUG + "/main";
  var VERSION_TAG = "v5.3.0";
  var VERSION_CLEAN = VERSION_TAG.replace(/^v/i, "");

  var PLATFORM_NPM_PKGS = {
    dsh: "@hongmaple0820/dsh-memloom",
    opencode: "@hongmaple0820/opencode-memloom",
    magpie: "@hongmaple0820/magpie-memloom"
  };

  var PLATFORM_ASSETS = {
    antigravity: "memloom-antigravity",
    zcode: "memloom-zcode",
    dsh: "memloom-dsh",
    magpie: "memloom-magpie",
    orca: "memloom-orca",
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
      titleZh: "1. 可组合记忆系统面板",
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
      skipLink: "Skip to content",
      navArch: "Memory", navStudio: "Studio", navFeatures: "Features", navInstall: "Install",
      navAgents: "Agents", navCli: "CLI", navLearn: "Learn", navRoadmap: "Roadmap", navChangelog: "Changelog",
      navLicense: "License", navSupport: "Support", navFaq: "FAQ", navGuestbook: "Guestbook",
      navPatrons: "Patrons",
      navMoreWide: "More", navMoreNarrow: "Menu", navMenuAria: "Site index",
      navMenuProduct: "The product", navMenuProject: "The project", navMenuMaster: "Master Hub",
      navMasterAiNews: "AI News ↗", navMasterBlog: "Blog ↗", navMasterSoftware: "Software ↗",
      navWorksMatrix: "Works Matrix", navFriends: "Friends",
      themeLight: "Light", themeDark: "Dark",

      heroRail: "Overview",
      heroRailNote: 'Specimen sheet<br />rev <span data-version="clean">' + VERSION_CLEAN + "</span> · 2026",
      heroEyebrow: "Local-first · Zero-SQLite · 100% dsh-mnemon compatible",
      heroTitle: "Tiered cognitive &amp; procedural memory OS",
      heroLede: "Declarative, episodic and procedural memory in one pure-file vault. Studio v5.8 with fixed-shell UX, ETag incremental sync, VirtualList &amp; split Markdown editor, a zero-dependency interactive 12-agent setup wizard, and 8 platform bundles plus 3 scoped npm plugins.",
      heroCta: "Install", heroTour: "Studio tour",
      starCtaShort: "Star", starCtaTitle: "Star Memloom on GitHub", starCtaAria: "Star Memloom on GitHub",
      starHeroCta: "Star on GitHub",
      starBandKicker: "[ OPEN SOURCE · COMMUNITY LICENSE ]",
      starBandTitle: "Useful? A star helps more engineers find Memloom.",
      starBandDesc: "No signup, no email — one click on GitHub. Stars are the most direct way to support an independent open-source project and help it surface in GitHub search and trending.",
      starBandCta: "Star Memloom on GitHub",
      starBandCountLabel: "stars so far",
      metaRuntime: "Runtime", metaVersion: "Version", metaLicense: "License",
      metaLicenseValue: "Memloom Community License v2.0",
      metaRepo: "Upstream",
      metaAgents: "Agents", metaAgentsValue: "12 hosts wired by one switchboard",
      metaBundles: "Bundles", metaBundlesValue: "8 platform bundles + 3 scoped npm plugins · 0 SQLite",

      archTitle: "Memory model",
      archSub: "Five sources feed four tiers. Recall decides what is allowed into the context window.",
      archRail: "Sources are toggled per space; tiers are governed by a byte budget.",
      archSourcesTitle: "Memory sources",
      thSource: "Source", thHolds: "What it holds", thStorage: "Storage",
      srcRuntime: "Declarative facts and hard constraints, read and written turn by turn.",
      srcVault: "Long-form knowledge notes with frontmatter, wikilinks and backlinks.",
      srcSpaces: "One vault per project or topic, each with its own recall and write gate.",
      srcSkills: "Procedural memory: SKILL.md files, evals, snapshots and grades.",
      srcTeam: "Read-only team packs that travel with the repository, never into the personal vault.",
      archTiersTitle: "Tiers",
      tier0Name: "Core persona &amp; constraints",
      tier0Body: "Always pinned and injected first: who you are, what must never be broken.",
      tier1Name: "Resident hot memory",
      tier1Body: "Past budget it demotes itself to L2; frequent hits promote it back without a migration step.",
      tier2Name: "Warm semantic vault",
      tier2Body: "Recalled on demand by BM25 with CJK bigrams, local vectors and one-hop wikilink activation.",
      tier3Name: "Cold archive &amp; evolution history",
      tier3Body: "Zero context cost. Diff any two revisions and restore the one you actually meant.",
      archNote: "Zero SQLite. Every byte is a file you can read, diff, back up and version with ordinary tools.",

      studioTitle: "Studio tour",
      studioSub: 'Six plates from Memloom Studio v5.8 (<span data-version>' + VERSION_TAG + '</span>). Click a plate or the stage to open it full size; arrow keys browse.',
      stageLabel: "Plate", zoomHint: "Zoom",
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
      featuresRail: "Everything below is inspectable on disk. Nothing is hidden in a database.",
      f1Title: "Pure-file vault",
      f1Body: "Zero SQLite. Reads and writes strict v1 <code>runtime/memories.json</code>, <code>USER.md</code> / <code>MEMORY.md</code> and frontmatter Markdown, with 1-click scope switching.",
      f2Title: "3-tier hybrid recall",
      f2Body: "Incremental BM25 + CJK bigrams + local vectors + wikilink spreading activation, with optional Ollama / OpenAI embeddings and pluggable remote providers.",
      f3Title: "Modular Preact Studio v5.8",
      f3Body: "Fixed-shell sticky toolbars, ETag <code>ifNoneMatch</code> incremental sync + 100x section cache, <code>VirtualList</code>, split Markdown preview editor, batch ops, narrow-pane polish, SSE live turn feed &amp; bilingual themes.",
      f4Title: "Skill Market 2.0",
      f4Body: "Ledger, evals, 30-snapshot versioning and a non-regression gate, plus an open market with state filters, remote source error diagnostics, SHA-256 verification and multi-agent deployment.",
      f5Title: "Sync &amp; team packs",
      f5Body: "Base-ancestor 3-way merge over S3 SigV4, WebDAV, Git (plain or AES-256-GCM E2EE) and cloud folders, plus read-only <code>.mnemon/team/</code> packs.",
      f6Title: "Anti-Rot 2.0 &amp; interactive setup",
      f6Body: "Verifies paths, symbol anchors and Git churn with 1-click <code>heal_all</code> batch self-healing, paired with a zero-dependency interactive <code>memloom setup</code> wizard and Auto-Update Center.",

      installTitle: "Install",
      installSub: "Four modes: npx zero-install, npm global CLI, GitHub Releases / offline ZIP, or build from source. Every combination is a real command.",
      mNpxTitle: "npx Zero-Install", mNpxSub: "Run directly without cloning",
      mNpmTitle: "npm Global CLI", mNpmSub: "Permanent CLI + auto-updates",
      mGhTitle: "GitHub Releases / Offline ZIP", mGhSub: "Prebuilt SHA-256 bundles",
      mSrcTitle: "Build from Source", mSrcSub: "Full clone, test &amp; customize",

      installPick: "1. Choose your AI host",
      chipAll: "all (auto-detect)",
      installNpxOpts: "2. Interactive &amp; registry options",
      optNpxWizard: "Use interactive 12-agent setup wizard (memloom setup)",
      optNpxGithub: "Include direct GitHub repo fallback",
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

      agentsTitle: "Agent matrix",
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

      cliTitle: "Command reference",
      cliSub: "Everything is a command, and every command is copyable.",
      cliSetup: "Interactive 12-Agent Wizard", cliNpx: "Silent / CI Setup (JSON)",
      cliPlatformPkgs: "Platform npm Packages", cliOfflineZip: "Offline ZIP install",
      cliBuild: "Build &amp; package", cliStudio: "Web Studio",
      cliScope: "Storage scope", cliPack: "Mnemon pack",
      cliUpdate: "Auto update", cliUninstall: "Auto update &amp; safe uninstall",

      roadmapTitle: "Roadmap",
      roadmapSub: "What is shipping now, what comes next, and what is on the horizon.",
      roadmapRail: "A direction, not a contract. Shipped work is recorded in the changelog.",
      roadmapSource: "Source of truth: ROADMAP.md in the repository.",
      rmNow: "[ NOW ]", rmNext: "[ NEXT ]", rmLater: "[ LATER ]",
      rmDelivered: "[ SHIPPED ]", rmDeliveredTitle: "Delivered to mainline",
      rmDeliveredScope: "v5.1 · unreleased",
      rmDone: "done",
      rmEmpty: "Roadmap data is unavailable in this copy of the site.",
      changelogTitle: "Changelog",
      changelogSub: "Every release, newest first. Full notes live in CHANGELOG.md.",
      changelogRail: "Semantic versions, dated entries, bilingual notes.",
      changelogReleases: "GitHub Releases",
      clCurrent: "CURRENT",
      clViewRelease: "Release notes",
      clEmpty: "Changelog data is unavailable in this copy of the site.",

      licenseTitle: "Memloom Community License v2.0",
      licenseSub: "Run the artifacts for anything, free. Pay only to use the source code commercially.",
      licenseRail: "Artifacts and source code are licensed separately. The split is the whole rule.",
      licFreeTag: "[ FREE ]",
      licFreeTitle: "Free — no license needed",
      licFreeBody: "Run the published artifacts — the npm package, GitHub Release bundles and plugin bundles — for any purpose. Personal work, teaching, research and nonprofits, and equally a company: internal systems, production deployment, client delivery projects, and commercial products built on top. No application, no fee, no need to contact the author.",
      licPaidTag: "[ PAID ]",
      licPaidTitle: "Paid — commercial license required",
      licPaidBody: "Using the Source Code commercially: forking or modifying the source for a commercial purpose, redistributing a modified source, shipping a closed-source fork as your own product, or offering a paid hosted or packaged service built on the source.",
      licAttr: "Mandatory attribution — keep the LICENSE file and credit the original author and upstream repository in at least two prominent places.",
      readLicense: "Read the full license",
      requestLicense: "Request a commercial license",

      sponsorTitle: "Community &amp; sponsorship",
      sponsorSub: "Voluntary sponsorship, the Knowledge Planet deep-dive community, and direct author contacts.",

      patronStripK: "Sponsor",
      patronStripAria: "Sponsor of this project",
      patronStripLinkAria: "Sponsored link: opens the sponsor in a new tab",
      patronStripMore: "All patrons",
      patronStripCloseAria: "Hide the sponsor strip",
      patronBadge: "SPONSOR",
      patronsTitle: "Patrons &amp; sponsored tools",
      patronsSub: "The tools that keep the lights on. Listed because we actually use them — never because someone bought a review.",
      patronsRailV: "Patrons",
      patronsRailNote: "One slot per quarter. No tracking pixels, no bundled installers, no invented &#8220;partnerships&#8221;.",
      patronPolicyTitle: "How sponsorship works here",
      patronCtaBtn: "Ask about a sponsor slot",
      patronRestore: "Show the top strip again",
      patronVisit: "Open {name} (sponsored link)",
      sponsorCardPill: "[ VOLUNTARY ]",
      sponsorCardTitle: "Buy the author a coffee",
      sponsorCardDesc: "Completely voluntary. It never changes what the license already gives you.",
      sponsorWechat: "WeChat Pay", sponsorAlipay: "Alipay",
      qrZoomHint: "Scan with WeChat · Click to zoom",
      qrZoomHintAli: "Scan with Alipay · Click to zoom",
      qrZoomHintZsxq: "Scan to join · Click to zoom",
      planetCommunityName: "枫琳agent社群",
      planetPill: "¥99 / year",
      planetTitle: "Knowledge Planet",
      planetDesc: "For developers who ship with coding agents: templates, deep dives and direct answers.",
      planetPerk1: "Exclusive skill packs and configuration templates",
      planetPerk2: "Deep real-world case study breakdowns",
      planetPerk3: "1v1 Q&amp;A with community experts",
      planetPerk4: "Early access to new features",
      planetCta: "Join Knowledge Planet",
      oaPill: "[ WECHAT ]",
      oaTitle: "鸿枫技术栈 (Hongmaple Tech Stack)",
      oaDesc: "AI coding engineering notes, Memloom and SCALE release updates, and architecture breakdowns from real projects.",
      oaBrand: "鸿枫技术栈",
      qrZoomHintOa: "Scan to follow · Click to zoom",
      kbPill: "[ KNOWLEDGE BASE ]",
      kbTitle: "Agent OS Knowledge & Engineering Governance",
      kbDesc: "An open, continuously updated wiki on agent engineering: OS blueprints, delivery practice, memory and context strategy, evaluation, open-source picks and model benchmarks.",
      kbCta: "Open the knowledge base",
      contribPill: "[ CONTRIBUTORS ]",
      contribTitle: "Contributors",
      contribDesc: "The maintainers and community contributors who helped shape Memloom.",
      contribRoleMaintainer: "Core author / Maintainer",
      contribRoleMfkscq: "Community contributor · Verbatim-history inspiration (PR #1)",
      contactEmail: "Email (Commercial)", contactWechat: "WeChat (Click to copy)",
      contactPersonalQq: "QQ (Click to copy)", contactSite: "Author Website",
      contactQq: "QQ Group", contactPlanet: "Knowledge Planet",
      contactX: "X (Twitter)", contactBilibili: "Bilibili",
      qqNote: "The QQ group is for technical discussion only. Commercial licensing and support go through email, the website, or the author on WeChat (mapleCx330) / QQ (2496155694).",

      learnTitle: "Tutorials",
      learnSub: "Three steps to the first recall, then five real scenarios with copyable commands.",
      learnRail: "Every scenario states prerequisites, commands, expected results and rollback.",
      learnFull: "Read full tutorials",
      learnStep: "STEP", learnOpen: "Open in reader",

      searchKicker: "Search the docs",
      searchAria: "Search the in-site documents",
      searchPlaceholder: "Search tutorials, FAQ, roadmap, changelog…",
      searchClear: "Clear search",
      searchPlatform: "Platform",
      searchVersion: "Version",
      searchAll: "All",
      searchReset: "Reset filters",
      searchIdle: "Type a keyword, or pick a platform / version to search {sections} sections across {docs} documents.",
      searchStatus: "{count} matches in {docs} documents",
      searchMore: "Showing the top {shown} of {total} — add a keyword to narrow it down.",
      searchEmpty: "No matches for “{query}”. Try a shorter keyword, or reset the filters.",
      searchEmptyFilter: "No matches under the current filters.",

      searchOpen: "Search",
      searchOpenAria: "Search the whole site",
      searchOpenShortcut: "Search the whole site (Ctrl+K or /)",
      searchGlobalLabel: "Search the whole site",
      searchGlobalPlaceholder: "Sections, documents, commands, changelog…",
      searchScopeAria: "Search scope",
      searchScopeAll: "Everything",
      searchScopePage: "This page",
      searchScopeDocs: "Documents",
      searchCloseAria: "Close search",
      searchKeysHint: "↑↓ move · Enter opens · Esc closes",
      searchAdvanced: "Platform &amp; version filters",
      searchSectionGroup: "ON THIS PAGE",
      searchDocsGroup: "IN THE DOCUMENTS",
      searchIdleGlobal: "Search {sections} on-page sections and {docs} documents. Results open right here.",
      searchStatusGlobal: "{sections} sections · {docs} document passages",
      searchNoHits: "Nothing matches “{query}”. Try a shorter keyword.",
      searchSectionMeta: "Jump to section",
      docOpen: "Open in reader", docIndex: "DOCUMENT INDEX", docGithub: "GitHub original",
      docCloseAria: "Close reader", docEmpty: "This document is not in the local manifest.",

      faqTitle: "FAQ",
      faqSub: "Questions that come up before and after installing.",
      faqRail: "Answers come from docs/guides.js; full answers open in the reader.",
      faqFull: "Read full FAQ",

      guestbookTitle: "Guestbook",
      guestbookSub: "Real messages from public GitHub Issues — read here, publish there.",
      guestbookRail: "No fake seed data: nothing appears until it is submitted on GitHub.",
      guestTarget: "Message source", guestTargetAria: "Message source",
      guestNick: "Nickname (optional)", guestNickPlaceholder: "Anonymous", guestNickAria: "Nickname, optional",
      guestMessage: "Message", guestMessagePlaceholder: "What would you like to say?", guestMessageAria: "Guestbook message",
      guestSubmit: "Open prefilled GitHub Issue", guestRefresh: "Refresh messages",
      guestDisclosure: "Submitting opens GitHub in a prefilled page. The message becomes public only after you submit it there. Come back and refresh to see it.",
      guestGithub: "Open GitHub Issues", guestLoading: "Loading messages from GitHub Issues…",
      guestEmpty: "No messages yet. Be the first to leave one on GitHub.",
      guestError: "GitHub Issues could not be loaded (offline, rate-limited or blocked). Open GitHub directly to read and write messages.",
      guestRetry: "Retry", guestCount: "messages", guestErrorEmpty: "Please write a message before submitting.",

      pulseGroup: "Live counters",
      pulseOnline: "Online now",
      pulseToday: "Today",
      pulseSitePv: "Site views", pulseSiteUv: "Visitors",
      pulseStars: "GitHub stars",
      pulseNote: "Anonymous live visit stats · aggregate only, no personal data collected",
      pulseMirror: "Visit counts are kept on memloom.hongmaple.top",
      pulseUnavailable: "Statistics unavailable",

      footerNote: "Local-first tiered cognitive &amp; procedural memory OS. Built by 鸿枫 (hongmaple).",
      footerLicense: "Memloom Community License v2.0",
      footerPlanet: "Knowledge Planet",
      heroSiteFooter: "Author website",
      siteEntriesLabel: "Site entries",
      sitePrimaryTag: "PRIMARY", sitePrimaryLabel: "Cloudflare primary",
      siteMirrorTag: "MIRROR", siteMirrorLabel: "GitHub Pages mirror",
      jumpNav: "Quick jump: back to top / jump to bottom",
      jumpTop: "Top", jumpBottom: "Bottom",
      jumpTopAria: "Quick jump back to top", jumpBottomAria: "Quick jump to bottom",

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
      extraNpx: "Tip: Running memloom setup in an interactive terminal launches a zero-dependency 12-agent wizard; pass --yes in CI/scripts for pure JSON output.",
      extraNpm: "Tip: Global CLI installs memloom, memloom-mcp and memloom-hook into PATH. DSH / OpenCode / Magpie also publish standalone scoped npm packages.",
      extraGhOffline: "Offline mode works with zero internet: download ZIP + SHA256SUMS.txt + manifest.json from GitHub Releases or run npm run package:release. Every archive is verified (size + SHA-256) before install; omit -Platform/host in a terminal to open the interactive selection menu.",
      extraGhOnline: "Run install.ps1 / install.sh without arguments in an interactive terminal for the numbered agent menu, or pass -Yes / --yes for silent auto-detection.",
      extraSource: "Source build compiles core TypeScript, the single-file Preact Studio v5.8, and all 8 self-contained platform plugin bundles."
    },

    zh: {
      skipLink: "跳到正文",
      navArch: "记忆模型", navStudio: "界面", navFeatures: "特性", navInstall: "安装",
      navAgents: "Agent 支持", navCli: "命令行", navLearn: "教程", navRoadmap: "路线图", navChangelog: "更新日志",
      navLicense: "许可", navSupport: "支持", navFaq: "常见问题", navGuestbook: "留言板",
      navPatrons: "赞助商",
      navMoreWide: "更多", navMoreNarrow: "菜单", navMenuAria: "全站目录",
      navMenuProduct: "产品", navMenuProject: "项目", navMenuMaster: "主站精选",
      navMasterAiNews: "AI 资讯 ↗", navMasterBlog: "博客 ↗", navMasterSoftware: "软件推荐 ↗",
      navWorksMatrix: "作品矩阵", navFriends: "友情链接",
      themeLight: "浅色", themeDark: "深色",

      heroRail: "概览",
      heroRailNote: '样本登记表<br />修订 <span data-version="clean">' + VERSION_CLEAN + "</span> · 2026",
      heroEyebrow: "本地优先 · 零 SQLite · 100% 兼容 dsh-mnemon",
      heroTitle: "分层认知与程序性记忆 OS",
      heroLede: "在一个纯文件保险库里统一陈述性、情景与程序性记忆。Studio v5.8 配备固定顶栏、ETag 增量同步、虚拟列表与分屏 Markdown 编辑器，搭配零依赖 12 Agent 交互式安装向导、8 个自包含插件包与 3 个独立平台 npm 包。",
      heroCta: "开始安装", heroTour: "界面预览",
      starCtaShort: "Star", starCtaTitle: "给 Memloom 点个 Star", starCtaAria: "给 Memloom 点个 Star",
      starHeroCta: "去 GitHub 点 Star",
      starBandKicker: "[ 开源项目 · 社区许可 ]",
      starBandTitle: "觉得好用？点个 Star，让更多工程师看见 Memloom。",
      starBandDesc: "不用注册、不用留邮箱，在 GitHub 上点一下就行。Star 是支持独立开源项目最直接的方式，也能帮项目在 GitHub 搜索与趋势里获得更多曝光。",
      starBandCta: "去 GitHub 点个 Star",
      starBandCountLabel: "人已 Star",
      metaRuntime: "运行环境", metaVersion: "版本", metaLicense: "许可",
      metaLicenseValue: "Memloom 社区许可协议 v2.0",
      metaRepo: "上游仓库",
      metaAgents: "Agent", metaAgentsValue: "一个切换台接入 12 个宿主",
      metaBundles: "插件包", metaBundlesValue: "8 个平台插件包 + 3 个独立 npm 包 · 零 SQLite",

      archTitle: "记忆模型",
      archSub: "五类来源汇入四层记忆。召回策略决定什么能进入上下文窗口。",
      archRail: "来源按记忆空间开关，分层由字节预算治理。",
      archSourcesTitle: "记忆来源",
      thSource: "来源", thHolds: "内容", thStorage: "存储位置",
      srcRuntime: "陈述性事实与硬性约束，按回合读写。",
      srcVault: "长篇知识笔记，带 frontmatter、双向链接与反链。",
      srcSpaces: "每个项目或主题一个保险库，各自独立的召回与写入水位。",
      srcSkills: "程序性记忆：SKILL.md、评测用例、快照与评分。",
      srcTeam: "只读团队包，随代码仓库分发，永远不会写进个人库。",
      archTiersTitle: "分层",
      tier0Name: "核心画像与约束",
      tier0Body: "始终置顶、最先注入：你是谁，哪些底线不能被破坏。",
      tier1Name: "常驻热记忆",
      tier1Body: "超出预算自动下沉到 L2，高频命中再自动回抬，全程无需迁移数据。",
      tier2Name: "温层语义库",
      tier2Body: "按需召回：BM25 加中日韩二元组、本地向量，以及一跳 wikilink 激活。",
      tier3Name: "冷归档与演进历史",
      tier3Body: "零上下文开销。任意两个修订可对比，也能恢复到真正想要的那一版。",
      archNote: "零 SQLite。每个字节都是文件，随时可用普通工具读取、对比、备份与版本化。",

      studioTitle: "界面预览",
      studioSub: 'Memloom Studio v5.8（<span data-version>' + VERSION_TAG + '</span>）六张实机图版。点击图版或主图全屏查看，方向键翻页。',
      stageLabel: "图版", zoomHint: "放大",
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
      featuresRail: "以下每一项都能在磁盘上查验，没有藏在数据库里的部分。",
      f1Title: "纯文件保险库",
      f1Body: "零 SQLite。读写严格的 v1 <code>runtime/memories.json</code>、<code>USER.md</code> / <code>MEMORY.md</code> 与带 frontmatter 的 Markdown，并支持一键作用域切换。",
      f2Title: "三层混合召回",
      f2Body: "增量 BM25 + 中日韩二元组 + 本地向量 + wikilink 扩散激活，可选 Ollama / OpenAI 向量与可插拔远程提供方。",
      f3Title: "模块化 Preact Studio v5.8",
      f3Body: "固定顶栏交互、ETag <code>ifNoneMatch</code> 增量同步与百倍分片缓存、<code>VirtualList</code> 虚拟列表、分屏 Markdown 编辑器、批量操作、窄窗适配、实时 SSE 回合流与中英双语主题。",
      f4Title: "Skill Market 2.0",
      f4Body: "台账、评测、30 快照版本与非回归门控，开放技能市场支持安装态筛选、远程源错误诊断、SHA-256 校验与多 Agent 一键部署。",
      f5Title: "云同步与团队包",
      f5Body: "基于基线祖先的三向合并，支持 S3 SigV4、WebDAV、Git（明文或 AES-256-GCM E2EE）与云文件夹，以及只读 <code>.mnemon/team/</code> 团队包。",
      f6Title: "Anti-Rot 2.0 与交互式安装",
      f6Body: "校验路径、符号锚点与 Git 变更并支持 <code>heal_all</code> 一键批量自愈，搭配零依赖 <code>memloom setup</code> 12 Agent 交互向导与自动更新中心。",

      installTitle: "安装",
      installSub: "四种方式：npx 零安装、npm 全局 CLI、GitHub Releases / 离线 ZIP 包，或从源码构建。每一种组合都是一条真实命令。",
      mNpxTitle: "npx 零安装", mNpxSub: "无需克隆仓库直接运行",
      mNpmTitle: "npm 全局 CLI", mNpmSub: "全局命令 + 自动更新",
      mGhTitle: "GitHub Releases / 离线 ZIP", mGhSub: "预构建包 + SHA-256 校验",
      mSrcTitle: "源码构建安装", mSrcSub: "完整克隆、测试与定制",

      installPick: "1. 选择 AI 宿主",
      chipAll: "all（自动检测）",
      installNpxOpts: "2. 向导与包源选项",
      optNpxWizard: "使用零依赖 12 Agent 交互式安装向导 (memloom setup)",
      optNpxGithub: "附带 GitHub 仓库直装命令",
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

      agentsTitle: "Agent 接入矩阵",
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
      cliSub: "一切皆命令，每条命令都可一键复制。",
      cliSetup: "12 Agent 交互式向导", cliNpx: "静默 / CI 自动初始化 (JSON)",
      cliPlatformPkgs: "独立平台 npm 包", cliOfflineZip: "离线 ZIP 安装",
      cliBuild: "构建与离线打包", cliStudio: "Web Studio",
      cliScope: "存储作用域", cliPack: "Mnemon 包",
      cliUpdate: "自动更新", cliUninstall: "自动更新与安全卸载",

      roadmapTitle: "更新路线图",
      roadmapSub: "正在做什么、下一步做什么、更远处规划什么。",
      roadmapRail: "路线图表达方向而非承诺；已完成的工作都记录在更新日志里。",
      roadmapSource: "事实来源：仓库根目录 ROADMAP.md。",
      rmNow: "[ 进行中 ]", rmNext: "[ 下一步 ]", rmLater: "[ 更远规划 ]",
      rmDelivered: "[ 已交付 ]", rmDeliveredTitle: "已并入主线",
      rmDeliveredScope: "v5.1 · 待发版",
      rmDone: "完成",
      rmEmpty: "当前站点副本中缺少路线图数据。",
      changelogTitle: "版本更新说明",
      changelogSub: "每次发版按时间倒序排列，完整说明见 CHANGELOG.md。",
      changelogRail: "语义化版本、带日期的条目、中英双语说明。",
      changelogReleases: "GitHub Releases",
      clCurrent: "当前版本",
      clViewRelease: "查看发布说明",
      clEmpty: "当前站点副本中缺少更新日志数据。",

      licenseTitle: "Memloom 社区许可协议 v2.0",
      licenseSub: "发布的制品随便用，免费。只有商业使用源码才需要付费。",
      licenseRail: "制品与源码分开授权，这条界线就是全部规则。",
      licFreeTag: "[ 免费 ]",
      licFreeTitle: "免费 —— 无需授权",
      licFreeBody: "使用我们发布的制品（npm 包、GitHub Release 离线包、插件包）做任何事都免费。个人使用、教学、科研与非营利组织如此；公司内部系统、生产环境部署、交付客户项目、以及在其之上构建商业产品，同样如此。无需申请、无需付费、无需联系我们。",
      licPaidTag: "[ 付费 ]",
      licPaidTitle: "付费 —— 需要商业授权",
      licPaidBody: "使用源码进行商业活动：为商业目的 fork 或改造源码、再分发改造后的源码、把闭源改造版当作自有产品发布、或基于源码提供收费托管与打包服务。",
      licAttr: "强制署名 —— 保留 LICENSE 文件，并在至少两处显著位置注明原作者与上游仓库。",
      readLicense: "阅读完整协议",
      requestLicense: "申请商业授权",

      sponsorTitle: "社群与赞助支持",
      sponsorSub: "完全自愿的赞助、知识星球进阶社群，以及作者的直连渠道。",

      patronStripK: "赞助",
      patronStripAria: "本项目的赞助商",
      patronStripLinkAria: "赞助链接：在新标签页打开赞助商",
      patronStripMore: "全部赞助商",
      patronStripCloseAria: "隐藏顶部赞助横幅",
      patronBadge: "赞助",
      patronsTitle: "赞助商与推荐工具",
      patronsSub: "让这个项目能继续跑下去的工具。我们只挂自己真在用的东西，不接受买断好评。",
      patronsRailV: "赞助商",
      patronsRailNote: "每季度一个名额。不挂统计像素、不捆绑安装包、不编造「深度合作」。",
      patronPolicyTitle: "这里的赞助规则",
      patronCtaBtn: "咨询赞助位",
      patronRestore: "重新显示顶部横幅",
      patronVisit: "打开 {name}（赞助链接）",
      sponsorCardPill: "[ 完全自愿 ]",
      sponsorCardTitle: "自愿赞助作者",
      sponsorCardDesc: "完全自愿，它不会改变许可协议已经给你的任何权利。",
      sponsorWechat: "微信赞助", sponsorAlipay: "支付宝赞助",
      qrZoomHint: "微信扫码 · 点击放大",
      qrZoomHintAli: "支付宝扫码 · 点击放大",
      qrZoomHintZsxq: "微信扫码加入 · 点击放大",
      planetCommunityName: "枫琳agent社群",
      planetPill: "¥99 / 年",
      planetTitle: "知识星球",
      planetDesc: "给认真用 Agent 交付的开发者：模板、深度拆解与直接答疑。",
      planetPerk1: "专属技能包与配置模板",
      planetPerk2: "深度实战案例拆解",
      planetPerk3: "社群专家 1v1 答疑",
      planetPerk4: "新功能优先体验",
      planetCta: "加入知识星球",
      oaPill: "[ 公众号 ]",
      oaTitle: "鸿枫技术栈",
      oaDesc: "AI 编码工程笔记、Memloom 与 SCALE 的版本动态，以及真实项目的架构拆解。",
      oaBrand: "鸿枫技术栈",
      qrZoomHintOa: "微信扫码关注 · 点击放大",
      kbPill: "[ 知识库 ]",
      kbTitle: "Agent OS 知识与工程化治理",
      kbDesc: "一份持续更新的公开知识库：Agent OS 蓝图、落地实践、记忆与上下文策略、评测方法、开源项目推荐与模型排行。",
      kbCta: "打开知识库",
      contribPill: "[ 贡献者 ]",
      contribTitle: "贡献者",
      contribDesc: "参与塑造 Memloom 的维护者与社区贡献者。",
      contribRoleMaintainer: "核心作者 / 维护者",
      contribRoleMfkscq: "社区贡献者 · 原文溯源灵感（PR #1）",
      contactEmail: "邮箱（商业授权）", contactWechat: "作者微信（点击复制）",
      contactPersonalQq: "作者 QQ（点击复制）", contactSite: "作者官网",
      contactQq: "QQ 技术交流群", contactPlanet: "知识星球",
      contactX: "X (Twitter)", contactBilibili: "哔哩哔哩",
      qqNote: "QQ 群仅限技术交流。商业授权与支持请走邮箱、官网，或直接联系作者微信（mapleCx330）/ QQ（2496155694）。",

      learnTitle: "教程",
      learnSub: "三步跑通第一次召回，再用五个真实场景按需取用可复制命令。",
      learnRail: "每节都有前置条件、命令、预期结果与回滚方式。",
      learnFull: "阅读完整教程",
      learnStep: "步骤", learnOpen: "在站内打开",

      searchKicker: "检索站内文档",
      searchAria: "检索站内文档",
      searchPlaceholder: "搜索教程、FAQ、路线图、更新日志…",
      searchClear: "清空搜索",
      searchPlatform: "平台",
      searchVersion: "版本",
      searchAll: "全部",
      searchReset: "重置筛选",
      searchIdle: "输入关键词，或选择平台 / 版本，在 {docs} 篇文档的 {sections} 个段落中检索。",
      searchStatus: "找到 {count} 条匹配，来自 {docs} 篇文档",
      searchMore: "仅显示前 {shown} 条，共 {total} 条 —— 补充关键词可缩小范围。",
      searchEmpty: "没有找到与“{query}”匹配的内容。可换一个更短的关键词，或重置筛选。",
      searchEmptyFilter: "当前筛选条件下没有匹配内容。",

      searchOpen: "搜索",
      searchOpenAria: "搜索整站",
      searchOpenShortcut: "搜索整站（Ctrl+K 或 /）",
      searchGlobalLabel: "搜索整站",
      searchGlobalPlaceholder: "区块、文档、命令、更新日志…",
      searchScopeAria: "搜索范围",
      searchScopeAll: "全部",
      searchScopePage: "本页区块",
      searchScopeDocs: "站内文档",
      searchCloseAria: "关闭搜索",
      searchKeysHint: "↑↓ 选择 · Enter 打开 · Esc 关闭",
      searchAdvanced: "平台与版本筛选",
      searchSectionGroup: "本页区块",
      searchDocsGroup: "文档内容",
      searchIdleGlobal: "可检索本页 {sections} 个区块与 {docs} 篇文档，结果就在此处打开。",
      searchStatusGlobal: "{sections} 个区块 · {docs} 条文档段落",
      searchNoHits: "没有找到与“{query}”匹配的内容，可换一个更短的关键词。",
      searchSectionMeta: "跳转到区块",
      docOpen: "在站内阅读", docIndex: "文档目录", docGithub: "查看 GitHub 原文",
      docCloseAria: "关闭阅读器", docEmpty: "本地清单中没有这篇文档。",

      faqTitle: "常见问题",
      faqSub: "安装前后最常被问到的问题。",
      faqRail: "答案来自 docs/guides.js，完整版可在阅读器中查看。",
      faqFull: "阅读完整 FAQ",

      guestbookTitle: "留言板",
      guestbookSub: "留言来自公开的 GitHub Issues —— 在这里读，在那里发。",
      guestbookRail: "没有伪造的种子留言：在 GitHub 提交之前，页面不会显示任何内容。",
      guestTarget: "留言来源", guestTargetAria: "留言来源",
      guestNick: "昵称（可留空）", guestNickPlaceholder: "匿名", guestNickAria: "昵称，可留空",
      guestMessage: "留言内容", guestMessagePlaceholder: "想说点什么？", guestMessageAria: "留言内容",
      guestSubmit: "打开 GitHub 预填页面", guestRefresh: "刷新留言",
      guestDisclosure: "提交后会打开 GitHub 预填页面。只有在 GitHub 上提交后留言才会公开；回来点刷新即可看到。",
      guestGithub: "打开 GitHub Issues", guestLoading: "正在从 GitHub Issues 加载留言…",
      guestEmpty: "还没有留言，欢迎去 GitHub 留下第一条。",
      guestError: "无法加载 GitHub Issues（离线、限流或被拦截）。请直接打开 GitHub 阅读与留言。",
      guestRetry: "重试", guestCount: "条留言", guestErrorEmpty: "请先写下留言内容。",

      pulseGroup: "实时计数",
      pulseOnline: "当前在线",
      pulseToday: "今日访客",
      pulseSitePv: "全站访问", pulseSiteUv: "访客数",
      pulseStars: "GitHub Star",
      pulseNote: "匿名实时访问统计 · 仅聚合统计，不采集个人信息",
      pulseMirror: "访问计数只在 memloom.hongmaple.top 统计",
      pulseUnavailable: "统计暂不可用",

      footerNote: "本地优先的分层认知与程序性记忆 OS。由 鸿枫 (hongmaple) 构建。",
      footerLicense: "Memloom 社区许可协议 v2.0",
      footerPlanet: "知识星球",
      heroSiteFooter: "作者官网",
      siteEntriesLabel: "站点入口",
      sitePrimaryTag: "主站", sitePrimaryLabel: "Cloudflare 主站",
      siteMirrorTag: "镜像", siteMirrorLabel: "GitHub Pages 镜像",
      jumpNav: "快速上到顶 / 快速下到底",
      jumpTop: "顶部", jumpBottom: "底部",
      jumpTopAria: "快速回到页面顶部", jumpBottomAria: "快速直达页面底部",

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
      extraNpx: "提示：在交互终端直接运行 memloom setup 会自动扫描本机 12 个 Agent 并开启勾选向导；脚本或 CI 中加 --yes 自动以纯 JSON 输出。",
      extraNpm: "提示：全局安装将 memloom / memloom-mcp / memloom-hook 加入 PATH；DSH / OpenCode / Magpie 同时提供独立作用域 npm 插件包。",
      extraGhOffline: "完全离线可用：从 GitHub Releases 下载 ZIP、SHA256SUMS.txt 与 manifest.json（或本地 npm run package:release）即可无网安装；安装前会按清单校验大小与 SHA-256，无参数运行脚本会打开编号多选菜单。",
      extraGhOnline: "在交互终端无参数运行 install.ps1 / install.sh 会自动扫描本机已装 Agent 并弹出编号菜单；传入 -Yes / --yes 可静默自动安装。",
      extraSource: "源码构建将编译核心引擎、单文件 Preact Studio v5.8 与全部 8 个自包含平台插件包。"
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
    docSlug: "",
    docReturnHash: "",
    docReturnY: 0,
    searchQuery: "",
    searchPlatform: "all",
    searchVersion: "all",
    patronIdx: 0,
    siteSearchQuery: "",
    siteSearchScope: "all",
    siteSearchIndex: -1,
    siteSearchItems: [],
    siteSearchReturnFocus: null,
    opts: {
      npxWizard: true,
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

    var cards = document.querySelectorAll("#galleryGrid .shot");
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
      var thumbEl = document.querySelector('#galleryGrid .shot[data-shot="' + state.shotIdx + '"] img');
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
    var cards = document.querySelectorAll("#galleryGrid .shot");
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

    var qrCards = document.querySelectorAll("#community .qr-card");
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
      if (e.key === "Escape") {
        // 灯箱是更上层的模态：吞掉这次 Esc，避免连带关闭下层的文档阅读器。
        e.stopImmediatePropagation();
        closeLightbox();
      }
      else if (e.key === "ArrowLeft" && state.lbMode === "gallery") { renderShot(state.shotIdx - 1); openLightbox("gallery"); }
      else if (e.key === "ArrowRight" && state.lbMode === "gallery") { renderShot(state.shotIdx + 1); openLightbox("gallery"); }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Version auto-sync ([data-version] & [data-copy-template])          */
  /* ------------------------------------------------------------------ */
  function applyVersionPlaceholders() {
    var nodes = document.querySelectorAll("[data-version]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var mode = (el.getAttribute("data-version") || "tag").toLowerCase();
      if (mode === "clean") {
        el.textContent = VERSION_CLEAN;
      } else if (mode === "template") {
        var tpl = el.getAttribute("data-version-template") || "";
        el.textContent = tpl.replace(/\{tag\}/g, VERSION_TAG).replace(/\{clean\}/g, VERSION_CLEAN);
      } else {
        el.textContent = VERSION_TAG;
      }
    }

    var copyNodes = document.querySelectorAll("[data-copy-template]");
    for (var j = 0; j < copyNodes.length; j++) {
      var btn = copyNodes[j];
      var copyTpl = btn.getAttribute("data-copy-template") || "";
      btn.setAttribute(
        "data-copy",
        copyTpl.replace(/\{tag\}/g, VERSION_TAG).replace(/\{clean\}/g, VERSION_CLEAN)
      );
    }

    document.title =
      state.lang === "zh"
        ? "Memloom " + VERSION_TAG + " — 分层认知与程序性记忆 OS"
        : "Memloom " + VERSION_TAG + " — Tiered Cognitive & Procedural Memory OS";

    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", "Memloom " + VERSION_TAG);
  }

  /* ------------------------------------------------------------------ */
  /* Roadmap + Changelog (data: docs/releases.js)                       */
  /* ------------------------------------------------------------------ */
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function renderReleases() {
    var data = (typeof window !== "undefined" && window.MEMLOOM_RELEASES) || null;
    var dict = I18N[state.lang];
    var isZh = state.lang === "zh";

    var roadmapRoot = document.getElementById("roadmapList");
    if (roadmapRoot) {
      roadmapRoot.textContent = "";
      var phases = data && Array.isArray(data.roadmap) ? data.roadmap : [];
      var delivered = data && Array.isArray(data.delivered) ? data.delivered : [];
      if (delivered.length) {
        var doneCard = el("article", "phase phase-done");
        var doneHead = el("div", "phase-head");
        doneHead.appendChild(el("span", "mono phase-tag", dict.rmDelivered));
        doneHead.appendChild(el("h3", "phase-title", dict.rmDeliveredTitle));
        doneHead.appendChild(el("span", "mono phase-scope", dict.rmDeliveredScope));
        doneCard.appendChild(doneHead);
        var doneList = el("ul", "phase-items");
        for (var d = 0; d < delivered.length; d++) {
          var doneEntry = delivered[d];
          var doneItem = el("li");
          doneItem.appendChild(el("span", "mono phase-dot", "✓"));
          var doneText = el("span", "phase-text");
          doneText.appendChild(el("strong", "phase-done-title", isZh ? doneEntry.titleZh : doneEntry.titleEn));
          var doneNote = isZh ? doneEntry.noteZh : doneEntry.noteEn;
          if (doneNote) doneText.appendChild(el("span", "phase-note", doneNote));
          doneItem.appendChild(doneText);
          doneList.appendChild(doneItem);
        }
        doneCard.appendChild(doneList);
        roadmapRoot.appendChild(doneCard);
      }
      if (phases.length === 0) {
        roadmapRoot.appendChild(el("p", "note mono", dict.rmEmpty));
      } else {
        for (var i = 0; i < phases.length; i++) {
          var phase = phases[i];
          var card = el("article", "phase phase-" + (phase.status || "next"));
          var head = el("div", "phase-head");
          var statusLabel =
            phase.status === "now" ? dict.rmNow : (phase.status === "next" ? dict.rmNext : dict.rmLater);
          head.appendChild(el("span", "mono phase-tag", statusLabel));
          head.appendChild(el("h3", "phase-title", isZh ? phase.titleZh : phase.titleEn));
          head.appendChild(el("span", "mono phase-scope", isZh ? phase.scopeZh : phase.scopeEn));
          card.appendChild(head);

          var list = el("ul", "phase-items");
          var items = phase.items || [];
          for (var j = 0; j < items.length; j++) {
            var li = el("li");
            var num = j + 1;
            li.appendChild(el("span", "mono phase-dot", num < 10 ? "0" + num : String(num)));
            li.appendChild(el("span", "phase-text", isZh ? items[j].zh : items[j].en));
            list.appendChild(li);
          }
          card.appendChild(list);
          roadmapRoot.appendChild(card);
        }
      }
    }

    var clRoot = document.getElementById("changelogList");
    if (clRoot) {
      clRoot.textContent = "";
      var entries = data && Array.isArray(data.changelog) ? data.changelog : [];
      if (entries.length === 0) {
        clRoot.appendChild(el("p", "note mono", dict.clEmpty));
      } else {
        for (var k = 0; k < entries.length; k++) {
          var entry = entries[k];
          var row = el("article", "cl-entry" + (entry.current ? " cl-current" : ""));
          var meta = el("div", "cl-meta");
          var releaseUrl = REPO + "/releases/tag/v" + entry.version;
          var ver = el("a", "cl-version mono", "v" + entry.version);
          ver.href = releaseUrl;
          ver.target = "_blank";
          ver.rel = "noopener";
          meta.appendChild(ver);
          meta.appendChild(el("span", "mono cl-date", entry.date));
          if (entry.current) meta.appendChild(el("span", "mono cl-badge", dict.clCurrent));
          row.appendChild(meta);

          var body = el("div", "cl-body");
          var ul = el("ul", "cl-items");
          var lines = (isZh ? entry.itemsZh : entry.itemsEn) || [];
          for (var m = 0; m < lines.length; m++) {
            ul.appendChild(el("li", "", lines[m]));
          }
          body.appendChild(ul);
          var link = el("a", "mono cl-link", dict.clViewRelease + " \u2192");
          link.href = releaseUrl;
          link.target = "_blank";
          link.rel = "noopener";
          body.appendChild(link);
          row.appendChild(body);
          clRoot.appendChild(row);
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Tutorials & FAQ (data: docs/guides.js)                             */
  /* ------------------------------------------------------------------ */
  function guideData() {
    return (typeof window !== "undefined" && window.MEMLOOM_GUIDES) || { learn: [], faq: [] };
  }

  function renderLearn() {
    var root = document.getElementById("learnList");
    var stepsRoot = document.getElementById("learnSteps");
    var data = guideData();
    var isZh = state.lang === "zh";
    if (stepsRoot) {
      stepsRoot.textContent = "";
      var quick = (data.learn && data.learn[0] && data.learn[0].steps) || [];
      for (var q = 0; q < Math.min(3, quick.length); q++) {
        var step = quick[q];
        var li = el("li", "learn-step");
        li.appendChild(el("span", "mono learn-step-n", dictValue("learnStep") + " " + (q + 1)));
        var box = el("div", "learn-step-body");
        box.appendChild(el("strong", "", isZh ? step.labelZh : step.labelEn));
        var cmd = el("code", "", step.command);
        var pre = el("pre", "code");
        pre.appendChild(cmd);
        box.appendChild(pre);
        var copy = el("button", "btn-copy", dictValue("copy"));
        copy.type = "button";
        copy.setAttribute("data-copy", step.command);
        copy.addEventListener("click", function (e) {
          copyText(e.currentTarget.getAttribute("data-copy") || "", e.currentTarget);
        });
        box.appendChild(copy);
        li.appendChild(box);
        stepsRoot.appendChild(li);
      }
    }
    if (!root) return;
    root.textContent = "";
    var cards = data.learn || [];
    for (var i = 0; i < cards.length; i++) {
      var cardData = cards[i];
      var card = el("article", "learn-card");
      card.appendChild(el("span", "mono learn-n", String(i + 1).padStart(2, "0")));
      card.appendChild(el("h3", "learn-title", isZh ? cardData.titleZh : cardData.titleEn));
      card.appendChild(el("p", "learn-summary", isZh ? cardData.summaryZh : cardData.summaryEn));
      var list = el("ol", "learn-card-steps");
      var steps = cardData.steps || [];
      for (var s = 0; s < steps.length; s++) {
        var item = steps[s];
        var row = el("li");
        row.appendChild(el("span", "mono", isZh ? item.labelZh : item.labelEn));
        var cmdEl = el("code", "", item.command);
        var preEl = el("pre", "code");
        preEl.appendChild(cmdEl);
        row.appendChild(preEl);
        var btn = el("button", "btn-copy", dictValue("copy"));
        btn.type = "button";
        btn.setAttribute("data-copy", item.command);
        btn.addEventListener("click", function (e) {
          copyText(e.currentTarget.getAttribute("data-copy") || "", e.currentTarget);
        });
        row.appendChild(btn);
        var note = el("p", "hint hint-dim", isZh ? item.noteZh : item.noteEn);
        row.appendChild(note);
        list.appendChild(row);
      }
      card.appendChild(list);
      var open = el("button", "btn btn-plain", dictValue("learnOpen"));
      open.type = "button";
      open.setAttribute("data-open-doc", cardData.docSlug || "tutorials");
      card.appendChild(open);
      root.appendChild(card);
    }
  }

  function renderFaq() {
    var root = document.getElementById("faqList");
    if (!root) return;
    root.textContent = "";
    var data = guideData();
    var isZh = state.lang === "zh";
    var renderer = window.MEMLOOM_DOC_RENDERER;
    var items = data.faq || [];
    for (var i = 0; i < items.length; i++) {
      var details = document.createElement("details");
      var summary = el("summary", "", isZh ? items[i].qZh : items[i].qEn);
      details.appendChild(summary);
      var answer = document.createElement("div");
      answer.className = "faq-answer";
      answer.innerHTML = renderer ? renderer.inline(isZh ? items[i].aZh : items[i].aEn, { slugForPath: slugForPath }) : (isZh ? items[i].aZh : items[i].aEn);
      details.appendChild(answer);
      root.appendChild(details);
    }
    var more = el("p", "note mono");
    var btn = el("button", "link-btn", dictValue("faqFull"));
    btn.type = "button";
    btn.setAttribute("data-open-doc", "faq");
    more.appendChild(btn);
    root.appendChild(more);
  }

  function dictValue(key) {
    var dict = I18N[state.lang] || I18N.en;
    return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  }

  /* ------------------------------------------------------------------ */
  /* Docs search (static index: docs/docs-search-index.js)              */
  /* ------------------------------------------------------------------ */
  var SEARCH_RESULT_LIMIT = 24;

  function searchData() {
    return (typeof window !== "undefined" && window.MEMLOOM_DOC_SEARCH) || { version: "", platforms: [], docs: [] };
  }

  /* 索引只带 slug / 标题；源文件名（FAQ.md）来自 docs-manifest.js，用 slug 对齐。 */
  function docSourcePath(slug) {
    var manifest = (typeof window !== "undefined" && window.MEMLOOM_DOCS) || null;
    var docs = (manifest && manifest.docs) || [];
    for (var i = 0; i < docs.length; i++) {
      if (docs[i].slug === slug) return docs[i].path || "";
    }
    return "";
  }

  function fmtDict(key, vars) {
    var text = dictValue(key);
    for (var name in vars) {
      if (Object.prototype.hasOwnProperty.call(vars, name)) {
        text = text.split("{" + name + "}").join(String(vars[name]));
      }
    }
    return text;
  }

  function searchTokens() {
    var raw = String(state.searchQuery || "").toLowerCase();
    return raw.split(/\s+/).filter(function (token) { return token.length > 0; });
  }

  function compareVersionsDesc(a, b) {
    var pa = String(a).split(".").map(Number);
    var pb = String(b).split(".").map(Number);
    var len = Math.max(pa.length, pb.length);
    for (var i = 0; i < len; i++) {
      var diff = (pb[i] || 0) - (pa[i] || 0);
      if (diff) return diff;
    }
    return 0;
  }

  function searchHighlight(text, tokens) {
    var raw = String(text || "");
    var escape = window.MEMLOOM_DOC_RENDERER ? window.MEMLOOM_DOC_RENDERER.escapeHtml : function (value) {
      return String(value == null ? "" : value)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    };
    if (!tokens.length) return escape(raw);
    var lower = raw.toLowerCase();
    var ranges = [];
    for (var t = 0; t < tokens.length; t++) {
      var token = tokens[t];
      var from = 0;
      while (token && from <= lower.length) {
        var at = lower.indexOf(token, from);
        if (at < 0) break;
        ranges.push([at, at + token.length]);
        from = at + token.length;
      }
    }
    if (!ranges.length) return escape(raw);
    ranges.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var merged = [ranges[0]];
    for (var r = 1; r < ranges.length; r++) {
      var last = merged[merged.length - 1];
      if (ranges[r][0] <= last[1]) last[1] = Math.max(last[1], ranges[r][1]);
      else merged.push(ranges[r]);
    }
    var out = "";
    var cursor = 0;
    for (var m = 0; m < merged.length; m++) {
      out += escape(raw.slice(cursor, merged[m][0]));
      out += "<mark>" + escape(raw.slice(merged[m][0], merged[m][1])) + "</mark>";
      cursor = merged[m][1];
    }
    out += escape(raw.slice(cursor));
    return out;
  }

  function searchSnippet(text, tokens) {
    var raw = String(text || "");
    var max = 190;
    if (raw.length <= max) return raw;
    var lower = raw.toLowerCase();
    var at = -1;
    for (var t = 0; t < tokens.length; t++) {
      var index = lower.indexOf(tokens[t]);
      if (index >= 0 && (at < 0 || index < at)) at = index;
    }
    var start = at > 70 ? at - 70 : 0;
    var end = Math.min(raw.length, start + max);
    if (end === raw.length) start = Math.max(0, raw.length - max);
    return (start > 0 ? "\u2026" : "") + raw.slice(start, end) + (end < raw.length ? "\u2026" : "");
  }

  function collectSearchHits() {
    var data = searchData();
    var tokens = searchTokens();
    var isZh = state.lang === "zh";
    var hits = [];
    var docs = data.docs || [];
    for (var d = 0; d < docs.length; d++) {
      var doc = docs[d];
      var title = isZh ? doc.titleZh : doc.titleEn;
      var otherTitle = isZh ? doc.titleEn : doc.titleZh;
      var titleHit = tokens.length > 0 && tokens.every(function (token) {
        return (title + " " + otherTitle + " " + doc.slug).toLowerCase().indexOf(token) >= 0;
      });
      var sections = doc.sections || [];
      for (var s = 0; s < sections.length; s++) {
        var sec = sections[s];
        if (state.searchPlatform !== "all" && (sec.platforms || []).indexOf(state.searchPlatform) < 0) continue;
        if (state.searchVersion !== "all" && (sec.versions || []).indexOf(state.searchVersion) < 0) continue;
        var headingLower = String(sec.heading || "").toLowerCase();
        var textLower = String(sec.text || "").toLowerCase();
        var score = 0;
        var matched = true;
        for (var t = 0; t < tokens.length; t++) {
          var token = tokens[t];
          var inHeading = headingLower.indexOf(token) >= 0;
          var inText = textLower.indexOf(token) >= 0;
          if (!inHeading && !inText) { matched = false; break; }
          if (inHeading) score += 6;
          if (inText) score += 1;
        }
        if (tokens.length && !matched) continue;
        if (tokens.length) {
          if (titleHit) score += 3;
          var from = 0;
          for (var n = 0; n < 3; n++) {
            var pos = textLower.indexOf(tokens[0], from);
            if (pos < 0) break;
            score += 1;
            from = pos + tokens[0].length;
          }
        }
        hits.push({ doc: doc, sec: sec, score: score });
      }
    }
    if (tokens.length) {
      hits.sort(function (a, b) {
        return b.score - a.score ||
          a.doc.slug.localeCompare(b.doc.slug) ||
          (a.sec.headingIndex || 0) - (b.sec.headingIndex || 0);
      });
    }
    return hits;
  }

  function searchChip(label, attr, value, active) {
    var chip = el("button", "chip", label);
    chip.type = "button";
    chip.setAttribute(attr, value);
    chip.setAttribute("aria-pressed", active ? "true" : "false");
    if (active) chip.classList.add("active");
    return chip;
  }

  function syncSearchChips() {
    var root = document.getElementById("docSearch");
    if (!root) return;
    var platformChips = root.querySelectorAll("#docSearchPlatforms [data-search-platform]");
    for (var i = 0; i < platformChips.length; i++) {
      var pActive = platformChips[i].getAttribute("data-search-platform") === state.searchPlatform;
      platformChips[i].classList.toggle("active", pActive);
      platformChips[i].setAttribute("aria-pressed", pActive ? "true" : "false");
    }
    var versionChips = root.querySelectorAll("#docSearchVersions [data-search-version]");
    for (var j = 0; j < versionChips.length; j++) {
      var vActive = versionChips[j].getAttribute("data-search-version") === state.searchVersion;
      versionChips[j].classList.toggle("active", vActive);
      versionChips[j].setAttribute("aria-pressed", vActive ? "true" : "false");
    }
  }

  function renderDocSearch() {
    var root = document.getElementById("docSearch");
    if (!root) return;
    var data = searchData();
    var platforms = data.platforms || [];
    var platformIds = platforms.map(function (platform) { return platform.id; });
    if (state.searchPlatform !== "all" && platformIds.indexOf(state.searchPlatform) < 0) state.searchPlatform = "all";

    var versionCounts = {};
    var docs = data.docs || [];
    for (var d = 0; d < docs.length; d++) {
      var sections = docs[d].sections || [];
      for (var s = 0; s < sections.length; s++) {
        var versions = sections[s].versions || [];
        for (var v = 0; v < versions.length; v++) {
          versionCounts[versions[v]] = (versionCounts[versions[v]] || 0) + 1;
        }
      }
    }
    var versionList = Object.keys(versionCounts).sort(compareVersionsDesc);

    var platformsRoot = document.getElementById("docSearchPlatforms");
    if (platformsRoot) {
      platformsRoot.textContent = "";
      platformsRoot.appendChild(searchChip(dictValue("searchAll"), "data-search-platform", "all", state.searchPlatform === "all"));
      for (var p = 0; p < platforms.length; p++) {
        platformsRoot.appendChild(
          searchChip(platforms[p].label, "data-search-platform", platforms[p].id, state.searchPlatform === platforms[p].id)
        );
      }
    }
    var versionsRoot = document.getElementById("docSearchVersions");
    var versionGroup = document.getElementById("docSearchVersionGroup");
    if (versionsRoot) {
      versionsRoot.textContent = "";
      if (versionGroup) versionGroup.hidden = versionList.length === 0;
      if (versionList.length) {
        versionsRoot.appendChild(searchChip(dictValue("searchAll"), "data-search-version", "all", state.searchVersion === "all"));
        for (var k = 0; k < versionList.length; k++) {
          versionsRoot.appendChild(
            searchChip(versionList[k], "data-search-version", versionList[k], state.searchVersion === versionList[k])
          );
        }
      }
    }
    if (!versionCounts[state.searchVersion]) state.searchVersion = "all";
    var input = document.getElementById("docSearchInput");
    if (input && input.value !== state.searchQuery) input.value = state.searchQuery;
    var clear = document.getElementById("docSearchClear");
    if (clear) clear.hidden = !state.searchQuery;
    updateDocSearch();
  }

  function updateDocSearch() {
    var root = document.getElementById("docSearch");
    var results = document.getElementById("docSearchResults");
    var status = document.getElementById("docSearchStatus");
    var reset = document.getElementById("docSearchReset");
    if (!root || !results) return;
    var data = searchData();
    var tokens = searchTokens();
    var isZh = state.lang === "zh";
    var filtering = state.searchPlatform !== "all" || state.searchVersion !== "all";
    var active = tokens.length > 0 || filtering;

    if (reset) reset.hidden = !active;
    results.textContent = "";

    if (!active) {
      root.setAttribute("data-state", "idle");
      results.setAttribute("data-state", "idle");
      var totalSections = 0;
      var docs = data.docs || [];
      for (var d = 0; d < docs.length; d++) totalSections += (docs[d].sections || []).length;
      if (status) {
        status.hidden = false;
        status.textContent = fmtDict("searchIdle", { sections: totalSections, docs: docs.length });
      }
      return;
    }

    var hits = collectSearchHits();
    if (!hits.length) {
      root.setAttribute("data-state", "empty");
      results.setAttribute("data-state", "empty");
      if (status) {
        status.hidden = false;
        status.textContent = tokens.length
          ? fmtDict("searchEmpty", { query: String(state.searchQuery || "").trim() })
          : dictValue("searchEmptyFilter");
      }
      return;
    }

    root.setAttribute("data-state", "ready");
    results.setAttribute("data-state", "ready");
    var shown = hits.slice(0, SEARCH_RESULT_LIMIT);
    var hitDocs = {};
    for (var h = 0; h < hits.length; h++) hitDocs[hits[h].doc.slug] = true;
    var docCount = Object.keys(hitDocs).length;
    var statusText = fmtDict("searchStatus", { count: hits.length, docs: docCount });
    if (hits.length > shown.length) statusText += " " + fmtDict("searchMore", { shown: shown.length, total: hits.length });
    if (status) {
      status.hidden = false;
      status.textContent = statusText;
    }

    var labelById = {};
    var platforms = data.platforms || [];
    for (var pl = 0; pl < platforms.length; pl++) labelById[platforms[pl].id] = platforms[pl].label;

    for (var i = 0; i < shown.length; i++) {
      var hit = shown[i];
      var doc = hit.doc;
      var sec = hit.sec;
      var link = el("a", "doc-hit");
      link.href = "#doc/" + doc.slug + "~" + sec.headingIndex;
      link.setAttribute("data-hit-slug", doc.slug);
      link.setAttribute("data-hit-index", String(sec.headingIndex));
      link.setAttribute("data-hit-platforms", (sec.platforms || []).join(","));
      link.setAttribute("data-hit-versions", (sec.versions || []).join(","));
      link.appendChild(el("span", "mono doc-hit-doc", isZh ? doc.titleZh : doc.titleEn));
      var title = el("strong", "doc-hit-title");
      title.innerHTML = searchHighlight(sec.heading || (isZh ? doc.titleZh : doc.titleEn), tokens);
      link.appendChild(title);
      var snippet = el("span", "doc-hit-snippet");
      snippet.innerHTML = searchHighlight(searchSnippet(sec.text, tokens), tokens);
      link.appendChild(snippet);
      var meta = [];
      var secPlatforms = sec.platforms || [];
      for (var sp = 0; sp < Math.min(3, secPlatforms.length); sp++) {
        if (labelById[secPlatforms[sp]]) meta.push(labelById[secPlatforms[sp]]);
      }
      if (secPlatforms.length > 3) meta.push("+" + (secPlatforms.length - 3));
      if (state.searchVersion !== "all") meta.push("v" + state.searchVersion);
      var secVersions = sec.versions || [];
      if (meta.length === 0 && secVersions.length) meta.push("v" + secVersions[0]);
      if (meta.length) link.appendChild(el("span", "mono doc-hit-meta", meta.join(" \u00b7 ")));
      results.appendChild(link);
    }
  }

  function bindDocSearch() {
    var input = document.getElementById("docSearchInput");
    var clear = document.getElementById("docSearchClear");
    var reset = document.getElementById("docSearchReset");
    var results = document.getElementById("docSearchResults");
    var platformsRoot = document.getElementById("docSearchPlatforms");
    var versionsRoot = document.getElementById("docSearchVersions");
    var timer = null;

    function scheduleUpdate() {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        timer = null;
        updateDocSearch();
      }, 110);
    }

    if (input) {
      input.value = state.searchQuery;
      input.addEventListener("input", function () {
        state.searchQuery = input.value || "";
        if (clear) clear.hidden = !state.searchQuery;
        scheduleUpdate();
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && input.value) {
          e.stopPropagation();
          input.value = "";
          state.searchQuery = "";
          if (clear) clear.hidden = true;
          updateDocSearch();
          return;
        }
        if (e.key === "Enter") {
          var first = results ? results.querySelector("[data-hit-slug]") : null;
          if (first) {
            e.preventDefault();
            openDoc(first.getAttribute("data-hit-slug"), true, parseInt(first.getAttribute("data-hit-index"), 10));
          }
        }
      });
    }
    if (clear) {
      clear.addEventListener("click", function () {
        state.searchQuery = "";
        if (input) { input.value = ""; input.focus(); }
        clear.hidden = true;
        updateDocSearch();
      });
    }
    if (reset) {
      reset.addEventListener("click", function () {
        state.searchQuery = "";
        state.searchPlatform = "all";
        state.searchVersion = "all";
        if (input) input.value = "";
        if (clear) clear.hidden = true;
        renderDocSearch();
      });
    }
    if (platformsRoot) {
      platformsRoot.addEventListener("click", function (e) {
        var chip = e.target && e.target.closest ? e.target.closest("[data-search-platform]") : null;
        if (!chip) return;
        state.searchPlatform = chip.getAttribute("data-search-platform");
        syncSearchChips();
        updateDocSearch();
      });
    }
    if (versionsRoot) {
      versionsRoot.addEventListener("click", function (e) {
        var chip = e.target && e.target.closest ? e.target.closest("[data-search-version]") : null;
        if (!chip) return;
        state.searchVersion = chip.getAttribute("data-search-version");
        syncSearchChips();
        updateDocSearch();
      });
    }
    if (results) {
      results.addEventListener("click", function (e) {
        var link = e.target && e.target.closest ? e.target.closest("a[data-hit-slug]") : null;
        if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openDoc(link.getAttribute("data-hit-slug"), true, parseInt(link.getAttribute("data-hit-index"), 10));
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Global site search palette (on-page sections + static doc index)    */
  /* ------------------------------------------------------------------ */
  var SITE_SEARCH_LIMIT = 8;
  var siteSectionCache = null;

  function sectionIndex() {
    if (siteSectionCache && siteSectionCache.length) return siteSectionCache;
    var nodes = document.querySelectorAll("main section.sec");
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!node.id) continue;
      var titleEl = node.querySelector(".sec-title");
      var noteEl = node.querySelector(".sec-note");
      var title = titleEl ? String(titleEl.textContent || "").replace(/\s+/g, " ").trim() : node.id;
      var note = noteEl ? String(noteEl.textContent || "").replace(/\s+/g, " ").trim() : "";
      list.push({
        id: node.id,
        title: title,
        note: note,
        haystack: [title, note, node.id, (node.getAttribute("id") || "").replace(/-/g, " ")].join(" ").toLowerCase(),
        titleLower: title.toLowerCase()
      });
    }
    siteSectionCache = list;
    return list;
  }

  function collectSectionHits(tokens) {
    var sections = sectionIndex();
    var hits = [];
    for (var i = 0; i < sections.length; i++) {
      var sec = sections[i];
      var score = 0;
      var matched = true;
      for (var t = 0; t < tokens.length; t++) {
        var token = tokens[t];
        if (sec.haystack.indexOf(token) < 0) { matched = false; break; }
        score += sec.titleLower.indexOf(token) >= 0 ? 8 : 2;
      }
      if (!matched) continue;
      hits.push({ sec: sec, score: score });
    }
    hits.sort(function (a, b) { return b.score - a.score; });
    return hits;
  }

  /** 与 #learn 的检索共用同一份静态索引，但不受平台 / 版本筛选影响。 */
  function collectDocHits(tokens) {
    var data = searchData();
    var docs = data.docs || [];
    var hits = [];
    for (var d = 0; d < docs.length; d++) {
      var doc = docs[d];
      var sections = doc.sections || [];
      for (var s = 0; s < sections.length; s++) {
        var sec = sections[s];
        var headingLower = String(sec.heading || "").toLowerCase();
        var textLower = String(sec.text || "").toLowerCase();
        var score = 0;
        var matched = true;
        for (var t = 0; t < tokens.length; t++) {
          var token = tokens[t];
          var inHeading = headingLower.indexOf(token) >= 0;
          var inText = textLower.indexOf(token) >= 0;
          if (!inHeading && !inText) { matched = false; break; }
          score += inHeading ? 6 : 1;
        }
        if (!matched) continue;
        hits.push({ doc: doc, sec: sec, score: score });
      }
    }
    hits.sort(function (a, b) {
      return b.score - a.score ||
        a.doc.slug.localeCompare(b.doc.slug) ||
        (a.sec.headingIndex || 0) - (b.sec.headingIndex || 0);
    });
    return hits;
  }

  function renderSiteSearchScopes() {
    var root = document.getElementById("siteSearchScopes");
    if (!root) return;
    var scopes = [
      { id: "all", label: dictValue("searchScopeAll") },
      { id: "page", label: dictValue("searchScopePage") },
      { id: "docs", label: dictValue("searchScopeDocs") }
    ];
    var current = state.siteSearchScope || "all";
    root.textContent = "";
    for (var i = 0; i < scopes.length; i++) {
      var chip = el("button", "chip", scopes[i].label);
      chip.type = "button";
      chip.setAttribute("data-site-scope", scopes[i].id);
      var active = current === scopes[i].id;
      chip.setAttribute("aria-pressed", active ? "true" : "false");
      if (active) chip.classList.add("active");
      root.appendChild(chip);
    }
  }

  function siteSearchRow(kind, payload, tokens) {
    var isZh = state.lang === "zh";
    var row = el("button", "site-search-result");
    row.type = "button";
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");
    row.id = "siteSearchOption" + (state.siteSearchItems.length + 1);
    row.setAttribute("data-result", kind);

    var titleText = "";
    var noteText = "";
    var metaText = "";
    if (kind === "section") {
      titleText = payload.sec.title;
      noteText = payload.sec.note;
      metaText = "#" + payload.sec.id;
    } else {
      var doc = payload.doc;
      var sec = payload.sec;
      titleText = sec.heading || (isZh ? doc.titleZh : doc.titleEn);
      noteText = searchSnippet(sec.text, tokens);
      metaText = isZh ? doc.titleZh : doc.titleEn;
      var sourcePath = docSourcePath(doc.slug);
      if (sourcePath) metaText += " \u00b7 " + sourcePath;
    }

    var title = el("span", "site-search-result-title");
    title.innerHTML = searchHighlight(titleText, tokens);
    row.appendChild(title);
    if (noteText) {
      var note = el("span", "site-search-result-note");
      note.innerHTML = searchHighlight(noteText, tokens);
      row.appendChild(note);
    }
    if (metaText) row.appendChild(el("span", "mono site-search-result-meta", metaText));

    row.addEventListener("click", function () {
      // 用站内跳转代替"关闭后回焦"，避免焦点抢走滚动目标。
      state.siteSearchReturnFocus = null;
      closeSiteSearch();
      if (kind === "section") goToSection(payload.sec.id);
      else openDoc(payload.doc.slug, true, payload.sec.headingIndex);
    });
    return row;
  }

  function renderSiteSearch() {
    var root = document.getElementById("siteSearch");
    var results = document.getElementById("siteSearchResults");
    var status = document.getElementById("siteSearchStatus");
    var clear = document.getElementById("siteSearchClear");
    if (!root || !results) return;

    renderSiteSearchScopes();
    var query = String(state.siteSearchQuery || "").trim();
    var tokens = query.toLowerCase().split(/\s+/).filter(function (token) { return token.length > 0; });
    if (clear) clear.hidden = !query;

    results.textContent = "";
    state.siteSearchItems = [];
    state.siteSearchIndex = -1;
    var input = document.getElementById("siteSearchInput");
    if (input) input.removeAttribute("aria-activedescendant");

    if (!tokens.length) {
      results.setAttribute("data-state", "idle");
      if (status) status.textContent = fmtDict("searchIdleGlobal", { sections: sectionIndex().length, docs: (searchData().docs || []).length });
      return;
    }

    var scope = state.siteSearchScope || "all";
    var sectionHits = scope === "docs" ? [] : collectSectionHits(tokens);
    var docHits = scope === "page" ? [] : collectDocHits(tokens);
    var total = sectionHits.length + docHits.length;
    results.setAttribute("data-state", total ? "ready" : "empty");
    if (status) {
      status.textContent = total
        ? fmtDict("searchStatusGlobal", { sections: sectionHits.length, docs: docHits.length })
        : fmtDict("searchNoHits", { query: query });
    }
    if (!total) return;

    function addGroup(labelKey, hits, kind) {
      if (!hits.length) return;
      results.appendChild(el("p", "mono site-search-group", dictValue(labelKey)));
      for (var i = 0; i < hits.length; i++) {
        var row = siteSearchRow(kind, hits[i], tokens);
        results.appendChild(row);
        state.siteSearchItems.push(row);
      }
    }
    addGroup("searchSectionGroup", sectionHits.slice(0, SITE_SEARCH_LIMIT), "section");
    addGroup("searchDocsGroup", docHits.slice(0, SITE_SEARCH_LIMIT + 4), "doc");
  }

  function setSiteSearchSelection(index) {
    var items = state.siteSearchItems || [];
    if (!items.length) return;
    if (index < 0) index = items.length - 1;
    if (index >= items.length) index = 0;
    state.siteSearchIndex = index;
    var input = document.getElementById("siteSearchInput");
    for (var i = 0; i < items.length; i++) {
      var active = i === index;
      items[i].classList.toggle("is-active", active);
      items[i].setAttribute("aria-selected", active ? "true" : "false");
      if (active) {
        if (input) input.setAttribute("aria-activedescendant", items[i].id);
        try { items[i].scrollIntoView({ block: "nearest" }); } catch (e) { /* noop */ }
      }
    }
  }

  function activateSiteSearchSelection() {
    var items = state.siteSearchItems || [];
    if (!items.length) return;
    var index = state.siteSearchIndex >= 0 ? state.siteSearchIndex : 0;
    items[index].click();
  }

  function goToSection(id) {
    var target = document.getElementById(id);
    if (!target) return;
    try { history.replaceState(null, "", "#" + id); } catch (e) { /* file:// */ }
    target.scrollIntoView({ behavior: motionAllowed() ? "smooth" : "auto", block: "start" });
    var heading = target.querySelector(".sec-title");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      try { heading.focus({ preventScroll: true }); } catch (e) { heading.focus(); }
    }
  }

  function openSiteSearch() {
    var root = document.getElementById("siteSearch");
    if (!root) return;
    state.siteSearchReturnFocus = document.activeElement;
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
    document.body.classList.add("search-open");
    var openBtn = document.getElementById("siteSearchOpen");
    if (openBtn) openBtn.setAttribute("aria-expanded", "true");
    var input = document.getElementById("siteSearchInput");
    renderSiteSearch();
    if (input) {
      input.value = state.siteSearchQuery;
      input.focus();
      input.select();
    }
  }

  function closeSiteSearch() {
    var root = document.getElementById("siteSearch");
    if (!root || !root.classList.contains("open")) return;
    root.classList.remove("open");
    root.setAttribute("aria-hidden", "true");
    document.body.classList.remove("search-open");
    var openBtn = document.getElementById("siteSearchOpen");
    if (openBtn) openBtn.setAttribute("aria-expanded", "false");
    var back = state.siteSearchReturnFocus;
    state.siteSearchReturnFocus = null;
    if (back && typeof back.focus === "function") {
      try { back.focus({ preventScroll: true }); } catch (e) { back.focus(); }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 顶栏二级菜单：主栏 6 个入口 + More 面板（全站目录）                   */
  /* 断点内主栏链接整体收起，面板是唯一入口，所以不会出现"菜单看不到"。      */
  /* ------------------------------------------------------------------ */
  function bindNavMenu() {
    var btn = document.getElementById("navMore");
    var menu = document.getElementById("navMenu");
    if (!btn || !menu) return;

    function links() {
      return Array.prototype.slice.call(menu.querySelectorAll("a[href]"));
    }

    function open() {
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    }

    function close(restoreFocus) {
      if (menu.hidden) return;
      var inside = menu.contains(document.activeElement);
      menu.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      if (restoreFocus && inside) {
        try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
      }
    }

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (menu.hidden) open();
      else close(true);
    });

    btn.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          open();
          var first = links()[0];
          if (first) first.focus();
        }
      } else if (e.key === "Escape") {
        close(false);
      }
    });

    // 链接点击后立刻收起，但不回抢焦点，让 #hash 的滚动与锚点高亮照常生效。
    menu.addEventListener("click", function (e) {
      var hit = e.target && e.target.closest ? e.target.closest("a") : null;
      if (hit) close(false);
    });

    menu.addEventListener("keydown", function (e) {
      var items = links();
      var index = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown" && index > -1) {
        e.preventDefault();
        (items[index + 1] || items[0]).focus();
      } else if (e.key === "ArrowUp" && index > -1) {
        e.preventDefault();
        (items[index - 1] || items[items.length - 1]).focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      }
    });

    document.addEventListener("click", function (e) {
      if (menu.hidden) return;
      if (menu.contains(e.target) || btn.contains(e.target)) return;
      close(false);
    });

    window.addEventListener("hashchange", function () { close(false); });

    // 跨过断点时收起：否则面板会停在一个已经不存在的布局上下文里。
    var wide = window.matchMedia ? window.matchMedia("(min-width: 1001px)") : null;
    if (wide && wide.addEventListener) wide.addEventListener("change", function () { close(false); });
  }

  function bindSiteSearch() {
    var root = document.getElementById("siteSearch");
    var openBtn = document.getElementById("siteSearchOpen");
    var input = document.getElementById("siteSearchInput");
    var backdrop = document.getElementById("siteSearchBackdrop");
    var closeBtn = document.getElementById("siteSearchClose");
    var clearBtn = document.getElementById("siteSearchClear");
    var scopes = document.getElementById("siteSearchScopes");
    var advanced = document.getElementById("siteSearchAdvanced");
    if (!root) return;

    if (openBtn) openBtn.addEventListener("click", function () { openSiteSearch(); });
    if (closeBtn) closeBtn.addEventListener("click", closeSiteSearch);
    if (backdrop) backdrop.addEventListener("click", closeSiteSearch);

    if (input) {
      input.addEventListener("input", function () {
        state.siteSearchQuery = input.value || "";
        renderSiteSearch();
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown") { e.preventDefault(); setSiteSearchSelection(state.siteSearchIndex + 1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setSiteSearchSelection(state.siteSearchIndex - 1); }
        else if (e.key === "Enter") { e.preventDefault(); activateSiteSearchSelection(); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSiteSearch(); }
        else if (e.key === "Tab") {
          // 焦点陷阱：输入框 → 结果 → 底栏，循环不出弹层。
          var focusables = root.querySelectorAll('.site-search-dialog button:not([hidden]):not([disabled]), .site-search-dialog [href], .site-search-dialog input:not([disabled])');
          if (!focusables.length) return;
          var first = focusables[0];
          var last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        state.siteSearchQuery = "";
        if (input) { input.value = ""; input.focus(); }
        renderSiteSearch();
      });
    }
    if (scopes) {
      scopes.addEventListener("click", function (e) {
        var chip = e.target && e.target.closest ? e.target.closest("[data-site-scope]") : null;
        if (!chip) return;
        state.siteSearchScope = chip.getAttribute("data-site-scope");
        renderSiteSearch();
      });
    }
    if (advanced) {
      advanced.addEventListener("click", function () {
        closeSiteSearch();
        goToSection("learn");
        var docInput = document.getElementById("docSearchInput");
        if (docInput) window.setTimeout(function () { docInput.focus(); }, 260);
      });
    }

    document.addEventListener("keydown", function (e) {
      var tag = String((e.target && e.target.tagName) || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || tag === "select" ||
        !!(e.target && e.target.isContentEditable);
      var key = String(e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && key === "k") {
        e.preventDefault();
        if (root.classList.contains("open")) closeSiteSearch();
        else openSiteSearch();
        return;
      }
      if (!typing && key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        openSiteSearch();
        return;
      }
      if (key === "escape" && root.classList.contains("open") && !typing) closeSiteSearch();
    });
  }

  /* ------------------------------------------------------------------ */
  /* In-site document reader (#doc/<slug>)                              */
  /* ------------------------------------------------------------------ */
  function manifest() {
    return (typeof window !== "undefined" && window.MEMLOOM_DOCS) || { docs: [] };
  }

  function slugForPath(path) {
    var clean = String(path || "").replace(/^\.\.?\//, "").split("#")[0].replace(/\.md$/i, "");
    var docs = manifest().docs || [];
    for (var i = 0; i < docs.length; i++) {
      var base = docs[i].path.replace(/\.md$/i, "").toLowerCase();
      if (base === clean.toLowerCase()) return docs[i].slug;
    }
    return "";
  }

  function renderDocNav() {
    var nav = document.getElementById("docNav");
    if (!nav) return;
    nav.textContent = "";
    var docs = manifest().docs || [];
    var isZh = state.lang === "zh";
    for (var i = 0; i < docs.length; i++) {
      var link = el("button", "doc-nav-item", isZh ? docs[i].titleZh : docs[i].titleEn);
      link.type = "button";
      link.setAttribute("data-doc-slug", docs[i].slug);
      if (docs[i].slug === state.docSlug) link.classList.add("active");
      link.addEventListener("click", function () {
        openDoc(this.getAttribute("data-doc-slug"), true);
      });
      nav.appendChild(link);
    }
  }

  function parseDocHash(hash) {
    var raw = String(hash || "");
    if (raw.indexOf("#doc/") !== 0) return null;
    var rest = raw.slice(5);
    try { rest = decodeURIComponent(rest); } catch (e) { /* keep raw */ }
    var parts = rest.split("~");
    var slug = parts[0];
    var parsedIndex = parts.length > 1 && /^\d+$/.test(parts[1]) ? parseInt(parts[1], 10) : null;
    return { slug: slug, headingIndex: parsedIndex };
  }

  function openDoc(slug, updateHash, headingIndex) {
    var reader = document.getElementById("docReader");
    var body = document.getElementById("docReaderBody");
    if (!reader || !body) return;
    var docs = manifest().docs || [];
    var doc = null;
    for (var i = 0; i < docs.length; i++) if (docs[i].slug === slug) doc = docs[i];
    if (!doc) {
      body.textContent = dictValue("docEmpty");
      return;
    }
    var targetIndex = typeof headingIndex === "number" && headingIndex >= 0 ? headingIndex : null;
    if (!reader.classList.contains("open")) {
      // 深链直接进入阅读器时没有"上一页 hash"可恢复，关闭时应清掉 #doc/<slug>。
      var currentHash = window.location.hash || "";
      state.docReturnHash = currentHash.indexOf("#doc/") === 0 ? "" : currentHash;
      state.docReturnY = window.scrollY || 0;
    }
    state.docSlug = slug;
    reader.classList.add("open");
    reader.setAttribute("aria-hidden", "false");
    document.body.classList.add("doc-open");
    renderDocNav();

    var title = document.getElementById("docReaderTitle");
    var source = document.getElementById("docReaderSource");
    var github = document.getElementById("docReaderGithub");
    if (title) title.textContent = state.lang === "zh" ? doc.titleZh : doc.titleEn;
    if (source) source.textContent = doc.path;
    if (github) github.href = REPO + "/blob/main/" + doc.path;

    var pages = (typeof window !== "undefined" && window.MEMLOOM_DOC_PAGES) || {};
    var content = pages[slug] || dictValue("docEmpty");
    var result = window.MEMLOOM_DOC_RENDERER
      ? window.MEMLOOM_DOC_RENDERER.renderMarkdown(content, { slugForPath: slugForPath })
      : { html: "" };
    body.innerHTML = result.html;
    body.scrollTop = 0;

    var target = targetIndex === null ? null : body.querySelector('[data-heading-index="' + targetIndex + '"]');
    if (target) {
      var offset = target.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 16;
      body.scrollTop = Math.max(0, offset);
      target.classList.add("doc-target");
      window.setTimeout(function () {
        if (target) target.classList.remove("doc-target");
      }, 1800);
    }

    var copies = body.querySelectorAll(".doc-code .btn-copy");
    for (var c = 0; c < copies.length; c++) {
      copies[c].addEventListener("click", function (e) {
        copyText(e.currentTarget.getAttribute("data-copy") || "", e.currentTarget);
      });
    }
    var images = body.querySelectorAll("img");
    for (var m = 0; m < images.length; m++) {
      images[m].style.cursor = "zoom-in";
      images[m].addEventListener("click", function (e) {
        var img = e.currentTarget;
        openLightbox("image", img.currentSrc || img.src, img.alt, (img.getAttribute("src") || "").replace(/^\.\//, ""));
      });
    }
    if (updateHash) {
      var nextHash = "#doc/" + slug + (target ? "~" + targetIndex : "");
      if (window.location.hash !== nextHash) window.location.hash = nextHash;
    }
    var close = document.getElementById("docReaderClose");
    if (close) close.focus();
  }

  function closeDoc(updateHash) {
    var reader = document.getElementById("docReader");
    if (!reader || !reader.classList.contains("open")) return;
    reader.classList.remove("open");
    reader.setAttribute("aria-hidden", "true");
    document.body.classList.remove("doc-open");
    if (updateHash) {
      if (state.docReturnHash && state.docReturnHash !== window.location.hash) {
        window.location.hash = state.docReturnHash;
      } else if (!state.docReturnHash) {
        try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) { /* file:// */ }
      }
    }
    try { window.scrollTo(0, state.docReturnY); } catch (e) { /* noop */ }
    state.docSlug = "";
  }

  function syncDocHash() {
    var parsed = parseDocHash(window.location.hash || "");
    if (parsed) {
      openDoc(parsed.slug, false, parsed.headingIndex);
    } else {
      closeDoc(false);
    }
  }

  function bindReader() {
    var backdrop = document.getElementById("docReaderBackdrop");
    var close = document.getElementById("docReaderClose");
    if (backdrop) backdrop.addEventListener("click", function () { closeDoc(true); });
    if (close) close.addEventListener("click", function () { closeDoc(true); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      // 图片放大层叠在阅读器之上时，第一次 Esc 只关图片，阅读器保持打开。
      var lightbox = document.getElementById("lightbox");
      if (lightbox && lightbox.classList.contains("open")) return;
      closeDoc(true);
    });
    window.addEventListener("hashchange", syncDocHash);
    document.addEventListener("click", function (e) {
      var trigger = e.target && e.target.closest ? e.target.closest("[data-open-doc]") : null;
      if (trigger) {
        e.preventDefault();
        openDoc(trigger.getAttribute("data-open-doc"), true);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Guestbook (real GitHub Issues, three explicit states)              */
  /* ------------------------------------------------------------------ */
  var GUESTBOOK_API = "https://api.github.com/repos/hongmaple0820/memloom/issues?state=all&per_page=100&labels=guestbook";
  // GitHub Search 回退：/issues 端点限流时改用 Search API 聚合同一标签的公开留言。
  var GUESTBOOK_SEARCH_API = "https://api.github.com/search/issues?q=repo:hongmaple0820/memloom+label:guestbook+is:issue&per_page=100";
  // Gitee Issues 聚合：GitHub API 限流/失败时的回退端点。
  var GUESTBOOK_GITEE_API = "https://gitee.com/api/v5/repos/hongmaple/memloom/issues?state=all&per_page=100&labels=guestbook";
  var GUESTBOOK_NEW = "https://github.com/hongmaple0820/memloom/issues/new?labels=guestbook&title=%5BGuestbook%5D%20";

  function guestState(kind, text, linkLabel, linkHref) {
    var root = document.getElementById("guestbookList");
    if (!root) return;
    root.textContent = "";
    root.setAttribute("data-state", kind);
    root.appendChild(el("p", "note mono", text));
    if (linkHref) {
      var link = el("a", "mono", linkLabel || dictValue("guestGithub"));
      link.href = linkHref;
      link.target = "_blank";
      link.rel = "noopener";
      root.appendChild(link);
    }
    if (kind === "error") {
      var retry = el("button", "btn btn-plain", dictValue("guestRetry"));
      retry.type = "button";
      retry.addEventListener("click", loadGuestbook);
      root.appendChild(retry);
    }
  }

  function loadGuestbook() {
    guestState("loading", dictValue("guestLoading"), dictValue("guestGithub"), GUESTBOOK_NEW);
    if (typeof fetch !== "function") {
      guestState("error", dictValue("guestError"), dictValue("guestGithub"), GUESTBOOK_NEW);
      return;
    }
    fetch(GUESTBOOK_API, { headers: { Accept: "application/vnd.github+json" } })
      .then(function (res) {
        if (!res.ok) throw new Error("GitHub API " + res.status);
        return res.json();
      })
      .then(function (issues) {
        var isZh = state.lang === "zh";
        var items = (Array.isArray(issues) ? issues : []).filter(function (issue) {
          return !issue.pull_request && String(issue.title || "").indexOf("[Guestbook]") === 0;
        }).slice(0, 12);
        var root = document.getElementById("guestbookList");
        if (!root) return;
        root.textContent = "";
        root.setAttribute("data-state", items.length ? "ready" : "empty");
        if (items.length === 0) {
          guestState("empty", dictValue("guestEmpty"), dictValue("guestGithub"), GUESTBOOK_NEW);
          return;
        }
        for (var i = 0; i < items.length; i++) {
          var issue = items[i];
          var card = el("article", "guest-item");
          var head = el("div", "guest-head mono");
          var user = el("a", "", (issue.user && issue.user.login) || "anonymous");
          user.href = (issue.user && issue.user.html_url) || REPO;
          user.target = "_blank";
          user.rel = "noopener";
          head.appendChild(user);
          head.appendChild(el("span", "", String(issue.created_at || "").slice(0, 10)));
          card.appendChild(head);
          card.appendChild(el("h3", "", String(issue.title || "").replace(/^\[Guestbook\]\s*/i, "")));
          card.appendChild(el("p", "guest-body", String(issue.body || "").slice(0, 600)));
          var link = el("a", "mono", (isZh ? "查看 Issue" : "View issue") + " \u2192");
          link.href = issue.html_url || REPO + "/issues";
          link.target = "_blank";
          link.rel = "noopener";
          card.appendChild(link);
          root.appendChild(card);
        }
      })
      .catch(function () {
        // GitHub /issues 限流时先用 Search API 回退，仍失败再走 Gitee 聚合。
        loadGuestbookSearch();
      });
  }

  function loadGuestbookSearch() {
    if (typeof fetch !== "function") {
      loadGuestbookGitee();
      return;
    }
    fetch(GUESTBOOK_SEARCH_API, { headers: { Accept: "application/vnd.github+json" } })
      .then(function (res) {
        if (!res.ok) throw new Error("GitHub Search " + res.status);
        return res.json();
      })
      .then(function (data) {
        var root = document.getElementById("guestbookList");
        if (!root) return;
        var issues = data && Array.isArray(data.items) ? data.items : [];
        if (issues.length === 0) {
          guestState("empty", dictValue("guestEmpty"), dictValue("guestGithub"), GUESTBOOK_NEW);
          return;
        }
        renderGuestIssues(issues.slice(0, 12));
      })
      .catch(function () {
        loadGuestbookGitee();
      });
  }

  function renderGuestIssues(items) {
    var isZh = state.lang === "zh";
    var root = document.getElementById("guestbookList");
    if (!root) return;
    root.textContent = "";
    root.setAttribute("data-state", items.length ? "ready" : "empty");
    for (var i = 0; i < items.length; i++) {
      var issue = items[i];
      var card = el("article", "guest-item");
      var head = el("div", "guest-head mono");
      var user = el("a", "", (issue.user && (issue.user.login || issue.user.name)) || "anonymous");
      user.href = (issue.user && issue.user.html_url) || REPO;
      user.target = "_blank";
      user.rel = "noopener";
      head.appendChild(user);
      head.appendChild(el("span", "", String(issue.created_at || "").slice(0, 10)));
      card.appendChild(head);
      card.appendChild(el("h3", "", String(issue.title || "").replace(/^\[Guestbook\]\s*/i, "")));
      card.appendChild(el("p", "guest-body", String(issue.body || "").slice(0, 600)));
      var link = el("a", "mono", (isZh ? "查看 Issue" : "View issue") + " \u2192");
      link.href = issue.html_url || REPO + "/issues";
      link.target = "_blank";
      link.rel = "noopener";
      card.appendChild(link);
      root.appendChild(card);
    }
  }

  function loadGuestbookGitee() {
    guestState("loading", dictValue("guestLoading"), dictValue("guestGithub"), GUESTBOOK_NEW);
    if (typeof fetch !== "function") {
      guestState("error", dictValue("guestError"), dictValue("guestGithub"), GUESTBOOK_NEW);
      return;
    }
    fetch(GUESTBOOK_GITEE_API, { headers: { Accept: "application/json;charset=UTF-8" } })
      .then(function (res) {
        if (!res.ok) throw new Error("Gitee API " + res.status);
        return res.json();
      })
      .then(function (issues) {
        var isZh = state.lang === "zh";
        var items = (Array.isArray(issues) ? issues : []).filter(function (issue) {
          return !issue.pull_request && String(issue.title || "").indexOf("[Guestbook]") === 0;
        }).slice(0, 12);
        var root = document.getElementById("guestbookList");
        if (!root) return;
        root.textContent = "";
        root.setAttribute("data-state", items.length ? "ready" : "empty");
        if (items.length === 0) {
          guestState("empty", dictValue("guestEmpty"), dictValue("guestGithub"), GUESTBOOK_NEW);
          return;
        }
        for (var i = 0; i < items.length; i++) {
          var issue = items[i];
          var card = el("article", "guest-item");
          var head = el("div", "guest-head mono");
          var user = el("a", "", (issue.user && (issue.user.login || issue.user.name)) || "anonymous");
          user.href = (issue.user && issue.user.html_url) || REPO;
          user.target = "_blank";
          user.rel = "noopener";
          head.appendChild(user);
          head.appendChild(el("span", "", String(issue.created_at || "").slice(0, 10)));
          card.appendChild(head);
          card.appendChild(el("h3", "", String(issue.title || "").replace(/^\[Guestbook\]\s*/i, "")));
          card.appendChild(el("p", "guest-body", String(issue.body || "").slice(0, 600)));
          var link = el("a", "mono", (isZh ? "查看 Issue" : "View issue") + " \u2192");
          link.href = issue.html_url || REPO + "/issues";
          link.target = "_blank";
          link.rel = "noopener";
          card.appendChild(link);
          root.appendChild(card);
        }
      })
      .catch(function () {
        guestState("error", dictValue("guestError"), dictValue("guestGithub"), GUESTBOOK_NEW);
      });
  }

  function bindGuestbook() {
    var form = document.getElementById("guestbookForm");
    var refresh = document.getElementById("guestbookRefresh");
    if (refresh) refresh.addEventListener("click", loadGuestbook);
    if (!form) return;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var textEl = document.getElementById("guestbookText");
      var nickEl = document.getElementById("guestbookNick");
      var error = document.getElementById("guestbookError");
      var message = (textEl && textEl.value || "").trim();
      if (!message) {
        if (error) error.textContent = dictValue("guestErrorEmpty");
        if (textEl) textEl.focus();
        return;
      }
      if (error) error.textContent = "";
      var nick = (nickEl && nickEl.value || "").trim() || "Anonymous";
      var title = "[Guestbook] " + message.slice(0, 48).replace(/\s+/g, " ");
      var body = "Nickname: " + nick + "\n\n" + message;
      var url = GUESTBOOK_NEW + encodeURIComponent(title.replace(/^\[Guestbook\]\s*/, "")) + "&body=" + encodeURIComponent(body);
      window.open(url, "_blank", "noopener");
    });
  }

  /* ------------------------------------------------------------------ */
  /* Aggregate visit counters (Vercount, primary + CN fallback)          */
  /* ------------------------------------------------------------------ */
  var PULSE_ENDPOINTS = ["https://events.vercount.one/js", "https://cn.vercount.one/js"];
  /* HUD 只留「全站访问 / 访客数」两行，页面浏览量已移除。 */
  var PULSE_COUNTER_IDS = ["vercount_value_site_pv", "vercount_value_site_uv"];

  function pulseFilled() {
    for (var i = 0; i < PULSE_COUNTER_IDS.length; i++) {
      var node = document.getElementById(PULSE_COUNTER_IDS[i]);
      if (!node || !node.textContent.trim() || node.textContent.trim() === "\u2014") return false;
    }
    return true;
  }

  /** 计数器文案随状态走：读不到时才提示不可用，读到数字就必须回到披露文案。 */
  function pulseNoteText() {
    var pulse = document.getElementById("sitePulse");
    var state = pulse ? String(pulse.getAttribute("data-count-state") || "") : "";
    if (state === "mirror") return dictValue("pulseMirror");
    if (state === "unavailable") return dictValue("pulseUnavailable");
    return dictValue("pulseNote");
  }

  function syncPulseNote() {
    var note = document.getElementById("pulseNote");
    if (note) note.textContent = pulseNoteText();
  }

  /* Vercount 按 host 聚合，github.io / pages.dev 这类共享域是所有站点共用一个桶：
     镜像站上读到的根本不是本站数字，宁可不显示，也不摆一排假读数。 */
  function counterHostTrusted() {
    var host = String(window.location.hostname || "").toLowerCase();
    if (!host) return false;
    return host === "hongmaple.top" || /\.hongmaple\.top$/.test(host);
  }

  function initPulse() {
    var pulse = document.getElementById("sitePulse");
    var note = document.getElementById("pulseNote");
    if (!pulse) return;

    if (!counterHostTrusted()) {
      pulse.setAttribute("data-count-state", "mirror");
      if (note) note.textContent = pulseNoteText();
      return;
    }

    function markReady() {
      pulse.setAttribute("data-count-state", "ok");
      if (note) note.textContent = pulseNoteText();
    }

    /* Vercount 经常在 script.onload 之后才写入数字，所以"没读到"只是暂时的：
       先继续低速轮询，真的等满一轮还没填上才承认不可用。
       期间绝不清空数字——宁可多等，也不能把已经读到的读数抹掉。 */
    function lateWatch(rounds) {
      if (pulseFilled()) { markReady(); return; }
      if (rounds <= 0) {
        pulse.setAttribute("data-count-state", "unavailable");
        if (note) note.textContent = pulseNoteText();
        return;
      }
      setTimeout(function () { lateWatch(rounds - 1); }, 1000);
    }

    function attempt(index) {
      if (index >= PULSE_ENDPOINTS.length) {
        if (pulseFilled()) { markReady(); return; }
        lateWatch(30);
        return;
      }
      var script = document.createElement("script");
      script.src = PULSE_ENDPOINTS[index];
      script.async = true;
      script.onload = function () {
        setTimeout(function () {
          if (pulseFilled()) markReady();
          else attempt(index + 1);
        }, 1500);
      };
      script.onerror = function () { attempt(index + 1); };
      document.head.appendChild(script);
      setTimeout(function () {
        if (!pulseFilled() && pulse.getAttribute("data-count-state") === "pending" && script.parentNode) {
          try { script.remove(); } catch (e) { /* noop */ }
          attempt(index + 1);
        }
      }, 6000);
    }
    setTimeout(function () { attempt(0); }, 0);
  }

  /* ------------------------------------------------------------------ */
  /* Online now (PubNub public demo key, presence occupancy)             */
  /* ------------------------------------------------------------------ */
  /* 纯静态站没有地方存「谁还在线」，于是借 PubNub 公开的 demo keyset 做 presence：
     每个访客拿一个稳定的 uuid 定期心跳，占用数就是最近 5 分钟活跃的会话数。
     任何一步失败都只让这一行显示「—」，不影响 Vercount 的两行读数。 */
  var PRESENCE = {
    base: "https://ps.pndsn.com/v2/presence/sub-key/demo/channel/memloom-site-online",
    idKey: "memloom.presenceId",
    beatMs: 120000,
    readMs: 60000
  };
  var presenceSessionId = "";

  function presenceId() {
    var id = "";
    try { id = window.localStorage.getItem(PRESENCE.idKey) || ""; } catch (e) { id = ""; }
    if (/^ml-[0-9a-z]{8,32}$/.test(id)) return id;
    var hex = "";
    try {
      var bytes = new Uint8Array(8);
      window.crypto.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i++) hex += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    } catch (e2) {
      hex = String(Date.now()) + Math.floor(Math.random() * 1e6).toString(16);
    }
    id = "ml-" + hex.replace(/[^0-9a-z]/g, "").slice(0, 16);
    // 隐私模式下 localStorage 会抛错，那就用这次页面生命周期内的 id。
    try { window.localStorage.setItem(PRESENCE.idKey, id); } catch (e3) { /* noop */ }
    return id;
  }

  function presenceUrl(action) {
    if (!presenceSessionId) presenceSessionId = presenceId();
    return PRESENCE.base + (action ? "/" + action : "") + "?uuid=" + encodeURIComponent(presenceSessionId);
  }

  function setOnline(value) {
    var node = document.getElementById("hudOnline");
    var row = document.getElementById("hudOnlineRow");
    if (!node) return;
    node.textContent = value === null ? "\u2014" : String(value);
    if (row) row.setAttribute("data-online-state", value === null ? "unavailable" : "ok");
  }

  function presencePing(action) {
    try {
      window.fetch(presenceUrl(action), { mode: "cors", cache: "no-store", keepalive: true })
        .catch(function () { /* 一次心跳失败无所谓，下一轮补回来 */ });
    } catch (e) { /* fetch 不可用就静默降级 */ }
  }

  function readOnline() {
    try {
      window.fetch(presenceUrl(""), { mode: "cors", cache: "no-store" })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          var n = data && typeof data.occupancy === "number" ? data.occupancy : null;
          // 占用数是服务端聚合值，可能比本页心跳晚一拍；既然页面开着，自己一定算一个。
          setOnline(n === null ? null : Math.max(n, 1));
        })
        .catch(function () { setOnline(null); });
    } catch (e) { setOnline(null); }
  }

  function setTodayUv(value) {
    var node = document.getElementById("hud-telemetry-today");
    var row = document.getElementById("hudTodayRow");
    if (!node) return;
    node.textContent = value === null ? "\u2014" : String(value);
    if (row) row.setAttribute("data-today-state", value === null ? "unavailable" : "ok");
  }

  function initWorkerPresence() {
    var api = "https://stats.hongmaple.top";
    var site = "memloom";
    var host = String(window.location.hostname || "").toLowerCase();
    var isLocal = !/^https?:$/i.test(window.location.protocol || "") || /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(host);
    var canHit = !isLocal && !(document.prerendering) && !(navigator.webdriver);
    var hitKey = "memloom:telemetry:hit";
    var shouldHit = canHit;
    try { if (window.sessionStorage && window.sessionStorage.getItem(hitKey) === "1") shouldHit = false; } catch (e) {}
    var call = function (mode) {
      var isPost = mode === "hit" || mode === "ping";
      var url = api + "/api/" + mode + "?site=" + encodeURIComponent(site);
      var opts = isPost
        ? { method: "POST", mode: "cors", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vid: presenceId() }) }
        : { method: "GET", mode: "cors" };
      return window.fetch(url, opts).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    };
    var apply = function (j) {
      if (!j || j.ok !== true || j.site !== site) return false;
      var onVal = j.onlineCapped ? "1000+" : (typeof j.online === "number" && isFinite(j.online) ? Math.floor(j.online) : null);
      var tdVal = typeof j.todayUv === "number" && isFinite(j.todayUv) ? Math.floor(j.todayUv) : null;
      setOnline(onVal);
      setTodayUv(tdVal);
      if (canHit && typeof j.heartbeat === "number" && j.heartbeat >= 15) {
        window.setInterval(function () {
          if (document.visibilityState === "visible") call("ping").then(function (f) { if (f && f.ok) apply(f); });
        }, Math.floor(j.heartbeat) * 1000);
      }
      return true;
    };
    var req = shouldHit ? call("hit").then(function (j) { if (j && j.ok) { try { window.sessionStorage.setItem(hitKey, "1"); } catch (e) {} return j; } return call("stats"); }) : call("stats");
    req.then(function (j) {
      if (!apply(j)) {
        setTodayUv(null);
        presencePing("heartbeat");
        setTimeout(readOnline, 1200);
      }
    });
  }

  function initPresence() {
    if (!document.getElementById("hudOnline") && !document.getElementById("hud-telemetry-today")) return;
    initWorkerPresence();
  }

  /* ------------------------------------------------------------------ */
  /* GitHub stars (shields.io cached JSON, fallback to public API)        */
  /* ------------------------------------------------------------------ */
  /* 主读 shields.io 的服务端缓存 JSON（不占访客 IP 的 GitHub 匿名配额），
     失败再回落公开 GitHub API。sessionStorage 缓存 30 分钟，两端都失败只把这一行
     显示成「—」，不写死、不自增；数字与域名无关，主站与镜像都照常显示。 */
  var STAR = {
    repo: "https://github.com/hongmaple0820/memloom",
    badge: "https://img.shields.io/github/stars/hongmaple0820/memloom.json",
    api: "https://api.github.com/repos/hongmaple0820/memloom",
    cacheKey: "memloom.stars",
    cacheMs: 1800000,
    retryMs: 20000,
    retryMax: 2
  };

  /** 把 shields 的 "1.2k" / GitHub 的 1234 统一成紧凑读数；非法值返回 null。 */
  function starText(value) {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "string") {
      var trimmed = value.trim();
      if (!trimmed) return null;
      if (/^\d+(\.\d+)?[kKmM]$/.test(trimmed)) return trimmed.toLowerCase();
      var parsed = Number(trimmed);
      if (!isFinite(parsed)) return null;
      value = parsed;
    }
    if (typeof value !== "number" || !isFinite(value) || value < 0) return null;
    if (value >= 1000000) return (value / 1000000).toFixed(1).replace(/\.0$/, "") + "m";
    if (value >= 1000) return (value / 1000).toFixed(1).replace(/\.0$/, "") + "k";
    return String(Math.round(value));
  }

  function setStars(value) {
    var text = value === null ? null : starText(value);
    var shown = text === null ? "\u2014" : text;
    var state = text === null ? "unavailable" : "ok";
    var node = document.getElementById("hudStars");
    if (node) node.textContent = shown;
    var row = document.getElementById("hudStarRow");
    if (row) row.setAttribute("data-star-state", state);
    // HUD 与三处 Star CTA 共用同一次读数，绝不让某个按钮显示写死的数字。
    var counts = document.querySelectorAll("[data-star-count]");
    for (var i = 0; i < counts.length; i++) {
      counts[i].textContent = shown;
      counts[i].setAttribute("data-star-state", state);
    }
  }

  function readStarCache() {
    try {
      var raw = window.sessionStorage.getItem(STAR.cacheKey);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      if (!saved || !saved.t || Date.now() - saved.t > STAR.cacheMs) return null;
      return starText(saved.v) === null ? null : saved.v;
    } catch (e) { return null; }
  }

  function writeStarCache(value) {
    try {
      window.sessionStorage.setItem(STAR.cacheKey, JSON.stringify({ v: value, t: Date.now() }));
    } catch (e) { /* 隐私模式写不了就每次实时取 */ }
  }

  function fetchStars(url, pick) {
    return window.fetch(url, { cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (res) { return res && res.ok ? res.json() : null; })
      .then(function (data) { return data ? pick(data) : null; });
  }

  function readStars(attempt) {
    if (!document.getElementById("hudStars")) return;
    var tries = typeof attempt === "number" ? attempt : 0;
    function retryOrFail() {
      if (tries >= STAR.retryMax) { setStars(null); return; }
      setTimeout(function () { readStars(tries + 1); }, STAR.retryMs);
    }
    try {
      fetchStars(STAR.badge, function (data) {
        return data.value !== undefined && data.value !== null ? data.value : data.message;
      }).catch(function () { return null; })
        .then(function (value) {
          if (starText(value) !== null) return value;
          return fetchStars(STAR.api, function (data) { return data.stargazers_count; })
            .catch(function () { return null; });
        })
        .then(function (value) {
          if (starText(value) === null) { retryOrFail(); return; }
          setStars(value);
          writeStarCache(value);
        })
        .catch(function () { retryOrFail(); });
    } catch (e) { retryOrFail(); }
  }

  function initStars() {
    if (!document.getElementById("hudStars")) return;
    var cached = readStarCache();
    if (cached !== null) { setStars(cached); return; }
    readStars(0);
  }

  /* ------------------------------------------------------------------ */
  /* Patron strip + patron wall (single source: docs/sponsors.js)        */
  /* ------------------------------------------------------------------ */
  var PATRON_STRIP_KEY = "memloom.patronStrip";
  var PATRON_INTERVAL = 4500;
  var patronTimer = 0;
  var masterSponsorPayload = null;

  function sponsorRegistry() {
    var local = (typeof window !== "undefined" && window.MEMLOOM_SPONSORS) || null;
    if (!local || !Array.isArray(local.patrons) || !local.patrons.length) return null;
    var mdc = (typeof window !== "undefined" && window.MapleDataClient) || null;
    var src = masterSponsorPayload || (mdc ? mdc.getFallback("sponsors") : null);
    var commercial = mdc && src ? mdc.getCommercialSponsors(src) : [];
    if (!commercial.length) return local;

    var byHost = Object.create(null);
    for (var i = 0; i < local.patrons.length; i++) {
      var lp = local.patrons[i];
      if (lp && lp.domain) byHost[String(lp.domain).toLowerCase()] = lp;
      if (lp && lp.id) byHost[String(lp.id).toLowerCase()] = lp;
    }
    var merged = commercial.map(function (m) {
      var match = byHost[String(m.id || "").toLowerCase()] ||
        (m.displayUrl ? byHost[String(m.displayUrl).toLowerCase()] : null);
      return {
        id: m.id,
        name: m.name,
        monogram: m.mark || (match && match.monogram) || String(m.name || "SP").slice(0, 2).toUpperCase(),
        domain: m.displayUrl || (match && match.domain) || "",
        url: m.url,
        since: m.since || (match && match.since) || local.updated || "",
        tagline: {
          zh: m.tagline || m.bannerText || (match && match.tagline && match.tagline.zh) || "",
          en: m.taglineEn || m.bannerTextEn || (match && match.tagline && match.tagline.en) || m.tagline || ""
        },
        note: {
          zh: m.bannerText || (match && match.note && match.note.zh) || m.tagline || "",
          en: m.bannerTextEn || (match && match.note && match.note.en) || m.taglineEn || m.bannerText || ""
        },
        points: (match && match.points) || {
          zh: [m.tagline || m.bannerText || "精选生态合作伙伴。"],
          en: [m.taglineEn || m.bannerTextEn || m.tagline || "Selected ecosystem partner."]
        },
        cta: {
          zh: m.ctaLabel || (match && match.cta && match.cta.zh) || "打开官网",
          en: m.ctaLabelEn || (match && match.cta && match.cta.en) || "Open site"
        }
      };
    });
    return {
      updated: local.updated,
      contactEmail: local.contactEmail,
      disclosure: local.disclosure,
      principles: local.principles,
      patrons: merged
    };
  }

  function getPatronRailSlides() {
    var mdc = (typeof window !== "undefined" && window.MapleDataClient) || null;
    var src = masterSponsorPayload || (mdc ? mdc.getFallback("sponsors") : null);
    if (mdc && src) {
      return mdc.buildSubsiteRailSlides(src, {
        siteId: "memloom",
        siteName: "Memloom",
        lang: state.lang === "zh" ? "zh" : "en",
        aboutGuide: {
          href: "#community",
          name: "Memloom · 社区与支持",
          nameEn: "Memloom · Community & Support",
          copy: "加入微信技术交流群与知识星球、查看开源路线图与作者联系方式",
          copyEn: "Join WeChat group, Knowledge Planet & explore Memloom roadmap",
          cta: "关于与社区",
          ctaEn: "Community"
        },
        sponsorGuide: {
          href: "#patrons",
          name: "赞助商与伙伴席位",
          nameEn: "Patron & Sponsor Slot",
          copy: "面向优质 AI 与开发者产品开放品牌合作席位，查看合作原则",
          copyEn: "Brand & partner placements open for quality AI & developer tools",
          cta: "查看赞助区",
          ctaEn: "Patrons"
        }
      });
    }
    var data = sponsorRegistry();
    var isEn = state.lang !== "zh";
    var fallbackSlides = [
      {
        id: "author-site",
        kind: "author",
        sponsored: false,
        external: true,
        badge: isEn ? "Official Site" : "主站官网",
        name: isEn ? "SCALE OS · Official Site" : "鸿枫 · 主站官网",
        copy: isEn ? "Author of SCALE OS & Memloom — more works, AI news & blog" : "SCALE OS 与 Memloom 作者 · 更多作品、AI 资讯与博客",
        href: "https://scale-os.hongmaple.top/"
      }
    ];
    if (data && data.patrons) {
      for (var i = 0; i < data.patrons.length; i++) {
        var p = data.patrons[i];
        fallbackSlides.push({
          id: p.id,
          kind: "partner",
          sponsored: true,
          external: true,
          badge: isEn ? "Sponsor" : "赞助商",
          name: p.name,
          copy: sponsorText(p.note) || sponsorText(p.tagline),
          href: p.url
        });
      }
    }
    return fallbackSlides;
  }

  function sponsorText(field) {
    if (!field) return "";
    if (typeof field === "string") return field;
    var lang = state.lang === "zh" ? "zh" : "en";
    return field[lang] || field.en || field.zh || "";
  }

  function motionAllowed() {
    return !(typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function stopPatronRotation() {
    if (patronTimer) {
      clearInterval(patronTimer);
      patronTimer = 0;
    }
  }

  function startPatronRotation() {
    stopPatronRotation();
    var slides = getPatronRailSlides();
    if (!slides || slides.length < 2) return;
    if (document.hidden) return;
    patronTimer = setInterval(function () {
      var list = getPatronRailSlides();
      if (!list.length) return;
      state.patronIdx = (state.patronIdx + 1) % list.length;
      renderPatronStrip();
    }, PATRON_INTERVAL);
  }

  function loadSessionStripState() {
    try { return sessionStorage.getItem(PATRON_STRIP_KEY); } catch (_) { return null; }
  }
  function saveSessionStripState(val) {
    try { sessionStorage.setItem(PATRON_STRIP_KEY, val); } catch (_) {}
  }
  function computePatronDotWindow(active, total) {
    var mdc = (typeof window !== "undefined" && window.MapleDataClient) || null;
    if (mdc && typeof mdc.computePaginationWindow === "function") {
      return mdc.computePaginationWindow(active, total, 5);
    }
    var cap = Math.min(total, 5);
    var start = Math.max(0, active - Math.floor(cap / 2));
    if (start + cap > total) start = Math.max(0, total - cap);
    var indices = [];
    for (var k = 0; k < cap; k++) indices.push(start + k);
    return { indices: indices, hasPrevWindow: start > 0, hasNextWindow: start + cap < total };
  }

  function renderPatronStrip() {
    var strip = document.getElementById("patronStrip");
    if (!strip) return;
    if (strip.getAttribute("data-mdc-unified") === "1") { stopPatronRotation(); return; }
    var slides = getPatronRailSlides();
    if (!slides.length) { strip.hidden = true; stopPatronRotation(); return; }
    var hidden = loadSessionStripState() === "hidden";
    strip.hidden = hidden;
    if (hidden) { stopPatronRotation(); return; }
    strip.classList.toggle("is-instant", !motionAllowed());

    var dict = I18N[state.lang];
    if (state.patronIdx >= slides.length || state.patronIdx < 0) state.patronIdx = 0;
    var item = slides[state.patronIdx] || slides[0];

    var badge = document.getElementById("patronStripBadge");
    var name = document.getElementById("patronStripName");
    var text = document.getElementById("patronStripText");
    var link = document.getElementById("patronStripLink");
    if (badge) {
      badge.textContent = item.badge || dict.patronStripK;
      badge.classList.toggle("is-author", item.kind === "author");
    }
    if (name) name.textContent = item.name;
    if (text) text.textContent = item.copy || "";
    if (link) {
      link.setAttribute("href", item.href);
      if (item.external) {
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", item.sponsored ? "sponsored noopener" : "noopener noreferrer");
      } else {
        link.removeAttribute("target");
        link.removeAttribute("rel");
      }
      link.setAttribute("aria-label", String(dict.patronVisit || "{name}").replace("{name}", item.name));
    }

    var dots = document.getElementById("patronStripDots");
    if (dots) {
      dots.textContent = "";
      if (slides.length > 1) {
        var win = computePatronDotWindow(state.patronIdx, slides.length);
        for (var pos = 0; pos < win.indices.length; pos++) {
          (function (dotIdx, isEdge) {
            var btn = el("button", "patron-strip-dot" + (dotIdx === state.patronIdx ? " is-on" : "") + (isEdge ? " is-edge" : ""));
            btn.type = "button";
            btn.setAttribute("role", "tab");
            btn.setAttribute("aria-selected", String(dotIdx === state.patronIdx));
            btn.setAttribute("aria-label", (slides[dotIdx] && slides[dotIdx].name) || ("Slide " + (dotIdx + 1)));
            btn.addEventListener("click", function () {
              state.patronIdx = dotIdx;
              renderPatronStrip();
              startPatronRotation();
            });
            dots.appendChild(btn);
          })(win.indices[pos], (pos === 0 && win.hasPrevWindow) || (pos === win.indices.length - 1 && win.hasNextWindow));
        }
      }
    }
  }

  function renderPatronWall() {
    var wall = document.getElementById("patronWall");
    var data = sponsorRegistry();
    var dict = I18N[state.lang];
    if (!wall) return;
    if (!data) { wall.textContent = ""; return; }

    wall.textContent = "";
    for (var i = 0; i < data.patrons.length; i++) {
      var item = data.patrons[i];
      var card = el("article", "patron-card");
      card.setAttribute("data-sponsor", item.id);

      var head = el("div", "patron-head");
      head.appendChild(el("span", "patron-mark mono", item.monogram || String(item.name || "").slice(0, 2)));
      var headText = el("div", "patron-head-text");
      headText.appendChild(el("p", "tag mono", "[" + dict.patronBadge + " · " + (item.since || data.updated || "") + "]"));
      headText.appendChild(el("h3", null, item.name));
      headText.appendChild(el("p", "patron-tagline", sponsorText(item.tagline)));
      head.appendChild(headText);
      card.appendChild(head);

      var points = (item.points && (item.points[state.lang] || item.points.en)) || [];
      var list = el("ul", "patron-points");
      for (var p = 0; p < points.length; p++) list.appendChild(el("li", null, points[p]));
      card.appendChild(list);

      var actions = el("div", "patron-actions");
      var cta = el("a", "btn btn-primary", sponsorText(item.cta) + " →");
      cta.setAttribute("href", item.url);
      cta.setAttribute("target", "_blank");
      cta.setAttribute("rel", "sponsored noopener");
      actions.appendChild(cta);
      actions.appendChild(el("span", "mono patron-url", item.domain || ""));
      card.appendChild(actions);

      wall.appendChild(card);
    }

    var policyList = document.getElementById("patronPolicyList");
    if (policyList) {
      var principles = (data.principles && (data.principles[state.lang] || data.principles.en)) || [];
      policyList.textContent = "";
      for (var k = 0; k < principles.length; k++) policyList.appendChild(el("li", null, principles[k]));
    }
    var disclosure = document.getElementById("patronDisclosure");
    if (disclosure) disclosure.textContent = (data.disclosure && (data.disclosure[state.lang] || data.disclosure.en)) || "";
  }

  function bindPatrons() {
    var strip = document.getElementById("patronStrip");
    var close = document.getElementById("patronStripClose");
    if (close) {
      close.addEventListener("click", function () {
        saveSessionStripState("hidden");
        stopPatronRotation();
        if (strip) strip.hidden = true;
      });
    }

    var restore = document.getElementById("patronStripRestore");
    if (restore) {
      restore.addEventListener("click", function () {
        saveSessionStripState("shown");
        renderPatronStrip();
        startPatronRotation();
        if (strip && !strip.hidden) {
          strip.scrollIntoView({ behavior: motionAllowed() ? "smooth" : "auto", block: "start" });
        }
      });
    }

    var prev = document.getElementById("patronStripPrev");
    var next = document.getElementById("patronStripNext");
    var stepRail = function (delta) {
      var list = getPatronRailSlides();
      if (list.length < 2) return;
      state.patronIdx = (state.patronIdx + delta + list.length) % list.length;
      renderPatronStrip();
      startPatronRotation();
    };
    if (prev) prev.addEventListener("click", function () { stepRail(-1); });
    if (next) next.addEventListener("click", function () { stepRail(1); });

    if (strip) {
      strip.addEventListener("mouseenter", stopPatronRotation);
      strip.addEventListener("mouseleave", startPatronRotation);
      strip.addEventListener("focusin", stopPatronRotation);
      strip.addEventListener("focusout", startPatronRotation);
      strip.addEventListener("keydown", function (e) {
        if (e.key === "ArrowLeft") { e.preventDefault(); stepRail(-1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); stepRail(1); }
      });
      var stripTouchX = null;
      strip.addEventListener("touchstart", function (e) { stripTouchX = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
      strip.addEventListener("touchend", function (e) {
        if (stripTouchX == null) return;
        var dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : stripTouchX) - stripTouchX;
        stripTouchX = null;
        if (Math.abs(dx) >= 36) stepRail(dx < 0 ? 1 : -1);
      }, { passive: true });
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stopPatronRotation();
      else startPatronRotation();
    });

    var mdc = (typeof window !== "undefined" && window.MapleDataClient) || null;
    if (mdc) {
      var onMasterSponsors = function (res) {
        if (!res || !res.data) return;
        masterSponsorPayload = res.data;
        state.patronIdx = 0;
        renderPatronStrip();
        renderPatronWall();
        startPatronRotation();
      };
      mdc.loadSponsors(onMasterSponsors).then(function (r) {
        if (r && r.source !== "fallback") onMasterSponsors(r);
      });
    }
    startPatronRotation();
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
    // 属性文案也走同一本词典，门禁会检查所有 data-i18n* 引用。
    var attrNodes = document.querySelectorAll("[data-i18n-placeholder], [data-i18n-aria-label], [data-i18n-title]");
    for (var a = 0; a < attrNodes.length; a++) {
      var node = attrNodes[a];
      var pk = node.getAttribute("data-i18n-placeholder");
      var ak = node.getAttribute("data-i18n-aria-label");
      var tk = node.getAttribute("data-i18n-title");
      if (pk && Object.prototype.hasOwnProperty.call(dict, pk)) node.setAttribute("placeholder", dict[pk]);
      if (ak && Object.prototype.hasOwnProperty.call(dict, ak)) node.setAttribute("aria-label", dict[ak]);
      if (tk && Object.prototype.hasOwnProperty.call(dict, tk)) node.setAttribute("title", dict[tk]);
    }

    // 计数器脚注是状态相关的（可用 / 不可用），不能被静态词典无条件覆盖回披露文案。
    syncPulseNote();

    var langBtn = document.getElementById("langToggle");
    if (langBtn) langBtn.textContent = state.lang === "zh" ? "EN" : "中文";

    applyVersionPlaceholders();
    store("memloom.lang", state.lang);
    renderShot(state.shotIdx);
    renderInstall();
    renderReleases();
    renderLearn();
    renderDocSearch();
    renderFaq();
    renderPatronStrip();
    renderPatronWall();
    siteSectionCache = null;
    renderSiteSearch();
    loadGuestbook();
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
      if (state.opts.npxWizard) {
        lines.push("# Interactive 12-agent wizard (auto-detects installed hosts in TTY; pass --yes for CI/JSON):");
        lines.push("npx -y " + PKG + " setup");
      } else {
        lines.push("npx -y " + PKG + " install-plugin " + p);
      }
      if (PLATFORM_NPM_PKGS[p]) {
        lines.push("");
        lines.push("# Or install the standalone scoped platform npm package:");
        lines.push("npm install " + PLATFORM_NPM_PKGS[p]);
      }
      if (state.opts.npxGithub) {
        lines.push("");
        lines.push("# Direct GitHub repo fallback (no clone, auto-builds on install):");
        lines.push("npx -y github:" + REPO_SLUG + (state.opts.npxWizard ? " setup" : " install-plugin " + p));
      }
      if (state.opts.npxStudio) {
        var studioPkg = state.opts.npxGithub ? ("github:" + REPO_SLUG) : PKG;
        lines.push("npx -y " + studioPkg + " studio");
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
      if (state.opts.npmSetup) lines.push("memloom setup  # TTY interactive wizard (or --yes for scripts)");
      if (p !== "all") lines.push("memloom install-plugin " + p);
      if (PLATFORM_NPM_PKGS[p]) {
        lines.push("");
        lines.push("# Standalone platform npm package:");
        lines.push("npm install " + PLATFORM_NPM_PKGS[p]);
      }
      lines.push("memloom version --remote");
      return lines.join("\n");
    }

    if (state.method === "github-offline") {
      var zipName = assetFor(p) + "-" + VERSION_TAG + ".zip";
      if (state.delivery === "offline") {
        lines.push("# 1. Download from " + REPO + "/releases (or run: npm run package:release)");
        if (state.os === "win") {
          if (p === "all") {
            lines.push(".\\scripts\\install.ps1 -OfflineDir .\\release  # interactive menu (add -Yes for silent)");
            lines.push("# Or via CLI: memloom install-plugin all --offline-dir .\\release");
          } else {
            lines.push("# Files needed: " + zipName + " + SHA256SUMS.txt + manifest.json");
            lines.push(".\\scripts\\install.ps1 -Platform " + p + " -ZipPath .\\" + zipName);
            lines.push("# Or via CLI: memloom install-plugin " + p + " --from-zip .\\" + zipName);
          }
        } else {
          if (p === "all") {
            lines.push("bash ./scripts/install.sh --offline-dir ./release  # interactive menu (add --yes for silent)");
            lines.push("# Or via CLI: memloom install-plugin all --offline-dir ./release");
          } else {
            lines.push("# Files needed: " + zipName + " + SHA256SUMS.txt + manifest.json");
            lines.push("bash ./scripts/install.sh " + p + " --zip ./" + zipName);
            lines.push("# Or via CLI: memloom install-plugin " + p + " --from-zip ./" + zipName);
          }
        }
      } else {
        if (state.os === "win") {
          if (p === "all") {
            lines.push("# Interactive menu (scans local agents; add -Yes for silent auto-detect):");
            lines.push("& ([scriptblock]::Create((irm " + RAW_BASE + "/scripts/install.ps1)))");
            lines.push("# Silent auto-detect:");
            lines.push("& ([scriptblock]::Create((irm " + RAW_BASE + "/scripts/install.ps1))) -Yes");
          } else {
            lines.push("& ([scriptblock]::Create((irm " + RAW_BASE + "/scripts/install.ps1))) -Platform " + p);
          }
        } else {
          if (p === "all") {
            lines.push("# Interactive menu (download & run in TTY) or silent --yes:");
            lines.push("curl -fsSL " + RAW_BASE + "/scripts/install.sh -o install-memloom.sh && bash install-memloom.sh");
            lines.push("# Or silent pipe:");
            lines.push("curl -fsSL " + RAW_BASE + "/scripts/install.sh | bash -s -- --yes");
          } else {
            lines.push("curl -fsSL " + RAW_BASE + "/scripts/install.sh | bash -s -- " + p);
          }
        }
        if (p === "claude-code" || p === "all") {
          lines.push("");
          lines.push("# Claude Code native plugin marketplace:");
          lines.push("# /plugin marketplace add " + REPO_SLUG);
        }
      }
      return lines.join("\n");
    }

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

    bindOpt("optNpxWizard", "npxWizard");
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
          if (valueEl) valueEl.textContent = state.lang === "zh" ? "已复制" : "Copied";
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
    applyTheme(saved === "dark" ? "dark" : "light");

    var btn = document.getElementById("themeToggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var current = document.documentElement.getAttribute("data-theme");
        applyTheme(current === "light" ? "dark" : "light");
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ */
  /* Quick jump top / bottom                                            */
  /* ------------------------------------------------------------------ */
  function bindQuickJump() {
    var jumpTopBtn = document.getElementById("jumpTop");
    var jumpBottomBtn = document.getElementById("jumpBottom");
    if (!jumpTopBtn || !jumpBottomBtn) return;

    function prefersReducedMotion() {
      return typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    function pageBottom() {
      var doc = document.documentElement;
      var body = document.body;
      return Math.max(0, Math.max(doc.scrollHeight, body ? body.scrollHeight : 0) - window.innerHeight);
    }
    function syncQuickJump() {
      var y = window.scrollY || document.documentElement.scrollTop || 0;
      jumpTopBtn.classList.toggle("is-at-edge", y <= 2);
      jumpBottomBtn.classList.toggle("is-at-edge", pageBottom() - y <= 2);
    }
    function scrollToEdge(edge) {
      var top = edge === "top" ? 0 : pageBottom();
      window.scrollTo({ top: top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      syncQuickJump();
    }

    jumpTopBtn.addEventListener("click", function () { scrollToEdge("top"); });
    jumpBottomBtn.addEventListener("click", function () { scrollToEdge("bottom"); });

    var ticking = false;
    window.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      var run = function () { ticking = false; syncQuickJump(); };
      if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(run);
      else window.setTimeout(run, 80);
    }, { passive: true });
    window.addEventListener("resize", syncQuickJump);
    syncQuickJump();
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */
  function boot() {
    initTheme();
    bindShowcase();
    bindInstaller();
    bindCopy();
    bindReader();
    bindDocSearch();
    bindGuestbook();
    initPulse();
    initPresence();
    initStars();
    bindQuickJump();
    bindPatrons();
    bindNavMenu();
    bindSiteSearch();

    var langBtn = document.getElementById("langToggle");
    if (langBtn) {
      langBtn.addEventListener("click", function () {
        applyLang(state.lang === "zh" ? "en" : "zh");
      });
    }

    var savedLang = load("memloom.lang");
    applyLang(savedLang === "zh" ? "zh" : "en");
    applyVersionPlaceholders();
    syncDocHash();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
