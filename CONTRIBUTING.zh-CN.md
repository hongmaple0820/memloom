# 参与 Memloom 共建

[English](CONTRIBUTING.md) | [简体中文](CONTRIBUTING.zh-CN.md)

感谢你愿意为本项目贡献时间与代码！本文说明如何搭建开发环境、我们对改动的期望，以及如何让贡献顺利合并。

参与本项目即表示你同意：

- 遵守[行为准则](#行为准则)；
- 将你的贡献以 **Memloom 社区许可协议 v2.0** 授权（见 [LICENSE](LICENSE)）；
- 保持强制署名条款完整不被移除。

---

## 贡献方式

- **缺陷报告** —— 附带最小复现步骤提交 Issue。
- **功能建议** —— 先描述要解决的问题，再谈方案。
- **代码** —— 缺陷修复、新平台适配、召回/排序改进、UI 开发。
- **文档与翻译** —— 中英文文档、示例、错别字修正。
- **技能** —— 为 Skill Market 提供新的 `SKILL.md` 工作流或评测用例。

除小修补外，请先开 Issue 讨论方案，避免做无用功。

---

## 开发环境

要求：**Node.js >= 20** 与 npm。

```bash
git clone https://github.com/hongmaple0820/memloom.git
cd memloom
npm install
npm run build     # 服务端 + Preact Studio + 8 个平台插件包
npm test          # 编译测试源码并运行 Node 测试套件
npm run typecheck # 类型检查（服务端与 UI）
```

常用脚本：

| 命令 | 用途 |
| :--- | :--- |
| `npm run build` | 完整构建（TypeScript、UI 打包、插件打包） |
| `npm run build:ui` | 仅重建 Preact Studio 单文件包 |
| `npm run build:plugin` | 仅重建 8 个平台插件包 |
| `npm test` | 运行自动化测试套件 |
| `npm run typecheck` | 只做类型检查，不产出文件 |
| `npm run dev:mcp` | 从 `dist/` 启动 MCP 服务 |

静态官网位于 `docs/`，**无需构建** —— 直接修改 `index.html`、`site.css`、`site.js`，用浏览器打开
`docs/index.html` 即可预览。

---

## 项目结构

```
src/        核心保险库引擎、召回、MCP 服务端、Hooks、插件、生命周期
ui/         Preact Studio 源码 + i18n + Magpie 原生页
plugin/     插件清单、规则（AGENTS.md）、技能（SKILL.md）
scripts/    构建脚本（UI + 插件包）
test/       Node 测试套件
docs/       零构建中英双语静态官网（GitHub Pages）
```

---

## 编码约定

1. **零 SQLite、纯文件。** 不要引入数据库依赖，记忆必须能用普通工具直接阅读。
2. **100% 兼容 `dsh-mnemon`。** 未经迁移方案，不得修改严格 v1 的运行时与文档格式。
3. **本地优先。** 网络功能必须是可选的，并在失败时优雅降级。
4. **默认双语。** 所有面向用户的文案都要写进 `ui/i18n.ts`，同时提供 `zh-CN` 与 `en`。
5. **不允许静默失败。** 错误必须暴露出来，或记录带有可操作上下文的日志。
6. **保持 CSP 干净的单文件 Studio。** 不引入内联远程脚本，不使用外部 CDN。
7. **测试。** 新行为必须在 `test/` 中补充测试；缺陷修复应附带回归测试。
8. **风格。** 与周边代码保持一致；`npm run typecheck` 会强制 TypeScript 严格模式。

---

## 提交信息

我们使用 [Conventional Commits](https://www.conventionalcommits.org/)：

```
feat(studio): 记忆看板支持拖拽排序
fix(recall): 修复长中文笔记导致的 BM25 分数溢出
docs(readme): 补充商业授权联系方式
chore(build): 升级 esbuild
```

保持提交聚焦，不要把重构与行为变更混在一起。

---

## Pull Request

提交 PR 前请确认：

- [ ] `npm run typecheck` 通过
- [ ] `npm test` 通过
- [ ] 新增/更新的测试覆盖了改动
- [ ] 用户可见文案已同时写入 `zh-CN` 与 `en` 两套 i18n
- [ ] `LICENSE` 与 `THIRD-PARTY-NOTICES.md` 保持完整
- [ ] 行为或 CLI 参数变化时同步更新文档

PR 描述中请说明**改了什么**、**为什么改**，关联对应 Issue；UI/CLI 改动请附截图或终端输出。
小而可审查的 PR 会更快合并。

---

## 报告缺陷

请提供：

- Memloom 版本（`node dist/cli.js version`）、Node 版本与操作系统；
- 宿主/Agent（Antigravity、ZCode、DSH、Magpie、OpenCode、Claude Code、Codex、WorkBuddy、Cursor…）；
- 存储作用域（`node dist/cli.js scope`）；
- 精确复现步骤、期望行为与实际行为、相关日志；
- 保险库是否为 `dsh-mnemon` 兼容格式或自定义作用域。

**请勿**粘贴密钥、API Key、令牌或个人记忆内容；请对路径与标识符做脱敏处理。

---

## 行为准则

- 保持尊重与建设性，禁止骚扰、歧视与人身攻击。
- 假设对方出于善意；批评观点，而非攻击个人。
- 讨论保持切题，可使用中文或英文。
- 维护者有权编辑、锁定或关闭违反上述期望的贡献。

---

## 许可与署名

Memloom 依据 **Memloom 社区许可协议 v2.0**（PolyForm Perimeter 1.0.1 + 附加条款）分发。发布的制品可免费商用；源码的商业使用需付费授权。
你提交贡献即表示同意该贡献以相同条款授权。

你不得移除或削弱：

- `LICENSE` 文件与版权声明；
- `README.md` / `.github/README.md` 中的署名区块；
- `THIRD-PARTY-NOTICES.md` 中的第三方组件声明。

---

## 联系方式

- 💬 QQ 群：**628043364**（仅限技术交流）
- 💚 作者微信：**mapleCx330**
- 🐧 作者 QQ：**2496155694**
- ✉️ 邮箱：**2496155694@qq.com**
- 🌐 官网：<https://scale-os.hongmaple.top/>
- 🐦 X (Twitter)：<https://x.com/hongmaple0820>
- 📺 B 站（Bilibili）：<https://space.bilibili.com/435181713>
- 📰 微信公众号：**鸿枫技术栈**
