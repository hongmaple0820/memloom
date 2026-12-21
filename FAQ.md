# 常见问题 / FAQ

> **站点入口（双托管）**：Cloudflare 主站 <https://memloom.hongmaple.top/> · GitHub Pages 镜像 <https://hongmaple0820.github.io/memloom/>（内容同步，任一不可达切换另一处）
> 本节在线阅读：[主站 #faq](https://memloom.hongmaple.top/#faq) · [镜像 #faq](https://hongmaple0820.github.io/memloom/#faq) · 教程：[TUTORIALS.md](./TUTORIALS.md)
> 每条问答都有中英两版；中文界面以中文为准，英文界面以英文为准。

### Q1. Memloom 是什么？/ What is Memloom?

**中文：** 本地优先的分层认知与程序性记忆 OS：用纯文件（JSON 索引 + Markdown + 状态目录）保存记忆、任务、知识档案和会话交接，不依赖 SQLite。完整说明见 [README.md](./README.md)，站内概览见 `#overview`。

**English:** A local-first tiered cognitive and procedural memory OS. It stores memories, tasks, knowledge documents and session handoffs as plain files (JSON indexes, Markdown and state folders) with no SQLite. See [README.md](./README.md) and the site section `#overview`.

### Q2. 需要 API Key 或联网吗？/ Do I need an API key or network?

**中文：** 第一层召回完全本地、零密钥，无需联网。稠密向量与后台 LLM Worker 是可选增强，可接本地 Ollama 或任意 OpenAI 兼容端点。离线安装见 [TUTORIALS.md 第 4 节](./TUTORIALS.md#4-体检离线与故障排查--doctor-offline-and-troubleshooting)。

**English:** Level-1 recall is fully local and key-free. Dense vectors and the background LLM worker are optional, with local Ollama or any OpenAI-compatible endpoint. Offline setup is in [TUTORIALS.md section 4](./TUTORIALS.md#4-体检离线与故障排查--doctor-offline-and-troubleshooting).

### Q3. 支持哪些 Agent 宿主？/ Which hosts are supported?

**中文：** 13 个宿主：Antigravity、ZCode、DSH、Magpie、Orca、Claude Code、Codex、OpenCode、CodeBuddy、WorkBuddy 等。`memloom setup` 会自动探测已安装宿主，`memloom agents` / `memloom doctor` 查看接入状态。

**English:** 13 hosts, including Antigravity, ZCode, DSH, Magpie, Orca, Claude Code, Codex, OpenCode, CodeBuddy and WorkBuddy. `memloom setup` detects installed hosts; use `memloom agents` / `memloom doctor` to inspect connections.

### Q4. 无参数运行会发生什么？/ What happens with no arguments?

**中文：** 在 TTY 中运行 `npx -y @hongmaple0820/memloom` 会打开品牌化控制中心（安装 / 更新 / Studio / 体检 / 卸载）；在非 TTY 或 CI 中只打印帮助文本，不会提问，也不会显示进度动画。

**English:** In a TTY, `npx -y @hongmaple0820/memloom` opens the branded hub (setup / update / Studio / doctor / uninstall). In non-TTY or CI it prints help only — no prompts and no progress animation.

### Q5. 为什么协议通道不能有横幅？/ Why must license channels stay banner-free?

**中文：** 协议文本、API 响应、`--json` / `--yes` 与 `--check-only` 输出必须保持纯文本或纯 JSON，横幅会破坏脚本解析，也会让条款显得不严肃。品牌横幅只出现在交互式入口，见官网 `#license` 与 [LICENSE](./LICENSE)。

**English:** License text, API responses and `--json` / `--yes` / `--check-only` output must stay plain text or pure JSON; banners break parsing and make legal text look unserious. Banners appear only in interactive entries. See site `#license` and [LICENSE](./LICENSE).

### Q6. 怎么做批量记忆操作？/ How do I do batch memory operations?

**中文：** CLI 提供 `inbox accept <id>` / `inbox dismiss <id>`、`doc save|list|read`、`pack-export --scope full`、`anti-rot <dir>`；Studio 的 Inbox 与 Anti-Rot 面板提供一键批量入口。命令示例见 [TUTORIALS.md 第 2 节](./TUTORIALS.md#2-核心批量操作--core-batch-workflows)。

**English:** The CLI offers `inbox accept <id>` / `inbox dismiss <id>`, `doc save|list|read`, `pack-export --scope full` and `anti-rot <dir>`; the Studio Inbox and Anti-Rot panels add one-click batch actions. See [TUTORIALS.md section 2](./TUTORIALS.md#2-核心批量操作--core-batch-workflows).

### Q7. 静默模式和交互模式有什么区别？/ Silent vs interactive mode?

**中文：** 交互模式有品牌横幅、编号步骤、默认值、计划预览和结果总结；传入 `--yes` / `--json`，或 stdin/stdout 不是 TTY 时，stdout 只有可 `JSON.parse` 的纯 JSON。`setup` 与 `update` 都遵循这条契约。

**English:** Interactive mode shows a branded banner, numbered steps, defaults, a plan preview and a summary. With `--yes` / `--json`, or when stdin/stdout is not a TTY, stdout is pure `JSON.parse`-able output. Both `setup` and `update` follow this contract.

### Q8. 怎么检查更新？/ How do I check for updates?

**中文：** `memloom version --remote` 查版本，`memloom update --check-only` 只报告不改盘，确认后用 `memloom update --auto` 同步运行时与插件。版本记录见官网 `#changelog` 与 [CHANGELOG.md](./CHANGELOG.md)。

**English:** `memloom version --remote` checks versions, `memloom update --check-only` reports without writing, and `memloom update --auto` syncs runtimes and plugins after confirmation. See site `#changelog` and [CHANGELOG.md](./CHANGELOG.md).

### Q9. 卸载会删除我的记忆吗？/ Does uninstall delete my memories?

**中文：** 默认不会。交互卸载先展示将断开的 Agent、将移除的插件与将被保留的记忆目录；只有在交互中再次输入 `DELETE`，或显式传 `--purge-data --yes`，才会清除数据。`--dry-run` 只输出 JSON 预览。

**English:** No, not by default. Interactive uninstall first lists hosts to disconnect, plugins to remove and the memory path that will be kept. Data is purged only after typing `DELETE` in the prompt or passing `--purge-data --yes`. `--dry-run` prints a JSON preview only.

### Q10. 出错了怎么恢复？/ How do I recover from a failure?

**中文：** 先跑 `memloom doctor`，再跑 `memloom update --check-only`；若锚点失效用 `memloom anti-rot <dir>` 定位，在 Studio 中批量自愈。备份可用 `memloom pack-export --out ./before.zip --scope full`，回滚用 `memloom pack-import ./before.zip`。

**English:** Run `memloom doctor`, then `memloom update --check-only`. For stale anchors use `memloom anti-rot <dir>` and heal in Studio. Back up with `memloom pack-export --out ./before.zip --scope full` and roll back with `memloom pack-import ./before.zip`.

### Q11. 文档和协议在哪里看？/ Where are docs, roadmap and license?

**中文：** 官网 `#learn` 看教程卡片、`#faq` 看问答、`#roadmap` 看路线图、`#changelog` 看更新日志；点击任意文档按钮会在站内阅读器中打开全文，也可跳到 [TUTORIALS.md](./TUTORIALS.md)、[FAQ.md](./FAQ.md)、[ROADMAP.md](./ROADMAP.md)、[CHANGELOG.md](./CHANGELOG.md) 与 [LICENSE](./LICENSE)。

**English:** On the site, `#learn` has tutorials, `#faq` has questions, `#roadmap` has plans and `#changelog` has releases. Document buttons open the in-site reader; the source files are [TUTORIALS.md](./TUTORIALS.md), [FAQ.md](./FAQ.md), [ROADMAP.md](./ROADMAP.md), [CHANGELOG.md](./CHANGELOG.md) and [LICENSE](./LICENSE).

### Q12. 怎么反馈问题或申请商业授权？/ Feedback and commercial licensing?

**中文：** Bug 与功能建议请在官网 `#guestbook` 留言（会打开 GitHub 预填 Issue，提交后才公开），或直接到 [Issues](https://github.com/hongmaple0820/memloom/issues)。源码商用授权请发邮件到 2496155694@qq.com，或通过作者官网 <https://scale-os.hongmaple.top/> 与微信 mapleCx330 / QQ 2496155694 联系。QQ 群 628043364 仅限技术交流。

**English:** Report bugs and ideas in site `#guestbook` (it opens a prefilled GitHub Issue; nothing is published until you submit there) or in [Issues](https://github.com/hongmaple0820/memloom/issues). Commercial source licensing goes to 2496155694@qq.com, the author site <https://scale-os.hongmaple.top/>, WeChat mapleCx330 or QQ 2496155694. QQ group 628043364 is for technical discussion only.
