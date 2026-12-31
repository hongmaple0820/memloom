/* Memloom release data — single source for the Roadmap & Changelog sections.
   Mirrors ROADMAP.md and CHANGELOG.md in the repository root. Update both together. */
window.MEMLOOM_RELEASES = {
  current: "5.3.0",
  updated: "2026-12-31",
  delivered: [
    {
      titleZh: "交互式 CLI 2.0",
      titleEn: "Interactive CLI 2.0",
      noteZh: "npx 与全局命令统一为品牌化流程：横幅、步骤进度、确认摘要与结果总结；非 TTY 保持纯 JSON。",
      noteEn: "One branded flow for npx and global commands: banner, step progress, confirmation summaries and result recaps; pure JSON for non-TTY."
    },
    {
      titleZh: "官网路线图与更新日志",
      titleEn: "Roadmap & Changelog on the site",
      noteZh: "中英双语、深浅主题一致，数据与 ROADMAP.md / CHANGELOG.md 同步。",
      noteEn: "Bilingual and theme-aware, kept in sync with ROADMAP.md and CHANGELOG.md."
    },
    {
      titleZh: "文档站检索",
      titleEn: "Docs search",
      noteZh: "纯前端全文检索 6 篇文档的 90 个段落，支持多关键词高亮、13 平台与版本筛选，结果深链直达阅读器标题。",
      noteEn: "Pure-front-end search across 90 sections of six documents with keyword highlighting, 13-platform and version filters, and deep links into reader headings."
    },
    {
      titleZh: "离线包清单与校验提示",
      titleEn: "Offline bundle manifest & verification hints",
      noteZh: "在 SHA256SUMS.txt 之外输出 manifest.json（文件名、大小、SHA-256）；安装脚本解压前校验并在失败时给出各平台校验命令。",
      noteEn: "A structured manifest.json (file name, size, SHA-256) next to SHA256SUMS.txt; installers verify before extracting and print per-platform verification commands on failure."
    },
    {
      titleZh: "跨端审计、来源归属与工具过滤",
      titleEn: "Cross-host audit, source attribution & tool filtering",
      noteZh: "全端归一化 sourceAgent 并记录工具级审计回执，自动过滤非 MCP Apps 宿主的 APP_ONLY 工具，Inspector 新增宿主活动统计与筛选。",
      noteEn: "Normalized sourceAgent with tool-level audit receipts across hosts, filtered APP_ONLY tools on non-MCP-Apps hosts, and added host activity rollups in Inspector."
    }
  ],
  roadmap: [
    {
      id: "now",
      status: "now",
      titleZh: "正在进行",
      titleEn: "Now",
      scopeZh: "v5.1 · 主线",
      scopeEn: "v5.1 · mainline",
      items: [
        {
          zh: "v5.0.13 主线批次（交互式 CLI 2.0、文档站检索、离线包清单与跨端审计）已全部交付；下一批从「下一步」中排期，优先考虑离线包签名校验。",
          en: "The v5.0.13 mainline batch (Interactive CLI 2.0, docs search, offline bundle manifest, and cross-host audit) has shipped; the next batch comes from Next, starting with signature verification."
        }
      ]
    },
    {
      id: "next",
      status: "next",
      titleZh: "下一步",
      titleEn: "Next",
      scopeZh: "v5.1",
      scopeEn: "v5.1",
      items: [
        {
          zh: "离线包签名校验：在产物清单与 SHA-256 基础上补充发布签名（GPG / minisign）与信任链提示。",
          en: "Offline bundle signature verification: add release signatures (GPG / minisign) and trust-chain hints on top of the manifest and SHA-256."
        },
        {
          zh: "Studio 大库性能：继续优化十万级记忆条目下的首屏、搜索与星图渲染，保持零 SQLite 约束。",
          en: "Studio performance at hundreds of thousands of memory entries while keeping the zero-SQLite constraint."
        },
        {
          zh: "导入器扩展：增强 Claude / Codex / DSH 会话导入的增量识别与去重策略。",
          en: "Smarter incremental importers for Claude / Codex / DSH sessions with better de-duplication."
        }
      ]
    },
    {
      id: "later",
      status: "later",
      titleZh: "更远规划",
      titleEn: "Later",
      scopeZh: "v5.2+",
      scopeEn: "v5.2+",
      items: [
        {
          zh: "团队包治理：.mnemon/team/ 只读团队包的版本对比、审批流与冲突提示。",
          en: "Team-pack governance: diff, approval flow and conflict hints for read-only .mnemon/team/ packs."
        },
        {
          zh: "记忆质量评估面板：把召回基准、Anti-Rot 2.0 与技能评测结果可视化到 Studio 仪表盘。",
          en: "Memory quality dashboard in Studio covering the recall benchmark, Anti-Rot 2.0 and skill evals."
        },
        {
          zh: "更多宿主适配：跟随主流 AI 编程宿主的新扩展协议，持续补齐一键接入与原生面板。",
          en: "Continued native integrations for new AI coding host extension protocols."
        },
        {
          zh: "插件市场生态：开放第三方技能包发布规范与校验流程。",
          en: "Open publishing and verification spec for third-party skill packs."
        }
      ]
    }
  ],
  changelog: [
    {
      version: "5.3.0",
      date: "2026-12-31",
      current: true,
      itemsZh: [
        "可打断进退场原语与统一弹簧动效语言：新增零依赖 ui/src/hooks/usePresence.ts 并接入 Drawer、Modal、CommandPalette 与 ToastBanner，在 ui/workbench.css 落地统一 CSS linear() 弹簧 Token、:active 微压反馈、Switch 拨块拉伸与 prefers-reduced-transparency 降级。",
        "150ms 自适应瞬开与渲染性能减负：移除 ui/src/boot.ts 5,000ms 人工强制开机等待，改为 BOOT_ADAPTIVE_THRESHOLD_MS = 150 自适应瞬开（保留 ?boot=1 1.8s 重播与 4,500ms 兜底），清零全部 transition: all 并将 backdrop-filter 从 11 处精简至 2 处模态遮罩。",
        "第一方 Worker HUD 门禁对齐与云端 CI 闭环：对齐 scripts/docs-health.mjs 的 guestbook-stats-contract 与 patrons 校验，新增 .github/workflows/ci.yml 并在 scripts/deploy-site.test.mjs 改用 import.meta.url 动态解析 docs 路径消除本机路径硬编码。"
      ],
      itemsEn: [
        "Interruptible usePresence motion primitive & unified spring tokens: added zero-dependency ui/src/hooks/usePresence.ts wired into Drawer, Modal, CommandPalette, and ToastBanner, plus CSS linear() spring tokens, tactile :active press feedback, switch-knob stretch, and prefers-reduced-transparency support.",
        "150ms adaptive instant boot & compositor hygiene: replaced the 5,000ms MIN_VISIBLE_MS floor in ui/src/boot.ts with BOOT_ADAPTIVE_THRESHOLD_MS = 150 (keeping 1.8s ?boot=1 replay and 4,500ms fallback), eliminated all transition: all rules, and trimmed backdrop-filter from 11 to 2 modal overlays.",
        "First-party Worker HUD gates & cross-platform CI: aligned docs:health guestbook-stats-contract and patrons checks, added .github/workflows/ci.yml, and resolved DOCS_DIR dynamically via import.meta.url in scripts/deploy-site.test.mjs."
      ]
    },
    {
      version: "5.2.1",
      date: "2026-12-29",
      itemsZh: [
        "M1/M4/M8 召回加权、采纳去重与 Sleep 晋升闭环修复：SearchEngine 在 projectFilter 下放行 spaceId=personal 条目并对 spaceId 归属项目给予 1.3x 加权，透出 adopted 并新增 getVitalitySnapshot()；recordMemoryAdoption() 补齐空采纳跳过审计与会话元数据；findLatestCompileView() 扩大回溯至 100 并按 sessionId 严格绑定防跨会话串味，支持路径/锚点引用识别与按 compile_view 去重；SleepConsolidator 仅晋升正向采纳（adopted >= 2、negativeFeedback === 0）的 L2 事实并优先淘汰负反馈/未采纳 L1 条目。",
        "原生织机双轮播、MapleDataClient v2.6.0、SEO 与合作披露门禁对齐：剥离外挂 kit 改原生织机主题居中双轮播并接入 MapleDataClient v2.2.0–v2.6.0（0ms 秒显三码、360px 零畸变、非激活帧 aria-hidden、原生主题色板）；补齐 canonical / JSON-LD / robots.txt / sitemap.xml；清洗合作披露文案并对齐 docs:health patrons 门禁与单测至 rel=\"sponsored\" 规范。",
        "Cloudflare 自定义域名与 DNS 幂等部署：scripts/deploy-site.mjs 支持自定义域名与 DNS 记录幂等创建并补充单测。"
      ],
      itemsEn: [
        "Close residual M1/M4/M8 recall, adoption dedupe, and sleep promotion gaps: SearchEngine admits spaceId=personal items under projectFilter, applies the 1.3x boost to spaceId-owned items, exposes adopted counts, and adds getVitalitySnapshot(); recordMemoryAdoption() skips empty audits and records session metadata; findLatestCompileView() widens lookback to 100 with strict sessionId binding, anchor/path citation checks, and per-compile_view dedupe; SleepConsolidator promotes only positively-adopted L2 facts (adopted >= 2, negativeFeedback === 0) and evicts negative/unadopted L1 facts first.",
        "Native loom dual carousels, MapleDataClient v2.6.0, SEO, and rel=\"sponsored\" gate alignment: replaced the external kit with native loom-themed centered carousels backed by MapleDataClient v2.2.0–v2.6.0 (0ms QR hydration, 360px viewport hygiene, inactive-slide aria-hidden, native palette); added canonical, JSON-LD, robots.txt, and sitemap.xml; sanitized partner disclosure copy and aligned the docs:health patrons gate and tests with rel=\"sponsored\".",
        "Idempotent Cloudflare custom domain & DNS deployment: updated scripts/deploy-site.mjs for idempotent custom domain and DNS record creation with unit tests."
      ]
    },
    {
      version: "5.2.0",
      date: "2026-12-26",
      itemsZh: [
        "Magpie 宿主「已阻止此内容」修复：移除被沙箱 CSP 拦截的子 iframe，改为顶帧 window.location.replace() 跳转（优先走 Magpie Web magpie.service 反代）；studio-server.ts 仅在 Magpie 伴随模式下放行 Origin: null（ACAO: *）、省略 frame-ancestors 并显式列出回环源；新增 resolveStudioApiUrl() 与 requireLocalhostOrigins 守卫防止收养独立会话。",
        "Magpie 后台循环 CPU 饿死修复：magpie-hooks.ts 新增轻量 computeVaultStateDigest()、单引擎 buildMagpieBundle()、tickInFlight 重入保护、默认 15s 轮询与信号清理，根治每 3 秒同步新建双冷引擎压满 magpie-bun.exe 导致的端口超时。",
        "发版工具与 README 增强：verifyGithubReleaseAssets() 自动携带 GITHUB_TOKEN / GH_TOKEN / gh auth token 规避 HTTP 403；修复 syncRepoVersions() 先覆写 package.json 再读旧版本导致文档未对齐的问题；补齐 README 与 9 平台插件包的 Star 徽章与引导。"
      ],
      itemsEn: [
        "Fix Magpie host blocked-content error: replaced the blocked nested child iframe with top-frame window.location.replace() navigation (preferring magpie.service on Magpie Web); scoped Origin: null (ACAO: *), omitted frame-ancestors, and explicit loopback CSP strictly to Magpie companion mode; added resolveStudioApiUrl() and requireLocalhostOrigins session guards.",
        "Fix Magpie background loop CPU starvation: added computeVaultStateDigest(), single-engine buildMagpieBundle(), tickInFlight re-entrancy guard, 15s default interval, and signal cleanup in magpie-hooks.ts to stop constructing two cold engines every 3s.",
        "Release tooling & README polish: verifyGithubReleaseAssets() now sends GITHUB_TOKEN / GH_TOKEN / gh auth token to avoid HTTP 403 rate limits; fixed syncRepoVersions() reading previous version after overwriting package.json (plus header alignment on re-run); enriched Star badges and CTAs across READMEs and platform plugin bundles."
      ]
    },
    {
      version: "5.1.1",
      date: "2026-12-25",
      itemsZh: [
        "Magpie CSP 兼容修复（Issue #2）：magpie-hooks.ts 补齐 authenticatedUrl（embed=magpie）与动态版本号，studio-server.ts 下发受控 frame-ancestors，ui/src/api/client.ts 仅在真实 connect-src CSP 违规时自动切换内嵌 Studio iframe 并保留离线 live.js 快照回退。",
        "Studio 服务安全加固与产物完整性：严格 Host 白名单、禁用 Origin: null 与 wildcard CORS、CSP/nosniff/no-referrer/Permissions-Policy、认证防爆破锁定（429 + Retry-After）、sanitizeArguments() 防原型链污染与深度上限、URL Token 擦除、无 SourceMap 构建与 dist/ui/integrity.json（SHA-256）、活跃 SSE 优雅停机（~70 ms）。",
        "Studio「精密记忆织机」UI 重塑、5 秒开机动效与 Playwright E2E：落地 DESIGN.md 与 AGENTS.md，亮色 Archival Ivory / 暗色 Obsidian Instrument + Architectural Jade 单一强调色（WCAG AA 4.5:1+）；升级织机经纬 5s 可跳过开机动画与 4 列骨架屏，拆分 SidebarRail / GovBar / AntiRotBanner，补齐 768/390px 抽屉导航与二次确认；新增 17 项真实浏览器 Playwright E2E 全视口双主题零溢出验收。",
        "Dashboard 20.2x 缓存加速与原生零 SQLite 原文溯源：新增 storeSnapshot 与派生分桶缓存（Warm 578.19ms → 28.64ms，gzip -85.0%）；新增跨平台零 SQLite OriginalHistoryStore（默认密钥脱敏、SHA-256 校验、嵌套子代理过滤），接入 memloom_pack_action 与 Inspector「原文溯源」标签页；并纳入 DSH agent/pre-step 轮内自动召回与 200+ 查询召回基准。",
        "13 平台跨端实效闭环与真实冒烟探针：稳定 Node 解析防临时路径污染、Codex Hooks 接入与 config.toml 自动去重、WorkBuddy 双目录同步、MEMLOOM_DISABLE_AUTO_SYNC 测试隔离；新增真实 Hook + MCP stdio 冒烟探针（memloom doctor --smoke），递归兼容 Antigravity 与 Cursor 嵌套 Hook 键名（7/7 hook+mcp 与 13/13 MCP 全部通过）。Studio SyncView 升级为 13 大 Agent 实效矩阵，新增 KPI 条、筛选胶囊、一键修复与实时冒烟回执。",
        "Smart Gate 2.0 噪声拦截诊断与审计轨迹：新增 diagnoseNoiseText() / extractByLocalRulesWithTrace() 7 类噪声拦截原因、合并式 noise_blocked 审计回执（不污染错误与写入计数）、临时/Bot 工作区隔离与跨项目防串味；InspectorView 新增覆盖横幅、可点击噪声筛选项、双语原因标签与历史表格噪声徽章。",
        "幂等引擎、同空间去重与 Studio 治理打磨：WorkspaceBootstrapper 幂等更新与清单级锚点（自动清理历史重复记录、消除 Anti-Rot 误报），MemoryConsolidator 补齐同空间去重守卫，AntiRotEngine 新增 acknowledgeAllFresh() / ack_all；顶栏新增宿主生效胶囊，SpacesView 新增状态筛选、搜索与一键重同步；文档构建统一 LF 换行归一化。",
        "双托管部署、自定义域名与 CI-First 发版防线：Cloudflare Pages 主站绑定 https://memloom.hongmaple.top/（保留 GitHub Pages 镜像），新增快速顶/底跳转与窄屏横向滚动导航、R12 双托管部署脚本、Cloudflare Secrets 一键初始化、CI-First waitCi + 15 项 Release 资产 SHA-256 核验与 docs:health 门禁。"
      ],
      itemsEn: [
        "Magpie CSP fix (Issue #2): added authenticatedUrl (embed=magpie) and resolveCurrentVersion() in magpie-hooks.ts, scoped CSP frame-ancestors in studio-server.ts, and automatic embedded Studio iframe fallback triggered strictly on connect-src CSP violations while keeping live.js offline fallback.",
        "Studio security hardening & artifact integrity: strict Host allowlist, rejected Origin: null and wildcard CORS, CSP/nosniff/no-referrer/Permissions-Policy, auth brute-force lockout (429 + Retry-After), sanitizeArguments() prototype-pollution & depth-limit checks, URL token scrubbing, sourcemap-free builds with dist/ui/integrity.json (SHA-256), and ~70 ms SSE graceful shutdown.",
        "Studio 'Precision Memory Loom' redesign, 5s boot splash & Playwright E2E: added DESIGN.md and AGENTS.md, Archival Ivory / Obsidian Instrument palettes with single Architectural Jade accent (WCAG AA 4.5:1+), SVG warp/weft 5s skippable boot splash and 4-column skeletons, modular SidebarRail / GovBar / AntiRotBanner, responsive 768/390px drawer with close button, ConfirmButton for source removal, and 17 real-browser Playwright E2E checks.",
        "20.2x dashboard cache & native zero-SQLite verbatim history: storeSnapshot + derived caches cut warm latency from 578.19ms to 28.64ms (-95.0%) and gzip payload by 85.0%; added cross-platform zero-SQLite OriginalHistoryStore (default secret redaction, SHA-256 checks, nested subagent filtering) wired into memloom_pack_action and Inspector Verbatim History tab; plus DSH agent/pre-step auto-recall and 200+ query recall benchmark.",
        "13-platform effectiveness loop & live smoke probe: stable Node resolution, Codex Hooks with TOML deduplication, WorkBuddy dual-dir sync, and MEMLOOM_DISABLE_AUTO_SYNC test isolation; added live Hook + MCP stdio smoke testing (memloom doctor --smoke) recursively supporting Antigravity and Cursor hook schemas (7/7 hook+mcp and 13/13 MCP verified). Upgraded Studio SyncView into a 13-agent effectiveness matrix with KPIs, filters, 1-click repair, and inline smoke receipts.",
        "Smart Gate 2.0 noise diagnostics & audit trace: added diagnoseNoiseText() / extractByLocalRulesWithTrace() with 7 rejection reasons, consolidated noise_blocked receipts (excluded from errorCount and writeCalls), ephemeral/bot workspace isolation, and cross-project decision guards; added coverage banner, clickable noise filter, bilingual tags, and legacy table-noise hints in InspectorView.",
        "Idempotent engine, same-space dedup & Studio polish: made WorkspaceBootstrapper idempotent with manifest-scoped anchors and duplicate cleanup, guarded MemoryConsolidator runtime dedup to same-space pairs, added AntiRotEngine.acknowledgeAllFresh() / ack_all, added a governance-bar host status pill, added filters/search/Resync in SpacesView, and normalized docs build EOL to LF.",
        "Dual-host deployment, custom domain & CI-first release guard: bound Cloudflare Pages primary site to https://memloom.hongmaple.top/ alongside the GitHub Pages mirror, added quick jump top/bottom and scrollable mobile nav, R12 dual-host deploy scripts, one-step Cloudflare Secrets setup, CI-first waitCi + 15-asset SHA-256 verification, and expanded docs:health gates."
      ]
    },
    {
      version: "5.0.15",
      date: "2026-12-17",
      itemsZh: [
        "安全扫描误报治理（技能静态审计重构）：将 runStaticSecurityAudit 中远程管道执行检测重构为基于词元拆分的 hasRemotePipeToShell（src/skills/market.ts），移除源码与压缩产物中触发插件市场扫描器「下载并运行代码」误报的字面量正则与告警文案，同时保持对 curl/wget | sh/bash/pwsh/iex 的完整拦截能力。",
        "UI 构建产物不可见字符转义：在 scripts/build-ui.mjs 保留 UTF-8 中文界面的同时，将第三方库（如 Zod v4 波斯语本地化串）带入的零宽/双向控制字符（如 U+200C）转义为标准 \\uXXXX，彻底消除 workbench.html 与 page/app.js 被误报「隐藏文字」的问题，并新增构建产物回归断言测试。"
      ],
      itemsEn: [
        "Security scanner false-positive cleanup (static skill audit refactor): refactored remote pipe-to-shell detection in runStaticSecurityAudit into token-based hasRemotePipeToShell (src/skills/market.ts), removing literal regex and warning text that triggered plugin-scanner \"download and execute\" false positives in minified bundles while preserving full detection for curl/wget | sh/bash/pwsh/iex.",
        "Invisible Unicode escaping in UI bundles: updated scripts/build-ui.mjs to escape zero-width and bidi control characters (such as U+200C from third-party Zod v4 Persian locale strings) as \\uXXXX while keeping UTF-8 CJK UI strings intact, eliminating \"hidden text\" false positives in workbench.html and page/app.js with regression test coverage."
      ]
    },
    {
      version: "5.0.14",
      date: "2026-12-17",
      itemsZh: [
        "编译期版本注入与全平台清单识别：为全部 7 处 esbuild 单文件产物注入 __MEMLOOM_BUILD_VERSION__，统一识别核心与 9 平台清单，根治共享运行时与宿主插件误报 v5.0.0 的问题。",
        "面板在线拉包升级与跨端自愈：新增 syncAndUpgradeAll、installPlatformPluginAsync 与 downloadVerifiedReleaseAsset（强制校验 GitHub Release manifest.json 字节大小与 SHA-256），无本地 dist/ 也能通过 Studio 面板一键升级与自愈，并明确提示 stagedVersion 重启生效。",
        "多平台插件双语 README 与文档门禁：为 9 大平台插件包生成带静态资源的中英双语 README，并在 docs:health 新增 plugin-readmes 契约与 tarball 校验。"
      ],
      itemsEn: [
        "Build-time version injection & cross-host manifest resolution: injected __MEMLOOM_BUILD_VERSION__ across all seven esbuild targets and unified manifest scanning across all host layouts, fixing v5.0.0 misreporting.",
        "Verified online upgrades & cross-host self-healing in Studio: added syncAndUpgradeAll, installPlatformPluginAsync, and fail-closed SHA-256 verified release downloads so Studio 1-Click Update & Sync works without a local dist/ tree and clearly surfaces stagedVersion restart prompts.",
        "Bilingual plugin READMEs & docs health gate: generated bilingual READMEs with assets for all 9 platform bundles and added plugin-readmes verification in docs:health."
      ]
    },
    {
      version: "5.0.13",
      date: "2026-12-16",
      itemsZh: [
        "跨端审计、来源归属与工具过滤（Phase 2）：扩展 TurnAuditStore 审计回执（工具名、通道、耗时、成功态与按宿主/通道聚合），全端归一化 sourceAgent 并注入 --agent 与 MEMLOOM_SOURCE_AGENT（修复 Antigravity mcp_config.json 覆盖缺陷），对非 MCP Apps 宿主隐藏 APP_ONLY 工具，Inspector 新增宿主活动卡与多维筛选。",
        "交互式 CLI 2.0：无参数进入品牌化交互中心，setup / update / uninstall 提供横幅、步骤进度、确认摘要与结果总结（非 TTY 保持纯 JSON）。",
        "站内文档中心与全文检索：新增双语教程（TUTORIALS.md）、FAQ（FAQ.md）、零依赖 Markdown 阅读器与纯前端全文检索（多关键词高亮、13 平台与版本筛选、#doc/<slug>~<索引> 深链定位）。",
        "离线包清单与校验提示：npm run package:release 输出 manifest.json（文件名、字节大小、SHA-256），install.sh / install.ps1 解压前自动校验并输出平台校验命令与重下提示。",
        "官网路线图、更新日志、在线留言、Vercount 访问计数与 docs:health 文档质量门禁上线。"
      ],
      itemsEn: [
        "Cross-host audit, source attribution & tool filtering (Phase 2): extended TurnAuditStore audit receipts (tool name, channel, duration, status, host/channel rollups), normalized sourceAgent with --agent & MEMLOOM_SOURCE_AGENT propagation (fixing the Antigravity mcp_config.json overwrite bug), hid APP_ONLY tools on non-MCP-Apps hosts, and added host activity cards + filters in Inspector.",
        "Interactive CLI 2.0: running memloom without arguments opens a branded interactive hub; setup / update / uninstall provide banners, step progress, confirmation summaries, and recaps (pure JSON in non-TTY).",
        "In-site docs center & full-text search: added bilingual tutorials (TUTORIALS.md), FAQ (FAQ.md), a zero-dependency Markdown reader, and pure-front-end search with keyword highlighting, 13-platform & version filters, and #doc/<slug>~<index> deep links.",
        "Offline bundle manifest & verification hints: npm run package:release emits manifest.json (file name, byte size, SHA-256), and install.sh / install.ps1 verify archives before extracting with per-platform verification commands on failure.",
        "Shipped website Roadmap/Changelog sections, GitHub Issues guestbook, Vercount visit counters, and the docs:health quality gate."
      ]
    },
    {
      version: "5.0.12",
      date: "2026-12-15",
      itemsZh: [
        "新增 Orca v2 原生侧边栏面板插件（install-plugin orca），修复 Studio 空闲竞态。",
        "新增零依赖 13 Agent 交互式安装向导（memloom setup）与 install.ps1 / install.sh 交互式多选菜单。",
        "Studio v5.8：ETag 增量同步与分区缓存、VirtualList 虚拟列表、分屏 Markdown 编辑器、批量操作与窄窗适配。",
        "Studio v5.7：固定顶栏交互、Skill Market 2.0、批量自愈与面板布局打磨。",
        "官网 [data-version] 全量绑定 package.json，截图更新为 6 张实机图版。"
      ],
      itemsEn: [
        "Added the Orca v2 native sidebar panel plugin (install-plugin orca) and fixed a Studio idle race.",
        "Added a zero-dependency 13-agent interactive setup wizard (memloom setup) plus interactive multi-select menus in install.ps1 / install.sh.",
        "Studio v5.8: ETag incremental sync with section cache, VirtualList, split Markdown editor, batch operations and narrow-pane polish.",
        "Studio v5.7: fixed-shell sticky toolbars, Skill Market 2.0, batch self-healing and layout refinements.",
        "Bound every [data-version] placeholder on the website to package.json and refreshed the six Studio plates."
      ]
    },
    {
      version: "5.0.11",
      date: "2026-12-15",
      itemsZh: [
        "对齐 DSH Cordis webServer 扩展方式，补全错误详情。",
        "修正 Magpie 页面标题与启动器超时处理。"
      ],
      itemsEn: [
        "Aligned the DSH Cordis webServer extension contract and surfaced richer error details.",
        "Fixed the Magpie page title and launcher timeout handling."
      ]
    },
    {
      version: "5.0.10",
      date: "2026-12-14",
      itemsZh: [
        "接入 DSH 桌面 profile、Magpie npm 规格与 OpenCode 插件数组，ZCode 安装改为非覆盖式复制。",
        "发版脚本保留完整 TTY 以支持 npm 网页 2FA，自动继承 Windows 代理并增加幂等重试。"
      ],
      itemsEn: [
        "Wired the DSH desktop profile, Magpie npm spec and OpenCode plugin array; ZCode installs now copy without clobbering existing files.",
        "Release scripts keep a full TTY for npm web 2FA, inherit the Windows proxy and retry idempotently."
      ]
    },
    {
      version: "5.0.9",
      date: "2026-12-14",
      itemsZh: [
        "根包双兼容与 9 个独立作用域平台插件包拆分发布。",
        "README 收敛为中文主文档 + 英文镜像，恢复 Star History 图表。"
      ],
      itemsEn: [
        "Shipped the dual-compatible root package plus nine independent scoped platform plugin packages.",
        "Collapsed the Chinese README to one source of truth with an English mirror and restored the Star History chart."
      ]
    },
    {
      version: "5.0.4",
      date: "2026-12-07",
      itemsZh: [
        "协议升级为 Memloom Community License v2.0（制品免费含商用 / 源码商用付费双轨）。",
        "官网重建为「Loom Archive / 织机档案」设计语言：零构建、中英双语、深浅主题。",
        "补充 X、哔哩哔哩、微信公众号「鸿枫技术栈」二维码与作者联系方式。"
      ],
      itemsEn: [
        "Relicensed under Memloom Community License v2.0 (free artifacts including commercial use / paid commercial source use).",
        "Rebuilt the site in the \"Loom Archive\" design language: zero-build, bilingual, light and dark themes.",
        "Added X, Bilibili and the 鸿枫技术栈 WeChat Official Account QR code plus author contacts."
      ]
    },
    {
      version: "5.0.1",
      date: "2026-12-07",
      itemsZh: [
        "新增双轨发版脚本（npm 浏览器授权发布 + GitHub Releases 离线 ZIP / .tgz）。",
        "官网新增 6 张 Studio 实机图版与 4 种安装方式（npx / npm / 离线 ZIP / 源码），修复二维码展示。"
      ],
      itemsEn: [
        "Added dual-track release scripts (npm browser-auth publishing + GitHub Releases offline ZIP / .tgz).",
        "Added six Studio plates and four install modes (npx / npm / offline ZIP / source) to the site and fixed QR rendering."
      ]
    },
    {
      version: "5.0.0",
      date: "2026-12-03",
      itemsZh: [
        "首个 v5 正式版：Preact Studio、12 Agent 插件矩阵、自动更新中心、纯文件分层记忆引擎与 MCP 服务。",
        "原生多平台分发：GitHub Releases、根插件清单与独立作用域 npm 包。"
      ],
      itemsEn: [
        "First v5 stable release: Preact Studio, 12-agent plugin matrix, Auto-Update Center, pure-file tiered memory engine and MCP server.",
        "Native multi-platform distribution: GitHub Releases, root plugin manifests and scoped npm packages."
      ]
    }
  ]
};
