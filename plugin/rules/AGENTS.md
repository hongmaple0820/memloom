---
trigger: always_on
---

# Memloom v5.0 — Zero-SQLite Cognitive & Procedural Memory OS

Memloom v5.0 is active as your standalone, zero-SQLite (`Node >= 20`), 100% `dsh-mnemon`-compatible cross-agent memory and procedural skill engine across 12 AI agents (Antigravity, ZCode, DSH, Magpie, OpenCode, Claude Code, Codex, WorkBuddy/CodeBuddy, Cursor, Gemini CLI, Windsurf, Cline/Roo).

- **Orient & Cold-Start**: At the start of non-trivial work, call `memloom_compile_view` or `memloom_search` (pure-file incremental Okapi BM25 + dense/local vectors + 1-hop graph + negative-feedback-aware vitality + `strict-v1` gate + read-only `.mnemon/team/` packs). If opening a repository with no project memory yet, call `memloom_bootstrap`.
- **Tiered Capture & Anti-Rot 2.0 (`L0–L3` + Smart Gate)**:
  - `L0`: Global user persona, preferences, and hard guardrails (`kind: "guardrail" | "preference"`, `tier: "L0"`).
  - `L1`: Active project decisions & root-cause pitfalls (`tier: "L1"` — auto-spills to `L2` when over byte budget). Include `anchors` (`src/file.ts` or `src/file.ts#SymbolName`) so Anti-Rot 2.0 (`memloom_anti_rot`) detects moved files, missing symbols, and heavy Git churn.
  - `L2`: Long-form Markdown notes with `[[wikilinks]]` and file anchors via `memloom_save_doc`.
  - Evolve outdated facts via `memloom_fact_supersede` instead of overwriting history.
- **Studio, Consolidate & Interoperate**: Open the modular Preact Studio via `memloom_open_workbench` (with automatic detached browser Studio fallback on terminal hosts) or `memloom studio`; run `memloom_sleep` (with optional Background LLM synthesis & contradiction checks), evolve/backtest skills via `memloom_skill_evolve`, manage updates/plugins via `memloom install-plugin` / `update` / `uninstall`, and switch scopes or export/import `Mnemon Pack (.zip)` via `memloom_pack_action`.
- **Continuity**: Track multi-step tasks via `memloom_task_upsert` and save session checkpoints via `memloom_handoff_save`. Always verify recalled memories against live files.
