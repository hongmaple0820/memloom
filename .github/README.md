# Memloom v5.3.0 (Studio v5.8)

English | [简体中文](../README.md)

> **Website / Site entries (dual-host · content in sync):** Cloudflare primary <https://memloom.hongmaple.top/> · GitHub Pages mirror <https://hongmaple0820.github.io/memloom/> (switch to the other if either is unreachable; docs and changelog are identical on both, and the site footer lists both entries too)
> **Author:** 鸿枫 / [hongmaple](https://scale-os.hongmaple.top/) · **Upstream:** [github.com/hongmaple0820/memloom](https://github.com/hongmaple0820/memloom)
> **License:** [Memloom Community License v2.0](../LICENSE) (artifacts are free to use, including commercially; commercial use of the source requires a paid license)
> **Issues:** <https://github.com/hongmaple0820/memloom/issues> · **Commercial licensing:** 2496155694@qq.com
> **Changelog:** [CHANGELOG.md](../CHANGELOG.md) · [primary #changelog](https://memloom.hongmaple.top/#changelog) · **Roadmap:** [ROADMAP.md](../ROADMAP.md) · [primary #roadmap](https://memloom.hongmaple.top/#roadmap)
> **Tutorials:** [TUTORIALS.md](../TUTORIALS.md) · [primary #learn](https://memloom.hongmaple.top/#learn) · **FAQ:** [FAQ.md](../FAQ.md) · [primary #faq](https://memloom.hongmaple.top/#faq) · **Docs & guestbook:** [primary #guestbook](https://memloom.hongmaple.top/#guestbook)

[![License](https://img.shields.io/badge/License-Community%20v2.0-10b981.svg)](../LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933.svg)](https://nodejs.org/)
[![Stars](https://img.shields.io/github/stars/hongmaple0820/memloom?style=flat&logo=github&label=Stars)](https://github.com/hongmaple0820/memloom/stargazers)
[![Star](https://img.shields.io/badge/Star-Support%20the%20project-f59e0b.svg)](https://github.com/hongmaple0820/memloom/stargazers)

> **⭐ If Memloom remembers what you would have forgotten, please Star the repo — [one click on GitHub](https://github.com/hongmaple0820/memloom/stargazers) helps more developers find it and keeps maintenance going.**
>
> **Why it's worth a Star:** ① **More developers find it** — GitHub search and recommendations weigh Stars, so one click helps the next person who needs it; ② **It tells the author to keep going** — Stars are the clearest "this is useful" signal, and new features follow real needs (public [Roadmap](../ROADMAP.md)); ③ **Free, and unlocks nothing** — starring costs nothing and unlocks nothing; it is simply a nod that this is worth continuing.
>
> **Three things to do after starring:** click **Watch → Custom → Releases only** to follow releases (or bookmark [CHANGELOG.md](../CHANGELOG.md)) · pick a `good first issue` in [Issues](https://github.com/hongmaple0820/memloom/issues?q=is%3Aissue+label%3A%22good+first+issue%22) or [open an issue](https://github.com/hongmaple0820/memloom/issues/new) with your need · share the [live docs](https://memloom.hongmaple.top/) with your team.

**Patron of this release:** [OpenDesign](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_097&ref=899f3749b63f4190961a5d37396e860a) — design work for the coding agent you already run (20+ agents · 150+ design systems · Apache-2.0 · free desktop app). A tool the maintainer uses; see [why it is listed and how affiliate links work](https://memloom.hongmaple.top/#patrons).

## Visual Tour of Memloom Studio v5.8

### 1. Composable Memory Board
Hot-switch between **L0–L3 Tiered Memory** and **General On-Demand** main context strategies without migrating data. Independently toggle **5 memory & skill sources** (`Runtime Working Memory`, `Structured Knowledge Vault`, `Memory Spaces`, `Skills Hub (SKILL.md)`, `Team Read-Only Pack (.mnemon/team/)`), **7 capability enhancements** (`Session Snapshot Freeze`, `Git Branch Isolation`, `Turn Auto-Capture`, `Subagent Privacy Isolation`, `Optional Dense Vector Boost`, `Optional Background Small-LLM Worker`, `Conversation Skill Self-Evolution`), or add **Custom Extensions** with instant drawer-based configuration.

![Composable Memory Board](../docs/screenshots/01-composable-board.jpg)

### 2. L0–L3 Tiered Memory Engine
Live byte-budget governance across four cognitive tiers: **L0 Core Persona & Guardrails** (always pinned), **L1 Resident Hot Working Memory** (auto-overflow demotion to L2 and high-hit promotion), **L2 Warm Semantic Vault** (4-signal hybrid recall), and **L3 Cold Archive & Evolution History** (zero context overhead). Every card supports workspace code anchors, pin/promote/demote, bi-temporal supersede, and word-level lineage diff.

![L0-L3 Tiered Memory Engine](../docs/screenshots/02-tiered-memory.jpg)

### 3. Memory Spaces, Cold-Start Bootstrap & Knowledge Star Map
Configure per-space recall & write-gate policies, isolate legacy-imported data from polluting active contexts, trigger **1-click Workspace Cold-Start Bootstrap**, inspect **Space Directory** and **Entity Graph**, and explore cross-linked **Memory Spaces**, **Knowledge Docs**, **Atomic Facts**, and **Tasks** on an interactive drag-and-zoom **Knowledge Star Map**.

![Memory Spaces & Knowledge Star Map](../docs/screenshots/03-spaces-starmap.jpg)

### 4. Structured Knowledge Vault
Pure-text Markdown knowledge documents supporting `[[wikilinks]]`, bidirectional backlink resolution, workspace code anchors, revision tracking, and SHA-256 integrity checks—with lossless movement between **L2 Active Docs** and **L3 Cold Archive**.

![Structured Knowledge Vault](../docs/screenshots/04-knowledge-vault.jpg)

### 5. Cross-Platform Skills Hub & Self-Evolution
Manage local `SKILL.md` skills across AI agent ecosystems (`antigravity`, `agents`, `codex`, `claude`, `dsh`) with writable vs. read-only symlink awareness and 1-click multi-platform distribution. Includes **Memory Crystallization & Evolution Backtesting**, **Conversation Evidence**, **Eval Cases** (`must` 2x / `should` 1x non-regression gate), **Open Skill Market** (SHA-256 verified installs), and **Skill Trash**.

![Cross-Platform Skills Hub](../docs/screenshots/05-skills-hub.jpg)

### 6. 13-Agent Switchboard & 4-Protocol E2EE Cloud Sync
Non-destructively connect or disconnect all **13 AI Coding Agents** in one click with clear native panel (MCP Apps / DSH Cordis Sidebar / Magpie Native Page / Orca Native Sidebar Panel) vs. browser Studio fallback indicators, **1-click importers** (`Mnemon`, `Claude`, `Codex`, `DSH`), and **4-protocol Cloud Sync** (`S3 Compatible (R2 / AWS / MinIO / OSS / COS)`, `WebDAV`, `Git`, `Local Folder`) featuring `scrypt + AES-256-GCM` client-side E2EE, 3-way diff preview, bidirectional sync, and verified local snapshots.

![13-Agent Switchboard & E2EE Cloud Sync](../docs/screenshots/06-agents-sync.jpg)

---

## Core Architecture (v5.1.0 / Studio v5.8)

1. **Zero-SQLite Pure-File Storage & 1-Click Scope Switching (`Node >= 20`)**:
   - **Auto-Detect & Non-Destructive Scope Switch (`~/.memloom-root.json`)**: Automatically mounts `~/.mnemon` when present (otherwise `~/.memloom`), and switches cleanly across `auto`, `global-mnemon`, `global-memloom`, `workspace` (`.mnemon`), `workspaces` (`workspaces/<hash>`), and `custom`.
   - **100% `dsh-mnemon` Coexistence**: Reads and writes strict v1 `runtime/memories.json`, `USER.md` / `MEMORY.md` (`\n§\n`), `documents/index.json` + 9-field YAML frontmatter `.md`, and `data/.dsh-memory-bodies.json`, while keeping lineage, vitality, and governance state under `state/memloom/`.
2. **3-Tier Hybrid Recall (`strict-v1` Quality Gate) & Anti-Rot 2.0 Batch Self-Healing**:
   - **Level 1 (Zero-Key Local)**: Pure-JS incremental Okapi BM25 + NFKC CJK character bigrams + 256-dim local semantic vectors + 1-hop `[[wikilink]]` graph spreading activation + negative-feedback-aware Ebbinghaus vitality.
   - **Level 2 (Optional Dense Vectors)**: Local **Ollama** (`/api/embed`) or **OpenAI-compatible** (`/v1/embeddings`) background embedding backfill (`state/memloom/embeddings/`).
   - **Level 3 (Optional Remote Providers)**: Pluggable HTTP adapters for `mem0`, `openviking`, `hindsight`, and `supermemory`.
   - **Anti-Rot 2.0 & Batch Self-Healing (v5.7)**: Verifies file paths, `#SymbolName` anchors, and Git churn against live workspaces; supports 1-click `heal_all` batch anchor repair plus `accept_all` / `dismiss_all` inbox triage.
3. **Modular Preact Studio v5.7 / v5.8 & Cross-Agent Visualization Fallback**:
   - **Fixed-Shell UX & Narrow-Pane Polish (v5.7 / v5.8)**: Sticky top toolbars and Skill Market filters stay anchored independent of content scrolling, backed by view-level `ErrorBoundary` isolation and responsive narrow-pane layouts.
   - **100x Section Cache, ETag Incremental Sync & `VirtualList` (v5.7 / v5.8)**: Epoch-invalidated caching for heavy sections (graph, entities, backups, skill candidates), `dashboardVersion` + `ifNoneMatch` zero-rerender short-circuiting, and zero-dependency virtualized lists.
   - **Split Markdown Editor & Batch Ops (v5.8)**: Live side-by-side Markdown authoring/preview in Knowledge Vault, plus batch `pin` / `unpin` / `tier` / `delete` runtime memory actions (`memloom_app_runtime_batch`).
   - **Automatic Detached Browser Fallback**: Single-file CSP-clean bundle (`dist/ui/workbench.html`) with live SSE Turn Feed, bilingual i18n, and light/dark/system themes; hosts without inline panels automatically launch a detached singleton loopback Web Studio (`--studio-daemon`, idle auto-shutdown, `#tab` deep-links).
4. **Skill Market 2.0 & Non-Regression Eval Gate**:
   - Full `skills/` ledger (`ledger.json`, `evals.json`, 30-snapshot `versions/`, `trash/`), evidence pinning, `must` (2x) / `should` (1x) non-regression backtest gate, and **Open Skill Market** (`skills.sh`, GitHub, `/.well-known/agent-skills/index.json`) with SHA-256 verification.
   - **Market 2.0 Upgrades (v5.7 / v5.8)**: Install-state filtering (`installed` / `available`), category counts, sorting, and resilient `sourceErrors` diagnostics when a remote registry fails.
5. **Optional Background Small-LLM Worker, `.mnemon/team/` Packs & 3-Way E2EE Cloud Sync**:
   - **Background Small-LLM Worker**: Zero-key local Ollama or OpenAI-compatible `/chat/completions` for semantic distill, contradiction checks into Review Ledger, Sleep Markdown synthesis, and skill auto-draft/judge (with automatic rule-based fallback).
   - **Read-Only Team Packs (`.mnemon/team/`)**: Share repository-level memory rules via Git without polluting personal vaults.
   - **`Mnemon Pack (.zip)` & Base-Ancestor 3-Way Sync**: Pure-TypeScript ZIP packager (`mnemonpack` v1 with Zip-Slip & bomb protection) + true 3-way merge (`state/sync/base.json`).
 6. **Zero-Dependency Interactive Setup Wizard, Standalone Platform npm Packages & Auto-Update Center**:
    - **Standardized Interactive Setup (`memloom setup`)**: Auto-scans 13 local agents in TTY, lets you multi-select platforms, storage scope, lifecycle hooks, and Web Studio auto-open, and installs all detected platform plugin bundles in one pass; non-TTY or `--yes` / `--json` preserves script/CI automation.
   - **Standalone Scoped Platform npm Packages**: Alongside the dual-compat root `@hongmaple0820/memloom`, dedicated scoped packages are published for DSH (`@hongmaple0820/dsh-memloom`), OpenCode (`@hongmaple0820/opencode-memloom`), and Magpie (`@hongmaple0820/magpie-memloom`).
   - **Standard Lifecycle & Auto-Update Center**: Windows-safe in-place upgrade, single-platform & safe full uninstall (preserves personal memory vault by default unless `--purge-data --yes`), and 4-tab Studio governance dialog.

---

## 13-Agent Ecosystem & 9 Platform Plugin Bundles

Running `npm run build` produces **9 self-contained platform plugin bundles** under `dist/` alongside 1-click MCP/Hook wiring across all **13 AI coding agents** (**5 with native embedded UI panels**):

| Agent / Host | Bundle / Integration | UI Surface & Capabilities |
| :--- | :--- | :--- |
| **Google Antigravity** | `dist/plugin-bundle` | Native MCP Apps embedded Studio + MCP + Hook loop + Rules + Skill |
| **ZCode (Z.ai)** | `dist/zcode-plugin` | Native `.zcode-plugin/plugin.json` (`ui.surfaces`) + MCP + Hooks |
| **DeepSeek Harness (DSH)** | `@hongmaple0820/dsh-memloom` · `dist/dsh-plugin` | DSH Sidebar Cordis Bridge (`/memloom-studio`) + `srcDoc` iframe `postMessage` transport |
| **Magpie** | `@hongmaple0820/magpie-memloom` · `dist/magpie-plugin` | Magpie Native Offline Page (`magpie-page.html` + `live.js`) + Tools ESM Plugin + `library.json` MCP |
| **Orca (Agent IDE)** | `dist/orca-plugin` | Native Orca Sidebar Panel (`orca-panel.html` + `trusted-worker` RPC bridge) + declarative `mcpServers` + Skills |
| **Claude Code** | `dist/claude-plugin` | `.claude-plugin` + Hooks + MCP + detached browser Studio fallback |
| **OpenAI Codex** | `dist/codex-plugin` | MCP + Hooks + detached browser Studio fallback |
| **OpenCode** | `@hongmaple0820/opencode-memloom` · `dist/opencode-plugin` | ESM Tools & lifecycle plugin + MCP + detached browser Studio fallback |
| **CodeBuddy** | `dist/codebuddy-plugin` | Hooks + MCP + detached browser Studio fallback |
| **WorkBuddy** | `dist/codebuddy-plugin` | Hooks + MCP + detached browser Studio fallback |
| **Gemini CLI** | 1-click Agent Switchboard | Automated MCP & Hook configuration + detached browser Studio fallback |
| **Cursor** | 1-click Agent Switchboard | Automated MCP & Hook configuration + detached browser Studio fallback |
| **Trae** | 1-click Agent Switchboard | Automated MCP configuration + detached browser Studio fallback |

---

## Installation (4 Ways)

Memloom requires only **`Node >= 20`** and supports four installation workflows — online, zero-install, air-gapped offline, or full source build:

### 1. `npx` Zero-Dependency Interactive Setup Wizard (Recommended)
```bash
# Open the branded interactive hub (install / update / Studio / doctor / uninstall):
npx -y @hongmaple0820/memloom

# Launch the zero-dependency 13-agent interactive wizard in TTY (choose hosts, scope, hooks & Web Studio):
npx -y @hongmaple0820/memloom setup

# Check for updates, confirm, sync runtimes and print a summary:
npx -y @hongmaple0820/memloom update

# Safe uninstall: preview, confirm, keep personal memory data by default (purging needs a second confirmation):
npx -y @hongmaple0820/memloom uninstall

# Silent CI / script mode (auto-detects & installs all matching platform bundles, prints clean JSON):
npx -y @hongmaple0820/memloom setup --yes

# Direct single-platform plugin install or standalone scoped platform npm packages:
npx -y @hongmaple0820/memloom install-plugin <antigravity|zcode|dsh|magpie|orca|claude-code|codex|codebuddy|workbuddy|opencode|all>
npm install @hongmaple0820/dsh-memloom       # Standalone DeepSeek Harness plugin
npm install @hongmaple0820/opencode-memloom  # Standalone OpenCode plugin
npm install @hongmaple0820/magpie-memloom    # Standalone Magpie plugin

# Direct from GitHub repository fallback (auto-builds via scripts/prepare-dist.mjs):
npx -y github:hongmaple0820/memloom setup
```

### 2. `npm` Global CLI (Auto-Update Ready)
```bash
npm install -g @hongmaple0820/memloom
# Or directly from GitHub: npm install -g github:hongmaple0820/memloom

memloom setup            # TTY interactive wizard (add --yes / --json for automation)
memloom doctor           # Verify all 13 agent connections
memloom studio           # Launch standalone Web Studio
memloom version --remote
```

### 3. GitHub Releases Interactive Scripts & Offline ZIP Packages (Air-Gapped Friendly)
Prebuilt self-contained plugin ZIPs, `SHA256SUMS.txt` and a structured artifact manifest `manifest.json` (file name, byte size and SHA-256 per ZIP) can be installed online from [GitHub Releases](https://github.com/hongmaple0820/memloom/releases) or completely offline on an air-gapped machine. The installers verify every archive against the manifest before extracting and abort with copy-paste verification commands when a ZIP is tampered, incomplete or unlisted; running `install.ps1` or `install.sh` with no arguments in an interactive terminal scans installed local agents and presents a numbered selection menu, and `-Yes` / `--yes` enables silent auto-detection:

**Offline ZIP installation (zero internet required):**
```powershell
# Windows (PowerShell) — interactive menu / silent auto-detect / single platform ZIP:
.\scripts\install.ps1 -OfflineDir .\release
.\scripts\install.ps1 -OfflineDir .\release -Yes
.\scripts\install.ps1 -Platform antigravity -ZipPath .\memloom-antigravity-v5.1.0.zip
```
```bash
# macOS / Linux (Bash) — interactive menu / silent auto-detect / single platform ZIP:
bash ./scripts/install.sh --offline-dir ./release
bash ./scripts/install.sh --offline-dir ./release --yes
bash ./scripts/install.sh antigravity --zip ./memloom-antigravity-v5.1.0.zip

# Or directly via the Memloom CLI:
memloom install-plugin antigravity --from-zip ./memloom-antigravity-v5.1.0.zip
memloom install-plugin all --offline-dir ./release
```

**Online one-liner & Claude Code marketplace:**
```powershell
# Windows (PowerShell) — interactive menu (add -Yes for silent auto-detect, or -Platform <host>):
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.ps1)))
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.ps1))) -Yes
```
```bash
# macOS / Linux (Bash) — interactive menu or silent pipe:
curl -fsSL https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.sh -o install-memloom.sh && bash install-memloom.sh
curl -fsSL https://raw.githubusercontent.com/hongmaple0820/memloom/main/scripts/install.sh | bash -s -- --yes

# Claude Code — add this GitHub repository directly as a native plugin marketplace:
/plugin marketplace add hongmaple0820/memloom
```

### 4. Build from Source & Full CLI Reference

```bash
# 1. Install dependencies, build (server + Preact Studio + 9 plugin bundles), and run tests
git clone https://github.com/hongmaple0820/memloom.git
cd memloom
npm install
npm run build
npm test
npm run package:release   # Optional: emit 9 offline ZIPs + SHA256SUMS.txt + manifest.json into dist/release/

# 2. One-click onboarding & agent connection
node dist/cli.js setup

# 3. Install / upgrade / uninstall platform plugins
node dist/cli.js install-plugin <antigravity|zcode|claude-code|codex|codebuddy|workbuddy|dsh|opencode|magpie|orca|all>
node dist/cli.js uninstall-plugin <platform>

# 4. Version diagnostics, runtime sync & auto-update cycle
node dist/cli.js version --remote
node dist/cli.js update
node dist/cli.js update --auto

# 5. Safe full uninstall (preview with --dry-run; preserves user memory vault by default)
node dist/cli.js uninstall --dry-run
node dist/cli.js uninstall

# 6. Launch standalone Web Studio with live SSE Turn Feed
node dist/cli.js studio --no-open

# 7. Storage scope, Mnemon Pack (.zip), Anti-Rot 2.0, Team Pack & Benchmarks
node dist/cli.js scope
node dist/cli.js scope global-mnemon
node dist/cli.js pack-export --out ./my-vault.zip --scope full
node dist/cli.js pack-import ./my-vault.zip
node dist/cli.js anti-rot .
node dist/cli.js team-init .
node dist/cli.js bench
```

---

## Project Structure

- `src/` — Core pure-file vault engine, 3-tier hybrid recall, Anti-Rot 2.0, MCP server/dispatcher, Universal Hooks, detached Web Studio server/launcher, DSH Cordis bridge, Orca `trusted-worker` bridge, OpenCode/Magpie plugins, lifecycle & auto-update engine.
- `ui/` — Modular Preact Studio source (`ui/src/**`), bilingual i18n (`ui/i18n.ts`), Magpie native page assets (`ui/magpie-page.html`, `ui/magpie-icon.svg`), and Orca native sidebar panel entry (`ui/orca-panel.html`).
- `plugin/` — Source manifests, rules (`AGENTS.md`), and workflow skill (`SKILL.md`).
- `docs/` — Studio screenshots plus the zero-build bilingual static site (GitHub Pages).
- `scripts/` — Single-file UI bundler (`build-ui.mjs`) and 9-platform plugin bundler (`build-plugin.mjs`).
- `test/` — Automated Node test suites covering v1–v5.8.

## License

Licensed under the **[Memloom Community License v2.0](../LICENSE)**. The short version: **using the published artifacts is free; commercial use of the source code is what requires a paid license.**

### Free — no license needed

The npm package (`@hongmaple0820/memloom`), GitHub Release bundles and plugin bundles are free for **any** purpose, including:

- **internal use by any company, enterprise or organization** — development and production, any scale, any number of seats, no application required;
- **deployment inside your own commercial product or service** — sold, subscribed, metered or ad-supported;
- **paid client projects, consulting and contract development** — install and configure Memloom for a paying client and charge for the work;
- **paid training, courses and support** you provide around it;
- **personal, teaching, research and nonprofit use** of any kind.

No copyleft, no source disclosure, no royalty. Your product, your code and your data stay entirely yours.

### Paid — commercial use of the source code

A written commercial license from the author is required when you:

- **fork or modify the source for a commercial purpose**, including private internal forks;
- **redistribute a modified source**, or ship a closed-source fork as your own product (rebranded, re-skinned, repackaged);
- **offer a paid hosted, managed, packaged or white-labelled service** built on the source;
- **incorporate a substantial portion of the source** into another product.

### Both cases

- **Mandatory attribution** — keep `LICENSE` and `THIRD-PARTY-NOTICES.md`, and credit the original author and upstream repository in at least two prominent places.
- **No competing product** — you may not sell a product whose main purpose is to replace Memloom.

> For a commercial source license, contact **2496155694@qq.com** with your entity, intended use, deployment model, expected revenue and term.

Copyright (c) 2026 鸿枫 (hongmaple). Third-party components are listed in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

---

## Changelog & Roadmap

- **Changelog**: [CHANGELOG.md](../CHANGELOG.md) · site [hongmaple0820.github.io/memloom/#changelog](https://hongmaple0820.github.io/memloom/#changelog)
- **Roadmap**: [ROADMAP.md](../ROADMAP.md) · site [hongmaple0820.github.io/memloom/#roadmap](https://hongmaple0820.github.io/memloom/#roadmap)
- **Tutorials**: [TUTORIALS.md](../TUTORIALS.md) · site [hongmaple0820.github.io/memloom/#learn](https://hongmaple0820.github.io/memloom/#learn) (prerequisites / commands / expected result / rollback)
- **FAQ**: [FAQ.md](../FAQ.md) · site [hongmaple0820.github.io/memloom/#faq](https://hongmaple0820.github.io/memloom/#faq)
- **In-site docs & guestbook**: [reader](https://hongmaple0820.github.io/memloom/#doc/readme) · [guestbook](https://hongmaple0820.github.io/memloom/#guestbook) · [visitor counters](https://hongmaple0820.github.io/memloom/#sitePulse)

---

## Contributors / 贡献者

Thanks to everyone who contributes and gives feedback. Issues and PRs are welcome:

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/hongmaple0820">
        <img src="https://github.com/hongmaple0820.png?size=96" width="64" height="64" alt="鸿枫 (hongmaple)" /><br />
        <sub><b>鸿枫 (hongmaple)</b></sub>
      </a><br />
      <sub>Core author / Maintainer</sub>
    </td>
    <td align="center">
      <a href="https://github.com/mfkscq">
        <img src="https://github.com/mfkscq.png?size=96" width="64" height="64" alt="mfkscq" /><br />
        <sub><b>mfkscq</b></sub>
      </a><br />
      <sub>Community contributor · Verbatim-history inspiration (<a href="https://github.com/hongmaple0820/memloom/pull/1">PR #1</a>)</sub>
    </td>
  </tr>
</table>

---

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](../CONTRIBUTING.md) and
[CONTRIBUTING.zh-CN.md](../CONTRIBUTING.zh-CN.md) before opening an issue or pull request.
By participating you agree to the attribution terms of the project license.

---

## Community & Sponsorship

### 🧰 Patron of this release: OpenDesign

If you already drive Claude Code, Codex or Cursor, OpenDesign is worth ten minutes: it turns that agent into a design tool. Pick a design system, describe the screens, and the agent writes a working HTML prototype into your project — preview it, nudge elements directly, export HTML / PDF / PNG, then hand it back to engineering.

- Works with Claude Code, Codex, Cursor, Gemini and **20+ coding agents** — no workflow swap
- **150+ open-source design systems** carry brand color, type and spacing into prototypes, pages and decks
- Apache-2.0 and free on the desktop: start with a local agent or your own API key, no account needed

👉 **[Open OpenDesign](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_097&ref=899f3749b63f4190961a5d37396e860a)** · Website <https://open-design.ai/> · [Patron list and listing rules](https://memloom.hongmaple.top/#patrons)

> Transparency: this is a sponsored slot and the first link above is an affiliate link — you pay the normal price and we earn a small share. Memloom only lists tools the maintainer actually uses; sponsorship never enters the product code and never changes the license, the roadmap or the technical choices.

### 🪐 Knowledge Planet (¥99/year)

Grow together with serious AI coding developers:

- Exclusive skill packs and configuration templates
- Deep real-world case study breakdowns
- 1v1 Q&A with community experts
- Early access to new features

> 📌 Join Knowledge Planet: <https://t.zsxq.com/6T5Eq>

<p align="center">
  <img src="../docs/assets/zsxq.jpg" alt="Knowledge Planet — 枫琳agent社群" width="220" />
</p>

### 📚 Knowledge Base (public)

**Agent OS Knowledge & Engineering Governance** — an open, continuously updated wiki on agent engineering: OS blueprints, delivery practice, memory and context strategy, evaluation, open-source picks and model benchmarks.

> 📌 Open the knowledge base: <https://my.feishu.cn/wiki/CtlXw9ZXQiDWf6kg8oVcBocfnWb>

### ☕ Voluntary Sponsorship

Sponsorship is **completely voluntary** and does **not** affect any of your rights under the license.

<table>
  <tr>
    <td align="center">
      <img src="../docs/assets/wxPay.jpg" alt="WeChat Pay" width="200" /><br />
      <sub><strong>WeChat Pay</strong></sub>
    </td>
    <td align="center">
      <img src="../docs/assets/zfb.jpg" alt="Alipay" width="200" /><br />
      <sub><strong>Alipay</strong></sub>
    </td>
  </tr>
</table>

### Contact & Links

- ✉️ Commercial licensing & partnerships: **2496155694@qq.com**
- 💚 WeChat: **mapleCx330**
- 🐧 QQ: **2496155694**
- 🌐 Author website: <https://scale-os.hongmaple.top/>
- 💬 QQ group: **628043364** (technical discussion only; commercial licensing via email, website, or author WeChat/QQ)
- 🪐 Knowledge Planet: <https://t.zsxq.com/6T5Eq>
- 📚 Knowledge base (public): <https://my.feishu.cn/wiki/CtlXw9ZXQiDWf6kg8oVcBocfnWb>
- 🐦 X (Twitter): <https://x.com/hongmaple0820>
- 📺 Bilibili: <https://space.bilibili.com/435181713>
- 📰 WeChat Official Account: **鸿枫技术栈**

<p align="center">
  <img src="../docs/assets/wechat-public.jpg" alt="WeChat Official Account — 鸿枫技术栈" width="180" /><br />
  <sub><strong>WeChat Official Account: 鸿枫技术栈</strong></sub>
</p>

---

## ⭐ Star History

[![Star History Chart](https://api.star-history.com/svg?repos=hongmaple0820/memloom&type=Date)](https://star-history.com/#hongmaple0820/memloom&Date)

---

<p align="center">
  <sub>Memloom · built by 鸿枫 (hongmaple) · <a href="https://github.com/hongmaple0820/memloom">GitHub</a> · <a href="https://hongmaple0820.github.io/memloom/">Website</a> · <a href="https://t.zsxq.com/6T5Eq">Knowledge Planet</a></sub>
</p>
