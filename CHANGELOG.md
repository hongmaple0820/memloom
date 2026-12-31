# 更新日志 / Changelog

> 本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 的组织方式与语义化版本。
> **站点入口（双托管）**：Cloudflare 主站 <https://memloom.hongmaple.top/> · GitHub Pages 镜像 <https://hongmaple0820.github.io/memloom/>（内容同步，任一不可达切换另一处）
> 官网同步展示：[主站 #changelog](https://memloom.hongmaple.top/#changelog) · [镜像 #changelog](https://hongmaple0820.github.io/memloom/#changelog)
> 规划中的版本见 [ROADMAP.md](./ROADMAP.md)。

## 5.3.0 - 2026-12-31

### 中文
- **新增 / 可打断进退场原语与统一弹簧动效语言**（`a2e2f81`）：新增零依赖 `ui/src/hooks/usePresence.ts` 并接入 `Drawer`、`Modal`、`CommandPalette` 与 `App.tsx` 的 `ToastBanner`，补齐关闭退场与动画中途反向打断能力；在 `ui/workbench.css` 落地统一 CSS `linear()` 弹簧 Token（`--ease-spring-snappy` / `--dur-instant..sheet-exit`）、按钮与胶囊 `:active` 微压反馈、Switch 拨块拉伸弹簧及 `prefers-reduced-transparency` 降级。
- **变更 / 150ms 自适应瞬开与渲染性能优化**（`a2e2f81`）：移除 `ui/src/boot.ts` 中 5,000ms 人工强制开机等待，改为 `BOOT_ADAPTIVE_THRESHOLD_MS = 150` 自适应阈值（数据 150ms 内就绪零闪现直入工作台；保留 `?boot=1` 1.8s 重播与 `4500ms` 安全兜底）；清零 `ui/workbench.css` 全部 3 处 `transition: all`，并将 `backdrop-filter` 从 11 处精简至仅 2 处模态遮罩（同步更新 `test/v67-boot-splash.test.ts`）。
- **修复 / 对齐第一方 Worker HUD 门禁与 GitHub Actions 跨平台 CI**（`a5dcb78`、`475ed05`、`f359c66`）：更新 `scripts/docs-health.mjs` 与 `scripts/docs-health.test.mjs` 对齐第一方 Worker 主路径（`initWorkerPresence` / `stats.hongmaple.top` / `hud-telemetry-today`）与自然语言伙伴披露；新增 `.github/workflows/ci.yml` 并在 `scripts/deploy-site.test.mjs` 改用 `import.meta.url` 动态解析仓库 `docs` 目录消除本机路径硬编码。

### English
- **Added / Interruptible `usePresence` motion primitive & unified spring tokens** (`a2e2f81`): added zero-dependency `ui/src/hooks/usePresence.ts` wired into `Drawer`, `Modal`, `CommandPalette`, and `ToastBanner` (`App.tsx`) for smooth exit animations and mid-flight interruption; added unified CSS `linear()` spring tokens (`--ease-spring-snappy`, `--dur-instant..sheet-exit`), tactile `:active` micro-press feedback, switch-knob stretch, and `prefers-reduced-transparency` support in `ui/workbench.css`.
- **Changed / 150ms adaptive instant boot & compositor hygiene** (`a2e2f81`): replaced the 5,000ms `MIN_VISIBLE_MS` floor in `ui/src/boot.ts` with `BOOT_ADAPTIVE_THRESHOLD_MS = 150` (instant reveal for fast/cached snapshots, keeping 1.8s explicit `?boot=1` replay and 4,500ms safety timeout); eliminated all 3 `transition: all` rules and trimmed `backdrop-filter` declarations from 11 down to 2 modal overlays (`test/v67-boot-splash.test.ts`).
- **Fixed / First-party Worker HUD gates & cross-platform GitHub Actions CI** (`a5dcb78`, `475ed05`, `f359c66`): aligned `scripts/docs-health.mjs` and `scripts/docs-health.test.mjs` with the first-party Worker primary path (`initWorkerPresence`, `stats.hongmaple.top`, `hud-telemetry-today`) and natural-language partner disclosure; added `.github/workflows/ci.yml` and resolved `DOCS_DIR` dynamically via `import.meta.url` in `scripts/deploy-site.test.mjs`.

## 5.2.1 - 2026-12-29

### 中文
- **M1/M4/M8 召回加权、采纳去重与 Sleep 晋升闭环修复**：`SearchEngine` 在 `projectFilter` 下放行 `spaceId=personal` 条目并对 `spaceId` 归属项目条目给予 `1.3x` 加权，召回结果透出 `adopted` 并新增 `getVitalitySnapshot()`；`MemloomEngine.recordMemoryAdoption()` 补齐空采纳跳过审计与 `sessionId` / `sourceAgent` / `channel` / `compileViewId` 元数据；`findLatestCompileView()` 扩大回溯窗口至 100 并按 `sessionId` 严格绑定防跨会话串味，补齐路径/锚点引用识别与按 `compile_view` 去重；`SleepConsolidator` 改为仅晋升正向采纳（`adopted >= 2` 且 `negativeFeedback === 0`）的 L2 事实并优先淘汰负反馈/未采纳 L1 条目（回归：`test/v77-m1-m4-m8-closed-loop.test.ts`）。
- **原生织机双轮播、`MapleDataClient v2.6.0`、SEO 与合作披露门禁对齐**：剥离外挂 kit 改原生织机主题实现居中双轮播并接入 `MapleDataClient v2.2.0`–`v2.6.0`（0ms 秒显三码、360px 零畸变、非激活帧 `aria-hidden`、织机主题色板）；补齐 `canonical` / JSON-LD / `robots.txt` / `sitemap.xml`；清洗合作披露文案并同步更新 `docs:health` 的 `patrons` 门禁及单测以对齐 `rel="sponsored"` 规范。
- **Cloudflare 自定义域名与 DNS 幂等部署**：`scripts/deploy-site.mjs` 支持自定义域名与 DNS 记录幂等创建并补充回归单测。

### English
- **Close residual M1/M4/M8 recall, adoption dedupe, and sleep promotion gaps**: `SearchEngine` now admits `spaceId=personal` items under `projectFilter`, applies the `1.3x` project boost to `spaceId`-owned items, exposes `adopted` counts in recall results, and adds `getVitalitySnapshot()`; `MemloomEngine.recordMemoryAdoption()` skips empty adoption audits and attaches `sessionId`, `sourceAgent`, `channel`, and `compileViewId` metadata; `findLatestCompileView()` widens lookback to 100 entries with strict `sessionId` binding to prevent cross-session bleed alongside anchor/path citation detection and per-`compile_view` dedupe; `SleepConsolidator` promotes only positively-adopted L2 facts (`adopted >= 2`, `negativeFeedback === 0`) and evicts negative/unadopted L1 facts first (covered by `test/v77-m1-m4-m8-closed-loop.test.ts`).
- **Native loom dual carousels, `MapleDataClient v2.6.0`, SEO, and `rel="sponsored"` gate alignment**: replaced the external kit with native loom-themed centered carousels backed by `MapleDataClient v2.2.0`–`v2.6.0` (0ms QR hydration, 360px viewport hygiene, inactive-slide `aria-hidden`, native theme palette); added `canonical`, JSON-LD, `robots.txt`, and `sitemap.xml`; sanitized partner disclosure copy and aligned the `docs:health` `patrons` check and tests with the `rel="sponsored"` standard.
- **Idempotent Cloudflare custom domain & DNS deployment**: updated `scripts/deploy-site.mjs` for idempotent custom domain and DNS record creation with unit test coverage.

## 5.2.0 - 2026-12-26

### 中文
- **层级预算治理、自动睡眠摘要、诊断日志与遥测增强**：修复 L0/L1/L2/L3 层级预算语义与自动睡眠消化，新增诊断日志与累计遥测追踪，完善跨端路径归一化与 Studio UI 视图（`TiersView` / `SpacesView` / `InspectorView` / `SyncView` / `CompositionView`）。
- **临时工作区守卫修正**：允许系统临时目录下的项目子目录通过 `WorkspaceBootstrapper` 临时工作区守卫校验（回归：`test/v75-batch1-tiers-sleep-ephemeral.test.ts`）。

### English
- **Tier budget governance, auto-sleep digests, diagnostics, and telemetry**: refined L0/L1/L2/L3 tier budget semantics and auto-sleep digestion, added diagnostics logging and cumulative telemetry tracking, improved cross-OS path normalization, and polished Studio views (`TiersView`, `SpacesView`, `InspectorView`, `SyncView`, `CompositionView`).
- **Ephemeral workspace guard fix**: allowed project subdirectories under OS tmpdir in `WorkspaceBootstrapper` (covered by `test/v75-batch1-tiers-sleep-ephemeral.test.ts`).

## 5.1.2 - 2026-12-25

### 中文
- **Magpie 宿主「已阻止此内容」修复**：移除会触发沙箱 CSP 拦截的子 `<iframe>`，改为捕获 `connect-src` 违规后通过顶帧 `window.location.replace()` 跳转到认证地址（优先走 Magpie Web `magpie.service` 反代前缀）；`studio-server.ts` 仅在 Magpie 伴随模式（`allowLocalhostOrigins: true`）下放行 `Origin: null`（带 `ACAO: *`）、省略 `frame-ancestors` 并在 CSP 中显式列出本机回环源；新增 `resolveStudioApiUrl()` 与 `requireLocalhostOrigins` 探测守卫，防止收养独立模式会话。
- **Magpie 后台循环 CPU 饿死修复**：`magpie-hooks.ts` 新增轻量 `computeVaultStateDigest()` 索引摘要检测、单引擎 `buildMagpieBundle()`、`tickInFlight` 重入保护、默认 15s 轮询间隔与信号监听清理，避免空闲时每 3 秒同步新建两个冷引擎压满 `magpie-bun.exe` 事件循环导致端口超时。
- **发版脚本与 README 增强**：`scripts/release.mjs` 的 `verifyGithubReleaseAssets()` 支持读取 `GITHUB_TOKEN` / `GH_TOKEN` / `gh auth token` 规避 `HTTP 403` 限流，并修复 `syncRepoVersions()` 先覆盖 `package.json` 再读旧版本导致文档未同步的问题；补齐 README 与 9 平台插件包的 Star 徽章与引导说明。

### English
- **Fix Magpie host "blocked content" error**: replaced the nested child `<iframe>` blocked by Magpie's sandbox CSP with top-frame `window.location.replace()` navigation (preferring the `magpie.service` reverse-proxy prefix on Magpie Web). `studio-server.ts` now permits `Origin: null` (with `ACAO: *`), omits `frame-ancestors`, and explicitly names loopback origins in CSP strictly when `allowLocalhostOrigins: true` (standalone mode stays locked down). Added `resolveStudioApiUrl()` and `requireLocalhostOrigins` probing to avoid adopting standalone sessions.
- **Fix Magpie background loop CPU starvation**: added lightweight `computeVaultStateDigest()`, single-engine `buildMagpieBundle()`, a `tickInFlight` re-entrancy guard, a 15s default polling interval, and signal cleanup in `magpie-hooks.ts` so idle ticks stop constructing two cold engines every 3s and starving `magpie-bun.exe`.
- **Release tooling & README polish**: `verifyGithubReleaseAssets()` in `scripts/release.mjs` now passes `GITHUB_TOKEN` / `GH_TOKEN` / `gh auth token` to avoid `HTTP 403` rate limits, and `syncRepoVersions()` captures the previous version before overwriting `package.json` (plus aligns canonical README/ROADMAP headers on re-run); enriched Star badges and CTAs across READMEs and platform plugin bundles.

## 5.1.1 - 2026-12-25

### 中文
- **Windows 部署脚本 `.cmd` 垫片兼容修复**：`scripts/deploy-site.mjs` 新增 `resolveExecSpec()`，在 Windows 上将 `npx` / `npm` / `cf` / `wrangler` 安全包装为 `cmd.exe /d /c <cmd>.cmd ...`（保持 `shell: false`，消除 `spawnSync npx ENOENT` 与 `DEP0190` 告警）；`scripts/deploy-site.test.mjs` 补充 `win32`/`linux` 回归测试。
- **发版脚本补齐 `docs/docs-search-index.js` 自动提交清单**：将 `docs/docs-search-index.js` 加入 `scripts/release.mjs` 的 `VERSION_FILES`，避免递增版本号后遗留未提交的检索索引改动阻塞下次发版。
- **官网门户资源同步**：纳入官网 `docs/index.html` 与 `docs/assets/maple-portal-*` 门户组件更新并同步预渲染索引。

### English
- **Windows `.cmd` shim compatibility fix in deploy script**: added `resolveExecSpec()` in `scripts/deploy-site.mjs` to wrap `npx` / `npm` / `cf` / `wrangler` via `cmd.exe /d /c <cmd>.cmd ...` on `win32` with `shell: false`, eliminating `spawnSync npx ENOENT` and `DEP0190` warnings; added `win32`/`linux` unit tests in `scripts/deploy-site.test.mjs`.
- **Include `docs/docs-search-index.js` in release version bump**: added `docs/docs-search-index.js` to `VERSION_FILES` in `scripts/release.mjs` so regenerated search indices are committed automatically alongside release bumps.
- **Website portal asset sync**: ships the `docs/index.html` and `docs/assets/maple-portal-*` updates with refreshed prerendered search index.

## [Unreleased]

### 中文
- **官网三处显眼的 Star 引导**：① **顶栏常驻**：原 GitHub 链接升级为强调色 `★ STAR <实时数>` 按钮（吸顶顶栏，全站随时可点，hover 反白）；② **Hero 主按钮**：`★ Star on GitHub <实时数>` 与 Install 并列，取代原来的次要 GitHub 链接；③ **页脚前 CTA 区**：新增 `#star` 区块（`[ OPEN SOURCE · COMMUNITY LICENSE ]` 眉标 + 衬线大标题「觉得好用？点个 Star，让更多工程师看见 Memloom。」+ 说明 + 大号按钮 + 「N 人已 Star」），中英双语同步。三处读数与 HUD 共用同一次 shields/GitHub API 拉取，初始只显示中性 `—`、绝不写死数字，读取失败统一变浅为 `—`；新增 `docs:health` 的 `star-ask` 门禁（三处 CTA 必须存在、指向仓库、安全新窗口打开、带双语 aria-label、占位不得写死数字）与负向断言。
- **官网 HUD 增加 GitHub Star 数**：hero 右栏「实时计数」仪表组新增「GitHub Star」一行，读真实公开星标数——主读 shields.io 服务端缓存 JSON（`img.shields.io/github/stars/<owner>/memloom.json`，不占访客 IP 的 GitHub 匿名配额），失败回落公开 GitHub API 的 `stargazers_count`，`sessionStorage` 缓存 30 分钟，两端重试 2 次仍失败只把这一行显示 `—` 并变浅，不写死、不自增；数字可点击直达仓库，≥1000 自动缩写为 `1.2k`；Star 数与访问域名无关，主站与镜像都照常显示；中英文标签与脚注同步（脚注补上 GitHub stars 来源披露）；`docs:health` 的 `dom-contract` / `guestbook-stats-contract` 增加 `hudStars` 与 shields / GitHub API / `stargazers_count` / `initStars` 的针脚及负向断言。
- **官网 HUD 实时在线人数**：hero 右栏规格表下方新增「实时计数」仪表块，首位读数改为**当前在线**（PubNub 公开 demo keyset 的 presence 占用数：每个浏览器一个稳定 uuid，每 2 分钟心跳，占用数即最近 5 分钟活跃会话数；心跳与读数分别 120s / 60s，关页面时主动 `leave`、从 bfcache 恢复时补心跳）。同时移除「本页浏览」一行，HUD 只留 在线 / 全站访问 / 访客数 三行，页脚不再有任何统计。计数器读数具备自愈状态机：数字晚到不会被清成 `—`，等满 30 秒仍读不到才提示不可用；切中英文时脚注按状态重算。**并修正一处数据正确性问题**：Vercount 按 host 聚合，`github.io` / `pages.dev` 这类共享域是所有站点共用一个桶（实测镜像站读到的 409 / 244 是整个 `github.io` 的数字），因此只在 `*.hongmaple.top` 上渲染 Vercount 读数，镜像站显示 `—` 并注明「访问计数只在 memloom.hongmaple.top 统计」；在线人数与域名无关，两端都照常显示。
- **面板开机动效与骨架屏过渡**：新增共享片段 `ui/boot-splash.html`，由 `build-ui.mjs` 与 `build-plugin.mjs` 统一注入到**全部宿主面板入口**（单文件 Studio、Magpie `page/`、Orca `panel/`，以及 9 个平台包内的 `ui/workbench.html`），避免三处模板各自漂移。开机动画最短展示 5 秒（`MIN_VISIBLE_MS = 5000`），支持「跳过」按钮、点击卡片外、`Esc` 三种立即跳过方式，进度条渐进 + 状态文案轮播（中英双语，跟随面板语言）；满 5 秒无条件交接给骨架屏 `StudioSkeleton`（治理栏 + 工具条 + 卡片网格 + 行占位），因此数据慢时也不会看到空框闪烁或面板卡死。`prefers-reduced-motion` 下动画全部关闭并瞬时收尾，窄屏（≤520px）紧凑布局；标记缺失的旧缓存 HTML 会自动补建最小 splash 保持向后兼容。新增 `test/v67-boot-splash.test.ts` 锁定该契约（同源片段、占位符注入、5 秒下限、跳过路径、骨架屏、减动效降级、产物自包含无残留占位符）。
- **Secrets 初始化支持环境变量 Token**：`setup-secrets.mjs` 现在优先读取当前终端环境变量 `CLOUDFLARE_API_TOKEN`（零交互、不回显、不进命令行参数），未设置时才回退隐藏输入；新增 `--prompt` 强制隐藏输入覆盖环境变量，Account ID 按 `--account-id` > `CLOUDFLARE_ACCOUNT_ID` > 自动获取排列。摘要回显 `tokenSource` / `accountSource` 便于审计，但绝不回显 Token 值。解决工具进程与用户终端会话隔离时取不到 Token 的实际问题（对齐开源规范 v2.8）。

### English
- **Three prominent GitHub star CTAs on the website**: (1) **Sticky masthead** — the old GitHub link becomes an accent-colored `★ STAR <live count>` button that stays reachable on every scroll; (2) **Hero action** — `★ Star on GitHub <live count>` sits beside Install, replacing the secondary GitHub link; (3) **Pre-footer CTA band** — a new `#star` section (`[ OPEN SOURCE · COMMUNITY LICENSE ]` kicker, serif headline "Useful? A star helps more engineers find Memloom.", explanation, large button and a "N stars so far" line), fully bilingual. All three counts share the same single shields / GitHub API fetch as the HUD row: they start as a neutral `—`, are never hardcoded, and dim to `—` if both endpoints fail. Added the `star-ask` gate to `docs:health` (all three CTAs must exist, link to the repo, open safely in a new tab, carry bilingual aria-labels, and never hardcode a count) with negative assertions.
- **GitHub stars in the hero HUD**: the "Live counters" instrument group now carries a **GitHub stars** row reading the real public star count — primarily shields.io's server-cached JSON (`img.shields.io/github/stars/<owner>/memloom.json`, sparing visitors' anonymous GitHub IP quota), falling back to the public GitHub API `stargazers_count`, cached in `sessionStorage` for 30 minutes; if both endpoints still fail after two retries the row alone shows `—` in a dimmed tone, never hardcoded or locally incremented. The number links straight to the repo and abbreviates to `1.2k` past a thousand; stars are host-independent and show on both the primary site and the mirror; labels and the footnote stay bilingual (footnote now discloses the GitHub stars source); `dom-contract` / `guestbook-stats-contract` in `docs:health` add needles for `hudStars`, shields, the GitHub API, `stargazers_count` and `initStars` plus negative assertions.
- **Online-now in the hero HUD**: the spec panel now carries a "Live counters" instrument block whose first readout is **how many people are reading right now** (Presence occupancy on PubNub's public demo keyset: one stable uuid per browser, a heartbeat every 2 minutes, so occupancy is the count of sessions active in the last five minutes; heartbeats and reads run at 120s / 60s, the session sends `leave` on pagehide and re-beats when restored from the bfcache). The "Page views" row is gone — the HUD keeps Online / Site views / Visitors, and the footer carries no statistics at all. The readout also self-heals: a value that lands late is never blanked to an em dash, "unavailable" only appears after 30 seconds of polling, and switching language recomputes the footnote from the current state. **Plus a data-correctness fix**: Vercount aggregates by host, and shared domains such as `github.io` / `pages.dev` put every site in one bucket (the mirror really reported 409 / 244, which is the whole of `github.io`), so Vercount readouts only render on `*.hongmaple.top`; the mirror shows `—` with "Visit counts are kept on memloom.hongmaple.top". Online-now is host-independent and shows on both.
- **Panel boot splash & skeleton hand-off**: added a single shared fragment `ui/boot-splash.html`, injected by `build-ui.mjs` and `build-plugin.mjs` into **every host panel entry** (single-file Studio, Magpie `page/`, Orca `panel/`, plus the `ui/workbench.html` inside all 9 platform bundles) so the three templates can no longer drift apart. The splash shows for at least 5 seconds (`MIN_VISIBLE_MS = 5000`), can be skipped at any time (skip button, click outside the card, `Esc`), animates progress with rotating bilingual status copy that follows the panel locale, and — once the minimum elapses — always hands off to the `StudioSkeleton` (governance bar, toolbar, card grid, row placeholders), so a slow first snapshot never leaves an empty frame or a frozen panel. `prefers-reduced-motion` disables every animation and finishes instantly, narrow screens (≤520px) get a compact layout, and stale cached HTML without the marker builds a minimal fallback splash for backwards compatibility. Added `test/v67-boot-splash.test.ts` to lock the contract (single source, placeholder injection, 5s floor, skip paths, skeleton, reduced-motion fallback, self-contained artifacts with no leftover placeholders).
- **Secrets bootstrap reads Token from env**: `setup-secrets.mjs` now prefers the current terminal's `CLOUDFLARE_API_TOKEN` env var (zero-interaction, no echo, never in argv), falling back to hidden input only when unset; added `--prompt` to force hidden input over the env var, and Account ID precedence of `--account-id` > `CLOUDFLARE_ACCOUNT_ID` > auto-detect. The summary echoes `tokenSource` / `accountSource` for audit but never the Token value. This fixes the real-world case where a tool process cannot reach the user's terminal-scoped Token (aligned with open-source spec v2.8).

## 5.1.0 - 2026-12-25

### 中文
- **Magpie CSP（`connect-src 'none'`）兼容修复（Issue #2）**：`src/opencode-magpie/magpie-hooks.ts` 补齐 `authenticatedUrl`（附 `embed=magpie`）并统一使用 `resolveCurrentVersion()` 替换硬编码版本；`src/web/studio-server.ts` 在 `allowLocalhostOrigins` 模式下通过 CSP `frame-ancestors` 放行本机 loopback 与 `wails://wails.localhost:*` 嵌入；`ui/src/api/client.ts` 与 `ui/src/App.tsx` 仅在真实 `securitypolicyviolation`（`connect-src`）触发时自动切换内嵌 Studio iframe，瞬时离线时保留 `live.js` 快照回退，避免空白错误页（回归覆盖：`test/v73-security-magpie-perf.test.ts`）。
- **Studio 服务安全防攻击与产物完整性加固**：`src/web/studio-server.ts` 新增严格 `Host` 白名单（防 DNS Rebinding）、禁用 `Origin: null` 与 `Access-Control-Allow-Origin: *`、统一下发 CSP / `nosniff` / `no-referrer` / `Permissions-Policy` / `CORP`、认证防爆破锁定（15 次失败/60s → HTTP `429` + `Retry-After`）、`/api/tool` 限流、`sanitizeArguments()` 原型链污染过滤与深度上限校验（>20 层返回 HTTP `400`）、HTML `<meta>` token 转义、`/favicon.ico` `204` 消除 404、`>= 2048 B` gzip 压缩与活跃 SSE 优雅停机（`closeIdleConnections` / `closeAllConnections`，实测 `~70 ms`）；`ui/src/main.tsx` 启动后立即擦除 URL `?token=`；`scripts/build-ui.mjs` 与 `scripts/build-plugin.mjs` 全量禁用 SourceMap 并生成 `dist/ui/integrity.json` SHA-256 完整性清单。
- **Studio UI「精密记忆织机」重塑、5 秒开机织机动效与响应式闭环**：落地 `DESIGN.md`、`AGENTS.md` 与 `.agents/` 治理规范；重构亮色 Archival Ivory / 暗色 Obsidian Instrument + 单一 Architectural Jade 强调色体系（补齐 `color-scheme` / `accent-color`，`--ink-3` 达标 WCAG AA 4.5:1+ 对比度）；升级 `ui/boot-splash.html` / `ui/src/boot.ts` / `StudioSkeleton.tsx` 为织机经纬 SVG 动效与 4 列骨架屏（保留 `5000ms` 下限、跳过、`Esc` 与 `prefers-reduced-motion`）；拆分 `App.tsx`（1,209 → 891 行）为 `SidebarRail` / `GovBar` / `AntiRotBanner`，补齐 `768px` / `390px` 抽屉导航（含 `×` 关闭）与 `.sub-tabs` 淡出提示，`SkillMarketTab` 移除自定义源改为 `<ConfirmButton>` 二次确认；新增 17 项真实浏览器 Playwright E2E（`scripts/e2e-studio.mjs`，1440/768/390px × 亮暗双主题零横向溢出，0 控制台错误）。
- **Dashboard 20.2x 缓存加速与原生零 SQLite 原文溯源（替代 PR #1）**：`src/mcp/dispatcher.ts` 新增 `storeSnapshot`（按记录目录与 oplog 文件签名缓存）、`tierStats`、`spaces`、`antiRot`、`auditBundle`、`skillLedgerBundle`（跟踪真实 `engine.skills.market.registriesPath`）、`projectionPreview` 与 `statusTimeline` 分桶缓存，并将 `computeStoreStatSig` 纳入 `computeDashboardVersion()`；实测同种子临时库 Warm 均值由 `578.19 ms` 降至 **`28.64 ms`**（**20.2x 提速 / -95.0%**），Cold 由 `3,299.78 ms` 降至 `1,767.80 ms`，HTTP gzip L5 载荷由 `832,940 B` 降至 **`125,045 B`**（**-85.0%**）。新增零 SQLite 跨平台 `OriginalHistoryStore`（`src/store/original-history.ts`，纯文件 JSONL + SHA-256 校验 + 默认密钥脱敏 + `excludedWorkspaces`/静音空间与嵌套 `session.source` 子代理过滤），接入 `memloom_pack_action` 与 Inspector「原文溯源」标签页（回归覆盖：`test/v74-original-history-and-fast-cache.test.ts`）。
- **轮内自动召回与评测基准增强**：纳入 DSH `agent/pre-step` 轮内自动召回、结构化项目过滤（M1）、采用率活力反馈与审计（M4/M8）、`recallReason` 透传（M3）、Stop 长对话分段消化、本地 Ollama 嵌入模型探测，以及 200+ 查询 LongMemEval 五维召回基准（`v68`–`v72`）。
- **13 平台跨端实效闭环与真实冒烟探针**：新增稳定 Node 解析（`resolveStableNodeBinary()` / `isEphemeralNodeBinary()`）杜绝临时或 IDE 内嵌 Node 污染宿主配置；补齐 Codex Hooks（`~/.codex/hooks.json` 的 `SessionStart` / `Stop`，无损保留第三方 Hook）与 `stripUnfencedCodexMemloomBlock()` 自动去重重复 TOML 块；支持 WorkBuddy 双目录（`.workbuddy` + `.workbuddy-ai`）同步与部分缺失告警；新增 `MEMLOOM_DISABLE_AUTO_SYNC` 防止测试子进程污染真实宿主目录。新增真实端到端 Hook + MCP stdio 冒烟探针（`smokeTestAgentPlatform()` / `memloom doctor --smoke`），递归兼容 Antigravity（`memloom-lifecycle.SessionStart`）与 Cursor（`hooks.sessionStart`）嵌套键名，本机 7/7 Hook 双通道与 13/13 MCP 平台全部实测通过。Studio `SyncView` 升级为 13 大 Agent 实效矩阵，新增 KPI 概览条、状态筛选胶囊、逐卡实时遥测、一键修复与「真实冒烟 / 全量真实冒烟」回执条。
- **Smart Gate 2.0 噪声拦截诊断与审计轨迹**：新增 `diagnoseNoiseText()` 与 `extractByLocalRulesWithTrace()`，按 7 类原因（`too_short` / `no_reply` / `code_block` / `markdown_table` / `ai_narration` / `interrogative_question` / `assistant_preference`）拦截噪声并保留结构化记录；`TurnAuditStore` 新增合并式 `noise_blocked` 回执（不计入 `errorCount` 与 `writeCalls`）；新增 `isInternalOrEphemeralWorkspace()` 阻止 `.orca/bots/` 等内部/临时目录自动建空空间，并隔离 `personal` 中显式引用他仓路径的未置顶决策防串味。`InspectorView` 新增跨端覆盖横幅、可点击噪声拦截筛选项、双语原因标签、样本预览及历史表格噪声徽章。
- **幂等引擎、同空间去重与 Studio 治理打磨**：`WorkspaceBootstrapper` 改为幂等更新与 `supersede` 并支持 `duplicatesCleaned` 历史去重，将 `Tech stack` 事实锚点收敛至根清单文件（消除普通 `src/` 改动引起的 Anti-Rot 误报）；`MemoryConsolidator` 补齐运行时事实去重的同空间守卫，避免跨空间误合并；`AntiRotEngine` 新增 `acknowledgeAllFresh()` 与 `memloom_anti_rot` 的 `ack_all` 操作；Studio 顶栏新增可点击的宿主生效状态胶囊，`SpacesView` 新增全部/召回开启/已静音筛选、实时搜索与「重新同步」一键幂等刷新；`docs-pages.mjs` / `docs-health.mjs` 统一 LF 换行归一化，根除 Windows/Linux 构建哈希漂移。
- **官网启用自定义域名**：Cloudflare Pages 主站绑定 `https://memloom.hongmaple.top/`（根域已是鸿枫官网，故用独立子域），DNS CNAME 代理开启、SSL Full Strict，HTTPS 200 核验通过；GitHub Pages 镜像保留 `github.io`。README、RELEASE 文档与部署命令同步。
- **官网快速上到顶 / 快速下到底与窄屏导航**：页面右下角新增固定悬浮的「顶部 / 底部」按钮（`#quickJump` / `#jumpTop` / `#jumpBottom`），点击平滑滚动直达页面首尾，尊重 `prefers-reduced-motion` 并支持中英双语标签与打印隐藏；窄屏导航改为可横向滚动；`docs:health` 新增 `quick-jump` 门禁。
- **R12 双托管部署与 CI-First 发版防线**：新增 `deploy-site.mjs` / `deploy-site.ps1` / `deploy-site.sh` / `scripts/release-both.cmd`，支持 GitHub Pages 与 Cloudflare 直接部署 + 自定义域名、`--dry-run` 预演与 HTTPS 200 核验；无 Wrangler 配置时使用 `cf` CLI，有配置时才用 `wrangler`。
- **Cloudflare Secrets 一键初始化**：新增 `scripts/setup-secrets.mjs` / `.cmd` 与单测，本机 GCM 校验 repo admin、隐藏输入 Token、校验并获取 Account ID，用 PyNaCl `SealedBox` 加密写入两项 Secrets 并触发部署工作流；`--dry-run` 实测无远端写入。
- **CI-First 发版顺序反转与发布面门禁**：`split` / `github` 模式默认 `waitCi`（缺 `gh` CLI 拒绝盲发 npm），推 Tag 后先核验 GitHub Release 的 `SHA256SUMS.txt` 与 15 项必需资产，再发布 npm；`release.ps1` 暴露 `-NoWaitCi` / `-SkipReleaseVerify` 应急开关；`docs:health` 新增 `dual-deploy` 检查与负向自测。

### English
- **Magpie CSP (`connect-src 'none'`) compatibility fix (Issue #2)**: added `authenticatedUrl` (with `embed=magpie`) and `resolveCurrentVersion()` in `src/opencode-magpie/magpie-hooks.ts`; added loopback / `wails://wails.localhost:*` CSP `frame-ancestors` allowance in `src/web/studio-server.ts` under `allowLocalhostOrigins`; updated `ui/src/api/client.ts` and `ui/src/App.tsx` to seamlessly switch to an embedded Studio iframe strictly on genuine `securitypolicyviolation` (`connect-src`) events while keeping the `live.js` offline snapshot fallback on transient outages (covered by `test/v73-security-magpie-perf.test.ts`).
- **Studio server security hardening & artifact integrity**: added strict `Host` validation (anti-DNS-rebinding), rejected `Origin: null` and removed wildcard `Access-Control-Allow-Origin: *`, emitted CSP / `nosniff` / `no-referrer` / `Permissions-Policy` / `CORP`, added auth brute-force lockout (15 fails / 60s → HTTP `429` + `Retry-After`), `/api/tool` flood limiting, `sanitizeArguments()` prototype-pollution stripping with depth-limit rejection (`>20` → HTTP `400`), HTML `<meta>` token escaping, `/favicon.ico` `204`, `>= 2048 B` gzip compression, and graceful SSE shutdown (`closeIdleConnections` / `closeAllConnections`, ~70 ms); scrubbed `?token=` from browser URL bar in `ui/src/main.tsx`; enforced `sourcemap: false`, `legalComments: "none"`, `drop: ["debugger"]` across UI/plugin builds and emitted `dist/ui/integrity.json` (SHA-256).
- **Studio "Precision Memory Loom" redesign, 5s boot splash & responsive closed-loop**: added `DESIGN.md`, `AGENTS.md`, and `.agents/`; rebuilt Archival Ivory (light) / Obsidian Instrument (dark) tokens with a single Architectural Jade accent (`color-scheme` / `accent-color`, WCAG AA 4.5:1+ `--ink-3`); upgraded `ui/boot-splash.html`, `ui/src/boot.ts`, and `StudioSkeleton.tsx` with SVG loom warp/weft animation and 4-column skeletons (preserving `5000ms` floor, skip, `Esc`, and `prefers-reduced-motion`); decomposed `App.tsx` (1,209 → 891 lines) into `SidebarRail` / `GovBar` / `AntiRotBanner`, added responsive `768px` / `390px` drawer (with `×` close) and `.sub-tabs` scroll fade, switched custom source removal in `SkillMarketTab` to `<ConfirmButton>`, and added 17 real-browser Playwright E2E checks (`scripts/e2e-studio.mjs`, 1440/768/390px × light/dark zero horizontal overflow, 0 console errors).
- **20.2x faster dashboard cache & native zero-SQLite verbatim history (superseding PR #1)**: added `storeSnapshot`, `tierStats`, `spaces`, `antiRot`, `auditBundle`, `skillLedgerBundle` (tracking `engine.skills.market.registriesPath`), `projectionPreview`, and `statusTimeline` caches plus `computeStoreStatSig` inside `computeDashboardVersion()` in `src/mcp/dispatcher.ts`, cutting warm `buildDashboardPayload()` latency from `578.19 ms` to **`28.64 ms`** (**20.2x faster / -95.0%**), cold from `3,299.78 ms` to `1,767.80 ms`, and gzip L5 wire payload from `832,940 B` to **`125,045 B`** (**-85.0%**). Added cross-platform zero-SQLite `OriginalHistoryStore` (`src/store/original-history.ts`: append-only JSONL, SHA-256 verification, default secret redaction, `excludedWorkspaces` / muted-space + symlink guards, nested `session.source` filtering), wired into `memloom_pack_action` and Inspector "Verbatim History" tab (covered by `test/v74-original-history-and-fast-cache.test.ts`).
- **Per-turn auto-recall & expanded benchmark**: included DSH `agent/pre-step` per-turn recall, structured project filtering (M1), adoption vitality/audit (M4/M8), `recallReason` passthrough (M3), segmented long-transcript digestion, local Ollama embedding detection, and 200+ query LongMemEval 5-ability recall benchmark (`v68`–`v72`).
- **13-platform effectiveness loop & live smoke probe**: added stable Node resolution (`resolveStableNodeBinary()` / `isEphemeralNodeBinary()`) to prevent ephemeral/IDE-embedded runtimes from polluting host configs; added Codex Hooks (`~/.codex/hooks.json` `SessionStart` / `Stop` preserving third-party hooks) and `stripUnfencedCodexMemloomBlock()` TOML deduplication; added WorkBuddy dual-directory sync (`.workbuddy` + `.workbuddy-ai`) with partial-sync warnings; added `MEMLOOM_DISABLE_AUTO_SYNC` to isolate test runs. Added `smokeTestAgentPlatform()` / `memloom doctor --smoke` performing live Hook + MCP stdio handshakes (`initialize` -> `tools/list` -> `tools/call memloom_compile_view`), recursively supporting nested Antigravity (`memloom-lifecycle.SessionStart`) and camelCase Cursor (`hooks.sessionStart`) hook schemas (7/7 Hook+MCP and 13/13 MCP verified). Upgraded Studio `SyncView` with a 13-agent effectiveness matrix, KPI strip, status filters, live telemetry, 1-click repair, and inline smoke receipts.
- **Smart Gate 2.0 noise diagnostics & audit trace**: added `diagnoseNoiseText()` and `extractByLocalRulesWithTrace()` covering 7 rejection reasons (`too_short` / `no_reply` / `code_block` / `markdown_table` / `ai_narration` / `interrogative_question` / `assistant_preference`); added consolidated `noise_blocked` receipts in `TurnAuditStore` (excluded from `errorCount` and `writeCalls`); added `isInternalOrEphemeralWorkspace()` to skip `.orca/bots/` and worktree directories and scoped unpinned `personal` decisions away from unrelated repos. Enhanced `InspectorView` with a cross-platform coverage banner, clickable noise-blocked filter badge, bilingual reason tags, sample previews, and legacy table-noise hints.
- **Idempotent engine, same-space dedup & Studio governance polish**: made `WorkspaceBootstrapper` idempotent with manifest-scoped anchors for `Tech stack` facts (eliminating volatile `src/` Anti-Rot false positives) and automatic duplicate cleanup; added same-space guarding to `MemoryConsolidator` runtime deduplication; added `AntiRotEngine.acknowledgeAllFresh()` and `memloom_anti_rot` `ack_all`; added a clickable host effectiveness pill in the Studio governance bar and Active/Muted filters, search, and 1-click Resync in `SpacesView`; normalized EOL to LF in `docs-pages.mjs` / `docs-health.mjs` to eliminate Windows/Linux hash drift.
- **Custom domain for the site**: Cloudflare Pages primary site bound to `https://memloom.hongmaple.top/` (the apex already serves the author's homepage, so a dedicated subdomain is used), DNS CNAME proxied with Full Strict SSL, HTTPS 200 verified; the GitHub Pages mirror stays on `github.io`. README, RELEASE docs and deploy commands updated.
- **Site quick jump top / bottom & narrow-screen nav**: added fixed floating "Top / Bottom" buttons (`#quickJump` / `#jumpTop` / `#jumpBottom`) at the bottom-right honoring `prefers-reduced-motion`, bilingual labels, and print hiding; replaced narrow-screen hidden nav with horizontal scrolling; added a `quick-jump` gate to `docs:health`.
- **R12 dual-host deployment & CI-first release guard**: added `deploy-site.mjs` / `deploy-site.ps1` / `deploy-site.sh` / `scripts/release-both.cmd` for GitHub Pages plus direct Cloudflare Pages deployment with custom domains, `--dry-run` and HTTPS 200 verification; uses `cf` CLI unless a Wrangler config exists.
- **One-step Cloudflare Secrets setup**: added `scripts/setup-secrets.mjs` / `.cmd` with unit tests: GCM repo-admin check, hidden token input, token/account verification, PyNaCl `SealedBox` encryption into two GitHub Secrets, workflow dispatch and a no-remote-write `--dry-run`.
- **CI-first release order & release-surface gates**: `split` / `github` modes now wait for CI by default (no `gh` CLI means no blind npm publish) and verify `SHA256SUMS.txt` plus all 15 required GitHub Release assets before npm publish; `release.ps1` exposes `-NoWaitCi` / `-SkipReleaseVerify` emergency switches; added `dual-deploy` checks with negative tests to `docs:health`.

## 5.0.15 - 2026-12-17

### 中文
- **安全扫描误报治理（技能静态审计重构）**：将 `runStaticSecurityAudit` 中远程管道执行检测重构为基于词元拆分的 `hasRemotePipeToShell`（`src/skills/market.ts`），移除源码与压缩产物中触发插件市场扫描器「下载并运行代码」误报的字面量正则与告警文案，同时保持对 `curl/wget | sh/bash/pwsh/iex` 的完整拦截能力。
- **UI 构建产物不可见字符转义**：在 `scripts/build-ui.mjs` 保留 UTF-8 中文界面的同时，将第三方库（如 Zod v4 波斯语本地化串）带入的零宽/双向控制字符（如 `U+200C`）转义为标准 `\uXXXX`，彻底消除 `workbench.html` 与 `page/app.js` 被误报「隐藏文字」的问题，并新增构建产物回归断言测试。

### English
- **Security scanner false-positive cleanup (static skill audit refactor)**: refactored remote pipe-to-shell detection in `runStaticSecurityAudit` into token-based `hasRemotePipeToShell` (`src/skills/market.ts`), removing literal regex and warning text that triggered plugin-scanner "download and execute" false positives in minified bundles while preserving full detection for `curl/wget | sh/bash/pwsh/iex`.
- **Invisible Unicode escaping in UI bundles**: updated `scripts/build-ui.mjs` to escape zero-width and bidi control characters (such as `U+200C` from third-party Zod v4 Persian locale strings) as `\uXXXX` while keeping UTF-8 CJK UI strings intact, eliminating "hidden text" false positives in `workbench.html` and `page/app.js` with regression test coverage.

## 5.0.14 - 2026-12-17

### 中文
- **编译期版本注入与全平台清单识别**：为全部 7 处 esbuild 单文件产物注入 `__MEMLOOM_BUILD_VERSION__`，统一识别核心包、DSH / Magpie / OpenCode / Orca / ZCode / Claude / CodeBuddy 清单及 `.memloom-install.json`，根治共享运行时 `~/.mnemon/bin/memloom-mcp.mjs` 与各宿主插件误报 `v5.0.0` 的问题；去除 Orca `orca-plugin.json` 误报漂移。
- **面板在线拉包升级与跨端自愈**：新增 `syncAndUpgradeAll`、`installPlatformPluginAsync` 与 `downloadVerifiedReleaseAsset`（强制校验 GitHub Release `manifest.json` 的字节大小与 SHA-256，支持 `SHA256SUMS.txt` 回退与镜像容灾），在缺少本地 `dist/` 时也能通过 Studio 面板「一键更新与同步」和插件卡片完成升级与自愈；新增 `stagedVersion` 与重启生效提示。
- **多平台插件双语 README 与文档门禁**：为 9 大平台插件包自动生成带静态资源的中英双语 README，并在 `docs:health` 新增 `plugin-readmes` 契约与 tarball 校验。

### English
- **Build-time version injection & cross-host manifest resolution**: injected `__MEMLOOM_BUILD_VERSION__` across all seven esbuild targets and unified directory manifest scanning for core, DSH / Magpie / OpenCode / Orca / ZCode / Claude / CodeBuddy manifests and `.memloom-install.json`, eliminating `v5.0.0` misreporting in standalone `~/.mnemon/bin/memloom-mcp.mjs` and host bundles while removing false Orca `orca-plugin.json` drift.
- **Verified online upgrades & cross-host self-healing in Studio**: added `syncAndUpgradeAll`, `installPlatformPluginAsync`, and `downloadVerifiedReleaseAsset` (fail-closed `manifest.json` byte-size + SHA-256 checks with `SHA256SUMS.txt` fallback and GitHub mirror failover) so 1-Click Update & Sync and plugin cards work even without a local `dist/` source directory, plus `stagedVersion` and host-restart indicators.
- **Bilingual plugin READMEs & docs health gate**: generated bilingual READMEs with assets for all 9 platform bundles and added `plugin-readmes` verification in `docs:health` plus tarball checks.

## 5.0.13 - 2026-12-16

### 中文
- **跨端审计、来源归属与工具过滤（Phase 2）**：扩展 `TurnAuditStore` 审计回执（工具名、通道、耗时、成功态与按宿主/通道聚合），全端统一归一化 `sourceAgent`（Claude Code / Antigravity / DSH / Orca / Studio / CLI）并在四端接入配置注入 `--agent` 与 `MEMLOOM_SOURCE_AGENT`（修复 Antigravity 安装时覆盖 `mcp_config.json` 丢失参数缺陷）；对非 MCP Apps 宿主自动隐藏 `APP_ONLY` 工具，Studio Inspector 新增跨宿主活动卡与宿主/通道/操作筛选。
- **官网**：新增「更新路线图 / Roadmap」与「版本更新说明 / Changelog」板块，导航直达，中英双语，数据由 `docs/releases.js` 单一维护。
- **路线图状态同步**：路线图新增「已交付 / Delivered」区块，官网与 `ROADMAP.md` 的 Now 阶段同步为当前主线批次（文档站检索、离线包清单与校验提示）。
- **文档站检索**：官网新增纯前端全文检索，覆盖教程、FAQ、README、路线图、更新日志与发版指南 6 篇文档的 90 个段落；支持多关键词 AND 与高亮、13 平台筛选、版本筛选、空态/就绪态提示，结果经 `#doc/<slug>~<索引>` 深链直达阅读器对应标题并高亮定位。
- **离线包清单与校验提示**：`npm run package:release` 在 `SHA256SUMS.txt` 之外输出确定性的 `manifest.json`（版本、tag 与每个 ZIP 的平台、文件名、字节大小、SHA-256）；`install.sh` / `install.ps1` 在 `--zip`、`--offline-dir` 与在线三种模式下解压前校验大小与哈希，发现被篡改、不完整或不在清单中的 ZIP 立即中止并打印 `sha256sum -c` / `Get-FileHash` / `certutil -hashfile` 校验命令与重新下载地址；旧包无清单时回退到 `SHA256SUMS.txt`。发版脚本、GitHub Actions 与官网/教程/发版文档同步更新。
- **交互式 CLI 2.0**：`memloom` 无参数进入品牌化交互中心；`setup` 向导增加品牌横幅（版本、作者、官网、协议）、步骤进度与结果摘要；`update` / `uninstall` 在 TTY 下改为「预览 → 确认 → 执行 → 总结」流程，非 TTY 保持纯 JSON 输出。
- **开源规范**：补充官网路线图/更新日志与交互式安装/更新/卸载体验的规范条款。
- **站内文档中心**：新增双语教程（`TUTORIALS.md`）、FAQ（`FAQ.md`）与零依赖 Markdown 阅读器（`#doc/<slug>` 深链、目录、代码复制、图片放大），README / LICENSE / ROADMAP / CHANGELOG / 发版指南均可站内阅读。
- **在线留言与访问统计**：留言板读取真实 GitHub Issues（`guestbook` 标签），发布走预填 Issue；页脚接入 Vercount 主备端点的聚合访问计数，两端不可用时明确降级为 `—`。
- **文档质量门禁**：新增 `docs:health`（i18n 对齐、DOM 契约、CLI 命令契约、教程四要素、发版同步、清单哈希），`build` 自动预渲染文档，`release:check` 与发版流程强制校验。

### English
- **Cross-host audit, source attribution & tool filtering (Phase 2)**: extended `TurnAuditStore` audit receipts (tool name, channel, duration, status, and host/channel rollups), normalized `sourceAgent` across Claude Code / Antigravity / DSH / Orca / Studio / CLI, propagated `--agent` and `MEMLOOM_SOURCE_AGENT` across host configs (fixing an Antigravity install overwrite bug in `mcp_config.json`), hid `APP_ONLY` tools on non-MCP-Apps hosts, and added host activity cards plus host/channel/operation filters in Studio Inspector.
- **Website**: added Roadmap and Changelog sections with bilingual content driven by a single `docs/releases.js` data file.
- **Roadmap sync**: the roadmap now renders a Delivered block and both the site and `ROADMAP.md` mark the current mainline batch (docs search, offline bundle manifest) as shipped.
- **Docs search**: pure-front-end full-text search across 90 sections of six documents (tutorials, FAQ, README, roadmap, changelog, release guide), with AND keywords + highlighting, 13-platform and version filters, idle/empty states, and `#doc/<slug>~<index>` deep links that scroll the reader to the matching heading.
- **Offline bundle manifest & verification hints**: `npm run package:release` emits a deterministic `manifest.json` next to `SHA256SUMS.txt` (version, tag, and per-ZIP platform, file name, byte size and SHA-256); `install.sh` / `install.ps1` verify size and hash before extracting in `--zip`, `--offline-dir` and online modes, aborting on tampered, incomplete or unlisted archives with `sha256sum -c` / `Get-FileHash` / `certutil -hashfile` hints and a re-download URL, while falling back to `SHA256SUMS.txt` for older bundles. Release scripts, GitHub Actions, the website, tutorials and release docs are updated accordingly.
- **Interactive CLI 2.0**: running `memloom` with no arguments opens a branded interactive hub; `setup` gains a branded banner (version, author, website, license), step progress and a result summary; `update` / `uninstall` now follow a preview → confirm → execute → summary flow in a TTY while keeping pure JSON output for non-TTY automation.
- **Open-source spec**: documented roadmap/changelog and interactive install/update/uninstall UX requirements.
- **In-site docs center**: added bilingual tutorials (`TUTORIALS.md`), FAQ (`FAQ.md`) and a zero-dependency Markdown reader (`#doc/<slug>` deep links, TOC, copy buttons, image zoom); README / LICENSE / ROADMAP / CHANGELOG / release guide are readable on the site.
- **Guestbook and visit counters**: the guestbook reads real GitHub Issues (`guestbook` label) and publishes through a prefilled issue; the footer shows aggregate Vercount counters with a primary + CN fallback and an explicit `—` degraded state.
- **Docs quality gate**: added `docs:health` (i18n parity, DOM contract, CLI command contract, tutorial four elements, release sync, manifest hashes); `build` prerenders the docs and `release:check` plus the release flow enforce the gate.

## 5.0.12 - 2026-12-15

### 中文
- 新增 **Orca v2 原生侧边栏面板插件**（`orca` 平台，随 `install-plugin orca` 安装），修复 Studio 空闲竞态。
- 新增零依赖 **13 Agent 交互式安装向导**（`memloom setup`）与 `install.ps1` / `install.sh` 交互式多选菜单。
- **Studio v5.8**：ETag `ifNoneMatch` 增量同步 + 分区缓存、`VirtualList` 虚拟列表、分屏 Markdown 编辑器、批量操作与窄窗适配。
- **Studio v5.7**：固定顶栏交互、Skill Market 2.0、批量自愈与面板布局打磨。
- 官网版本占位符 `[data-version]` 全量绑定 `package.json`，截图更新为 6 张实机图版。

### English
- Added the **Orca v2 native sidebar panel plugin** (`orca` platform via `install-plugin orca`) and fixed a Studio idle race.
- Added a zero-dependency **13-agent interactive setup wizard** (`memloom setup`) plus interactive multi-select menus in `install.ps1` / `install.sh`.
- **Studio v5.8**: ETag `ifNoneMatch` incremental sync with section cache, `VirtualList`, split Markdown editor, batch operations and narrow-pane polish.
- **Studio v5.7**: fixed-shell sticky toolbars, Skill Market 2.0, batch self-healing and layout refinements.
- Bound every `[data-version]` placeholder on the website to `package.json` and refreshed the six Studio plates.

## 5.0.11 - 2026-12-15

### 中文
- 对齐 DSH Cordis `webServer` 扩展方式，补全错误详情。
- 修正 Magpie 页面标题与启动器超时处理。

### English
- Aligned the DSH Cordis `webServer` extension contract and surfaced richer error details.
- Fixed the Magpie page title and launcher timeout handling.

## 5.0.10 - 2026-12-14

### 中文
- 接入 DSH 桌面 profile、Magpie npm 规格与 OpenCode 插件数组，ZCode 安装改为非覆盖式复制。
- 发版脚本保留完整 TTY 以支持 npm 网页 2FA，自动继承 Windows 代理并增加幂等重试。

### English
- Wired the DSH desktop profile, Magpie npm spec and OpenCode plugin array; ZCode installs now copy without clobbering existing files.
- Release scripts keep a full TTY for npm web 2FA, inherit the Windows proxy and retry idempotently.

## 5.0.9 - 2026-12-14

### 中文
- 根包双兼容与 9 个独立作用域平台插件包拆分发布。
- README 收敛为中文主文档 + 英文镜像，恢复 Star History 图表。

### English
- Shipped the dual-compatible root package plus nine independent scoped platform plugin packages.
- Collapsed the Chinese README to one source of truth with an English mirror and restored the Star History chart.

## 5.0.4 - 2026-12-07

### 中文
- 协议升级为 **Memloom Community License v2.0**（制品免费含商用 / 源码商用付费双轨）。
- 官网重建为「Loom Archive / 织机档案」设计语言，零构建、中英双语、深浅主题。
- 补充 X、哔哩哔哩、微信公众号「鸿枫技术栈」二维码与作者联系方式。

### English
- Relicensed under **Memloom Community License v2.0** (free artifacts including commercial use / paid commercial source use).
- Rebuilt the site in the "Loom Archive" design language: zero-build, bilingual, light and dark themes.
- Added X, Bilibili and the 鸿枫技术栈 WeChat Official Account QR code plus author contacts.

## 5.0.1 - 2026-12-07

### 中文
- 新增双轨发版脚本（npm 浏览器授权发布 + GitHub Releases 离线 ZIP / `.tgz`）。
- 官网新增 6 张 Studio 实机图版与 4 种安装方式（npx / npm / 离线 ZIP / 源码），修复二维码展示。

### English
- Added dual-track release scripts (npm browser-auth publishing + GitHub Releases offline ZIP / `.tgz`).
- Added six Studio plates and four install modes (npx / npm / offline ZIP / source) to the site and fixed QR rendering.

## 5.0.0 - 2026-12-03

### 中文
- 首个 v5 正式版：Preact Studio、12 Agent 插件矩阵、自动更新中心、纯文件分层记忆引擎与 MCP 服务。
- 原生多平台分发：GitHub Releases、根插件清单与独立作用域 npm 包。

### English
- First v5 stable release: Preact Studio, 12-agent plugin matrix, Auto-Update Center, pure-file tiered memory engine and MCP server.
- Native multi-platform distribution: GitHub Releases, root plugin manifests and scoped npm packages.
