# Memloom v5.0

[English](.github/README.md) | 简体中文

> **作者：** 鸿枫 / [hongmaple](https://scale-os.hongmaple.top/) · **上游仓库：** [github.com/hongmaple0820/memloom](https://github.com/hongmaple0820/memloom)
> **许可证：** [Memloom 社区许可协议 v2.0](LICENSE)（使用发布的制品免费，含商业使用；源码商用需付费授权）
> **官网 / 文档：** <https://hongmaple0820.github.io/memloom/> · **问题反馈：** <https://github.com/hongmaple0820/memloom/issues> · **商业授权：** 2496155694@qq.com

## Memloom Studio v5.0 核心界面一览

### 1. 可组合记忆系统面板（Composable Memory Board）
像搭积木一样热切换 **L0–L3 分层记忆策略** 与 **通用按需策略**（切换无需迁移数据）。可独立开关 **5 类记忆与技能来源**（`运行时工作记忆`、`结构化知识档案`、`记忆空间`、`技能中枢 (SKILL.md)`、`团队只读记忆包 (.mnemon/team/)`）、**7 项可选能力增强**（`会话快照冻结`、`Git 分支隔离感知`、`回合自动提炼捕获`、`子代理隐私隔离`、`可选稠密向量增强`、`可选后台小模型工作流`、`对话技能自进化`），并支持 `+ 添加自定义扩展`，通过右侧抽屉配置即时生效。

![可组合记忆系统面板](./docs/screenshots/01-composable-board.jpg)

### 2. L0–L3 四级分层记忆引擎
按字节预算精确治理上下文水位：**L0 · 核心画像与约束红线**（始终优先置顶注入）、**L1 · 常驻热工作记忆**（超预算自动下沉至 L2，高频命中自动回升）、**L2 · 温层语义记忆库**（四路混合按需召回）以及 **L3 · 冷归档与演进历史**（零上下文占用）。每条记忆支持代码路径锚点、置顶 / 升层 / 降层、双时态演进修订与词级演进对比。

![L0-L3 四级分层记忆引擎](./docs/screenshots/02-tiered-memory.jpg)

### 3. 记忆空间、项目冷启动建库与认知星图
为每个项目或主题配置独立的召回开关与写入水位策略，隔离旧版导入数据防止污染；支持 **一键扫描工作区冷启动建库**、**空间目录**、**实体图谱**，并提供支持拖拽与滚轮缩放的交互式 **认知星图**（高亮一跳关联 **记忆空间**、**知识档案**、**原子记忆** 与 **关联任务**）。

![记忆空间与认知星图](./docs/screenshots/03-spaces-starmap.jpg)

### 4. 结构化知识档案库
纯文本 Markdown 知识档案，原生支持 `[[双向链接]]`、双向反链追踪、代码路径锚点、修订版本与 SHA-256 内容校验，并支持 **L2 活跃档案** 与 **L3 冷归档** 之间的无损切换。

![结构化知识档案库](./docs/screenshots/04-knowledge-vault.jpg)

### 5. 跨平台技能中枢与自进化
统一管理本机多套 AI 平台技能目录（`antigravity`、`agents`、`codex`、`claude`、`dsh`），清晰区分本地可写与只读软链接状态，支持 **一键分发到所选平台**；内置 **记忆结晶与进化回测**、**对话证据**、**评测用例**（`must` 2x / `should` 1x 非退步门控）、**开放技能市场**（SHA-256 校验安装）与 **技能回收站**。

![跨平台技能中枢与自进化](./docs/screenshots/05-skills-hub.jpg)

### 6. 12 大 AI Agent 接入矩阵与四协议端到端加密云同步
一键接入或断开 **12 大 AI Agent**，自动识别各宿主 UI 形态（内置面板 / DSH 侧边栏 / Magpie 内置页 / 浏览器面板降级）；内置 **一键导入**（`Mnemon`、`Claude`、`Codex`、`DSH`）以及 **四协议云同步**（`S3 兼容存储 (R2 / AWS / MinIO / OSS / COS)`、`WebDAV`、`Git`、`本地同步文件夹`），支持 `scrypt + AES-256-GCM` 客户端端到端加密、三路差异预览、双向合并与本地校验快照。

![12 大 AI Agent 接入矩阵与四协议云同步](./docs/screenshots/06-agents-sync.jpg)

---

## 核心架构特性（v5.0）

1. **零 SQLite 纯文件存储与一键作用域切换（`Node >= 20`）**：
   - **自动探测与无损切换（`~/.memloom-root.json`）**：优先自动挂载已存在的 `~/.mnemon`（否则使用 `~/.memloom`），支持在 `auto`、`global-mnemon`、`global-memloom`、`workspace`（`.mnemon`）、`workspaces`（`workspaces/<hash>`）与 `custom` 之间无损切换。
   - **100% 兼容 `dsh-mnemon`**：严格双向兼容 v1 `runtime/memories.json`、`USER.md` / `MEMORY.md`（`\n§\n`）、`documents/index.json` + 9 字段 YAML frontmatter `.md` 与 `data/.dsh-memory-bodies.json`，同时将演进谱系、活力度与治理状态独立存放在 `state/memloom/`。
2. **三层混合召回（`strict-v1` 质量门控）与 Anti-Rot 2.0 防腐**：
   - **Level 1（零密钥纯本地）**：纯 JS 增量 Okapi BM25 + NFKC 中英文双字分词 + 256 维本地语义向量 + 一跳 `[[wikilink]]` 图谱扩散激活 + 负反馈感知艾宾浩斯记忆活力衰减。
   - **Level 2（可选稠密向量）**：支持本地 **Ollama**（`/api/embed`）或 **OpenAI 兼容接口**（`/v1/embeddings`）后台异步补全稠密向量（`state/memloom/embeddings/`）。
   - **Level 3（可选外部记忆服务）**：可插拔对接 `mem0`、`openviking`、`hindsight`、`supermemory`。
   - **Anti-Rot 2.0 防腐引擎**：持续校验记忆锚点中的文件路径、`#SymbolName` 符号与 Git 高频变更热点；自动暂停飘移失效的 `L1` 记忆注入，支持一键自愈迁移后的路径。
3. **模块化 Preact Studio 与跨 Agent 浏览器自动降级**：
   - **单文件 CSP 洁净包（`dist/ui/workbench.html`）**：基于模块化 Preact（`ui/src/**`）构建，集成实时 SSE 回合动态、中英双语切换与浅色/深色/跟随系统主题。
   - **跨端可视化自动降级**：通过 `detectHostUiSupport` 自动识别宿主能力；对于纯终端或暂不支持内嵌面板的 Agent，调用 `memloom_open_workbench` 会自动拉起独立单实例回环 Web Studio（`--studio-daemon`，支持空闲自动退出与 `#tab` 深链跳转）并返回可点击的本地访问地址。
4. **开放技能市场 2.0 与非退步评测门控**：
   - 完整维护 `skills/` 台账（`ledger.json`、`evals.json`、30 版 `versions/` 快照与 `trash/`），支持关联对话证据、评测集非退步校验，以及对接 `skills.sh` / GitHub / `/.well-known/agent-skills/index.json` 进行 SHA-256 校验安装。
5. **可选后台小模型工作流、团队记忆包与三路 E2EE 同步**：
   - **后台小模型引擎**：支持零密钥本地 Ollama 或 OpenAI 兼容 `/chat/completions`，执行语义提炼、写入冲突发现、睡眠整合摘要及技能草稿生成与打分（异常时自动无缝回退本地规则）。
   - **只读团队记忆包（`.mnemon/team/`）**：随代码仓库 Git 共享团队规范，不污染个人记忆库。
   - **`Mnemon Pack (.zip)` 与祖先基准三路合并**：纯 TS ZIP 编解码器（防 Zip-Slip 与解压炸弹）+ 基于 `state/sync/base.json` 的真实三路合并同步。
6. **标准化安装、卸载与自动更新中心**：
   - 统一的多平台安装、Windows 安全原地覆盖升级、单平台安全卸载与全量卸载（默认 100% 保留个人记忆库，仅在显式传入 `--purge-data --yes` 时清理记忆目录）。
   - Studio 内置四标签 **版本与更新中心**（版本概览 / 多平台插件治理 / 自动更新策略 / 安全卸载），支持配置 `autoCheck`、`autoSyncRuntime`、`checkIntervalHours`、`channel` 与 `skippedVersion`。

---

## 12 大 AI Agent 生态与 8 平台独立插件包

执行 `npm run build` 会在 `dist/` 下产出 **8 个自包含多平台插件包**，并在代码中支持 **12 个 AI Agent** 一键配置：

| Agent / 宿主 | 产物包 / 接入方式 | UI 形态与核心能力 |
| :--- | :--- | :--- |
| **Google Antigravity** | `dist/plugin-bundle` | 原生 MCP Apps 内嵌面板 + MCP + Hook 闭环 + 规则与技能 |
| **ZCode (Z.ai)** | `dist/zcode-plugin` | 原生 `.zcode-plugin/plugin.json`（`ui.surfaces`）面板 + MCP + Hooks |
| **DeepSeek Harness (DSH)** | `dist/dsh-plugin` | DSH 侧边栏极薄 Cordis 壳（`/memloom-studio`）+ `srcDoc` iframe `postMessage` 桥接 |
| **Magpie** | `dist/magpie-plugin` | Magpie 原生离线页面（`magpie-page.html` + `live.js`）+ Tools ESM 插件 + `library.json` MCP |
| **Claude Code** | `dist/claude-plugin` | `.claude-plugin` + Hooks + MCP + 浏览器 Web Studio 降级 |
| **OpenAI Codex** | `dist/codex-plugin` | MCP + Hooks + 浏览器 Web Studio 降级 |
| **OpenCode** | `dist/opencode-plugin` | ESM Tools & 生命周期插件 + MCP + 浏览器 Web Studio 降级 |
| **CodeBuddy** | `dist/codebuddy-plugin` | Hooks + MCP + 浏览器 Web Studio 降级 |
| **WorkBuddy** | `dist/codebuddy-plugin` | Hooks + MCP + 浏览器 Web Studio 降级 |
| **Gemini CLI** | 一键接入矩阵 | 自动配置 MCP 与 Hooks + 浏览器 Web Studio 降级 |
| **Cursor** | 一键接入矩阵 | 自动配置 MCP 与 Hooks + 浏览器 Web Studio 降级 |
| **Trae** | 一键接入矩阵 | 自动配置 MCP + 浏览器 Web Studio 降级 |

---

## 4 种安装方式（在线 / 零安装 / 离线 ZIP / 源码）

Memloom 仅依赖 **`Node >= 20`**，支持以下四种安装流程，覆盖常规联网、无克隆零安装、内网断网离线以及二次开发场景：

### 方式一：`npx` 零安装（无需克隆仓库）
```bash
# 发布 npm 后直接运行：
npx -y @hongmaple0820/memloom install-plugin <antigravity|zcode|dsh|claude-code|codex|codebuddy|workbuddy|opencode|magpie|all>

# 未发 npm 前也可直接通过 GitHub 仓库运行（安装时由 scripts/prepare-dist.mjs 自动构建）：
npx -y github:hongmaple0820/memloom install-plugin all
npx -y github:hongmaple0820/memloom studio --no-open
```

### 方式二：`npm` 全局 CLI 安装（支持自动更新中心）
```bash
# 从 npm（发布后）或直接从 GitHub 安装全局 CLI：
npm install -g @hongmaple0820/memloom
# npm install -g github:hongmaple0820/memloom

memloom setup
memloom install-plugin <antigravity|zcode|dsh|claude-code|codex|codebuddy|workbuddy|opencode|magpie|all>
memloom version --remote
```

### 方式三：GitHub Releases 一键安装 & GitHub 离线 ZIP 包安装（支持断网环境）
预构建自包含插件包与 `SHA256SUMS.txt` 可通过 [GitHub Releases](https://github.com/hongmaple0820/memloom/releases) 在线拉取，也可下载后在完全断网的内网机器上离线安装：

**离线 ZIP 包安装（零网络依赖）：**
```powershell
# Windows (PowerShell) —— 指定单个平台 ZIP，或指定包含多个离线包的目录：
.\scripts\install.ps1 -Platform antigravity -ZipPath .\memloom-antigravity-v5.0.0.zip
.\scripts\install.ps1 -Platform all -OfflineDir .\release
```
```bash
# macOS / Linux (Bash)：
bash ./scripts/install.sh antigravity --zip ./memloom-antigravity-v5.0.0.zip
bash ./scripts/install.sh all --offline-dir ./release

# 或直接使用 Memloom CLI 离线安装：
memloom install-plugin antigravity --from-zip ./memloom-antigravity-v5.0.0.zip
memloom install-plugin all --offline-dir ./release
```

**在线一键安装（需已发布 Release Tag）& Claude Code 市场源：**
```powershell
# Windows (PowerShell)：
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.ps1))) -Platform all
```
```bash
# macOS / Linux (Bash)：
curl -fsSL https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.sh | bash -s -- all

# Claude Code —— 直接添加 GitHub 仓库为原生插件市场源：
/plugin marketplace add hongmaple0820/memloom
```

### 方式四：从源码构建与常用 CLI 命令

```bash
# 1. 克隆仓库、安装依赖、构建（核心引擎 + Preact Studio + 8 平台插件包）并运行测试
git clone https://github.com/hongmaple0820/memloom.git
cd memloom
npm install
npm run build
npm test
npm run package:release   # 可选：在 dist/release/ 生成 8 个平台离线 ZIP + SHA256SUMS.txt

# 2. 一键初始化与自动连接已检测到的本机 Agent
node dist/cli.js setup

# 3. 安装 / 升级 / 卸载指定平台插件
node dist/cli.js install-plugin <antigravity|zcode|claude-code|codex|codebuddy|workbuddy|dsh|opencode|magpie|all>
node dist/cli.js uninstall-plugin <platform>

# 4. 版本诊断、共享运行时同步与自动更新周期
node dist/cli.js version --remote
node dist/cli.js update
node dist/cli.js update --auto

# 5. 安全全量卸载（建议先 --dry-run 预览；默认保留全部个人记忆数据）
node dist/cli.js uninstall --dry-run
node dist/cli.js uninstall

# 6. 启动独立 Web Studio（含实时 SSE 回合流）
node dist/cli.js studio --no-open

# 7. 存储作用域、Mnemon Pack (.zip)、防腐蚀扫描、团队包与召回基准测试
node dist/cli.js scope
node dist/cli.js scope global-mnemon
node dist/cli.js pack-export --out ./my-vault.zip --scope full
node dist/cli.js pack-import ./my-vault.zip
node dist/cli.js anti-rot .
node dist/cli.js team-init .
node dist/cli.js bench
```

---

## 目录结构

- `src/` — 核心纯文件记忆引擎、三层混合召回、Anti-Rot 2.0、MCP 服务与分发器、通用 Hooks、独立 Web Studio 服务与守护拉起、DSH Cordis 桥接、OpenCode/Magpie 插件、生命周期与自动更新模块。
- `ui/` — 模块化 Preact Studio 源码（`ui/src/**`）、中英双语词典（`ui/i18n.ts`）以及 Magpie 原生页面静态资源（`ui/magpie-page.html`、`ui/magpie-icon.svg`）。
- `plugin/` — Antigravity / 通用插件清单、常驻规则（`AGENTS.md`）与工作流技能（`SKILL.md`）。
- `docs/` — Studio 界面截图、零构建中英双语静态官网（GitHub Pages）与文档资源。
- `scripts/` — 单文件 UI 打包脚本（`build-ui.mjs`）与 8 平台插件打包脚本（`build-plugin.mjs`）。
- `test/` — 覆盖 v1–v5.6 全链路能力的 Node 自动化测试套件。

## 开源协议

本项目依据 **[Memloom 社区许可协议 v2.0](LICENSE)** 授权。核心是一句话：**用我们发布的制品是免费的，改我们的源码去赚钱才需要付费授权。**

### ✅ 免费 —— 使用制品，无需任何授权

npm 包（`@hongmaple0820/memloom`）、GitHub Release 离线包、插件包，**拿去做任何事都免费**，包括：

- **公司内部使用** —— 开发与生产环境、任意规模、任意席位，无需申请；
- **部署进你自有的商业产品或服务** —— 销售、订阅、按量计费、广告变现都可以；
- **交付收费客户项目** —— 为付费客户安装与配置 Memloom 并收取服务费；
- **付费培训、课程与技术支持**；
- **个人、教学、科研与非营利组织的任何使用**。

没有传染性、不要求开源、不收版税。你的产品、你的代码、你的数据完全属于你。

### 💼 付费 —— 使用源码进行商业活动

以下情形需事先取得作者书面签署的商业授权：

- 为商业目的 **fork 或改造源码**（含私有内部定制版）；
- **再分发改造后的源码**，或把闭源改造版当作自有产品发布（换皮、改名、重打包）；
- 基于源码提供 **收费托管、代管、打包或白标服务**；
- 把源码的实质性部分 **并进另一款产品**。

### 📌 两种情形都适用

- **强制署名** —— 保留 `LICENSE` 与 `THIRD-PARTY-NOTICES.md`，并在至少两处显著位置注明原作者与上游仓库。
- **不得售卖以「替代 Memloom」为主要目的的竞品。**

> 商业源码授权请联系 **2496155694@qq.com**，说明主体、用途、部署形态、预期营收与期限。

版权所有 (c) 2026 鸿枫 (hongmaple)。第三方组件见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

## 参与共建

欢迎参与贡献。提交 Issue 或 Pull Request 前，请先阅读 [CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)（中文）与
[CONTRIBUTING.md](CONTRIBUTING.md)（English）。参与即表示你同意本项目许可证中的署名条款。

---

## 知识星球与自愿赞赏

### 🪐 知识星球（¥99/年）

加入知识星球，和认真的 AI 编码开发者一起成长：

- 专属技能包和配置模板
- 深度实战案例拆解
- 社区专家 1v1 答疑
- 新功能优先体验权

> 📌 加入知识星球：[https://t.zsxq.com/6T5Eq](https://t.zsxq.com/6T5Eq)

<p align="center">
  <img src="docs/assets/zsxq.jpg" alt="枫琳agent社群 · 知识星球" width="220" />
</p>

### 📚 知识库（公开）

**Agent OS 知识与工程化治理** —— 一份持续更新的公开知识库：Agent OS 蓝图、落地实践、记忆与上下文策略、评测方法、开源项目推荐与模型排行。

> 📌 打开知识库：[https://my.feishu.cn/wiki/CtlXw9ZXQiDWf6kg8oVcBocfnWb](https://my.feishu.cn/wiki/CtlXw9ZXQiDWf6kg8oVcBocfnWb)

### ☕ 自愿赞赏

赞赏**完全自愿**，且**不影响**你在本协议下享有的任何权利。

<table>
  <tr>
    <td align="center">
      <img src="docs/assets/wxPay.jpg" alt="微信赞赏" width="200" /><br />
      <sub><strong>微信赞赏</strong></sub>
    </td>
    <td align="center">
      <img src="docs/assets/zfb.jpg" alt="支付宝赞赏" width="200" /><br />
      <sub><strong>支付宝赞赏</strong></sub>
    </td>
  </tr>
</table>

### 联系方式

- ✉️ 商业授权与合作：**2496155694@qq.com**
- 💚 作者微信：**mapleCx330**
- 🐧 作者 QQ：**2496155694**
- 🌐 作者官网：<https://scale-os.hongmaple.top/>
- 💬 QQ 群：**628043364**（仅限技术交流；商业授权请走邮箱、官网或联系作者微信/QQ）
- 🪐 知识星球：<https://t.zsxq.com/6T5Eq>
- 📚 知识库（公开）：<https://my.feishu.cn/wiki/CtlXw9ZXQiDWf6kg8oVcBocfnWb>
- 🐦 X (Twitter)：<https://x.com/hongmaple0820>
- 📺 B 站（Bilibili）：<https://space.bilibili.com/435181713>
- 📰 微信公众号：**鸿枫技术栈**

<p align="center">
  <img src="docs/assets/wechat-public.jpg" alt="微信公众号 · 鸿枫技术栈" width="180" /><br />
  <sub><strong>微信公众号：鸿枫技术栈</strong></sub>
</p>

---

## ⭐ Star History

[![Star History Chart](https://api.star-history.com/svg?repos=hongmaple0820/memloom&type=Date)](https://star-history.com/#hongmaple0820/memloom&Date)

---

<p align="center">
  <sub>Memloom · 由 鸿枫 (hongmaple) 构建 · <a href="https://github.com/hongmaple0820/memloom">GitHub</a> · <a href="https://hongmaple0820.github.io/memloom/">官网</a> · <a href="https://t.zsxq.com/6T5Eq">知识星球</a></sub>
</p>
