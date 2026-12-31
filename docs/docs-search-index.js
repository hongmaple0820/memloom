window.MEMLOOM_DOC_SEARCH = {
  "version": "5.3.0",
  "platforms": [
    {
      "id": "antigravity",
      "label": "Google Antigravity"
    },
    {
      "id": "zcode",
      "label": "ZCode (Z.ai)"
    },
    {
      "id": "dsh",
      "label": "DeepSeek Harness (DSH)"
    },
    {
      "id": "magpie",
      "label": "Magpie"
    },
    {
      "id": "orca",
      "label": "Orca"
    },
    {
      "id": "claude",
      "label": "Claude Code"
    },
    {
      "id": "codex",
      "label": "OpenAI Codex"
    },
    {
      "id": "opencode",
      "label": "OpenCode"
    },
    {
      "id": "codebuddy",
      "label": "CodeBuddy"
    },
    {
      "id": "workbuddy",
      "label": "WorkBuddy"
    },
    {
      "id": "gemini",
      "label": "Gemini CLI"
    },
    {
      "id": "cursor",
      "label": "Cursor"
    },
    {
      "id": "trae",
      "label": "Trae"
    }
  ],
  "docs": [
    {
      "slug": "tutorials",
      "hash": "4e1fdcecfbb0e659f74e3da9d436db54d4fd289e1f8572410fad3d3af4a12909",
      "titleZh": "教程",
      "titleEn": "Tutorials",
      "sections": [
        {
          "heading": "教程 / Tutorials",
          "headingIndex": 0,
          "text": "适用版本：v5.0.15（Studio v5.8）· 运行时： Node.js >= 20 （与 package.json 的 engines 一致） 站点入口（双托管） ：Cloudflare 主站 https://memloom.hongmaple.top/ · GitHub Pages 镜像 https://hongmaple0820.github.io/memloom/（内容同步，任一不可达切换另一处） 本节在线阅读：主站 #learn · 镜像 #learn · 常见问题：FAQ.md 每一节都按同一个结构写： 前置条件 → 可直接复制的命令 → 预期结果 → 注意事项 / 回滚 。命令里的 memloom 指 npx -y @hongmaple0820/memloom；已全局安装时可以直接写 memloom。",
          "platforms": [],
          "versions": [
            "5.0.15",
            "5.8"
          ]
        },
        {
          "heading": "整体闭环 / The whole loop",
          "headingIndex": 1,
          "text": "安装与接入 写入记忆 召回与交付 维护与备份 npx ... setup ───▶ memloom remember ───▶ memloom search ───▶ memloom update --auto (13 宿主探测) (纯文件落盘) (四路混合召回) (sync + 体检 + 备份) │ │ │ │ └── memloom doctor ────┴──────── memloom handoff ┴─────── memloom pack-export ─────┘ ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "前置条件 / Prerequisites",
          "headingIndex": 3,
          "text": "Node.js >= 20；一个交互式终端（TTY）。无需 API Key、无需联网即可完成本地召回。 首次安装需要能访问 npm registry 或 GitHub Releases；断网场景见第 4 节。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "命令 / Commands",
          "headingIndex": 4,
          "text": "1) 交互式安装：探测已装 Agent，勾选宿主、作用域、Hooks、是否打开 Studio npx -y @hongmaple0820/memloom setup 2) 健康检查：确认宿主接入与运行时状态 npx -y @hongmaple0820/memloom doctor 3) 写入第一条记忆并立即召回 npx -y @hongmaple0820/memloom remember \"Memloom 使用纯文件存储，不用 SQLite\" --project demo --importance 0.8 npx -y @hongmaple0820/memloom search \"纯文件存储\" --project demo --limit 5 4) 生成交接文档，交给下一个 Agent 继续工作 npx -y @hongmaple0820/memloom handoff demo --out ./HANDOFF.md",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "预期结果 / Expected result",
          "headingIndex": 5,
          "text": "setup 打印品牌横幅、4 步向导、安装计划与结果总结；doctor 列出每个 Agent 的接入状态；search 返回刚才写入的记忆；HANDOFF.md 出现在当前目录。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "注意事项 / Notes & rollback",
          "headingIndex": 6,
          "text": "无参数运行 npx -y @hongmaple0820/memloom 会进入控制中心，可重新接入、体检、更新或卸载。 setup --yes 是给 CI 用的静默模式，stdout 只有 JSON，不会显示横幅或提问。 想换存储位置用 memloom scope workspace --path <dir>；这是无损切换，不会删除已有记忆。 回滚：memloom uninstall --dry-run 先预览，确认后再执行，默认保留记忆数据。 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "前置条件 / Prerequisites",
          "headingIndex": 8,
          "text": "已完成第 1 节，记忆库里至少有若干条记忆；工作区是一个 Git 仓库（anti-rot 会读取文件路径锚点）。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "命令 / Commands",
          "headingIndex": 9,
          "text": "知识档案：写入 / 列出 / 读取 npx -y @hongmaple0820/memloom doc save --title \"发布清单\" --body \"检查 LICENSE 与 CHANGELOG\" --project demo --tags release,docs npx -y @hongmaple0820/memloom doc list --project demo npx -y @hongmaple0820/memloom doc read 1 收件箱逐条处理（批量入口在 Studio 的 Inbox 面板） npx -y @hongmaple0820/memloom inbox list npx -y @hongmaple0820/memloom inbox accept <id> npx -y @hongmaple0820/memloom inbox dismiss <id> 防腐检查：报告失效锚点；批量自愈在 Studio 的 Anti-Rot 面板执行 npx -y @hongmaple0820/memloom anti-rot . npx -y @hongmaple0820/memloom studio 全量备份与恢复演练 npx -y @hongmaple0820/memloom pack-export --out ./my-vault.zip --scope full npx -y @hongmaple0820/memloom pack-import ./my-vault.zip",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "预期结果 / Expected result",
          "headingIndex": 10,
          "text": "知识档案以纯 Markdown 落盘并可被 [[wikilink]] 关联；收件箱条目按 id 被接受或忽略；anti-rot 报告失效锚点，Studio 的 Anti-Rot 面板可一键批量自愈；pack-export 生成可校验的 ZIP，pack-import 可回读。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "注意事项 / Notes & rollback",
          "headingIndex": 11,
          "text": "inbox accept / dismiss 会改变状态，执行前先用 inbox list 确认 id。 pack-import 前建议先备份当前库：再次运行 pack-export --out ./before.zip --scope full。 若 anti-rot 报路径不存在，先修正工作区文件路径，再在 Studio 里执行批量自愈，不要反向操作。 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "前置条件 / Prerequisites",
          "headingIndex": 13,
          "text": "已安装 CLI 或插件包；更新操作需要网络，卸载预览不需要。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "命令 / Commands",
          "headingIndex": 14,
          "text": "先看版本与插件同步状态，不做任何修改 npx -y @hongmaple0820/memloom version --remote npx -y @hongmaple0820/memloom update --check-only 确认后再同步运行时与插件；TTY 下先摘要、确认、再执行 npx -y @hongmaple0820/memloom update --auto 卸载：先预览，默认保留个人记忆数据 npx -y @hongmaple0820/memloom uninstall --dry-run npx -y @hongmaple0820/memloom uninstall CI 中彻底清除数据必须显式双重确认 npx -y @hongmaple0820/memloom uninstall --purge-data --yes",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "预期结果 / Expected result",
          "headingIndex": 15,
          "text": "--check-only 输出版本报告；--auto 完成后报告成功 / 失败 / 回滚项；--dry-run 只输出 JSON 计划；普通卸载只断开 Agent、移除插件与运行时，个人记忆目录原样保留。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "注意事项 / Notes & rollback",
          "headingIndex": 16,
          "text": "交互终端里 update 与 uninstall 会先显示将改动 / 将保留的清单，取消即零改动。 清除数据不可撤销；只有显式 --purge-data --yes 或在交互流程中输入 DELETE 才会执行。 更新失败不会删除记忆数据；重新运行 memloom doctor 与 memloom update --check-only 定位问题。 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "前置条件 / Prerequisites",
          "headingIndex": 18,
          "text": "断网安装需要提前从 GitHub Releases 取得平台 ZIP、SHA256SUMS.txt 与 manifest.json（或本地运行 npm run package:release 生成）；manifest.json 记录每个 ZIP 的文件名、字节大小与 SHA-256，安装脚本会在解压前自动校验。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "命令 / Commands",
          "headingIndex": 19,
          "text": "体检与版本诊断 npx -y @hongmaple0820/memloom doctor npx -y @hongmaple0820/memloom version --remote --json 离线安装（Windows PowerShell） install.ps1 -Platform antigravity -ZipPath .\\memloom-antigravity-v5.0.15.zip 离线安装（macOS / Linux） ./install.sh antigravity --zip ./memloom-antigravity-v5.0.15.zip 离线分发打包与一致性校验 npm run package:release cd dist/release cat manifest.json # 结构化产物清单：文件名、字节大小、SHA-256 sha256sum -c SHA256SUMS.txt Get-FileHash -Algorithm SHA256 .\\memloom-antigravity-v5.0.15.zip # Windows PowerShell 本地文档健康门禁（发版前必跑） npm run docs:health",
          "platforms": [
            "antigravity"
          ],
          "versions": []
        },
        {
          "heading": "预期结果 / Expected result",
          "headingIndex": 20,
          "text": "doctor 给出每个宿主的连通性；离线安装不访问网络即可完成插件落地；安装脚本按 manifest.json 校验 ZIP 的大小与 SHA-256，并在安装摘要中输出 Integrity : manifest.json size+SHA-256 xN；sha256sum -c 全部 OK；docs:health 输出每一组检查通过。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "注意事项 / Notes & rollback",
          "headingIndex": 21,
          "text": "ZIP 名中的版本由 package.json 决定；版本号以站点 [data-version] 占位符自动绑定为准。 install.ps1 -ZipPath 与 -Platform 多平台列表不能混用，多平台请用 -OfflineDir。 当某个 ZIP 大小或 SHA-256 与 manifest.json 不符、或不在清单中时，安装会立即中止并打印各平台校验命令（sha256sum -c、Get-FileHash、certutil -hashfile）与重新下载地址。 旧版离线包没有 manifest.json 时会回退到 SHA256SUMS.txt 校验；两者都缺失会给出警告并跳过校验。GPG / minisign 签名校验在路线图 Next 中，尚未发布。 文档健康门禁失败时先看输出里的检查名：cli-command-contract 表示教程写了未注册命令，site-release-sync 表示官网数据版本与 package.json 漂移。 --- 更多问题见 FAQ.md，路线图见 ROADMAP.md，版本记录见 CHANGELOG.md。",
          "platforms": [],
          "versions": []
        }
      ]
    },
    {
      "slug": "faq",
      "hash": "b2669ae88114a524dd7eff5c42a53e7b735df0e1c9d9e2e464e905375358a827",
      "titleZh": "常见问题",
      "titleEn": "FAQ",
      "sections": [
        {
          "heading": "常见问题 / FAQ",
          "headingIndex": 0,
          "text": "站点入口（双托管） ：Cloudflare 主站 https://memloom.hongmaple.top/ · GitHub Pages 镜像 https://hongmaple0820.github.io/memloom/（内容同步，任一不可达切换另一处） 本节在线阅读：主站 #faq · 镜像 #faq · 教程：TUTORIALS.md 每条问答都有中英两版；中文界面以中文为准，英文界面以英文为准。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q1. Memloom 是什么？/ What is Memloom?",
          "headingIndex": 1,
          "text": "中文： 本地优先的分层认知与程序性记忆 OS：用纯文件（JSON 索引 + Markdown + 状态目录）保存记忆、任务、知识档案和会话交接，不依赖 SQLite。完整说明见 README.md，站内概览见 #overview。 English: A local-first tiered cognitive and procedural memory OS. It stores memories, tasks, knowledge documents and session handoffs as plain files (JSON indexes, Markdown and state folders) with no SQLite. See README.md and the site section #overview.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q2. 需要 API Key 或联网吗？/ Do I need an API key or network?",
          "headingIndex": 2,
          "text": "中文： 第一层召回完全本地、零密钥，无需联网。稠密向量与后台 LLM Worker 是可选增强，可接本地 Ollama 或任意 OpenAI 兼容端点。离线安装见 TUTORIALS.md 第 4 节。 English: Level-1 recall is fully local and key-free. Dense vectors and the background LLM worker are optional, with local Ollama or any OpenAI-compatible endpoint. Offline setup is in TUTORIALS.md section 4.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q3. 支持哪些 Agent 宿主？/ Which hosts are supported?",
          "headingIndex": 3,
          "text": "中文： 13 个宿主：Antigravity、ZCode、DSH、Magpie、Orca、Claude Code、Codex、OpenCode、CodeBuddy、WorkBuddy 等。memloom setup 会自动探测已安装宿主，memloom agents / memloom doctor 查看接入状态。 English: 13 hosts, including Antigravity, ZCode, DSH, Magpie, Orca, Claude Code, Codex, OpenCode, CodeBuddy and WorkBuddy. memloom setup detects installed hosts; use memloom agents / memloom doctor to inspect connections.",
          "platforms": [
            "antigravity",
            "zcode",
            "dsh",
            "magpie",
            "orca",
            "claude",
            "codex",
            "opencode",
            "codebuddy",
            "workbuddy"
          ],
          "versions": []
        },
        {
          "heading": "Q4. 无参数运行会发生什么？/ What happens with no arguments?",
          "headingIndex": 4,
          "text": "中文： 在 TTY 中运行 npx -y @hongmaple0820/memloom 会打开品牌化控制中心（安装 / 更新 / Studio / 体检 / 卸载）；在非 TTY 或 CI 中只打印帮助文本，不会提问，也不会显示进度动画。 English: In a TTY, npx -y @hongmaple0820/memloom opens the branded hub (setup / update / Studio / doctor / uninstall). In non-TTY or CI it prints help only — no prompts and no progress animation.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q5. 为什么协议通道不能有横幅？/ Why must license channels stay banner-free?",
          "headingIndex": 5,
          "text": "中文： 协议文本、API 响应、--json / --yes 与 --check-only 输出必须保持纯文本或纯 JSON，横幅会破坏脚本解析，也会让条款显得不严肃。品牌横幅只出现在交互式入口，见官网 #license 与 LICENSE。 English: License text, API responses and --json / --yes / --check-only output must stay plain text or pure JSON; banners break parsing and make legal text look unserious. Banners appear only in interactive entries. See site #license and LICENSE.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q6. 怎么做批量记忆操作？/ How do I do batch memory operations?",
          "headingIndex": 6,
          "text": "中文： CLI 提供 inbox accept <id> / inbox dismiss <id>、doc save list read、pack-export --scope full、anti-rot <dir>；Studio 的 Inbox 与 Anti-Rot 面板提供一键批量入口。命令示例见 TUTORIALS.md 第 2 节。 English: The CLI offers inbox accept <id> / inbox dismiss <id>, doc save list read, pack-export --scope full and anti-rot <dir>; the Studio Inbox and Anti-Rot panels add one-click batch actions. See TUTORIALS.md section 2.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q7. 静默模式和交互模式有什么区别？/ Silent vs interactive mode?",
          "headingIndex": 7,
          "text": "中文： 交互模式有品牌横幅、编号步骤、默认值、计划预览和结果总结；传入 --yes / --json，或 stdin/stdout 不是 TTY 时，stdout 只有可 JSON.parse 的纯 JSON。setup 与 update 都遵循这条契约。 English: Interactive mode shows a branded banner, numbered steps, defaults, a plan preview and a summary. With --yes / --json, or when stdin/stdout is not a TTY, stdout is pure JSON.parse-able output. Both setup and update follow this contract.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q8. 怎么检查更新？/ How do I check for updates?",
          "headingIndex": 8,
          "text": "中文： memloom version --remote 查版本，memloom update --check-only 只报告不改盘，确认后用 memloom update --auto 同步运行时与插件。版本记录见官网 #changelog 与 CHANGELOG.md。 English: memloom version --remote checks versions, memloom update --check-only reports without writing, and memloom update --auto syncs runtimes and plugins after confirmation. See site #changelog and CHANGELOG.md.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q9. 卸载会删除我的记忆吗？/ Does uninstall delete my memories?",
          "headingIndex": 9,
          "text": "中文： 默认不会。交互卸载先展示将断开的 Agent、将移除的插件与将被保留的记忆目录；只有在交互中再次输入 DELETE，或显式传 --purge-data --yes，才会清除数据。--dry-run 只输出 JSON 预览。 English: No, not by default. Interactive uninstall first lists hosts to disconnect, plugins to remove and the memory path that will be kept. Data is purged only after typing DELETE in the prompt or passing --purge-data --yes. --dry-run prints a JSON preview only.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q10. 出错了怎么恢复？/ How do I recover from a failure?",
          "headingIndex": 10,
          "text": "中文： 先跑 memloom doctor，再跑 memloom update --check-only；若锚点失效用 memloom anti-rot <dir> 定位，在 Studio 中批量自愈。备份可用 memloom pack-export --out ./before.zip --scope full，回滚用 memloom pack-import ./before.zip。 English: Run memloom doctor, then memloom update --check-only. For stale anchors use memloom anti-rot <dir> and heal in Studio. Back up with memloom pack-export --out ./before.zip --scope full and roll back with memloom pack-import ./before.zip.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q11. 文档和协议在哪里看？/ Where are docs, roadmap and license?",
          "headingIndex": 11,
          "text": "中文： 官网 #learn 看教程卡片、#faq 看问答、#roadmap 看路线图、#changelog 看更新日志；点击任意文档按钮会在站内阅读器中打开全文，也可跳到 TUTORIALS.md、FAQ.md、ROADMAP.md、CHANGELOG.md 与 LICENSE。 English: On the site, #learn has tutorials, #faq has questions, #roadmap has plans and #changelog has releases. Document buttons open the in-site reader; the source files are TUTORIALS.md, FAQ.md, ROADMAP.md, CHANGELOG.md and LICENSE.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "Q12. 怎么反馈问题或申请商业授权？/ Feedback and commercial licensing?",
          "headingIndex": 12,
          "text": "中文： Bug 与功能建议请在官网 #guestbook 留言（会打开 GitHub 预填 Issue，提交后才公开），或直接到 Issues。源码商用授权请发邮件到 2496155694@qq.com，或通过作者官网 https://scale-os.hongmaple.top/ 与微信 mapleCx330 / QQ 2496155694 联系。QQ 群 628043364 仅限技术交流。 English: Report bugs and ideas in site #guestbook (it opens a prefilled GitHub Issue; nothing is published until you submit there) or in Issues. Commercial source licensing goes to 2496155694@qq.com, the author site https://scale-os.hongmaple.top/, WeChat mapleCx330 or QQ 2496155694. QQ group 628043364 is for technical discussion only.",
          "platforms": [],
          "versions": []
        }
      ]
    },
    {
      "slug": "readme",
      "hash": "462be77360e7388eb1017aa02aebf5c923b6f39e9af4d3b7197629e46e360c0b",
      "titleZh": "项目说明",
      "titleEn": "README",
      "sections": [
        {
          "heading": "Memloom v5.3.0 (Studio v5.8)",
          "headingIndex": 0,
          "text": "English 简体中文 站点入口（双托管 · 内容同步） ：Cloudflare 主站 https://memloom.hongmaple.top/ · GitHub Pages 镜像 https://hongmaple0820.github.io/memloom/（任一不可达请切换另一处，文档与更新日志两站一致；官网页脚同样同时列出两个入口） 作者： 鸿枫 / hongmaple · 上游仓库： github.com/hongmaple0820/memloom 许可证： Memloom 社区许可协议 v2.0（使用发布的制品免费，含商业使用；源码商用需付费授权） 问题反馈： https://github.com/hongmaple0820/memloom/issues · 商业授权： 2496155694@qq.com 更新日志： CHANGELOG.md · 主站 #changelog · 更新路线图： ROADMAP.md · 主站 #roadmap 教程： TUTORIALS.md · 主站 #learn · 常见问题： FAQ.md · 主站 #faq · 站内文档 / 留言： 主站 #guestbook ⭐ 如果 Memloom 帮你记住了本来会忘的事，请去仓库点个 Star —— 在 GitHub 点一下，让更多开发者发现它，也是作者持续维护的最大动力。 为什么值得 Star： ① 让更多开发者搜到它 —— GitHub 搜索与推荐看 Star 数，一次点击会让下一个需要它的人更容易发现；② 告诉作者值得继续做 —— Star 是最直接的「有用」信号，新功能围绕真实需求迭代（路线图 公开）；③ 免费且不解锁任何功能 —— 点 Star 不花钱，也不解锁任何东西，纯粹是一句「值得做下去」的认可。 Star 之后顺手三件事： 在仓库点 Watch → Custom → Releases only 订阅新版本（或收藏 CHANGELOG.md）· 到 Issues 挑一个 good first issue 或开一条 Issue 说需求 · 把在线文档转给同事或群友。 本期赞助商： OpenDesign —— 把设计稿交给已经在用的编码 Agent（20+ 宿主 · 150+ 开源设计系统 · Apache-2.0 · 桌面端免费）。作者自己在用的工具，上榜原则与返佣说明。",
          "platforms": [],
          "versions": [
            "5.3.0",
            "5.8"
          ]
        },
        {
          "heading": "可组合记忆系统面板（Composable Memory Board）",
          "headingIndex": 2,
          "text": "像搭积木一样热切换 L0–L3 分层记忆策略 与 通用按需策略 （切换无需迁移数据）。可独立开关 5 类记忆与技能来源 （运行时工作记忆、结构化知识档案、记忆空间、技能中枢 (SKILL.md)、团队只读记忆包 (.mnemon/team/)）、 7 项可选能力增强 （会话快照冻结、Git 分支隔离感知、回合自动提炼捕获、子代理隐私隔离、可选稠密向量增强、可选后台小模型工作流、对话技能自进化），并支持 + 添加自定义扩展，通过右侧抽屉配置即时生效。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "L0–L3 四级分层记忆引擎",
          "headingIndex": 3,
          "text": "按字节预算精确治理上下文水位： L0 · 核心画像与约束红线 （始终优先置顶注入）、 L1 · 常驻热工作记忆 （超预算自动下沉至 L2，高频命中自动回升）、 L2 · 温层语义记忆库 （四路混合按需召回）以及 L3 · 冷归档与演进历史 （零上下文占用）。每条记忆支持代码路径锚点、置顶 / 升层 / 降层、双时态演进修订与词级演进对比。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "记忆空间、项目冷启动建库与认知星图",
          "headingIndex": 4,
          "text": "为每个项目或主题配置独立的召回开关与写入水位策略，隔离旧版导入数据防止污染；支持 一键扫描工作区冷启动建库 、 空间目录 、 实体图谱 ，并提供支持拖拽与滚轮缩放的交互式 认知星图 （高亮一跳关联 记忆空间 、 知识档案 、 原子记忆 与 关联任务 ）。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "结构化知识档案库",
          "headingIndex": 5,
          "text": "纯文本 Markdown 知识档案，原生支持 [[双向链接]]、双向反链追踪、代码路径锚点、修订版本与 SHA-256 内容校验，并支持 L2 活跃档案 与 L3 冷归档 之间的无损切换。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "跨平台技能中枢与自进化",
          "headingIndex": 6,
          "text": "统一管理本机多套 AI 平台技能目录（antigravity、agents、codex、claude、dsh），清晰区分本地可写与只读软链接状态，支持 一键分发到所选平台 ；内置 记忆结晶与进化回测 、 对话证据 、 评测用例 （must 2x / should 1x 非退步门控）、 开放技能市场 （SHA-256 校验安装）与 技能回收站 。",
          "platforms": [
            "antigravity",
            "dsh",
            "claude",
            "codex"
          ],
          "versions": []
        },
        {
          "heading": "13 大 AI Agent 接入矩阵与四协议端到端加密云同步",
          "headingIndex": 7,
          "text": "一键接入或断开 13 大 AI Agent ，自动识别各宿主 UI 形态（内置面板 / DSH 侧边栏 / Magpie 内置页 / Orca 原生侧边栏面板 / 浏览器面板降级）；内置 一键导入 （Mnemon、Claude、Codex、DSH）以及 四协议云同步 （S3 兼容存储 (R2 / AWS / MinIO / OSS / COS)、WebDAV、Git、本地同步文件夹），支持 scrypt + AES-256-GCM 客户端端到端加密、三路差异预览、双向合并与本地校验快照。 ---",
          "platforms": [
            "dsh",
            "magpie",
            "orca",
            "claude",
            "codex"
          ],
          "versions": []
        },
        {
          "heading": "核心架构特性（v5.1.0 / Studio v5.8）",
          "headingIndex": 8,
          "text": "零 SQLite 纯文件存储与一键作用域切换（Node >= 20） ： 自动探测与无损切换（ /.memloom-root.json） ：优先自动挂载已存在的 /.mnemon（否则使用 /.memloom），支持在 auto、global-mnemon、global-memloom、workspace（.mnemon）、workspaces（workspaces/<hash>）与 custom 之间无损切换。 100% 兼容 dsh-mnemon ：严格双向兼容 v1 runtime/memories.json、USER.md / MEMORY.md（\\n§\\n）、documents/index.json + 9 字段 YAML frontmatter .md 与 data/.dsh-memory-bodies.json，同时将演进谱系、活力度与治理状态独立存放在 state/memloom/。 三层混合召回（strict-v1 质量门控）与 Anti-Rot 2.0 批量自愈 ： Level 1（零密钥纯本地） ：纯 JS 增量 Okapi BM25 + NFKC 中英文双字分词 + 256 维本地语义向量 + 一跳 [[wikilink]] 图谱扩散激活 + 负反馈感知艾宾浩斯记忆活力衰减。 Level 2（可选稠密向量） ：支持本地 Ollama （/api/embed）或 OpenAI 兼容接口 （/v1/embeddings）后台异步补全稠密向量（state/memloom/embeddings/）。 Level 3（可选外部记忆服务） ：可插拔对接 mem0、openviking、hindsight、supermemory。 Anti-Rot 2.0 防腐与批量自愈（v5.7） ：持续校验记忆锚点中的文件路径、#SymbolName 符号与 Git 高频变更热点；支持 heal all 一键批量自愈迁移路径，以及收件箱 accept all / dismiss all 批量治理。 模块化 Preact Studio v5.7 / v5.8 与跨 Agent 浏览器自动降级 ： 固定顶栏外壳与窄窗精修（v5.7 / v5.8） ：顶部功能工具栏与技能市场筛选栏独立固定不随列表滚动，新增 ErrorBoundary 视图级容错与窄侧边栏自适应布局。 百倍分片缓存 + ETag 增量同步 + 虚拟列表（v5.7 / v5.8） ：仪表盘重型分片（图谱、实体、备份、技能候选）按 epoch 智能缓存与即时失效；支持 dashboardVersion + ifNoneMatch 零重绘短路同步，搭配零依赖 VirtualList 应对海量记忆与技能条目。 分屏 Markdown 编辑器与批量操作（v5.8） ：知识档案支持实时分屏编辑与预览；L0–L3 运行时记忆支持批量置顶、取消置顶、升降层与删除（memloom app runtime batch）。 跨端可视化自动降级 ：单文件 CSP 洁净包（dist/ui/workbench.html），集成实时 SSE 回合动态、中英双语与浅色/深色/系统主题；无内嵌面板宿主自动拉起独立单实例回环 Web Studio（--studio-daemon，支持空闲自动退出与 #tab 深链跳转）。 开放技能市场 2.0 与非退步评测门控 ： 完整维护 skills/ 台账（ledger.json、evals.json、30 版 versions/ 快照与 trash/），支持关联对话证据、评测集非退步校验，以及对接 skills.sh / GitHub / /.well-known/agent-skills/index.json 进行 SHA-256 校验安装。 市场 2.0 升级（v5.7 /",
          "platforms": [
            "dsh"
          ],
          "versions": [
            "5.1.0",
            "5.8",
            "5.7"
          ]
        },
        {
          "heading": "13 大 AI Agent 生态与 9 平台独立插件包",
          "headingIndex": 9,
          "text": "执行 npm run build 会在 dist/ 下产出 9 个自包含多平台插件包 ，并在代码中支持 13 个 AI Agent 一键配置（其中 5 个平台支持原生内嵌 UI 面板 ）： Agent / 宿主 产物包 / 接入方式 UI 形态与核心能力 Google Antigravity dist/plugin-bundle 原生 MCP Apps 内嵌面板 + MCP + Hook 闭环 + 规则与技能 ZCode (Z.ai) dist/zcode-plugin 原生 .zcode-plugin/plugin.json（ui.surfaces）面板 + MCP + Hooks DeepSeek Harness (DSH) @hongmaple0820/dsh-memloom · dist/dsh-plugin DSH 侧边栏极薄 Cordis 壳（/memloom-studio）+ srcDoc iframe postMessage 桥接 Magpie @hongmaple0820/magpie-memloom · dist/magpie-plugin Magpie 原生离线页面（magpie-page.html + live.js）+ Tools ESM 插件 + library.json MCP Orca (Agent IDE) dist/orca-plugin Orca 原生侧边栏面板（orca-panel.html + trusted-worker RPC 桥接）+ 声明式 mcpServers + 技能 Claude Code dist/claude-plugin .claude-plugin + Hooks + MCP + 浏览器 Web Studio 降级 OpenAI Codex dist/codex-plugin MCP + Hooks + 浏览器 Web Studio 降级 OpenCode @hongmaple0820/opencode-memloom · dist/opencode-plugin ESM Tools & 生命周期插件 + MCP + 浏览器 Web Studio 降级 CodeBuddy dist/codebuddy-plugin Hooks + MCP + 浏览器 Web Studio 降级 WorkBuddy dist/codebuddy-plugin Hooks + MCP + 浏览器 Web Studio 降级 Gemini CLI 一键接入矩阵 自动配置 MCP 与 Hooks + 浏览器 Web Studio 降级 Cursor 一键接入矩阵 自动配置 MCP 与 Hooks + 浏览器 Web Studio 降级 Trae 一键接入矩阵 自动配置 MCP + 浏览器 Web Studio 降级 ---",
          "platforms": [
            "antigravity",
            "zcode",
            "dsh",
            "magpie",
            "orca",
            "claude",
            "codex",
            "opencode",
            "codebuddy",
            "workbuddy",
            "gemini",
            "cursor",
            "trae"
          ],
          "versions": []
        },
        {
          "heading": "4 种安装方式（在线 / 零安装 / 离线 ZIP / 源码）",
          "headingIndex": 10,
          "text": "Memloom 仅依赖 Node >= 20 ，支持以下四种安装流程，覆盖常规联网、无克隆零安装、内网断网离线以及二次开发场景：",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "方式一：npx 零依赖交互式安装向导（推荐）",
          "headingIndex": 11,
          "text": "进入品牌化交互控制中心（安装 / 更新 / Studio / 体检 / 卸载，全程步骤提示与默认值）： npx -y @hongmaple0820/memloom 在交互终端启动 13 Agent 零依赖向导（自动探测已装宿主、勾选平台/作用域/Hooks/打开 Studio）： npx -y @hongmaple0820/memloom setup 检查并安装更新（TTY 下先展示当前 → 最新版本，再确认执行并同步运行时）： npx -y @hongmaple0820/memloom update 安全卸载（先展示将断开/移除的清单，默认保留个人记忆数据，清除数据需二次确认）： npx -y @hongmaple0820/memloom uninstall CI / 脚本静默模式（自动探测并统一安装多平台插件包，输出纯 JSON）： npx -y @hongmaple0820/memloom setup --yes 或按平台直装插件包 / 独立作用域平台 npm 包： npx -y @hongmaple0820/memloom install-plugin <antigravity zcode dsh magpie orca claude-code codex codebuddy workbuddy opencode all> npm install @hongmaple0820/dsh-memloom # DeepSeek Harness 独立插件包 npm install @hongmaple0820/opencode-memloom # OpenCode 独立插件包 npm install @hongmaple0820/magpie-memloom # Magpie 独立插件包 也可直接通过 GitHub 仓库运行（安装时自动触发构建）： npx -y github:hongmaple0820/memloom setup",
          "platforms": [
            "antigravity",
            "zcode",
            "dsh",
            "magpie",
            "orca",
            "claude",
            "codex",
            "opencode",
            "codebuddy",
            "workbuddy"
          ],
          "versions": []
        },
        {
          "heading": "方式二：npm 全局 CLI 安装（支持自动更新中心）",
          "headingIndex": 12,
          "text": "npm install -g @hongmaple0820/memloom Or directly from GitHub: npm install -g github:hongmaple0820/memloom memloom setup # TTY 下打开交互向导；加 --yes / --json 走静默脚本模式 memloom doctor # 检查全部 13 个 Agent 接入健康度 memloom studio # 启动独立可视化 Web Studio memloom version --remote",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "方式三：GitHub Releases 交互式脚本 & 离线 ZIP 包安装（支持断网环境）",
          "headingIndex": 13,
          "text": "预构建自包含插件包、SHA256SUMS.txt 与结构化产物清单 manifest.json（记录每个 ZIP 的文件名、字节大小与 SHA-256）可通过 GitHub Releases 在线拉取，也可下载后在完全断网的内网机器上离线安装。安装脚本会在解压前按清单校验每个 ZIP 的大小与哈希，发现被篡改或不完整的包会直接中止并给出各平台校验命令；无参数在交互终端运行 install.ps1 / install.sh 会自动扫描本机已装 Agent 并提供编号多选菜单；加 -Yes / --yes 可静默安装： 离线 ZIP 包安装（零网络依赖）： Windows (PowerShell) —— 交互选择菜单 / 静默模式 / 指定单个 ZIP： .\\scripts\\install.ps1 -OfflineDir .\\release .\\scripts\\install.ps1 -OfflineDir .\\release -Yes .\\scripts\\install.ps1 -Platform antigravity -ZipPath .\\memloom-antigravity-v5.1.0.zip macOS / Linux (Bash) —— 交互选择菜单 / 静默模式 / 指定单个 ZIP： bash ./scripts/install.sh --offline-dir ./release bash ./scripts/install.sh --offline-dir ./release --yes bash ./scripts/install.sh antigravity --zip ./memloom-antigravity-v5.1.0.zip 或直接使用 Memloom CLI 离线安装： memloom install-plugin antigravity --from-zip ./memloom-antigravity-v5.1.0.zip memloom install-plugin all --offline-dir ./release 在线一键安装 & Claude Code 市场源： Windows (PowerShell) —— 交互式编号菜单（加 -Yes 静默自动检测，或指定 -Platform <host>）： & ([scriptblock]::Create((irm https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.ps1))) & ([scriptblock]::Create((irm https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.ps1))) -Yes macOS / Linux (Bash) —— 交互菜单或管道静默模式： curl -fsSL https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.sh -o install-memloom.sh && bash install-memloom.sh curl -fsSL https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.sh bash -s -- --yes Claude Code —— 直接添加 GitHub 仓库为原生插件市场源： /plugin marketplace add hongmaple0820/memloom",
          "platforms": [
            "antigravity",
            "claude"
          ],
          "versions": []
        },
        {
          "heading": "方式四：从源码构建与常用 CLI 命令",
          "headingIndex": 14,
          "text": "克隆仓库、安装依赖、构建（核心引擎 + Preact Studio + 9 平台插件包）并运行测试 git clone https://github.com/hongmaple0820/memloom.git cd memloom npm install npm run build npm test npm run package:release # 可选：在 dist/release/ 生成 9 个平台离线 ZIP + SHA256SUMS.txt + manifest.json 一键初始化与自动连接已检测到的本机 Agent node dist/cli.js setup 安装 / 升级 / 卸载指定平台插件 node dist/cli.js install-plugin <antigravity zcode claude-code codex codebuddy workbuddy dsh opencode magpie orca all> node dist/cli.js uninstall-plugin <platform> 版本诊断、共享运行时同步与自动更新周期 node dist/cli.js version --remote node dist/cli.js update node dist/cli.js update --auto 安全全量卸载（建议先 --dry-run 预览；默认保留全部个人记忆数据） node dist/cli.js uninstall --dry-run node dist/cli.js uninstall 启动独立 Web Studio（含实时 SSE 回合流） node dist/cli.js studio --no-open 存储作用域、Mnemon Pack (.zip)、防腐蚀扫描、团队包与召回基准测试 node dist/cli.js scope node dist/cli.js scope global-mnemon node dist/cli.js pack-export --out ./my-vault.zip --scope full node dist/cli.js pack-import ./my-vault.zip node dist/cli.js anti-rot . node dist/cli.js team-init . node dist/cli.js bench ---",
          "platforms": [
            "antigravity",
            "zcode",
            "dsh",
            "magpie",
            "orca",
            "claude",
            "codex",
            "opencode",
            "codebuddy",
            "workbuddy"
          ],
          "versions": []
        },
        {
          "heading": "目录结构",
          "headingIndex": 15,
          "text": "src/ — 核心纯文件记忆引擎、三层混合召回、Anti-Rot 2.0、MCP 服务与分发器、通用 Hooks、独立 Web Studio 服务与守护拉起、DSH Cordis 桥接、Orca trusted-worker 桥接、OpenCode/Magpie 插件、生命周期与自动更新模块。 ui/ — 模块化 Preact Studio 源码（ui/src/ ）、中英双语词典（ui/i18n.ts）、Magpie 原生页面（ui/magpie-page.html、ui/magpie-icon.svg）以及 Orca 原生侧边栏面板入口（ui/orca-panel.html）。 plugin/ — Antigravity / 通用插件清单、常驻规则（AGENTS.md）与工作流技能（SKILL.md）。 docs/ — Studio 界面截图、零构建中英双语静态官网（GitHub Pages）与文档资源。 scripts/ — 单文件 UI 打包脚本（build-ui.mjs）与 9 平台插件打包脚本（build-plugin.mjs）。 test/ — 覆盖 v1–v5.8 全链路能力的 Node 自动化测试套件。",
          "platforms": [
            "antigravity",
            "dsh",
            "magpie",
            "orca",
            "opencode"
          ],
          "versions": [
            "5.8"
          ]
        },
        {
          "heading": "发版与部署",
          "headingIndex": 16,
          "text": "完整发版、GitHub Pages / Cloudflare Pages 双托管部署与自定义域名配置见 docs/RELEASE.md。 站点脚本：deploy-site.ps1 / deploy-site.sh / scripts/deploy-site.mjs；Secrets 初始化：scripts/setup-secrets.cmd；双端联动：scripts/release-both.cmd。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "开源协议",
          "headingIndex": 17,
          "text": "本项目依据 Memloom 社区许可协议 v2.0 授权。核心是一句话： 用我们发布的制品是免费的，改我们的源码去赚钱才需要付费授权。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "✅ 免费 —— 使用制品，无需任何授权",
          "headingIndex": 18,
          "text": "npm 包（@hongmaple0820/memloom）、GitHub Release 离线包、插件包， 拿去做任何事都免费 ，包括： 公司内部使用 —— 开发与生产环境、任意规模、任意席位，无需申请； 部署进你自有的商业产品或服务 —— 销售、订阅、按量计费、广告变现都可以； 交付收费客户项目 —— 为付费客户安装与配置 Memloom 并收取服务费； 付费培训、课程与技术支持 ； 个人、教学、科研与非营利组织的任何使用 。 没有传染性、不要求开源、不收版税。你的产品、你的代码、你的数据完全属于你。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "💼 付费 —— 使用源码进行商业活动",
          "headingIndex": 19,
          "text": "以下情形需事先取得作者书面签署的商业授权： 为商业目的 fork 或改造源码 （含私有内部定制版）； 再分发改造后的源码 ，或把闭源改造版当作自有产品发布（换皮、改名、重打包）； 基于源码提供 收费托管、代管、打包或白标服务 ； 把源码的实质性部分 并进另一款产品 。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "📌 两种情形都适用",
          "headingIndex": 20,
          "text": "强制署名 —— 保留 LICENSE 与 THIRD-PARTY-NOTICES.md，并在至少两处显著位置注明原作者与上游仓库。 不得售卖以「替代 Memloom」为主要目的的竞品。 商业源码授权请联系 2496155694@qq.com ，说明主体、用途、部署形态、预期营收与期限。 版权所有 (c) 2026 鸿枫 (hongmaple)。第三方组件见 THIRD-PARTY-NOTICES.md。 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "更新日志与路线图",
          "headingIndex": 21,
          "text": "更新日志 ：CHANGELOG.md · 官网 hongmaple0820.github.io/memloom/#changelog 更新路线图 ：ROADMAP.md · 官网 hongmaple0820.github.io/memloom/#roadmap 教程 ：TUTORIALS.md · 官网 hongmaple0820.github.io/memloom/#learn（四要素：前置条件 / 命令 / 预期结果 / 注意事项） 常见问题 ：FAQ.md · 官网 hongmaple0820.github.io/memloom/#faq 站内文档与留言 ：官网 阅读器 · 留言板 · 访问统计 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "参与共建",
          "headingIndex": 22,
          "text": "欢迎参与贡献。提交 Issue 或 Pull Request 前，请先阅读 CONTRIBUTING.zh-CN.md（中文）与 CONTRIBUTING.md（English）。参与即表示你同意本项目许可证中的署名条款。 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "🧰 本期赞助商：OpenDesign",
          "headingIndex": 24,
          "text": "如果你已经在用 Claude Code、Codex、Cursor 这类编码 Agent，OpenDesign 值得花十分钟试一下：它把你的 Agent 直接变成设计工具——挑一套设计系统，描述要做的页面，Agent 就往项目里写出可交互的 HTML 原型；预览、拖拽微调、导出 HTML / PDF / PNG，再交回工程继续写。 接 Claude Code、Codex、Cursor、Gemini 等 20+ 编码 Agent ，不用换现有工作流 150+ 开源设计系统 ，品牌色、字体、间距一次带进原型、页面和 slides Apache-2.0 开源、桌面端免费；用本地 Agent 或自带 Key 就能起步，不登录也行 👉 打开 OpenDesign · 官网 https://open-design.ai/ · 赞助名录与上榜原则 透明说明：这是赞助位，上方第一个链接是返佣链接（你按原价购买，我们拿一点分成，不额外收你钱）。Memloom 只挂自己真在用的工具；赞助不进入产品代码，也不改变开源协议、路线图或技术选型。",
          "platforms": [
            "claude",
            "codex",
            "gemini",
            "cursor"
          ],
          "versions": []
        },
        {
          "heading": "🪐 知识星球（¥99/年）",
          "headingIndex": 25,
          "text": "加入知识星球，和认真的 AI 编码开发者一起成长： 专属技能包和配置模板 深度实战案例拆解 社区专家 1v1 答疑 新功能优先体验权 📌 加入知识星球：https://t.zsxq.com/6T5Eq",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "📚 知识库（公开）",
          "headingIndex": 26,
          "text": "Agent OS 知识与工程化治理 —— 一份持续更新的公开知识库：Agent OS 蓝图、落地实践、记忆与上下文策略、评测方法、开源项目推荐与模型排行。 📌 打开知识库：https://my.feishu.cn/wiki/CtlXw9ZXQiDWf6kg8oVcBocfnWb",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "☕ 自愿赞赏",
          "headingIndex": 27,
          "text": "赞赏 完全自愿 ，且 不影响 你在本协议下享有的任何权利。 微信赞赏 支付宝赞赏",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "联系方式",
          "headingIndex": 28,
          "text": "✉️ 商业授权与合作： 2496155694@qq.com 💚 作者微信： mapleCx330 🐧 作者 QQ： 2496155694 🌐 作者官网：https://scale-os.hongmaple.top/ 💬 QQ 群： 628043364 （仅限技术交流；商业授权请走邮箱、官网或联系作者微信/QQ） 🪐 知识星球：https://t.zsxq.com/6T5Eq 📚 知识库（公开）：https://my.feishu.cn/wiki/CtlXw9ZXQiDWf6kg8oVcBocfnWb 🐦 X (Twitter)：https://x.com/hongmaple0820 📺 B 站（Bilibili）：https://space.bilibili.com/435181713 📰 微信公众号： 鸿枫技术栈 微信公众号：鸿枫技术栈 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "贡献者 / Contributors",
          "headingIndex": 29,
          "text": "感谢所有参与共建与反馈的开发者，欢迎通过 Issue / PR 一起完善 Memloom： 鸿枫 (hongmaple) 核心作者 / 维护者 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "⭐ Star History",
          "headingIndex": 30,
          "text": "--- Memloom · 由 鸿枫 (hongmaple) 构建 · GitHub · 官网 · 知识星球",
          "platforms": [],
          "versions": []
        }
      ]
    },
    {
      "slug": "roadmap",
      "hash": "06b47172840b8252a71af64fea049515a182ac6e855872eb1727e565278bcc7d",
      "titleZh": "更新路线图",
      "titleEn": "Roadmap",
      "sections": [
        {
          "heading": "更新路线图 / Roadmap",
          "headingIndex": 0,
          "text": "最后更新：2026-12-31 · 当前版本：v5.3.0 站点入口（双托管） ：Cloudflare 主站 https://memloom.hongmaple.top/ · GitHub Pages 镜像 https://hongmaple0820.github.io/memloom/（内容同步，任一不可达切换另一处） 路线图表达方向而非合同；已完成项记录在 CHANGELOG.md，官网同步展示在 主站 #roadmap · 镜像 #roadmap。",
          "platforms": [],
          "versions": [
            "5.3.0"
          ]
        },
        {
          "heading": "已交付 / Delivered（v5.0.13 主线）",
          "headingIndex": 1,
          "text": "交互式 CLI 2.0 ：npx 与全局命令统一为品牌化体验——横幅（版本、作者、官网、协议）、步骤进度、确认摘要与结果总结；非 TTY 保持纯 JSON。 官网路线图与更新日志 ：中英双语、深浅主题一致，数据与仓库 ROADMAP.md / CHANGELOG.md 同步。 文档站检索 ：官网内置纯前端检索，按关键词、平台与版本定位教程、FAQ、README、路线图、更新日志与发版指南中的 90 个段落；结果经 #doc/<slug> <索引> 深链直达阅读器对应标题。 离线包清单与校验提示 ：在 SHA256SUMS.txt 之外输出结构化产物清单 manifest.json（文件名、大小、SHA-256）；install.sh / install.ps1 解压前校验大小与哈希，失败时中止并给出各平台校验命令，旧离线包自动回退到 SHA256SUMS.txt。 跨端审计、来源归属与工具过滤（Phase 2） ：全端统一归一化 sourceAgent 并记录工具级审计回执（工具名、通道、耗时、成功态），对非 MCP Apps 宿主自动过滤 APP ONLY 工具，Studio Inspector 新增宿主活动汇总与多维筛选。",
          "platforms": [],
          "versions": [
            "5.0.13"
          ]
        },
        {
          "heading": "正在进行 / Now（v5.1 主线）",
          "headingIndex": 2,
          "text": "v5.0.13 主线批次（交互式 CLI 2.0、文档站检索、离线包清单与跨端审计）已全部发布交付；下一批从「下一步」中排期，优先考虑离线包签名校验。",
          "platforms": [],
          "versions": [
            "5.1",
            "5.0.13"
          ]
        },
        {
          "heading": "下一步 / Next（v5.1）",
          "headingIndex": 3,
          "text": "离线包签名校验 ：在产物清单与 SHA-256 基础上补充发布签名（GPG / minisign）与信任链提示。 Studio 大库性能 ：继续优化十万级记忆条目下的首屏、搜索与星图渲染，保持零 SQLite 的纯文件约束。 导入器扩展 ：增强 Claude / Codex / DSH 会话导入的增量识别与去重策略，降低首次迁移成本。",
          "platforms": [
            "dsh",
            "claude",
            "codex"
          ],
          "versions": [
            "5.1"
          ]
        },
        {
          "heading": "之后 / Later（v5.2+）",
          "headingIndex": 4,
          "text": "团队包治理 ：.mnemon/team/ 只读团队包的版本对比、审批流与冲突提示。 记忆质量评估面板 ：把召回基准、Anti-Rot 2.0 与技能评测结果可视化到 Studio 仪表盘。 更多宿主适配 ：跟随主流 AI 编程宿主的新扩展协议，持续补齐一键接入与原生面板。 插件市场生态 ：开放第三方技能包发布规范与校验流程。 ---",
          "platforms": [],
          "versions": [
            "5.2"
          ]
        },
        {
          "heading": "Delivered (v5.0.13 mainline)",
          "headingIndex": 6,
          "text": "Interactive CLI 2.0 : one branded experience for npx and global commands — banner (version, author, website, license), step progress, confirmation summaries and result recaps; pure JSON stays for non-TTY runs. Roadmap & Changelog on the site : bilingual, theme-aware, synced with ROADMAP.md and CHANGELOG.md. Docs search : pure-front-end full-text search across 90 sections of the tutorials, FAQ, README, roadmap, changelog and release guide, filtered by keyword, platform and version, with #doc/<slug> <index> deep links into the reader. Offline bundle manifest & verification hints : a structured manifest.json (file name, byte size, SHA-256) next to SHA256SUMS.txt; install.sh / install.ps1 verify every archive before install, abort with per-platform verification commands and fall back to SHA256SUMS.txt for older bundles. Cross-host audit, source attribution & tool filtering (Phase 2) : normalized sourceAgent with tool-level audit receipts (tool name, channel, duration, status) across hosts, filtered APP ONLY tools for non-MCP-Apps hosts, and added host activity cards plus multi-dimensional filters in Studio Inspector.",
          "platforms": [],
          "versions": [
            "5.0.13"
          ]
        },
        {
          "heading": "Now (v5.1 mainline)",
          "headingIndex": 7,
          "text": "The v5.0.13 mainline batch (Interactive CLI 2.0, docs search, offline bundle manifest, and cross-host audit) has shipped; the next batch will be picked from Next, starting with offline bundle signature verification.",
          "platforms": [],
          "versions": [
            "5.1",
            "5.0.13"
          ]
        },
        {
          "heading": "Next (v5.1)",
          "headingIndex": 8,
          "text": "Offline bundle signature verification (GPG / minisign) with trust-chain hints on top of the manifest and SHA-256. Studio performance at hundreds of thousands of memory entries under the zero-SQLite constraint. Smarter incremental importers for Claude / Codex / DSH sessions.",
          "platforms": [
            "dsh",
            "claude",
            "codex"
          ],
          "versions": [
            "5.1"
          ]
        },
        {
          "heading": "Later (v5.2+)",
          "headingIndex": 9,
          "text": "Team-pack governance (diff, approval, conflict hints) for .mnemon/team/. Memory quality dashboard in Studio (recall benchmark, Anti-Rot 2.0, skill evals). Continued native integrations for new AI coding hosts. Open publishing and verification spec for third-party skill packs.",
          "platforms": [],
          "versions": [
            "5.2"
          ]
        }
      ]
    },
    {
      "slug": "changelog",
      "hash": "c8024eb718a40c9434a3cad802491913fcf845aaaa744d68f0a5f5fda8ac17f1",
      "titleZh": "版本更新说明",
      "titleEn": "Changelog",
      "sections": [
        {
          "heading": "更新日志 / Changelog",
          "headingIndex": 0,
          "text": "本项目遵循 Keep a Changelog 的组织方式与语义化版本。 站点入口（双托管） ：Cloudflare 主站 https://memloom.hongmaple.top/ · GitHub Pages 镜像 https://hongmaple0820.github.io/memloom/（内容同步，任一不可达切换另一处） 官网同步展示：主站 #changelog · 镜像 #changelog 规划中的版本见 ROADMAP.md。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 2,
          "text": "新增 / 可打断进退场原语与统一弹簧动效语言 （a2e2f81）：新增零依赖 ui/src/hooks/usePresence.ts 并接入 Drawer、Modal、CommandPalette 与 App.tsx 的 ToastBanner，补齐关闭退场与动画中途反向打断能力；在 ui/workbench.css 落地统一 CSS linear() 弹簧 Token（--ease-spring-snappy / --dur-instant..sheet-exit）、按钮与胶囊 :active 微压反馈、Switch 拨块拉伸弹簧及 prefers-reduced-transparency 降级。 变更 / 150ms 自适应瞬开与渲染性能优化 （a2e2f81）：移除 ui/src/boot.ts 中 5,000ms 人工强制开机等待，改为 BOOT ADAPTIVE THRESHOLD MS = 150 自适应阈值（数据 150ms 内就绪零闪现直入工作台；保留 ?boot=1 1.8s 重播与 4500ms 安全兜底）；清零 ui/workbench.css 全部 3 处 transition: all，并将 backdrop-filter 从 11 处精简至仅 2 处模态遮罩（同步更新 test/v67-boot-splash.test.ts）。 修复 / 对齐第一方 Worker HUD 门禁与 GitHub Actions 跨平台 CI （a5dcb78、475ed05、f359c66）：更新 scripts/docs-health.mjs 与 scripts/docs-health.test.mjs 对齐第一方 Worker 主路径（initWorkerPresence / stats.hongmaple.top / hud-telemetry-today）与自然语言伙伴披露；新增 .github/workflows/ci.yml 并在 scripts/deploy-site.test.mjs 改用 import.meta.url 动态解析仓库 docs 目录消除本机路径硬编码。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 3,
          "text": "Added / Interruptible usePresence motion primitive & unified spring tokens (a2e2f81): added zero-dependency ui/src/hooks/usePresence.ts wired into Drawer, Modal, CommandPalette, and ToastBanner (App.tsx) for smooth exit animations and mid-flight interruption; added unified CSS linear() spring tokens (--ease-spring-snappy, --dur-instant..sheet-exit), tactile :active micro-press feedback, switch-knob stretch, and prefers-reduced-transparency support in ui/workbench.css. Changed / 150ms adaptive instant boot & compositor hygiene (a2e2f81): replaced the 5,000ms MIN VISIBLE MS floor in ui/src/boot.ts with BOOT ADAPTIVE THRESHOLD MS = 150 (instant reveal for fast/cached snapshots, keeping 1.8s explicit ?boot=1 replay and 4,500ms safety timeout); eliminated all 3 transition: all rules and trimmed backdrop-filter declarations from 11 down to 2 modal overlays (test/v67-boot-splash.test.ts). Fixed / First-party Worker HUD gates & cross-platform GitHub Actions CI (a5dcb78, 475ed05, f359c66): aligned scripts/docs-health.mjs and scripts/docs-health.test.mjs with the first-party Worker primary path (initWorkerPresence, stats.hongmaple.top, hud-telemetry-today) and natural-language partner disclosure; added .github/workflows/ci.yml and resolved DOCS DIR dynamically via import.meta.url in scripts/deploy-site.test.mjs.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 5,
          "text": "M1/M4/M8 召回加权、采纳去重与 Sleep 晋升闭环修复 ：SearchEngine 在 projectFilter 下放行 spaceId=personal 条目并对 spaceId 归属项目条目给予 1.3x 加权，召回结果透出 adopted 并新增 getVitalitySnapshot()；MemloomEngine.recordMemoryAdoption() 补齐空采纳跳过审计与 sessionId / sourceAgent / channel / compileViewId 元数据；findLatestCompileView() 扩大回溯窗口至 100 并按 sessionId 严格绑定防跨会话串味，补齐路径/锚点引用识别与按 compile view 去重；SleepConsolidator 改为仅晋升正向采纳（adopted >= 2 且 negativeFeedback === 0）的 L2 事实并优先淘汰负反馈/未采纳 L1 条目（回归：test/v77-m1-m4-m8-closed-loop.test.ts）。 原生织机双轮播、MapleDataClient v2.6.0、SEO 与合作披露门禁对齐 ：剥离外挂 kit 改原生织机主题实现居中双轮播并接入 MapleDataClient v2.2.0–v2.6.0（0ms 秒显三码、360px 零畸变、非激活帧 aria-hidden、织机主题色板）；补齐 canonical / JSON-LD / robots.txt / sitemap.xml；清洗合作披露文案并同步更新 docs:health 的 patrons 门禁及单测以对齐 rel=\"sponsored\" 规范。 Cloudflare 自定义域名与 DNS 幂等部署 ：scripts/deploy-site.mjs 支持自定义域名与 DNS 记录幂等创建并补充回归单测。",
          "platforms": [],
          "versions": [
            "2.6.0",
            "2.2.0"
          ]
        },
        {
          "heading": "English",
          "headingIndex": 6,
          "text": "Close residual M1/M4/M8 recall, adoption dedupe, and sleep promotion gaps : SearchEngine now admits spaceId=personal items under projectFilter, applies the 1.3x project boost to spaceId-owned items, exposes adopted counts in recall results, and adds getVitalitySnapshot(); MemloomEngine.recordMemoryAdoption() skips empty adoption audits and attaches sessionId, sourceAgent, channel, and compileViewId metadata; findLatestCompileView() widens lookback to 100 entries with strict sessionId binding to prevent cross-session bleed alongside anchor/path citation detection and per-compile view dedupe; SleepConsolidator promotes only positively-adopted L2 facts (adopted >= 2, negativeFeedback === 0) and evicts negative/unadopted L1 facts first (covered by test/v77-m1-m4-m8-closed-loop.test.ts). Native loom dual carousels, MapleDataClient v2.6.0, SEO, and rel=\"sponsored\" gate alignment : replaced the external kit with native loom-themed centered carousels backed by MapleDataClient v2.2.0–v2.6.0 (0ms QR hydration, 360px viewport hygiene, inactive-slide aria-hidden, native theme palette); added canonical, JSON-LD, robots.txt, and sitemap.xml; sanitized partner disclosure copy and aligned the docs:health patrons check and tests with the rel=\"sponsored\" standard. Idempotent Cloudflare custom domain & DNS deployment : updated scripts/deploy-site.mjs for idempotent custom domain and DNS record creation with unit test coverage.",
          "platforms": [],
          "versions": [
            "2.6.0",
            "2.2.0"
          ]
        },
        {
          "heading": "中文",
          "headingIndex": 8,
          "text": "层级预算治理、自动睡眠摘要、诊断日志与遥测增强 ：修复 L0/L1/L2/L3 层级预算语义与自动睡眠消化，新增诊断日志与累计遥测追踪，完善跨端路径归一化与 Studio UI 视图（TiersView / SpacesView / InspectorView / SyncView / CompositionView）。 临时工作区守卫修正 ：允许系统临时目录下的项目子目录通过 WorkspaceBootstrapper 临时工作区守卫校验（回归：test/v75-batch1-tiers-sleep-ephemeral.test.ts）。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 9,
          "text": "Tier budget governance, auto-sleep digests, diagnostics, and telemetry : refined L0/L1/L2/L3 tier budget semantics and auto-sleep digestion, added diagnostics logging and cumulative telemetry tracking, improved cross-OS path normalization, and polished Studio views (TiersView, SpacesView, InspectorView, SyncView, CompositionView). Ephemeral workspace guard fix : allowed project subdirectories under OS tmpdir in WorkspaceBootstrapper (covered by test/v75-batch1-tiers-sleep-ephemeral.test.ts).",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 11,
          "text": "Magpie 宿主「已阻止此内容」修复 ：移除会触发沙箱 CSP 拦截的子 <iframe>，改为捕获 connect-src 违规后通过顶帧 window.location.replace() 跳转到认证地址（优先走 Magpie Web magpie.service 反代前缀）；studio-server.ts 仅在 Magpie 伴随模式（allowLocalhostOrigins: true）下放行 Origin: null（带 ACAO: ）、省略 frame-ancestors 并在 CSP 中显式列出本机回环源；新增 resolveStudioApiUrl() 与 requireLocalhostOrigins 探测守卫，防止收养独立模式会话。 Magpie 后台循环 CPU 饿死修复 ：magpie-hooks.ts 新增轻量 computeVaultStateDigest() 索引摘要检测、单引擎 buildMagpieBundle()、tickInFlight 重入保护、默认 15s 轮询间隔与信号监听清理，避免空闲时每 3 秒同步新建两个冷引擎压满 magpie-bun.exe 事件循环导致端口超时。 发版脚本与 README 增强 ：scripts/release.mjs 的 verifyGithubReleaseAssets() 支持读取 GITHUB TOKEN / GH TOKEN / gh auth token 规避 HTTP 403 限流，并修复 syncRepoVersions() 先覆盖 package.json 再读旧版本导致文档未同步的问题；补齐 README 与 9 平台插件包的 Star 徽章与引导说明。",
          "platforms": [
            "magpie"
          ],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 12,
          "text": "Fix Magpie host \"blocked content\" error : replaced the nested child <iframe> blocked by Magpie's sandbox CSP with top-frame window.location.replace() navigation (preferring the magpie.service reverse-proxy prefix on Magpie Web). studio-server.ts now permits Origin: null (with ACAO: ), omits frame-ancestors, and explicitly names loopback origins in CSP strictly when allowLocalhostOrigins: true (standalone mode stays locked down). Added resolveStudioApiUrl() and requireLocalhostOrigins probing to avoid adopting standalone sessions. Fix Magpie background loop CPU starvation : added lightweight computeVaultStateDigest(), single-engine buildMagpieBundle(), a tickInFlight re-entrancy guard, a 15s default polling interval, and signal cleanup in magpie-hooks.ts so idle ticks stop constructing two cold engines every 3s and starving magpie-bun.exe. Release tooling & README polish : verifyGithubReleaseAssets() in scripts/release.mjs now passes GITHUB TOKEN / GH TOKEN / gh auth token to avoid HTTP 403 rate limits, and syncRepoVersions() captures the previous version before overwriting package.json (plus aligns canonical README/ROADMAP headers on re-run); enriched Star badges and CTAs across READMEs and platform plugin bundles.",
          "platforms": [
            "magpie"
          ],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 14,
          "text": "Windows 部署脚本 .cmd 垫片兼容修复 ：scripts/deploy-site.mjs 新增 resolveExecSpec()，在 Windows 上将 npx / npm / cf / wrangler 安全包装为 cmd.exe /d /c <cmd>.cmd ...（保持 shell: false，消除 spawnSync npx ENOENT 与 DEP0190 告警）；scripts/deploy-site.test.mjs 补充 win32/linux 回归测试。 发版脚本补齐 docs/docs-search-index.js 自动提交清单 ：将 docs/docs-search-index.js 加入 scripts/release.mjs 的 VERSION FILES，避免递增版本号后遗留未提交的检索索引改动阻塞下次发版。 官网门户资源同步 ：纳入官网 docs/index.html 与 docs/assets/maple-portal- 门户组件更新并同步预渲染索引。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 15,
          "text": "Windows .cmd shim compatibility fix in deploy script : added resolveExecSpec() in scripts/deploy-site.mjs to wrap npx / npm / cf / wrangler via cmd.exe /d /c <cmd>.cmd ... on win32 with shell: false, eliminating spawnSync npx ENOENT and DEP0190 warnings; added win32/linux unit tests in scripts/deploy-site.test.mjs. Include docs/docs-search-index.js in release version bump : added docs/docs-search-index.js to VERSION FILES in scripts/release.mjs so regenerated search indices are committed automatically alongside release bumps. Website portal asset sync : ships the docs/index.html and docs/assets/maple-portal- updates with refreshed prerendered search index.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 17,
          "text": "官网三处显眼的 Star 引导 ：① 顶栏常驻 ：原 GitHub 链接升级为强调色 ★ STAR <实时数> 按钮（吸顶顶栏，全站随时可点，hover 反白）；② Hero 主按钮 ：★ Star on GitHub <实时数> 与 Install 并列，取代原来的次要 GitHub 链接；③ 页脚前 CTA 区 ：新增 #star 区块（[ OPEN SOURCE · COMMUNITY LICENSE ] 眉标 + 衬线大标题「觉得好用？点个 Star，让更多工程师看见 Memloom。」+ 说明 + 大号按钮 + 「N 人已 Star」），中英双语同步。三处读数与 HUD 共用同一次 shields/GitHub API 拉取，初始只显示中性 —、绝不写死数字，读取失败统一变浅为 —；新增 docs:health 的 star-ask 门禁（三处 CTA 必须存在、指向仓库、安全新窗口打开、带双语 aria-label、占位不得写死数字）与负向断言。 官网 HUD 增加 GitHub Star 数 ：hero 右栏「实时计数」仪表组新增「GitHub Star」一行，读真实公开星标数——主读 shields.io 服务端缓存 JSON（img.shields.io/github/stars/<owner>/memloom.json，不占访客 IP 的 GitHub 匿名配额），失败回落公开 GitHub API 的 stargazers count，sessionStorage 缓存 30 分钟，两端重试 2 次仍失败只把这一行显示 — 并变浅，不写死、不自增；数字可点击直达仓库，≥1000 自动缩写为 1.2k；Star 数与访问域名无关，主站与镜像都照常显示；中英文标签与脚注同步（脚注补上 GitHub stars 来源披露）；docs:health 的 dom-contract / guestbook-stats-contract 增加 hudStars 与 shields / GitHub API / stargazers count / initStars 的针脚及负向断言。 官网 HUD 实时在线人数 ：hero 右栏规格表下方新增「实时计数」仪表块，首位读数改为 当前在线 （PubNub 公开 demo keyset 的 presence 占用数：每个浏览器一个稳定 uuid，每 2 分钟心跳，占用数即最近 5 分钟活跃会话数；心跳与读数分别 120s / 60s，关页面时主动 leave、从 bfcache 恢复时补心跳）。同时移除「本页浏览」一行，HUD 只留 在线 / 全站访问 / 访客数 三行，页脚不再有任何统计。计数器读数具备自愈状态机：数字晚到不会被清成 —，等满 30 秒仍读不到才提示不可用；切中英文时脚注按状态重算。 并修正一处数据正确性问题 ：Vercount 按 host 聚合，github.io / pages.dev 这类共享域是所有站点共用一个桶（实测镜像站读到的 409 / 244 是整个 github.io 的数字），因此只在 .hongmaple.top 上渲染 Vercount 读数，镜像站显示 — 并注明「访问计数只在 memloom.hongmaple.top 统计」；在线人数与域名无关，两端都照常显示。 面板开机动效与骨架屏过渡 ：新增共享片段 ui/boot-splash.html，由 build-ui.mjs 与 build-plugin.mjs 统一注入到 全部宿主面板入口 （单文件 Studio、Magpie page/、Orca panel/，以及 9 个平台包内的 ui/workbench.html），避免三处模板各自漂移。开机动画最短展示 5 秒（MIN VISIBL",
          "platforms": [
            "magpie",
            "orca"
          ],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 18,
          "text": "Three prominent GitHub star CTAs on the website : (1) Sticky masthead — the old GitHub link becomes an accent-colored ★ STAR <live count> button that stays reachable on every scroll; (2) Hero action — ★ Star on GitHub <live count> sits beside Install, replacing the secondary GitHub link; (3) Pre-footer CTA band — a new #star section ([ OPEN SOURCE · COMMUNITY LICENSE ] kicker, serif headline \"Useful? A star helps more engineers find Memloom.\", explanation, large button and a \"N stars so far\" line), fully bilingual. All three counts share the same single shields / GitHub API fetch as the HUD row: they start as a neutral —, are never hardcoded, and dim to — if both endpoints fail. Added the star-ask gate to docs:health (all three CTAs must exist, link to the repo, open safely in a new tab, carry bilingual aria-labels, and never hardcode a count) with negative assertions. GitHub stars in the hero HUD : the \"Live counters\" instrument group now carries a GitHub stars row reading the real public star count — primarily shields.io's server-cached JSON (img.shields.io/github/stars/<owner>/memloom.json, sparing visitors' anonymous GitHub IP quota), falling back to the public GitHub API stargazers count, cached in sessionStorage for 30 minutes; if both endpoints still fail after two retries the row alone shows — in a dimmed tone, never hardcoded or locally incremented. The number links straight to the repo and abbreviates to 1.2k past a thousand; stars are host-independent and show on both the primary site and the mirror; labels and the footnote stay bilingual (footnote now discloses ",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 20,
          "text": "Magpie CSP（connect-src 'none'）兼容修复（Issue #2） ：src/opencode-magpie/magpie-hooks.ts 补齐 authenticatedUrl（附 embed=magpie）并统一使用 resolveCurrentVersion() 替换硬编码版本；src/web/studio-server.ts 在 allowLocalhostOrigins 模式下通过 CSP frame-ancestors 放行本机 loopback 与 wails://wails.localhost: 嵌入；ui/src/api/client.ts 与 ui/src/App.tsx 仅在真实 securitypolicyviolation（connect-src）触发时自动切换内嵌 Studio iframe，瞬时离线时保留 live.js 快照回退，避免空白错误页（回归覆盖：test/v73-security-magpie-perf.test.ts）。 Studio 服务安全防攻击与产物完整性加固 ：src/web/studio-server.ts 新增严格 Host 白名单（防 DNS Rebinding）、禁用 Origin: null 与 Access-Control-Allow-Origin: 、统一下发 CSP / nosniff / no-referrer / Permissions-Policy / CORP、认证防爆破锁定（15 次失败/60s → HTTP 429 + Retry-After）、/api/tool 限流、sanitizeArguments() 原型链污染过滤与深度上限校验（>20 层返回 HTTP 400）、HTML <meta> token 转义、/favicon.ico 204 消除 404、>= 2048 B gzip 压缩与活跃 SSE 优雅停机（closeIdleConnections / closeAllConnections，实测 70 ms）；ui/src/main.tsx 启动后立即擦除 URL ?token=；scripts/build-ui.mjs 与 scripts/build-plugin.mjs 全量禁用 SourceMap 并生成 dist/ui/integrity.json SHA-256 完整性清单。 Studio UI「精密记忆织机」重塑、5 秒开机织机动效与响应式闭环 ：落地 DESIGN.md、AGENTS.md 与 .agents/ 治理规范；重构亮色 Archival Ivory / 暗色 Obsidian Instrument + 单一 Architectural Jade 强调色体系（补齐 color-scheme / accent-color，--ink-3 达标 WCAG AA 4.5:1+ 对比度）；升级 ui/boot-splash.html / ui/src/boot.ts / StudioSkeleton.tsx 为织机经纬 SVG 动效与 4 列骨架屏（保留 5000ms 下限、跳过、Esc 与 prefers-reduced-motion）；拆分 App.tsx（1,209 → 891 行）为 SidebarRail / GovBar / AntiRotBanner，补齐 768px / 390px 抽屉导航（含 × 关闭）与 .sub-tabs 淡出提示，SkillMarketTab 移除自定义源改为 <ConfirmButton> 二次确认；新增 17 项真实浏览器 Playwright E2E（scripts/e2e-studio.mjs，1440/768/390px × 亮暗双主题零横向溢出，0 控制台",
          "platforms": [
            "magpie",
            "opencode"
          ],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 21,
          "text": "Magpie CSP (connect-src 'none') compatibility fix (Issue #2) : added authenticatedUrl (with embed=magpie) and resolveCurrentVersion() in src/opencode-magpie/magpie-hooks.ts; added loopback / wails://wails.localhost: CSP frame-ancestors allowance in src/web/studio-server.ts under allowLocalhostOrigins; updated ui/src/api/client.ts and ui/src/App.tsx to seamlessly switch to an embedded Studio iframe strictly on genuine securitypolicyviolation (connect-src) events while keeping the live.js offline snapshot fallback on transient outages (covered by test/v73-security-magpie-perf.test.ts). Studio server security hardening & artifact integrity : added strict Host validation (anti-DNS-rebinding), rejected Origin: null and removed wildcard Access-Control-Allow-Origin: , emitted CSP / nosniff / no-referrer / Permissions-Policy / CORP, added auth brute-force lockout (15 fails / 60s → HTTP 429 + Retry-After), /api/tool flood limiting, sanitizeArguments() prototype-pollution stripping with depth-limit rejection (>20 → HTTP 400), HTML <meta> token escaping, /favicon.ico 204, >= 2048 B gzip compression, and graceful SSE shutdown (closeIdleConnections / closeAllConnections, 70 ms); scrubbed ?token= from browser URL bar in ui/src/main.tsx; enforced sourcemap: false, legalComments: \"none\", drop: [\"debugger\"] across UI/plugin builds and emitted dist/ui/integrity.json (SHA-256). Studio \"Precision Memory Loom\" redesign, 5s boot splash & responsive closed-loop : added DESIGN.md, AGENTS.md, and .agents/; rebuilt Archival Ivory (light) / Obsidian Instrument (dark) tokens with a single Architectura",
          "platforms": [
            "magpie",
            "opencode"
          ],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 23,
          "text": "安全扫描误报治理（技能静态审计重构） ：将 runStaticSecurityAudit 中远程管道执行检测重构为基于词元拆分的 hasRemotePipeToShell（src/skills/market.ts），移除源码与压缩产物中触发插件市场扫描器「下载并运行代码」误报的字面量正则与告警文案，同时保持对 curl/wget sh/bash/pwsh/iex 的完整拦截能力。 UI 构建产物不可见字符转义 ：在 scripts/build-ui.mjs 保留 UTF-8 中文界面的同时，将第三方库（如 Zod v4 波斯语本地化串）带入的零宽/双向控制字符（如 U+200C）转义为标准 \\uXXXX，彻底消除 workbench.html 与 page/app.js 被误报「隐藏文字」的问题，并新增构建产物回归断言测试。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 24,
          "text": "Security scanner false-positive cleanup (static skill audit refactor) : refactored remote pipe-to-shell detection in runStaticSecurityAudit into token-based hasRemotePipeToShell (src/skills/market.ts), removing literal regex and warning text that triggered plugin-scanner \"download and execute\" false positives in minified bundles while preserving full detection for curl/wget sh/bash/pwsh/iex. Invisible Unicode escaping in UI bundles : updated scripts/build-ui.mjs to escape zero-width and bidi control characters (such as U+200C from third-party Zod v4 Persian locale strings) as \\uXXXX while keeping UTF-8 CJK UI strings intact, eliminating \"hidden text\" false positives in workbench.html and page/app.js with regression test coverage.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 26,
          "text": "编译期版本注入与全平台清单识别 ：为全部 7 处 esbuild 单文件产物注入 MEMLOOM BUILD VERSION ，统一识别核心包、DSH / Magpie / OpenCode / Orca / ZCode / Claude / CodeBuddy 清单及 .memloom-install.json，根治共享运行时 /.mnemon/bin/memloom-mcp.mjs 与各宿主插件误报 v5.0.0 的问题；去除 Orca orca-plugin.json 误报漂移。 面板在线拉包升级与跨端自愈 ：新增 syncAndUpgradeAll、installPlatformPluginAsync 与 downloadVerifiedReleaseAsset（强制校验 GitHub Release manifest.json 的字节大小与 SHA-256，支持 SHA256SUMS.txt 回退与镜像容灾），在缺少本地 dist/ 时也能通过 Studio 面板「一键更新与同步」和插件卡片完成升级与自愈；新增 stagedVersion 与重启生效提示。 多平台插件双语 README 与文档门禁 ：为 9 大平台插件包自动生成带静态资源的中英双语 README，并在 docs:health 新增 plugin-readmes 契约与 tarball 校验。",
          "platforms": [
            "zcode",
            "dsh",
            "magpie",
            "orca",
            "claude",
            "opencode",
            "codebuddy"
          ],
          "versions": [
            "5.0.0"
          ]
        },
        {
          "heading": "English",
          "headingIndex": 27,
          "text": "Build-time version injection & cross-host manifest resolution : injected MEMLOOM BUILD VERSION across all seven esbuild targets and unified directory manifest scanning for core, DSH / Magpie / OpenCode / Orca / ZCode / Claude / CodeBuddy manifests and .memloom-install.json, eliminating v5.0.0 misreporting in standalone /.mnemon/bin/memloom-mcp.mjs and host bundles while removing false Orca orca-plugin.json drift. Verified online upgrades & cross-host self-healing in Studio : added syncAndUpgradeAll, installPlatformPluginAsync, and downloadVerifiedReleaseAsset (fail-closed manifest.json byte-size + SHA-256 checks with SHA256SUMS.txt fallback and GitHub mirror failover) so 1-Click Update & Sync and plugin cards work even without a local dist/ source directory, plus stagedVersion and host-restart indicators. Bilingual plugin READMEs & docs health gate : generated bilingual READMEs with assets for all 9 platform bundles and added plugin-readmes verification in docs:health plus tarball checks.",
          "platforms": [
            "zcode",
            "dsh",
            "magpie",
            "orca",
            "claude",
            "opencode",
            "codebuddy"
          ],
          "versions": [
            "5.0.0"
          ]
        },
        {
          "heading": "中文",
          "headingIndex": 29,
          "text": "跨端审计、来源归属与工具过滤（Phase 2） ：扩展 TurnAuditStore 审计回执（工具名、通道、耗时、成功态与按宿主/通道聚合），全端统一归一化 sourceAgent（Claude Code / Antigravity / DSH / Orca / Studio / CLI）并在四端接入配置注入 --agent 与 MEMLOOM SOURCE AGENT（修复 Antigravity 安装时覆盖 mcp config.json 丢失参数缺陷）；对非 MCP Apps 宿主自动隐藏 APP ONLY 工具，Studio Inspector 新增跨宿主活动卡与宿主/通道/操作筛选。 官网 ：新增「更新路线图 / Roadmap」与「版本更新说明 / Changelog」板块，导航直达，中英双语，数据由 docs/releases.js 单一维护。 路线图状态同步 ：路线图新增「已交付 / Delivered」区块，官网与 ROADMAP.md 的 Now 阶段同步为当前主线批次（文档站检索、离线包清单与校验提示）。 文档站检索 ：官网新增纯前端全文检索，覆盖教程、FAQ、README、路线图、更新日志与发版指南 6 篇文档的 90 个段落；支持多关键词 AND 与高亮、13 平台筛选、版本筛选、空态/就绪态提示，结果经 #doc/<slug> <索引> 深链直达阅读器对应标题并高亮定位。 离线包清单与校验提示 ：npm run package:release 在 SHA256SUMS.txt 之外输出确定性的 manifest.json（版本、tag 与每个 ZIP 的平台、文件名、字节大小、SHA-256）；install.sh / install.ps1 在 --zip、--offline-dir 与在线三种模式下解压前校验大小与哈希，发现被篡改、不完整或不在清单中的 ZIP 立即中止并打印 sha256sum -c / Get-FileHash / certutil -hashfile 校验命令与重新下载地址；旧包无清单时回退到 SHA256SUMS.txt。发版脚本、GitHub Actions 与官网/教程/发版文档同步更新。 交互式 CLI 2.0 ：memloom 无参数进入品牌化交互中心；setup 向导增加品牌横幅（版本、作者、官网、协议）、步骤进度与结果摘要；update / uninstall 在 TTY 下改为「预览 → 确认 → 执行 → 总结」流程，非 TTY 保持纯 JSON 输出。 开源规范 ：补充官网路线图/更新日志与交互式安装/更新/卸载体验的规范条款。 站内文档中心 ：新增双语教程（TUTORIALS.md）、FAQ（FAQ.md）与零依赖 Markdown 阅读器（#doc/<slug> 深链、目录、代码复制、图片放大），README / LICENSE / ROADMAP / CHANGELOG / 发版指南均可站内阅读。 在线留言与访问统计 ：留言板读取真实 GitHub Issues（guestbook 标签），发布走预填 Issue；页脚接入 Vercount 主备端点的聚合访问计数，两端不可用时明确降级为 —。 文档质量门禁 ：新增 docs:health（i18n 对齐、DOM 契约、CLI 命令契约、教程四要素、发版同步、清单哈希），build 自动预渲染文档，release:check 与发版流程强制校验。",
          "platforms": [
            "antigravity",
            "dsh",
            "orca",
            "claude"
          ],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 30,
          "text": "Cross-host audit, source attribution & tool filtering (Phase 2) : extended TurnAuditStore audit receipts (tool name, channel, duration, status, and host/channel rollups), normalized sourceAgent across Claude Code / Antigravity / DSH / Orca / Studio / CLI, propagated --agent and MEMLOOM SOURCE AGENT across host configs (fixing an Antigravity install overwrite bug in mcp config.json), hid APP ONLY tools on non-MCP-Apps hosts, and added host activity cards plus host/channel/operation filters in Studio Inspector. Website : added Roadmap and Changelog sections with bilingual content driven by a single docs/releases.js data file. Roadmap sync : the roadmap now renders a Delivered block and both the site and ROADMAP.md mark the current mainline batch (docs search, offline bundle manifest) as shipped. Docs search : pure-front-end full-text search across 90 sections of six documents (tutorials, FAQ, README, roadmap, changelog, release guide), with AND keywords + highlighting, 13-platform and version filters, idle/empty states, and #doc/<slug> <index> deep links that scroll the reader to the matching heading. Offline bundle manifest & verification hints : npm run package:release emits a deterministic manifest.json next to SHA256SUMS.txt (version, tag, and per-ZIP platform, file name, byte size and SHA-256); install.sh / install.ps1 verify size and hash before extracting in --zip, --offline-dir and online modes, aborting on tampered, incomplete or unlisted archives with sha256sum -c / Get-FileHash / certutil -hashfile hints and a re-download URL, while falling back to SHA256SUMS.txt f",
          "platforms": [
            "antigravity",
            "dsh",
            "orca",
            "claude"
          ],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 32,
          "text": "新增 Orca v2 原生侧边栏面板插件 （orca 平台，随 install-plugin orca 安装），修复 Studio 空闲竞态。 新增零依赖 13 Agent 交互式安装向导 （memloom setup）与 install.ps1 / install.sh 交互式多选菜单。 Studio v5.8 ：ETag ifNoneMatch 增量同步 + 分区缓存、VirtualList 虚拟列表、分屏 Markdown 编辑器、批量操作与窄窗适配。 Studio v5.7 ：固定顶栏交互、Skill Market 2.0、批量自愈与面板布局打磨。 官网版本占位符 [data-version] 全量绑定 package.json，截图更新为 6 张实机图版。",
          "platforms": [
            "orca"
          ],
          "versions": [
            "5.8",
            "5.7"
          ]
        },
        {
          "heading": "English",
          "headingIndex": 33,
          "text": "Added the Orca v2 native sidebar panel plugin (orca platform via install-plugin orca) and fixed a Studio idle race. Added a zero-dependency 13-agent interactive setup wizard (memloom setup) plus interactive multi-select menus in install.ps1 / install.sh. Studio v5.8 : ETag ifNoneMatch incremental sync with section cache, VirtualList, split Markdown editor, batch operations and narrow-pane polish. Studio v5.7 : fixed-shell sticky toolbars, Skill Market 2.0, batch self-healing and layout refinements. Bound every [data-version] placeholder on the website to package.json and refreshed the six Studio plates.",
          "platforms": [
            "orca"
          ],
          "versions": [
            "5.8",
            "5.7"
          ]
        },
        {
          "heading": "中文",
          "headingIndex": 35,
          "text": "对齐 DSH Cordis webServer 扩展方式，补全错误详情。 修正 Magpie 页面标题与启动器超时处理。",
          "platforms": [
            "dsh",
            "magpie"
          ],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 36,
          "text": "Aligned the DSH Cordis webServer extension contract and surfaced richer error details. Fixed the Magpie page title and launcher timeout handling.",
          "platforms": [
            "dsh",
            "magpie"
          ],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 38,
          "text": "接入 DSH 桌面 profile、Magpie npm 规格与 OpenCode 插件数组，ZCode 安装改为非覆盖式复制。 发版脚本保留完整 TTY 以支持 npm 网页 2FA，自动继承 Windows 代理并增加幂等重试。",
          "platforms": [
            "zcode",
            "dsh",
            "magpie",
            "opencode"
          ],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 39,
          "text": "Wired the DSH desktop profile, Magpie npm spec and OpenCode plugin array; ZCode installs now copy without clobbering existing files. Release scripts keep a full TTY for npm web 2FA, inherit the Windows proxy and retry idempotently.",
          "platforms": [
            "zcode",
            "dsh",
            "magpie",
            "opencode"
          ],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 41,
          "text": "根包双兼容与 9 个独立作用域平台插件包拆分发布。 README 收敛为中文主文档 + 英文镜像，恢复 Star History 图表。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 42,
          "text": "Shipped the dual-compatible root package plus nine independent scoped platform plugin packages. Collapsed the Chinese README to one source of truth with an English mirror and restored the Star History chart.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 44,
          "text": "协议升级为 Memloom Community License v2.0 （制品免费含商用 / 源码商用付费双轨）。 官网重建为「Loom Archive / 织机档案」设计语言，零构建、中英双语、深浅主题。 补充 X、哔哩哔哩、微信公众号「鸿枫技术栈」二维码与作者联系方式。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 45,
          "text": "Relicensed under Memloom Community License v2.0 (free artifacts including commercial use / paid commercial source use). Rebuilt the site in the \"Loom Archive\" design language: zero-build, bilingual, light and dark themes. Added X, Bilibili and the 鸿枫技术栈 WeChat Official Account QR code plus author contacts.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 47,
          "text": "新增双轨发版脚本（npm 浏览器授权发布 + GitHub Releases 离线 ZIP / .tgz）。 官网新增 6 张 Studio 实机图版与 4 种安装方式（npx / npm / 离线 ZIP / 源码），修复二维码展示。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 48,
          "text": "Added dual-track release scripts (npm browser-auth publishing + GitHub Releases offline ZIP / .tgz). Added six Studio plates and four install modes (npx / npm / offline ZIP / source) to the site and fixed QR rendering.",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "中文",
          "headingIndex": 50,
          "text": "首个 v5 正式版：Preact Studio、12 Agent 插件矩阵、自动更新中心、纯文件分层记忆引擎与 MCP 服务。 原生多平台分发：GitHub Releases、根插件清单与独立作用域 npm 包。",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "English",
          "headingIndex": 51,
          "text": "First v5 stable release: Preact Studio, 12-agent plugin matrix, Auto-Update Center, pure-file tiered memory engine and MCP server. Native multi-platform distribution: GitHub Releases, root plugin manifests and scoped npm packages.",
          "platforms": [],
          "versions": []
        }
      ]
    },
    {
      "slug": "release",
      "hash": "76229722a4e2416a4d995c97d78c40bb5da695a9aaf5c2253f48c3fcd200687e",
      "titleZh": "发版指南",
      "titleEn": "Release guide",
      "sections": [
        {
          "heading": "Memloom 双轨自动化发版与离线分发指南",
          "headingIndex": 0,
          "text": "适用仓库：hongmaple0820/memloom（@hongmaple0820/memloom） 核心目标： 一条命令完成构建校验、npm 浏览器一键授权发布、全仓版本号同步（含官网数据、CHANGELOG、ROADMAP 与三份 README）、9 平台离线 ZIP、manifest.json 与 .tgz 打包，以及 GitHub Releases 分发。 发版前门禁：npm run docs:health 校验 i18n / DOM 契约 / CLI 命令契约 / 发布面版本同步 / docs/pages 清单哈希；npm run build 会自动重新生成文档清单。 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "双轨发版架构",
          "headingIndex": 1,
          "text": "┌──────────────────────────────────────────────────────────────────┐ │ 任意目录运行 E:\\project\\maple\\memloom\\release.ps1 (或双击 .cmd) │ └───────────────┬──────────────────────────────────┬───────────────┘ │ │ 轨道 A：npm 直发轨 │ │ 轨道 B：GitHub Releases 离线轨 (-Mode split / npm-only) (-Mode split / github) ▼ ▼ ┌────────────────────────────────┐ ┌──────────────────────────────────────┐ │ 1. typecheck + build + 核心测试 │ │ 1. 校验 8 处版本号 & tag 防覆盖门禁 │ │ 2. npm pack + 14 项入口合约校验 │ │ 2. push main & v<ver> 标签 │ │ 3. 绕开只读镜像，跳转浏览器授权 │ │ 3. GitHub Actions 或 --direct-gh 上传 │ │ 4. 发布至 registry.npmjs.org │ │ 9 平台 ZIP + SHA256SUMS + manifest│ └────────────────────────────────┘ └──────────────────────────────────────┘",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "离线产物清单（dist/release/）",
          "headingIndex": 2,
          "text": "9 个平台 ZIP ：memloom-<platform>-v<version>.zip（自包含插件包）。 SHA256SUMS.txt ：9 行标准校验和，可直接 sha256sum -c SHA256SUMS.txt。 manifest.json ：结构化产物清单，含 schemaVersion、version、tag 与 artifacts[]（每个 ZIP 的 platform、fileName、字节 size、sha256）；无时间戳、输出确定，便于离线核对。 发版脚本与 .github/workflows/release.yml 会把三类产物一起上传到 GitHub Release。scripts/install.sh 与 scripts/install.ps1 在解压前按 manifest.json 校验每个 ZIP 的大小与 SHA-256：文件不在清单、大小不符或哈希不符都会立即中止，并打印各平台校验命令（sha256sum -c、Get-FileHash、certutil -hashfile）与重新下载地址；旧版离线包没有 manifest.json 时回退到 SHA256SUMS.txt 校验并给出提示。GPG / minisign 签名校验在路线图 Next 中。 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "5 种运行模式（支持绝对路径从任意目录启动）",
          "headingIndex": 3,
          "text": "模式 Windows PowerShell 示例 说明 split（默认） E:\\project\\maple\\memloom\\release.ps1 构建校验 + 浏览器授权发 npm + 推标签触发 GitHub Release github E:\\project\\maple\\memloom\\release.ps1 -Mode github 不发 npm ：仅推标签由 GitHub 产出 9 平台离线 ZIP + manifest.json + .tgz npm-only E:\\project\\maple\\memloom\\release.ps1 -Mode npm-only 不推 Git / 不打标签 ：仅本地打包并浏览器授权发布 npm pack E:\\project\\maple\\memloom\\release.ps1 -Mode pack 仅本地检验并输出 dist/release/ .zip 与 dist/release-npm/ .tgz check E:\\project\\maple\\memloom\\release.ps1 -Mode check 只读体检 ：检查 8 处版本一致性、Git 状态、tag 对齐、npm/gh 登录态 等价跨平台命令： Windows 双击：release.cmd macOS / Linux / Git Bash：/path/to/memloom/release.sh --mode split npm 脚本：npm run release / npm run release:check / npm run release:pack / npm run release:dry ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "首次发版建议（重要）",
          "headingIndex": 4,
          "text": "仓库历史中 v5.0.0 标签目前指向较早提交 7932b02，而最新功能（官网、知识星球、离线 ZIP 安装器、双语 README 等）都在其后的 main 上。发版脚本内置了 标签防呆门禁 ：若检测到 v<ver> 指向旧提交会主动拦截，避免静默漏发代码。 你有两种选择（ 任选其一 ）： 方案 A（推荐）：自动递增修订号为 5.0.1，全仓 8 处版本号自动对齐提交，发 npm + 建 GitHub Release E:\\project\\maple\\memloom\\release.ps1 -Version patch -DirectGh 方案 B：保持 5.0.0，显式将 v5.0.0 标签移动到当前最新 HEAD 并上传离线包 E:\\project\\maple\\memloom\\release.ps1 -Retag -DirectGh 说明： 加上 -DirectGh 会在本地直接通过 gh release 创建 Release 并秒传 9 平台离线包 + .tgz + SHA256SUMS.txt + manifest.json；不加则推送 tag 交给 .github/workflows/release.yml 云端编发。 运行时若本机未登录 npm，脚本会自动执行 npm login --auth-type=web --registry=https://registry.npmjs.org/，你在浏览器点一下确认即可完成授权并继续发布。 ---",
          "platforms": [],
          "versions": [
            "5.0.0",
            "5.0.1"
          ]
        },
        {
          "heading": "全仓版本号同步范围（共 8 处）",
          "headingIndex": 5,
          "text": "传入 -Version <x.y.z patch minor major> 时，脚本会自动同步并提交以下全部位置及 package-lock.json： package.json plugin/plugin.json .claude-plugin/plugin.json .claude-plugin/marketplace.json .zcode-plugin/plugin.json .codex-plugin/plugin.json .codebuddy-plugin/plugin.json docs/site.js（VERSION TAG） ---",
          "platforms": [
            "zcode",
            "claude",
            "codex",
            "codebuddy"
          ],
          "versions": []
        },
        {
          "heading": "常用排错",
          "headingIndex": 6,
          "text": "现象 原因与处理 本机配了 npmmirror 镜像导致 whoami / publish 报 403/401 脚本已强制传入 --registry=https://registry.npmjs.org/，无需手动切回全局源 报错「工作区有未提交改动」 脚本会列出前 12 个脏文件；确认后提交或清理即可，临时演练可加 -AllowDirty 报错「标签已存在且指向旧提交」 按提示加 -Version patch 递增版本，或加 -Retag 显式移动 tag 非交互终端无法弹出浏览器 2FA 在本机 PowerShell 运行 release.ps1 / 双击 release.cmd，或传入 -Otp 123456 ---",
          "platforms": [],
          "versions": []
        },
        {
          "heading": "双托管部署（GitHub Pages + Cloudflare / 自定义域名）",
          "headingIndex": 7,
          "text": "遵循开源规范 R12：静态官网同时支持 GitHub Pages 托管 与 Cloudflare 直接部署 + 自定义域名 ，并由同一脚本联动两端。 站点入口（统一口径，两个都要保留，避免失联） ： 角色 入口 托管方 说明 主站（PRIMARY） https://memloom.hongmaple.top/ Cloudflare Pages + 自定义域名 根域 hongmaple.top 已是「鸿枫官网」，故使用独立子域；DNS CNAME 指向 memloom.pages.dev，Proxy On + Full (strict) 镜像（MIRROR） https://hongmaple0820.github.io/memloom/ GitHub Pages 仓库 Actions pages.yml 自动发布；同一域名不可同时绑到两端 两端内容由同一份 docs/ 生成，文档、更新日志、教程与留言板保持一致；任一入口不可达时可切换另一处。官网页脚、README、FAQ、教程、路线图与更新日志均同时列出这两个入口，单一事实源见 docs/guides.js 的 sitePrimary / siteMirror。 先初始化 Cloudflare Secrets（仅一次） Token 来源：优先读当前终端环境变量 CLOUDFLARE API TOKEN / CLOUDFLARE ACCOUNT ID（零交互、不回显、不进命令行参数）； 未设置 Token 时才回退终端隐藏输入粘贴；如需强制隐藏输入覆盖环境变量，加 --prompt。 pwsh -File <项目根>\\scripts\\setup-secrets.cmd --dry-run pwsh -File <项目根>\\scripts\\setup-secrets.cmd 强制隐藏输入示例：pwsh -File <项目根>\\scripts\\setup-secrets.cmd --prompt 预演双端部署（不执行外部命令） node <项目根>\\scripts\\deploy-site.mjs --target both --domain memloom.hongmaple.top --dry-run 正式双端部署：Cloudflare 绑定自定义域名，GitHub Pages 触发 pages.yml node <项目根>\\scripts\\deploy-site.mjs --target both --domain memloom.hongmaple.top 一键完成「发版 + 双托管部署」（失败即中止，不会带病上线） powershell -File <项目根>\\release-and-deploy.ps1 -Mode split -Version patch -Domain memloom.hongmaple.top 本机实测命令对照（工具链版本差异）：wrangler v4 已移除 pages domain add，静态目录直传用 wrangler pages deploy docs --project-name=memloom --branch=main；绑定域名用 cf pages projects domains create memloom --name memloom.hongmaple.top；DNS 用 cf dns records create --zone hongmaple.top --body '{\"type\":\"CNAME\",\"name\":\"memloom.hongmaple.top\",\"content\":\"memloom.pages.dev\",\"proxied\":true,\"ttl\":1}'。部署脚本已据此兼容处理。 --target github-pages ",
          "platforms": [],
          "versions": []
        }
      ]
    }
  ]
};
