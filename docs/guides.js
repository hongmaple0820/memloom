/* Tutorials & FAQ — single source for the on-site #learn / #faq sections. Zero dependencies. */
window.MEMLOOM_GUIDES = {
  docsBase: "https://github.com/hongmaple0820/memloom/blob/main/",
  /* 双托管站点入口的单一事实源：主站 = Cloudflare 自定义域名，镜像 = GitHub Pages。 */
  sitePrimary: "https://memloom.hongmaple.top/",
  siteMirror: "https://hongmaple0820.github.io/memloom/",
  siteBase: "https://hongmaple0820.github.io/memloom/",
  learn: [
    {
      id: "start",
      docSlug: "tutorials",
      titleZh: "5 分钟上手",
      titleEn: "Five-minute start",
      summaryZh: "从安装到第一条记忆召回，完整闭环只需要四条命令。",
      summaryEn: "From install to the first recall: a complete loop in four commands.",
      steps: [
        { labelZh: "安装并接入宿主", labelEn: "Install and connect hosts", command: "npx -y @hongmaple0820/memloom setup", noteZh: "TTY 中有 4 步向导与计划预览；CI 加 --yes 输出纯 JSON。", noteEn: "Four guided steps in a TTY; add --yes in CI for pure JSON." },
        { labelZh: "体检接入状态", labelEn: "Check host health", command: "npx -y @hongmaple0820/memloom doctor", noteZh: "逐个列出 Agent 的连接与运行时状态。", noteEn: "Lists connection and runtime state per agent." },
        { labelZh: "写入并召回", labelEn: "Write and recall", command: "npx -y @hongmaple0820/memloom remember \"纯文件存储\" --project demo", noteZh: "接着运行 search \"纯文件\" --project demo 验证召回。", noteEn: "Then run search \"plain files\" --project demo to verify recall." },
        { labelZh: "生成会话交接", labelEn: "Create a handoff", command: "npx -y @hongmaple0820/memloom handoff demo --out ./HANDOFF.md", noteZh: "把上下文交给下一个 Agent，无需复制聊天记录。", noteEn: "Pass context to the next agent without copying chat logs." }
      ]
    },
    {
      id: "batch",
      docSlug: "tutorials",
      titleZh: "核心批量操作",
      titleEn: "Core batch workflows",
      summaryZh: "知识档案、收件箱、防腐自愈与全量备份的实操顺序。",
      summaryEn: "The working order for documents, inbox, anti-rot healing and full backup.",
      steps: [
        { labelZh: "保存知识档案", labelEn: "Save a knowledge document", command: "npx -y @hongmaple0820/memloom doc save --title \"发布清单\" --body \"检查 LICENSE\" --project demo", noteZh: "用 doc list / doc read 复核落盘结果。", noteEn: "Verify with doc list / doc read." },
        { labelZh: "处理收件箱", labelEn: "Triage the inbox", command: "npx -y @hongmaple0820/memloom inbox accept <id>", noteZh: "先用 inbox list 取 id，再用 dismiss <id> 忽略。", noteEn: "Get the id from inbox list; dismiss <id> rejects an item." },
        { labelZh: "锚点体检", labelEn: "Check anchors", command: "npx -y @hongmaple0820/memloom anti-rot .", noteZh: "批量自愈在 Studio 的 Anti-Rot 面板完成。", noteEn: "Batch healing lives in the Studio Anti-Rot panel." },
        { labelZh: "备份整库", labelEn: "Back up the vault", command: "npx -y @hongmaple0820/memloom pack-export --out ./my-vault.zip --scope full", noteZh: "恢复使用 pack-import ./my-vault.zip。", noteEn: "Restore with pack-import ./my-vault.zip." }
      ]
    },
    {
      id: "lifecycle",
      docSlug: "tutorials",
      titleZh: "更新与安全卸载",
      titleEn: "Update and safe uninstall",
      summaryZh: "先预览再确认；个人记忆数据默认保留，清除需要二次确认。",
      summaryEn: "Preview first, confirm second; personal memory data is kept by default.",
      steps: [
        { labelZh: "远程版本检查", labelEn: "Check remote version", command: "npx -y @hongmaple0820/memloom version --remote", noteZh: "只读操作，不改任何文件。", noteEn: "Read-only; changes nothing." },
        { labelZh: "更新预览", labelEn: "Update preview", command: "npx -y @hongmaple0820/memloom update --check-only", noteZh: "TTY 下正常 update 会先列出将同步的内容再询问。", noteEn: "A normal TTY update shows the sync list before asking." },
        { labelZh: "执行更新", labelEn: "Apply update", command: "npx -y @hongmaple0820/memloom update --auto", noteZh: "完成后报告成功 / 失败 / 回滚项。", noteEn: "Reports success, failures and rollbacks." },
        { labelZh: "卸载预览", labelEn: "Uninstall preview", command: "npx -y @hongmaple0820/memloom uninstall --dry-run", noteZh: "默认保留记忆；清除需 --purge-data --yes。", noteEn: "Memories are kept; purging needs --purge-data --yes." }
      ]
    },
    {
      id: "offline",
      docSlug: "tutorials",
      titleZh: "离线与故障排查",
      titleEn: "Offline and troubleshooting",
      summaryZh: "断网安装、ZIP 校验与发版前文档健康门禁。",
      summaryEn: "Air-gapped install, ZIP verification and the pre-release docs gate.",
      steps: [
        { labelZh: "本地打包", labelEn: "Package locally", command: "npm run package:release", noteZh: "产出 8 平台 ZIP 与 SHA256SUMS.txt。", noteEn: "Produces eight platform ZIPs and SHA256SUMS.txt." },
        { labelZh: "离线安装（bash）", labelEn: "Offline install (bash)", command: "./install.sh antigravity --zip ./memloom-antigravity.zip", noteZh: "Windows 用 install.ps1 -Platform antigravity -ZipPath .\\memloom-antigravity.zip。", noteEn: "Windows: install.ps1 -Platform antigravity -ZipPath .\\memloom-antigravity.zip." },
        { labelZh: "诊断", labelEn: "Diagnose", command: "npx -y @hongmaple0820/memloom doctor", noteZh: "再配合 version --remote --json 定位版本漂移。", noteEn: "Pair with version --remote --json for version drift." },
        { labelZh: "文档门禁", labelEn: "Docs gate", command: "npm run docs:health", noteZh: "校验命令契约、i18n、发版同步与阅读器清单。", noteEn: "Checks command contracts, i18n, release sync and the reader manifest." }
      ]
    },
    {
      id: "docs",
      docSlug: "readme",
      titleZh: "文档与协议中心",
      titleEn: "Docs and license center",
      summaryZh: "教程、FAQ、路线图、更新日志与协议都能在站内直接阅读。",
      summaryEn: "Tutorials, FAQ, roadmap, changelog and license all open in-site.",
      steps: [
        { labelZh: "打开教程", labelEn: "Open tutorials", command: "#learn → 打开教程卡片", noteZh: "阅读器支持目录、代码复制与 #doc/<slug> 深链。", noteEn: "Reader has a TOC, copy buttons and #doc/<slug> deep links." },
        { labelZh: "查看问答", labelEn: "Read the FAQ", command: "#faq → 展开问题", noteZh: "用 + / − 文本标记，不依赖颜色。", noteEn: "Uses + / − text markers, not colour." },
        { labelZh: "查看协议", labelEn: "Read the license", command: "#license → 阅读完整协议", noteZh: "制品免费，源码商用需付费授权。", noteEn: "Artifacts are free; commercial source use needs a paid license." },
        { labelZh: "参与留言", labelEn: "Leave a message", command: "#guestbook → 填写并打开 GitHub Issue", noteZh: "在 GitHub 提交后才公开，本页可手动刷新查看。", noteEn: "Nothing is published until submitted on GitHub; refresh to reload." }
      ]
    }
  ],
  faq: [
    {
      qZh: "Memloom 是什么？",
      qEn: "What is Memloom?",
      aZh: "本地优先的分层认知与程序性记忆 OS。用纯文件保存记忆、任务、知识档案和会话交接，不依赖 SQLite。详见 [#overview](#overview) 与 [README.md](./README.md)。",
      aEn: "A local-first tiered cognitive and procedural memory OS that stores memories, tasks, documents and handoffs as plain files, with no SQLite. See [#overview](#overview) and [README.md](./README.md)."
    },
    {
      qZh: "需要 API Key 或联网吗？",
      qEn: "Do I need an API key or network?",
      aZh: "第一层召回完全本地、零密钥。稠密向量与后台 LLM Worker 可选，可接本地 Ollama 或 OpenAI 兼容端点。见 [TUTORIALS.md](./TUTORIALS.md) 第 4 节。",
      aEn: "Level-1 recall is fully local and key-free. Dense vectors and the LLM worker are optional, using local Ollama or an OpenAI-compatible endpoint. See [TUTORIALS.md](./TUTORIALS.md) section 4."
    },
    {
      qZh: "支持哪些 Agent 宿主？",
      qEn: "Which agent hosts are supported?",
      aZh: "13 个宿主，含 Antigravity、ZCode、DSH、Magpie、Orca、Claude Code、Codex、OpenCode、CodeBuddy、WorkBuddy。`memloom setup` 自动探测，`doctor` 查看状态。",
      aEn: "13 hosts, including Antigravity, ZCode, DSH, Magpie, Orca, Claude Code, Codex, OpenCode, CodeBuddy and WorkBuddy. `memloom setup` detects them; `doctor` reports health."
    },
    {
      qZh: "无参数运行会发生什么？",
      qEn: "What happens with no arguments?",
      aZh: "TTY 中打开品牌化控制中心（安装 / 更新 / Studio / 体检 / 卸载）；非 TTY 只打印帮助，不提问、不输出横幅。",
      aEn: "A TTY opens the branded hub (setup / update / Studio / doctor / uninstall). Non-TTY prints help only, with no prompts or banner."
    },
    {
      qZh: "协议通道为什么不能有横幅？",
      qEn: "Why must license channels stay banner-free?",
      aZh: "协议文本与 `--json` / `--yes` / `--check-only` 输出必须可解析；横幅会破坏脚本消费。品牌横幅只用于交互入口。见 `#license` 与 LICENSE。",
      aEn: "License text and `--json` / `--yes` / `--check-only` output must stay parseable; banners break scripts. Banners appear only in interactive entries. See `#license` and LICENSE."
    },
    {
      qZh: "怎么做批量记忆操作？",
      qEn: "How do I do batch memory operations?",
      aZh: "CLI 提供 `inbox accept <id>`、`inbox dismiss <id>`、`doc save|list|read`、`pack-export`、`anti-rot <dir>`；Studio 面板提供批量入口。见 [TUTORIALS.md](./TUTORIALS.md) 第 2 节。",
      aEn: "The CLI offers `inbox accept <id>`, `inbox dismiss <id>`, `doc save|list|read`, `pack-export` and `anti-rot <dir>`; Studio panels add batch actions. See [TUTORIALS.md](./TUTORIALS.md) section 2."
    },
    {
      qZh: "静默模式和交互模式有什么区别？",
      qEn: "Silent vs interactive mode?",
      aZh: "交互模式有横幅、编号步骤、默认值、计划预览与总结；`--yes` / `--json` 或非 TTY 时 stdout 只有纯 JSON。",
      aEn: "Interactive mode has a banner, numbered steps, defaults, a plan preview and a summary; with `--yes` / `--json` or non-TTY, stdout is pure JSON."
    },
    {
      qZh: "怎么检查更新？",
      qEn: "How do I check for updates?",
      aZh: "`version --remote` 查版本，`update --check-only` 只读报告，`update --auto` 确认后同步。记录见 [#changelog](#changelog) 与 [CHANGELOG.md](./CHANGELOG.md)。",
      aEn: "`version --remote` checks versions, `update --check-only` reports read-only, and `update --auto` syncs after confirmation. See [#changelog](#changelog) and [CHANGELOG.md](./CHANGELOG.md)."
    },
    {
      qZh: "卸载会删除我的记忆吗？",
      qEn: "Does uninstall delete my memories?",
      aZh: "默认保留。交互流程先展示将要保留的数据目录；输入 `DELETE` 或显式 `--purge-data --yes` 才会清除。`uninstall --dry-run` 只预览。",
      aEn: "No. The interactive flow shows the kept data path first; purging requires typing `DELETE` or passing `--purge-data --yes`. `uninstall --dry-run` only previews."
    },
    {
      qZh: "出错了怎么恢复？",
      qEn: "How do I recover from a failure?",
      aZh: "依次运行 `doctor`、`update --check-only`、`anti-rot <dir>`；备份用 `pack-export --out ./before.zip --scope full`，回滚用 `pack-import ./before.zip`。",
      aEn: "Run `doctor`, `update --check-only` and `anti-rot <dir>` in order. Back up with `pack-export --out ./before.zip --scope full` and roll back with `pack-import ./before.zip`."
    },
    {
      qZh: "在哪里看路线图和更新日志？",
      qEn: "Where are the roadmap and changelog?",
      aZh: "官网 [#roadmap](#roadmap) 与 [#changelog](#changelog)，仓库内 [ROADMAP.md](./ROADMAP.md) 与 [CHANGELOG.md](./CHANGELOG.md)。架构方向不是承诺，已发布内容以更新日志为准。",
      aEn: "See site [#roadmap](#roadmap) and [#changelog](#changelog), or [ROADMAP.md](./ROADMAP.md) and [CHANGELOG.md](./CHANGELOG.md) in the repo. The roadmap is a direction, not a promise; released work lives in the changelog."
    },
    {
      qZh: "怎么反馈问题或申请商业授权？",
      qEn: "Feedback and commercial licensing?",
      aZh: "在 [#guestbook](#guestbook) 留言会打开 GitHub 预填 Issue，提交后才公开；也可直接去 Issues。源码商用授权发邮件至 2496155694@qq.com。QQ 群 628043364 仅限技术交流。",
      aEn: "The [#guestbook](#guestbook) opens a prefilled GitHub Issue; nothing is published until you submit there. Commercial source licensing: 2496155694@qq.com. QQ group 628043364 is for technical discussion only."
    }
  ]
};
