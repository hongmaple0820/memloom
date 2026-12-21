# 更新路线图 / Roadmap

> 最后更新：2026-12-19 · 当前版本：v5.1.0
> **站点入口（双托管）**：Cloudflare 主站 <https://memloom.hongmaple.top/> · GitHub Pages 镜像 <https://hongmaple0820.github.io/memloom/>（内容同步，任一不可达切换另一处）
> 路线图表达方向而非合同；已完成项记录在 [CHANGELOG.md](./CHANGELOG.md)，官网同步展示在 [主站 #roadmap](https://memloom.hongmaple.top/#roadmap) · [镜像 #roadmap](https://hongmaple0820.github.io/memloom/#roadmap)。

## 已交付 / Delivered（v5.0.13 主线）

- **交互式 CLI 2.0**：`npx` 与全局命令统一为品牌化体验——横幅（版本、作者、官网、协议）、步骤进度、确认摘要与结果总结；非 TTY 保持纯 JSON。
- **官网路线图与更新日志**：中英双语、深浅主题一致，数据与仓库 `ROADMAP.md` / `CHANGELOG.md` 同步。
- **文档站检索**：官网内置纯前端检索，按关键词、平台与版本定位教程、FAQ、README、路线图、更新日志与发版指南中的 90 个段落；结果经 `#doc/<slug>~<索引>` 深链直达阅读器对应标题。
- **离线包清单与校验提示**：在 `SHA256SUMS.txt` 之外输出结构化产物清单 `manifest.json`（文件名、大小、SHA-256）；`install.sh` / `install.ps1` 解压前校验大小与哈希，失败时中止并给出各平台校验命令，旧离线包自动回退到 `SHA256SUMS.txt`。
- **跨端审计、来源归属与工具过滤（Phase 2）**：全端统一归一化 `sourceAgent` 并记录工具级审计回执（工具名、通道、耗时、成功态），对非 MCP Apps 宿主自动过滤 `APP_ONLY` 工具，Studio Inspector 新增宿主活动汇总与多维筛选。

## 正在进行 / Now（v5.1 主线）

v5.0.13 主线批次（交互式 CLI 2.0、文档站检索、离线包清单与跨端审计）已全部发布交付；下一批从「下一步」中排期，优先考虑离线包签名校验。

## 下一步 / Next（v5.1）

- **离线包签名校验**：在产物清单与 SHA-256 基础上补充发布签名（GPG / minisign）与信任链提示。
- **Studio 大库性能**：继续优化十万级记忆条目下的首屏、搜索与星图渲染，保持零 SQLite 的纯文件约束。
- **导入器扩展**：增强 Claude / Codex / DSH 会话导入的增量识别与去重策略，降低首次迁移成本。

## 之后 / Later（v5.2+）

- **团队包治理**：`.mnemon/team/` 只读团队包的版本对比、审批流与冲突提示。
- **记忆质量评估面板**：把召回基准、Anti-Rot 2.0 与技能评测结果可视化到 Studio 仪表盘。
- **更多宿主适配**：跟随主流 AI 编程宿主的新扩展协议，持续补齐一键接入与原生面板。
- **插件市场生态**：开放第三方技能包发布规范与校验流程。

---

## English

### Delivered (v5.0.13 mainline)
- **Interactive CLI 2.0**: one branded experience for npx and global commands — banner (version, author, website, license), step progress, confirmation summaries and result recaps; pure JSON stays for non-TTY runs.
- **Roadmap & Changelog on the site**: bilingual, theme-aware, synced with `ROADMAP.md` and `CHANGELOG.md`.
- **Docs search**: pure-front-end full-text search across 90 sections of the tutorials, FAQ, README, roadmap, changelog and release guide, filtered by keyword, platform and version, with `#doc/<slug>~<index>` deep links into the reader.
- **Offline bundle manifest & verification hints**: a structured `manifest.json` (file name, byte size, SHA-256) next to `SHA256SUMS.txt`; `install.sh` / `install.ps1` verify every archive before install, abort with per-platform verification commands and fall back to `SHA256SUMS.txt` for older bundles.
- **Cross-host audit, source attribution & tool filtering (Phase 2)**: normalized `sourceAgent` with tool-level audit receipts (tool name, channel, duration, status) across hosts, filtered `APP_ONLY` tools for non-MCP-Apps hosts, and added host activity cards plus multi-dimensional filters in Studio Inspector.

### Now (v5.1 mainline)
The v5.0.13 mainline batch (Interactive CLI 2.0, docs search, offline bundle manifest, and cross-host audit) has shipped; the next batch will be picked from Next, starting with offline bundle signature verification.

### Next (v5.1)
- Offline bundle signature verification (GPG / minisign) with trust-chain hints on top of the manifest and SHA-256.
- Studio performance at hundreds of thousands of memory entries under the zero-SQLite constraint.
- Smarter incremental importers for Claude / Codex / DSH sessions.

### Later (v5.2+)
- Team-pack governance (diff, approval, conflict hints) for `.mnemon/team/`.
- Memory quality dashboard in Studio (recall benchmark, Anti-Rot 2.0, skill evals).
- Continued native integrations for new AI coding hosts.
- Open publishing and verification spec for third-party skill packs.
