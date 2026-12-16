# 更新路线图 / Roadmap

> 最后更新：2026-12-16 · 当前版本：v5.0.12
> 路线图表达方向而非合同；已完成项记录在 [CHANGELOG.md](./CHANGELOG.md)，官网同步展示在 [hongmaple0820.github.io/memloom/#roadmap](https://hongmaple0820.github.io/memloom/#roadmap)。

## 已交付 / Delivered（v5.1 主线，待发版）

- **交互式 CLI 2.0**：`npx` 与全局命令统一为品牌化体验——横幅（版本、作者、官网、协议）、步骤进度、确认摘要与结果总结；非 TTY 保持纯 JSON。
- **官网路线图与更新日志**：中英双语、深浅主题一致，数据与仓库 `ROADMAP.md` / `CHANGELOG.md` 同步。

## 正在进行 / Now（v5.1 主线）

### 文档站检索 / Docs search
在官网提供纯前端检索，按关键词、平台与版本定位安装命令、教程与 FAQ，无需后端与第三方服务。

### 离线包清单与校验提示 / Offline bundle manifest & verification hints
在 `SHA256SUMS.txt` 之外输出结构化产物清单（文件名、大小、SHA-256），离线安装前即可发现被篡改或不完整的 ZIP，并给出各平台校验命令。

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

### Delivered (v5.1 mainline, unreleased)
- **Interactive CLI 2.0**: one branded experience for npx and global commands — banner (version, author, website, license), step progress, confirmation summaries and result recaps; pure JSON stays for non-TTY runs.
- **Roadmap & Changelog on the site**: bilingual, theme-aware, synced with `ROADMAP.md` and `CHANGELOG.md`.

### Now (v5.1 mainline)
#### Docs search
Pure-front-end search on the site that locates install commands, tutorials and FAQ by keyword, platform and version, with no backend or third-party service.

#### Offline bundle manifest & verification hints
Emit a structured artifact manifest (file name, size, SHA-256) next to `SHA256SUMS.txt` so tampered or incomplete ZIPs fail before install, plus copy-paste verification commands per platform.

### Next (v5.1)
- Offline bundle signature verification (GPG / minisign) with trust-chain hints on top of the manifest and SHA-256.
- Studio performance at hundreds of thousands of memory entries under the zero-SQLite constraint.
- Smarter incremental importers for Claude / Codex / DSH sessions.

### Later (v5.2+)
- Team-pack governance (diff, approval, conflict hints) for `.mnemon/team/`.
- Memory quality dashboard in Studio (recall benchmark, Anti-Rot 2.0, skill evals).
- Continued native integrations for new AI coding hosts.
- Open publishing and verification spec for third-party skill packs.
