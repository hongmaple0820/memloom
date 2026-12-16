# Memloom 双轨自动化发版与离线分发指南

> 适用仓库：`hongmaple0820/memloom`（`@hongmaple0820/memloom`）  
> 核心目标：**一条命令完成构建校验、npm 浏览器一键授权发布、全仓版本号同步（含官网数据、CHANGELOG、ROADMAP 与三份 README）、9 平台离线 ZIP、`manifest.json` 与 `.tgz` 打包，以及 GitHub Releases 分发。**
> 发版前门禁：`npm run docs:health` 校验 i18n / DOM 契约 / CLI 命令契约 / 发布面版本同步 / `docs/pages` 清单哈希；`npm run build` 会自动重新生成文档清单。

---

## 1. 双轨发版架构

```text
          ┌──────────────────────────────────────────────────────────────────┐
          │   任意目录运行 E:\project\maple\memloom\release.ps1 (或双击 .cmd)  │
          └───────────────┬──────────────────────────────────┬───────────────┘
                          │                                  │
       轨道 A：npm 直发轨  │                                  │  轨道 B：GitHub Releases 离线轨
   (-Mode split / npm-only)                                  (-Mode split / github)
                          ▼                                  ▼
      ┌────────────────────────────────┐      ┌──────────────────────────────────────┐
      │ 1. typecheck + build + 核心测试 │      │ 1. 校验 8 处版本号 & tag 防覆盖门禁   │
      │ 2. npm pack + 14 项入口合约校验 │      │ 2. push main & v<ver> 标签           │
      │ 3. 绕开只读镜像，跳转浏览器授权  │      │ 3. GitHub Actions 或 --direct-gh 上传 │
      │ 4. 发布至 registry.npmjs.org   │      │    9 平台 ZIP + SHA256SUMS + manifest│
      └────────────────────────────────┘      └──────────────────────────────────────┘
```

### 离线产物清单（`dist/release/`）

- **9 个平台 ZIP**：`memloom-<platform>-v<version>.zip`（自包含插件包）。
- **`SHA256SUMS.txt`**：9 行标准校验和，可直接 `sha256sum -c SHA256SUMS.txt`。
- **`manifest.json`**：结构化产物清单，含 `schemaVersion`、`version`、`tag` 与 `artifacts[]`（每个 ZIP 的 `platform`、`fileName`、字节 `size`、`sha256`）；无时间戳、输出确定，便于离线核对。

发版脚本与 `.github/workflows/release.yml` 会把三类产物一起上传到 GitHub Release。`scripts/install.sh` 与 `scripts/install.ps1` 在解压前按 `manifest.json` 校验每个 ZIP 的大小与 SHA-256：文件不在清单、大小不符或哈希不符都会立即中止，并打印各平台校验命令（`sha256sum -c`、`Get-FileHash`、`certutil -hashfile`）与重新下载地址；旧版离线包没有 `manifest.json` 时回退到 `SHA256SUMS.txt` 校验并给出提示。GPG / minisign 签名校验在路线图 Next 中。

---

## 2. 5 种运行模式（支持绝对路径从任意目录启动）

| 模式 | Windows PowerShell 示例 | 说明 |
| :--- | :--- | :--- |
| **`split`（默认）** | `E:\project\maple\memloom\release.ps1` | 构建校验 + 浏览器授权发 npm + 推标签触发 GitHub Release |
| **`github`** | `E:\project\maple\memloom\release.ps1 -Mode github` | **不发 npm**：仅推标签由 GitHub 产出 9 平台离线 ZIP + `manifest.json` + `.tgz` |
| **`npm-only`** | `E:\project\maple\memloom\release.ps1 -Mode npm-only` | **不推 Git / 不打标签**：仅本地打包并浏览器授权发布 npm |
| **`pack`** | `E:\project\maple\memloom\release.ps1 -Mode pack` | 仅本地检验并输出 `dist/release/*.zip` 与 `dist/release-npm/*.tgz` |
| **`check`** | `E:\project\maple\memloom\release.ps1 -Mode check` | **只读体检**：检查 8 处版本一致性、Git 状态、tag 对齐、npm/gh 登录态 |

等价跨平台命令：
- Windows 双击：`release.cmd`
- macOS / Linux / Git Bash：`/path/to/memloom/release.sh --mode split`
- npm 脚本：`npm run release` / `npm run release:check` / `npm run release:pack` / `npm run release:dry`

---

## 3. 首次发版建议（重要）

仓库历史中 `v5.0.0` 标签目前指向较早提交 `7932b02`，而最新功能（官网、知识星球、离线 ZIP 安装器、双语 README 等）都在其后的 `main` 上。发版脚本内置了**标签防呆门禁**：若检测到 `v<ver>` 指向旧提交会主动拦截，避免静默漏发代码。

你有两种选择（**任选其一**）：

```powershell
# 方案 A（推荐）：自动递增修订号为 5.0.1，全仓 8 处版本号自动对齐提交，发 npm + 建 GitHub Release
E:\project\maple\memloom\release.ps1 -Version patch -DirectGh

# 方案 B：保持 5.0.0，显式将 v5.0.0 标签移动到当前最新 HEAD 并上传离线包
E:\project\maple\memloom\release.ps1 -Retag -DirectGh
```

> 说明：
> - 加上 `-DirectGh` 会在本地直接通过 `gh release` 创建 Release 并秒传 9 平台离线包 + `.tgz` + `SHA256SUMS.txt` + `manifest.json`；不加则推送 tag 交给 `.github/workflows/release.yml` 云端编发。
> - 运行时若本机未登录 npm，脚本会自动执行 `npm login --auth-type=web --registry=https://registry.npmjs.org/`，你在浏览器点一下确认即可完成授权并继续发布。

---

## 4. 全仓版本号同步范围（共 8 处）

传入 `-Version <x.y.z|patch|minor|major>` 时，脚本会自动同步并提交以下全部位置及 `package-lock.json`：

1. `package.json`
2. `plugin/plugin.json`
3. `.claude-plugin/plugin.json`
4. `.claude-plugin/marketplace.json`
5. `.zcode-plugin/plugin.json`
6. `.codex-plugin/plugin.json`
7. `.codebuddy-plugin/plugin.json`
8. `docs/site.js`（`VERSION_TAG`）

---

## 5. 常用排错

| 现象 | 原因与处理 |
| :--- | :--- |
| 本机配了 `npmmirror` 镜像导致 `whoami` / `publish` 报 403/401 | 脚本已强制传入 `--registry=https://registry.npmjs.org/`，无需手动切回全局源 |
| 报错「工作区有未提交改动」 | 脚本会列出前 12 个脏文件；确认后提交或清理即可，临时演练可加 `-AllowDirty` |
| 报错「标签已存在且指向旧提交」 | 按提示加 `-Version patch` 递增版本，或加 `-Retag` 显式移动 tag |
| 非交互终端无法弹出浏览器 2FA | 在本机 PowerShell 运行 `release.ps1` / 双击 `release.cmd`，或传入 `-Otp 123456` |
