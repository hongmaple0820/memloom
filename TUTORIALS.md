# 教程 / Tutorials

> 适用版本：`v5.0.15`（Studio v5.8）· 运行时：**Node.js >= 20**（与 `package.json` 的 `engines` 一致）
> **站点入口（双托管）**：Cloudflare 主站 <https://memloom.hongmaple.top/> · GitHub Pages 镜像 <https://hongmaple0820.github.io/memloom/>（内容同步，任一不可达切换另一处）
> 本节在线阅读：[主站 #learn](https://memloom.hongmaple.top/#learn) · [镜像 #learn](https://hongmaple0820.github.io/memloom/#learn) · 常见问题：[FAQ.md](./FAQ.md)

每一节都按同一个结构写：**前置条件 → 可直接复制的命令 → 预期结果 → 注意事项 / 回滚**。命令里的 `memloom` 指 `npx -y @hongmaple0820/memloom`；已全局安装时可以直接写 `memloom`。

## 整体闭环 / The whole loop

```text
 安装与接入              写入记忆                召回与交付              维护与备份
 npx ... setup   ───▶  memloom remember  ───▶  memloom search    ───▶  memloom update --auto
 (13 宿主探测)          (纯文件落盘)            (四路混合召回)           (sync + 体检 + 备份)
     │                      │                        │                        │
     └── memloom doctor ────┴──────── memloom handoff ┴─────── memloom pack-export ─────┘
```

![Memloom 使用闭环](../docs/assets/memloom-flow.svg)

---

## 1. 五分钟上手 / Five-minute start

### 前置条件 / Prerequisites

- Node.js >= 20；一个交互式终端（TTY）。无需 API Key、无需联网即可完成本地召回。
- 首次安装需要能访问 npm registry 或 GitHub Releases；断网场景见第 4 节。

### 命令 / Commands

```bash
# 1) 交互式安装：探测已装 Agent，勾选宿主、作用域、Hooks、是否打开 Studio
npx -y @hongmaple0820/memloom setup

# 2) 健康检查：确认宿主接入与运行时状态
npx -y @hongmaple0820/memloom doctor

# 3) 写入第一条记忆并立即召回
npx -y @hongmaple0820/memloom remember "Memloom 使用纯文件存储，不用 SQLite" --project demo --importance 0.8
npx -y @hongmaple0820/memloom search "纯文件存储" --project demo --limit 5

# 4) 生成交接文档，交给下一个 Agent 继续工作
npx -y @hongmaple0820/memloom handoff demo --out ./HANDOFF.md
```

### 预期结果 / Expected result

`setup` 打印品牌横幅、4 步向导、安装计划与结果总结；`doctor` 列出每个 Agent 的接入状态；`search` 返回刚才写入的记忆；`HANDOFF.md` 出现在当前目录。

### 注意事项 / Notes & rollback

- 无参数运行 `npx -y @hongmaple0820/memloom` 会进入控制中心，可重新接入、体检、更新或卸载。
- `setup --yes` 是给 CI 用的静默模式，stdout 只有 JSON，不会显示横幅或提问。
- 想换存储位置用 `memloom scope workspace --path <dir>`；这是无损切换，不会删除已有记忆。
- 回滚：`memloom uninstall --dry-run` 先预览，确认后再执行，默认保留记忆数据。

---

## 2. 核心批量操作 / Core batch workflows

### 前置条件 / Prerequisites

- 已完成第 1 节，记忆库里至少有若干条记忆；工作区是一个 Git 仓库（`anti-rot` 会读取文件路径锚点）。

### 命令 / Commands

```bash
# 知识档案：写入 / 列出 / 读取
npx -y @hongmaple0820/memloom doc save --title "发布清单" --body "检查 LICENSE 与 CHANGELOG" --project demo --tags release,docs
npx -y @hongmaple0820/memloom doc list --project demo
npx -y @hongmaple0820/memloom doc read 1

# 收件箱逐条处理（批量入口在 Studio 的 Inbox 面板）
npx -y @hongmaple0820/memloom inbox list
npx -y @hongmaple0820/memloom inbox accept <id>
npx -y @hongmaple0820/memloom inbox dismiss <id>

# 防腐检查：报告失效锚点；批量自愈在 Studio 的 Anti-Rot 面板执行
npx -y @hongmaple0820/memloom anti-rot .
npx -y @hongmaple0820/memloom studio

# 全量备份与恢复演练
npx -y @hongmaple0820/memloom pack-export --out ./my-vault.zip --scope full
npx -y @hongmaple0820/memloom pack-import ./my-vault.zip
```

### 预期结果 / Expected result

知识档案以纯 Markdown 落盘并可被 `[[wikilink]]` 关联；收件箱条目按 id 被接受或忽略；`anti-rot` 报告失效锚点，Studio 的 Anti-Rot 面板可一键批量自愈；`pack-export` 生成可校验的 ZIP，`pack-import` 可回读。

### 注意事项 / Notes & rollback

- `inbox accept` / `dismiss` 会改变状态，执行前先用 `inbox list` 确认 id。
- `pack-import` 前建议先备份当前库：再次运行 `pack-export --out ./before.zip --scope full`。
- 若 `anti-rot` 报路径不存在，先修正工作区文件路径，再在 Studio 里执行批量自愈，不要反向操作。

---

## 3. 生命周期：更新与安全卸载 / Lifecycle: update and safe uninstall

### 前置条件 / Prerequisites

- 已安装 CLI 或插件包；更新操作需要网络，卸载预览不需要。

### 命令 / Commands

```bash
# 先看版本与插件同步状态，不做任何修改
npx -y @hongmaple0820/memloom version --remote
npx -y @hongmaple0820/memloom update --check-only

# 确认后再同步运行时与插件；TTY 下先摘要、确认、再执行
npx -y @hongmaple0820/memloom update --auto

# 卸载：先预览，默认保留个人记忆数据
npx -y @hongmaple0820/memloom uninstall --dry-run
npx -y @hongmaple0820/memloom uninstall

# CI 中彻底清除数据必须显式双重确认
npx -y @hongmaple0820/memloom uninstall --purge-data --yes
```

### 预期结果 / Expected result

`--check-only` 输出版本报告；`--auto` 完成后报告成功 / 失败 / 回滚项；`--dry-run` 只输出 JSON 计划；普通卸载只断开 Agent、移除插件与运行时，个人记忆目录原样保留。

### 注意事项 / Notes & rollback

- 交互终端里 `update` 与 `uninstall` 会先显示将改动 / 将保留的清单，取消即零改动。
- 清除数据不可撤销；只有显式 `--purge-data --yes` 或在交互流程中输入 `DELETE` 才会执行。
- 更新失败不会删除记忆数据；重新运行 `memloom doctor` 与 `memloom update --check-only` 定位问题。

---

## 4. 体检、离线与故障排查 / Doctor, offline and troubleshooting

### 前置条件 / Prerequisites

- 断网安装需要提前从 GitHub Releases 取得平台 ZIP、`SHA256SUMS.txt` 与 `manifest.json`（或本地运行 `npm run package:release` 生成）；`manifest.json` 记录每个 ZIP 的文件名、字节大小与 SHA-256，安装脚本会在解压前自动校验。

### 命令 / Commands

```bash
# 体检与版本诊断
npx -y @hongmaple0820/memloom doctor
npx -y @hongmaple0820/memloom version --remote --json

# 离线安装（Windows PowerShell）
# install.ps1 -Platform antigravity -ZipPath .\memloom-antigravity-v5.0.15.zip
# 离线安装（macOS / Linux）
# ./install.sh antigravity --zip ./memloom-antigravity-v5.0.15.zip

# 离线分发打包与一致性校验
npm run package:release
cd dist/release
cat manifest.json          # 结构化产物清单：文件名、字节大小、SHA-256
sha256sum -c SHA256SUMS.txt
Get-FileHash -Algorithm SHA256 .\memloom-antigravity-v5.0.15.zip   # Windows PowerShell

# 本地文档健康门禁（发版前必跑）
npm run docs:health
```

### 预期结果 / Expected result

`doctor` 给出每个宿主的连通性；离线安装不访问网络即可完成插件落地；安装脚本按 `manifest.json` 校验 ZIP 的大小与 SHA-256，并在安装摘要中输出 `Integrity : manifest.json size+SHA-256 xN`；`sha256sum -c` 全部 OK；`docs:health` 输出每一组检查通过。

### 注意事项 / Notes & rollback

- ZIP 名中的版本由 `package.json` 决定；版本号以站点 `[data-version]` 占位符自动绑定为准。
- `install.ps1 -ZipPath` 与 `-Platform` 多平台列表不能混用，多平台请用 `-OfflineDir`。
- 当某个 ZIP 大小或 SHA-256 与 `manifest.json` 不符、或不在清单中时，安装会立即中止并打印各平台校验命令（`sha256sum -c`、`Get-FileHash`、`certutil -hashfile`）与重新下载地址。
- 旧版离线包没有 `manifest.json` 时会回退到 `SHA256SUMS.txt` 校验；两者都缺失会给出警告并跳过校验。GPG / minisign 签名校验在路线图 Next 中，尚未发布。
- 文档健康门禁失败时先看输出里的检查名：`cli-command-contract` 表示教程写了未注册命令，`site-release-sync` 表示官网数据版本与 `package.json` 漂移。

---

更多问题见 [FAQ.md](./FAQ.md)，路线图见 [ROADMAP.md](./ROADMAP.md)，版本记录见 [CHANGELOG.md](./CHANGELOG.md)。
