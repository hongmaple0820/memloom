# Memloom v5.0

**Zero-SQLite Tiered Cognitive & Procedural Memory OS — Local-first, 100% `dsh-mnemon` compatible, Modular Preact Studio, 12-Agent Switchboard & 8 Platform Plugin Bundles (`Node >= 20`).**

Repository: [github.com/hongmaple0820/memloom](https://github.com/hongmaple0820/memloom)

Memloom unifies **Declarative Memory (`L0–L3` Pure-File Facts & Notes + `.mnemon/team/` Shared Packs)**, **Episodic Memory (Tasks, Timeline & Handoffs)**, and **Procedural Memory (Skill Market 2.0 & Eval-Gated `SKILL.md` Evolution)** in a zero-SQLite, pure-file vault with full cross-agent lifecycle management and visual governance.

---

## Core Architecture (v5.0)

1. **Zero-SQLite Pure-File Storage & 1-Click Scope Switching (`Node >= 20`)**:
   - **Auto-Detect & Non-Destructive Scope Switch (`~/.memloom-root.json`)**: Automatically mounts `~/.mnemon` when present (otherwise `~/.memloom`), and switches cleanly across `auto`, `global-mnemon`, `global-memloom`, `workspace` (`.mnemon`), `workspaces` (`workspaces/<hash>`), and `custom`.
   - **100% `dsh-mnemon` Coexistence**: Reads and writes strict v1 `runtime/memories.json`, `USER.md` / `MEMORY.md` (`\n§\n`), `documents/index.json` + 9-field YAML frontmatter `.md`, and `data/.dsh-memory-bodies.json`, while keeping lineage, vitality, and governance state under `state/memloom/`.
2. **3-Tier Hybrid Recall (`strict-v1` Quality Gate) & Anti-Rot 2.0**:
   - **Level 1 (Zero-Key Local)**: Pure-JS incremental Okapi BM25 + NFKC CJK character bigrams + 256-dim local semantic vectors + 1-hop `[[wikilink]]` graph spreading activation + negative-feedback-aware Ebbinghaus vitality.
   - **Level 2 (Optional Dense Vectors)**: Local **Ollama** (`/api/embed`) or **OpenAI-compatible** (`/v1/embeddings`) background embedding backfill (`state/memloom/embeddings/`).
   - **Level 3 (Optional Remote Providers)**: Pluggable HTTP adapters for `mem0`, `openviking`, `hindsight`, and `supermemory`.
   - **Anti-Rot 2.0**: Verifies file paths, `#SymbolName` anchors, and Git churn against live workspaces; pauses stale `L1` projections and provides 1-click anchor self-healing.
3. **Modular Preact Studio, Composable Memory Board & Browser Fallback**:
   - **Single-File CSP-Clean Studio (`dist/ui/workbench.html`)**: Modular Preact UI (`ui/src/**`) with **Composable Memory Board**, **Custom Extension Widgets/Actions**, live SSE Turn Feed, bilingual i18n (`zh-CN` / `en`), and light/dark/system themes.
   - **Cross-Agent Visualization Fallback**: Automatically detects host UI capability (`detectHostUiSupport`). Hosts without embedded panel support automatically launch a detached singleton loopback Web Studio (`--studio-daemon`, idle auto-shutdown, `#tab` deep-links) and return an actionable browser URL.
4. **Skill Market 2.0 & Non-Regression Eval Gate**:
   - Full `skills/` ledger (`ledger.json`, `evals.json`, 30-snapshot `versions/`, `trash/`), evidence pinning, `must` (2x) / `should` (1x) non-regression backtest gate, and **Open Skill Market** (`skills.sh`, GitHub, `/.well-known/agent-skills/index.json`) with SHA-256 verification and multi-agent deployment.
5. **Optional Background Small-LLM Worker, `.mnemon/team/` Packs & 3-Way E2EE Cloud Sync**:
   - **Background Small-LLM Worker**: Zero-key local Ollama or OpenAI-compatible `/chat/completions` for semantic distill, contradiction checks into Review Ledger, Sleep Markdown synthesis, and skill auto-draft/judge (with automatic rule-based fallback).
   - **Read-Only Team Packs (`.mnemon/team/`)**: Share repository-level memory rules via Git without polluting personal vaults.
   - **`Mnemon Pack (.zip)` & Base-Ancestor 3-Way Sync**: Pure-TypeScript ZIP packager (`mnemonpack` v1 with Zip-Slip & bomb protection) + true 3-way merge (`state/sync/base.json`) over **S3 SigV4**, **WebDAV**, **Git** (readable pack layout or `AES-256-GCM` E2EE), and **Cloud Folder**.
6. **Standard Lifecycle & Auto-Update Center**:
   - Unified install, Windows-safe in-place upgrade, single-platform uninstall, and safe full uninstall (preserves user memory vault data by default unless `--purge-data --yes` is explicitly passed).
   - Configurable **Auto-Update Center** (`autoCheck`, `autoSyncRuntime`, `checkIntervalHours`, `channel`, `skippedVersion`) with a 4-tab Studio governance dialog (Overview / Platform Plugins / Auto-Update Policy / Safe Uninstall).

---

## 12-Agent Ecosystem & 8 Platform Plugin Bundles

Running `npm run build` produces **8 self-contained platform plugin bundles** under `dist/` alongside 1-click MCP/Hook wiring across 12 AI coding agents:

| Agent / Host | Bundle / Integration | UI Surface & Capabilities |
| :--- | :--- | :--- |
| **Google Antigravity** | `dist/plugin-bundle` | Native MCP Apps embedded Studio + Hooks + Rules + Skill |
| **ZCode** | `dist/zcode-plugin` | Native `.zcode-plugin/plugin.json` (`ui.surfaces`) + MCP + Hooks |
| **DeepSeek Harness (DSH)** | `dist/dsh-plugin` | Thin Cordis bridge (`/memloom-studio`) + `srcDoc` iframe `postMessage` transport |
| **Magpie** | `dist/magpie-plugin` | Dual Tools ESM plugin + offline native page (`magpie-page.html` + `live.js`) + `library.json` MCP |
| **OpenCode** | `dist/opencode-plugin` | ESM Tools & lifecycle plugin + MCP + detached browser Studio fallback |
| **Claude Code** | `dist/claude-plugin` | `.claude-plugin` + Hooks + MCP + detached browser Studio fallback |
| **Codex CLI** | `dist/codex-plugin` | MCP + Hooks + detached browser Studio fallback |
| **WorkBuddy / CodeBuddy** | `dist/codebuddy-plugin` | Hooks + MCP + detached browser Studio fallback |
| **Cursor / Gemini CLI / Windsurf / Cline-Roo** | 1-click Agent Switchboard | Automated MCP / Hook configuration + detached browser Studio fallback |

---

## Quick Start & CLI Reference

```bash
# 1. Install dependencies, build (server + Preact Studio + 8 plugin bundles), and run tests
npm install
npm run build
npm test

# 2. One-click onboarding & agent connection
node dist/cli.js setup

# 3. Install / upgrade / uninstall platform plugins
node dist/cli.js install-plugin <antigravity|zcode|claude-code|codex|codebuddy|workbuddy|dsh|opencode|magpie>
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

- `src/` — Core pure-file vault engine, 3-tier hybrid recall, Anti-Rot 2.0, MCP server/dispatcher, Universal Hooks, detached Web Studio server/launcher, DSH Cordis bridge, OpenCode/Magpie plugins, lifecycle & auto-update engine.
- `ui/` — Modular Preact Studio source (`ui/src/**`), bilingual i18n (`ui/i18n.ts`), and Magpie native page assets (`ui/magpie-page.html`, `ui/magpie-icon.svg`).
- `plugin/` — Source manifests, rules (`AGENTS.md`), and workflow skill (`SKILL.md`).
- `scripts/` — Single-file UI bundler (`build-ui.mjs`) and 8-platform plugin bundler (`build-plugin.mjs`).
- `test/` — Automated Node test suites covering v1–v5.4.

## License

MIT
