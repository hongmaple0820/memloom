# 更新路线图 / Roadmap

> 最后更新：2026-12-15 · 当前版本：v5.0.12
> 路线图表达方向而非合同；已完成项记录在 [CHANGELOG.md](./CHANGELOG.md)，官网同步展示在 [hongmaple0820.github.io/memloom/#roadmap](https://hongmaple0820.github.io/memloom/#roadmap)。

## 正在进行 / Now

### 交互式 CLI 2.0 / Interactive CLI 2.0
统一 `npx @hongmaple0820/memloom` 的安装、更新、卸载体验：品牌横幅（版本、作者、官网、协议）、步骤进度、确认摘要与结果总结；非 TTY 场景继续输出纯 JSON，保证 CI 与脚本零破坏。

### 官网路线图与更新日志 / Roadmap & Changelog on the site
在官网提供与仓库同步的路线图和版本更新说明，中英双语、深浅主题一致，作为用户了解「下一步有什么」的第一入口。

## 下一步 / Next（v5.1）

- **离线包完整性与签名校验**：在 SHA-256 基础上补充发布产物清单与签名校验提示，离线安装前即可发现被篡改或不完整的 ZIP。
- **Studio 大库性能**：继续优化十万级记忆条目下的首屏、搜索与星图渲染，保持零 SQLite 的纯文件约束。
- **导入器扩展**：增强 Claude / Codex / DSH 会话导入的增量识别与去重策略，降低首次迁移成本。
- **文档站检索**：官网内置纯前端检索，按版本、平台与关键词定位安装命令与 FAQ。

## 之后 / Later（v5.2+）

- **团队包治理**：`.mnemon/team/` 只读团队包的版本对比、审批流与冲突提示。
- **记忆质量评估面板**：把召回基准、Anti-Rot 2.0 与技能评测结果可视化到 Studio 仪表盘。
- **更多宿主适配**：跟随主流 AI 编程宿主的新扩展协议，持续补齐一键接入与原生面板。
- **插件市场生态**：开放第三方技能包发布规范与校验流程。

---

## English

### Now
- **Interactive CLI 2.0**: one coherent install / update / uninstall experience for `npx @hongmaple0820/memloom` with a branded banner (version, author, website, license), step progress, confirmation summaries and result recaps; non-TTY runs keep pure JSON for CI.
- **Roadmap & Changelog on the site**: bilingual, theme-aware sections kept in sync with this repository.

### Next (v5.1)
- Offline bundle manifest and signature verification on top of SHA-256.
- Studio performance at hundreds of thousands of memory entries under the zero-SQLite constraint.
- Smarter incremental importers for Claude / Codex / DSH sessions.
- Pure-front-end search across the documentation site.

### Later (v5.2+)
- Team-pack governance (diff, approval, conflict hints) for `.mnemon/team/`.
- Memory quality dashboard in Studio (recall benchmark, Anti-Rot 2.0, skill evals).
- Continued native integrations for new AI coding hosts.
- Open publishing and verification spec for third-party skill packs.
