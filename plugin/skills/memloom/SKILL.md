---
name: memloom
description: Manage Memloom v5.0 Zero-SQLite Cognitive & Procedural Memory OS (100% dsh-mnemon compatible): Modular Preact Studio & Composable Memory Board, Skill Market 2.0 & Eval Gate, 12-Agent Switchboard & Browser Fallback, Anti-Rot 2.0, Optional Background LLM Worker, Lifecycle & Auto-Update Center, Mnemon Pack (.zip), and 3-Way E2EE Cloud Sync.
---

# Memloom v5.0 Workflow Guide

Memloom v5.0 unifies **Declarative Memory (`L0–L3` Pure-File Facts & Notes + `.mnemon/team/` Shared Packs)**, **Episodic Memory (Tasks & Handoffs)**, and **Procedural Memory (LLM-Assisted & Eval-Gated `SKILL.md` Skills)** with zero native/SQLite dependencies (`Node >= 20`) and 100% bidirectional file & `Mnemon Pack (.zip)` compatibility with `dsh-mnemon`.

## Closed-Loop Operations

1. **Open v5.0 Studio (Native Panel or Detached Browser Fallback)**: Call `memloom_open_workbench(project, tab)` (automatically opens embedded MCP Apps / ZCode / DSH / Magpie UI or launches detached loopback Web Studio with `#tab` deep-links on terminal hosts) or run `memloom studio` in CLI.
2. **Lifecycle & Multi-Agent Plugins**: Run `memloom setup`, `memloom install-plugin <platform|all>`, `memloom uninstall-plugin <platform|all>`, `memloom update [--auto]`, or `memloom uninstall [--purge-data]` to manage plugins and shared runtimes safely across 12 agents.
3. **Storage Scope & Mnemon Pack Interop**: Call `memloom_pack_action(op)` (`inspect_scope`, `switch_scope`, `export_pack`, `import_pack`, `update_provider`, `backfill_embeddings`) to switch seamlessly between `~/.mnemon`, `~/.memloom`, `.mnemon`, or `workspaces/<hash>`.
4. **Cold-Start, Team Pack & Anti-Rot 2.0**: Call `memloom_bootstrap(workspacePath)` to seed native `L1`/`L2` memories, `memloom team-init` for `.mnemon/team/` shared repo rules, and `memloom_anti_rot(op: "scan" | "heal" | "ack" | "feedback")` for path/symbol/Git-churn verification and recall dampening.
5. **Tiered Capture & Smart Write Gate**:
   - Call `memloom_remember(content, project, tier, kind, spaceId, anchors)` — Smart Gate writes clean facts directly into `L0`/`L1`/`L2` while routing ambiguous revisions to the Review Inbox.
   - Evolve changed facts via `memloom_fact_supersede(oldId, newContent)` to preserve bi-temporal word-level diffs.
6. **Sleep Consolidation, Skill Eval Gate & Open Market**:
   - Call `memloom_sleep(dryRun)` for cognitive sleep consolidation.
   - Call `memloom_skill_crystallize` or `memloom_skill_evolve(op: "suggest" | "draft" | "upsert_case" | "backtest" | "adopt" | "market_search" | "market_install")` for non-regressing `SKILL.md` evolution and SHA-256 verified market installation.
