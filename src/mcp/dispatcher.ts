import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { normalizeProjectKey, sha256 } from "../config.js";
import { detectLocalEmbedding } from "../engine/embedding-detect.js";
import {
  buildCompositionSnapshot,
  detectHostUiSupport,
  ensureStudioServer,
  executeFullUninstall,
  inspectStorageScope,
  inspectVersionStatus,
  installPlatformPlugin,
  installPlatformPluginAsync,
  loadCustomExtensions,
  loadWorkspaceTeamPack,
  MARKET_CATEGORIES,
  MemloomEngine,
  normalizePluginPlatform,
  normalizeSourceAgent,
  normalizeStudioTab,
  planFullUninstall,
  reconcileInstallStates,
  redactText,
  removeCustomExtension,
  runAutoUpdateCycle,
  runRecallBenchmark,
  saveCustomExtensions,
  summarizeVersionsFast,
  switchStorageScope,
  syncAndUpgradeAll,
  uninstallPlatformPlugin,
  upsertCustomExtension,
  type HostUiContext,
  type MnemonPackScope,
  type RemoteProviderId,
  type SkillEcosystem,
  type StorageScopeKind,
  type SupportedAgentId,
} from "../index.js";
import type {
  AuditChannel,
  DocumentStatus,
  FactKind,
  FactValidity,
  InboxItemKind,
  MemoryReceipt,
  MemorySpaceKind,
  MemoryTier,
  SearchResultKind,
  TaskPriority,
  TaskStatus,
  WriteGatePolicy,
} from "../types.js";

export const WORKBENCH_RESOURCE_URI = "ui://memloom/workbench.html";
export const MCP_APP_MIME = "text/html;profile=mcp-app";

const APP_ONLY_META = { ui: { visibility: ["app"] } };
const WORKBENCH_META = {
  ui: { resourceUri: WORKBENCH_RESOURCE_URI },
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: "Memloom" },
      { type: "global", title: "Memloom" },
    ],
  },
};

const AGENT_ENUM = [
  "antigravity",
  "claude-code",
  "codex",
  "zcode",
  "deepseek-harness",
  "gemini-cli",
  "cursor",
  "opencode",
  "trae",
  "codebuddy",
  "workbuddy",
  "magpie",
  "orca",
];

export const TOOLS: Tool[] = [
  {
    name: "memloom_open_workbench",
    title: "Memloom",
    description:
      "Open the Memloom Cognitive Graph Studio (Interactive Star-Graph, Fact Lineage Diff, Inbox, Domains, Timeline, Multi-Agent Switchboard & Encrypted Cloud Sync).",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Optional initial domain or project filter" },
        tab: {
          type: "string",
          enum: ["composition", "tiers", "spaces", "vault", "inspector", "skills", "timeline", "sync", "graph", "inbox", "domains", "knowledge"],
          description: "Optional initial view",
        },
        query: { type: "string" },
        mode: {
          type: "string",
          enum: ["auto", "embedded", "browser"],
          description: "UI delivery mode; 'auto' opens standalone browser Studio on CLI/headless hosts",
        },
        openBrowser: {
          type: "boolean",
          description: "When using browser Studio fallback, whether to launch the default OS browser automatically (default: true)",
        },
      },
    },
    _meta: WORKBENCH_META,
  },
  {
    name: "memloom_status",
    description:
      "Show Memloom v5.0 Zero-SQLite vault status: storage scope, deviceId, oplog, facts, notes, inbox, tasks, sessions, snapshots, and domains.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "memloom_compile_view",
    description:
      "Compile a bounded, layered context view (active tasks, recent handoffs, relevant notes, and valid facts) for a domain, project, or workspace.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        workspacePath: { type: "string" },
        query: { type: "string" },
        charBudget: { type: "number" },
      },
    },
  },
  {
    name: "memloom_search",
    description:
      "Zero-SQLite 4-Signal Hybrid Recall (Pure-JS Incremental Okapi BM25 + CJK Bigrams + Dense/256d Vector + 1-Hop Graph + Ebbinghaus Vitality + strict-v1 Gate).",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string" },
        project: { type: "string" },
        workspacePath: { type: "string" },
        kinds: {
          type: "array",
          items: { type: "string", enum: ["document", "runtime", "task", "session"] },
        },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "memloom_read_doc",
    description: "Read the full Markdown body, links, backlinks, and anchors of a knowledge note by ID.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
  },
  {
    name: "memloom_save_doc",
    description:
      "Create or update a Markdown knowledge note (auto-extracts [[wikilinks]] and runs privacy secret redaction).",
    inputSchema: {
      type: "object",
      required: ["title", "body"],
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        body: { type: "string" },
        project: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        sourcePaths: { type: "array", items: { type: "string" } },
        sourceAgent: { type: "string" },
      },
    },
  },
  {
    name: "memloom_remember",
    description:
      "Save a durable personal preference, decision, pitfall, or domain fact (with automatic secret redaction).",
    inputSchema: {
      type: "object",
      required: ["content"],
      properties: {
        content: { type: "string" },
        project: { type: "string" },
        kind: { type: "string", enum: ["fact", "preference", "decision", "pitfall", "guardrail", "goal", "contact"] },
        tier: { type: "string", enum: ["L0", "L1", "L2", "L3"] },
        spaceId: { type: "string" },
        target: { type: "string", enum: ["memory", "user"] },
        pinned: { type: "boolean" },
        anchors: { type: "array", items: { type: "string" } },
        tags: { type: "array", items: { type: "string" } },
        importance: { type: "number" },
        sourceAgent: { type: "string" },
      },
    },
  },
  {
    name: "memloom_fact_supersede",
    description:
      "Bi-temporal update: replace an outdated fact with a new active fact while preserving full lineage diff history.",
    inputSchema: {
      type: "object",
      required: ["oldId", "newContent"],
      properties: {
        oldId: { type: "string" },
        newContent: { type: "string" },
        reason: { type: "string" },
        sourceAgent: { type: "string" },
      },
    },
  },
  {
    name: "memloom_distill",
    description:
      "Extract candidate personal preferences, decisions, pitfalls, and tasks from conversation text into the Review Inbox (dual-mode: local rules or optional Background LLM worker).",
    inputSchema: {
      type: "object",
      required: ["text"],
      properties: {
        text: { type: "string" },
        domain: { type: "string" },
        sourceAgent: { type: "string" },
      },
    },
  },
  {
    name: "memloom_inbox_add",
    description: "Queue a candidate fact, note, or task in the Review Inbox.",
    inputSchema: {
      type: "object",
      required: ["kind", "title", "content"],
      properties: {
        kind: { type: "string", enum: ["fact", "note", "task"] },
        title: { type: "string" },
        content: { type: "string" },
        domain: { type: "string" },
        factKind: { type: "string", enum: ["fact", "preference", "decision", "pitfall", "goal", "contact"] },
        reason: { type: "string" },
        confidence: { type: "number" },
        sourceAgent: { type: "string" },
      },
    },
  },
  {
    name: "memloom_inbox_review",
    description: "Accept or dismiss a pending Review Inbox candidate.",
    inputSchema: {
      type: "object",
      required: ["id", "action"],
      properties: {
        id: { type: "string" },
        action: { type: "string", enum: ["accept", "dismiss"] },
      },
    },
  },
  {
    name: "memloom_task_list",
    description: "List cross-agent tasks.",
    inputSchema: {
      type: "object",
      properties: { project: { type: "string" }, openOnly: { type: "boolean" }, limit: { type: "number" } },
    },
  },
  {
    name: "memloom_task_upsert",
    description: "Create or update a cross-agent task with status, priority, nextStep, and blockers.",
    inputSchema: {
      type: "object",
      required: ["title", "project"],
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        project: { type: "string" },
        workspacePath: { type: "string" },
        status: { type: "string", enum: ["todo", "in_progress", "blocked", "done", "cancelled"] },
        priority: { type: "string", enum: ["p0", "p1", "p2", "p3"] },
        nextStep: { type: "string" },
        blockers: { type: "array", items: { type: "string" } },
        sourceAgent: { type: "string" },
      },
    },
  },
  {
    name: "memloom_handoff_save",
    description: "Save a structured session handoff checkpoint so any agent can resume seamlessly.",
    inputSchema: {
      type: "object",
      required: ["title", "project", "summary"],
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        project: { type: "string" },
        workspacePath: { type: "string" },
        summary: { type: "string" },
        decisions: { type: "array", items: { type: "string" } },
        openItems: { type: "array", items: { type: "string" } },
        touchedFiles: { type: "array", items: { type: "string" } },
        sourceAgent: { type: "string" },
      },
    },
  },
  {
    name: "memloom_handoff_export",
    description: "Generate a portable Markdown HANDOFF document for a domain or project.",
    inputSchema: {
      type: "object",
      required: ["project"],
      properties: { project: { type: "string" }, writeToFile: { type: "string" } },
    },
  },
  {
    name: "memloom_agents_detect",
    description: "Detect installed AI agent platforms and run Doctor diagnostics (MCP + Hooks).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "memloom_agent_connect",
    description:
      "Non-destructively connect or disconnect Memloom MCP, Hooks & rules for Claude Code, Codex, ZCode, DeepSeek Harness, Gemini CLI, Cursor, OpenCode, Trae, CodeBuddy, or WorkBuddy.",
    inputSchema: {
      type: "object",
      required: ["agentId", "action"],
      properties: {
        agentId: { type: "string", enum: AGENT_ENUM },
        action: { type: "string", enum: ["connect", "disconnect"] },
      },
    },
  },
  {
    name: "memloom_sync_run",
    description:
      "Run incremental Cloud Sync (S3 SigV4 / WebDAV / Git / Sync Folder) with optional AES-256-GCM E2EE.",
    inputSchema: {
      type: "object",
      properties: {
        direction: { type: "string", enum: ["both", "push", "pull"] },
      },
    },
  },
  {
    name: "memloom_consolidate",
    description: "Audit vault health and safely deduplicate after an automatic SHA-256 backup.",
    inputSchema: {
      type: "object",
      properties: { dryRun: { type: "boolean" }, archiveStaleDays: { type: "number" } },
    },
  },
  {
    name: "memloom_backup_create",
    description: "Create a verified SHA-256 point-in-time snapshot of the vault.",
    inputSchema: {
      type: "object",
      properties: { destinationRoot: { type: "string" }, label: { type: "string" }, gitCommit: { type: "boolean" } },
    },
  },
  {
    name: "memloom_import_mnemon",
    description: "Optional non-destructive migration importer from ~/.mnemon.",
    inputSchema: { type: "object", properties: { sourceHome: { type: "string" } } },
  },
  {
    name: "memloom_import_dsh",
    description: "Optional non-destructive migration importer from ~/.dsh (tasks & zstd sessions).",
    inputSchema: {
      type: "object",
      properties: { dshHome: { type: "string" }, projectFilter: { type: "string" }, maxSessions: { type: "number" } },
    },
  },
  {
    name: "memloom_bootstrap",
    description:
      "Cold-start auto-seed a workspace repository into native L0/L1/L2 tiered memories, entities, and wikilinked architecture notes.",
    inputSchema: {
      type: "object",
      required: ["workspacePath"],
      properties: {
        workspacePath: { type: "string" },
        spaceId: { type: "string" },
        force: { type: "boolean" },
      },
    },
  },
  {
    name: "memloom_sleep",
    description:
      "Run cognitive Sleep-Time Consolidation: L0/L1 budget spillover, L2->L1 vitality promotion, digest note synthesis (LLM or rule), contradiction check, deduplication, and L3 cold archiving.",
    inputSchema: {
      type: "object",
      properties: {
        dryRun: { type: "boolean" },
        archiveStaleDays: { type: "number" },
      },
    },
  },
  {
    name: "memloom_skill_crystallize",
    description:
      "Crystallize recurring pitfalls, guardrails, and architectural decisions from a Memory Space into a reusable SKILL.md and optionally deploy across agents.",
    inputSchema: {
      type: "object",
      required: ["spaceId"],
      properties: {
        spaceId: { type: "string" },
        slug: { type: "string" },
        deployTargets: {
          type: "array",
          items: { type: "string", enum: ["antigravity", "agents", "codex", "claude", "dsh"] },
        },
      },
    },
  },

  // --- App-only UI tools ---
  {
    name: "memloom_app_dashboard",
    description: "Load complete Memloom v5.0 Studio state.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        spaceId: { type: "string" },
        includeMutedSpaces: { type: "boolean" },
        query: { type: "string" },
        includeClosedTasks: { type: "boolean" },
        includeArchivedDocs: { type: "boolean" },
        includeSupersededFacts: { type: "boolean" },
        forceFresh: { type: "boolean" },
        ifNoneMatch: { type: "string" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_graph",
    description: "Build interactive Star-Graph nodes and edges.",
    inputSchema: {
      type: "object",
      properties: { project: { type: "string" }, maxNodes: { type: "number" } },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_fact_lineage",
    description: "Get complete bi-temporal evolution lineage & word diffs for a fact.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_doc_get",
    description: "Read a full knowledge note and backlinks.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_doc_status",
    description: "Set note status.",
    inputSchema: {
      type: "object",
      required: ["id", "status"],
      properties: { id: { type: "string" }, status: { type: "string", enum: ["active", "stale", "archived"] } },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_doc_delete",
    description: "Soft-delete note.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_runtime_update",
    description: "Edit/pin fact.",
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: {
        id: { type: "string" },
        content: { type: "string" },
        project: { type: "string" },
        spaceId: { type: "string" },
        tier: { type: "string", enum: ["L0", "L1", "L2", "L3"] },
        kind: { type: "string", enum: ["fact", "preference", "decision", "pitfall", "guardrail", "goal", "contact"] },
        validity: { type: "string", enum: ["active", "stale", "superseded"] },
        target: { type: "string", enum: ["memory", "user"] },
        anchors: { type: "array", items: { type: "string" } },
        importance: { type: "number" },
        pinned: { type: "boolean" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_runtime_delete",
    description: "Soft-delete fact.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_runtime_batch",
    description: "Batch pin, unpin, move tier, or soft-delete multiple facts in one pass.",
    inputSchema: {
      type: "object",
      required: ["ids", "op"],
      properties: {
        ids: { type: "array", items: { type: "string" } },
        op: { type: "string", enum: ["pin", "unpin", "tier", "delete"] },
        tier: { type: "string", enum: ["L0", "L1", "L2", "L3"] },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_fact_supersede",
    description: "Supersede fact.",
    inputSchema: {
      type: "object",
      required: ["oldId", "newContent"],
      properties: { oldId: { type: "string" }, newContent: { type: "string" }, reason: { type: "string" } },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_inbox_action",
    description: "Accept or dismiss inbox item(s).",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        id: { type: "string" },
        ids: { type: "array", items: { type: "string" } },
        action: { type: "string", enum: ["accept", "dismiss", "accept_all", "dismiss_all"] },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_task_update",
    description: "Update task.",
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: {
        id: { type: "string" },
        status: { type: "string", enum: ["todo", "in_progress", "blocked", "done", "cancelled"] },
        priority: { type: "string", enum: ["p0", "p1", "p2", "p3"] },
        nextStep: { type: "string" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_session_get",
    description: "Read session snapshot.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_settings_update",
    description: "Update settings.",
    inputSchema: {
      type: "object",
      properties: {
        locale: { type: "string", enum: ["auto", "zh-CN", "en"] },
        strategy: { type: "string", enum: ["layered", "compact", "manual"] },
        mainStrategy: { type: "string", enum: ["three-tier", "general"] },
        enhancements: { type: "object" },
        writePolicy: { type: "string", enum: ["smart_gate", "confirm_all", "auto", "readonly"] },
        tiers: { type: "object" },
        embedding: { type: "object" },
        recallQuality: { type: "object" },
        skillsEvolution: { type: "object" },
        excludedWorkspaces: { type: "array", items: { type: "string" } },
        contextBudgetChars: { type: "number" },
        privacy: { type: "object" },
        extractor: { type: "object" },
        llmWorker: { type: "object" },
        sync: { type: "object" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_agent_action",
    description: "Connect, disconnect, batch-repair, probe, smoke-test, doctor, or import history for an agent from the UI.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: {
          type: "string",
          enum: [
            "connect",
            "disconnect",
            "connect-all",
            "repair-all",
            "probe",
            "smoke",
            "doctor",
            "import-claude",
            "import-codex",
            "import-dsh",
            "import-mnemon",
          ],
        },
        agentId: { type: "string", enum: AGENT_ENUM },
        mode: { type: "string", enum: ["auto", "hook", "mcp"] },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_sync_action",
    description: "Save local credentials, test connection, preview remote 3-way diff, execute sync, or apply review ledger checkboxes.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: { type: "string", enum: ["save_credentials", "test", "check_remote", "sync", "review_plan_status", "review_plan_apply"] },
        direction: { type: "string", enum: ["both", "push", "pull"] },
        credentials: { type: "object" },
        planId: { type: "string" },
        status: { type: "string", enum: ["accepted", "rejected", "pending"] },
        selectedIndices: { type: "array", items: { type: "number" } },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_consolidate",
    description: "Run deduplication.",
    inputSchema: { type: "object", properties: { dryRun: { type: "boolean" }, archiveStaleDays: { type: "number" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_backup_restore",
    description: "Restore snapshot.",
    inputSchema: { type: "object", required: ["snapshotDir"], properties: { snapshotDir: { type: "string" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_space_action",
    description: "Manage Memory Spaces, recall switches, write policies, legacy isolation, and workspace bootstrap.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: { type: "string", enum: ["upsert", "toggle_recall", "set_policy", "isolate_legacy", "bootstrap"] },
        id: { type: "string" },
        name: { type: "string" },
        description: { type: "string" },
        kind: { type: "string", enum: ["persona", "project", "topic", "legacy"] },
        recallEnabled: { type: "boolean" },
        writePolicy: { type: "string", enum: ["smart_gate", "confirm_all", "auto", "readonly"] },
        workspacePath: { type: "string" },
        force: { type: "boolean" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_inspector",
    description: "Run Live Tiered Prompt Projection, 4-Signal Recall Debugger, Benchmark, LLM Connection Test, or Contradiction Scan.",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["simulate", "benchmark", "test_llm", "scan_contradictions"] },
        project: { type: "string" },
        spaceId: { type: "string" },
        query: { type: "string" },
        charBudget: { type: "number" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_sleep",
    description: "Run Sleep-Time Consolidation cycle.",
    inputSchema: {
      type: "object",
      properties: {
        dryRun: { type: "boolean" },
        archiveStaleDays: { type: "number" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_skill_action",
    description: "Manage Cross-Agent Skills, Versions, Trash, Evidence, Eval Backtesting, and Open Skill Market 2.0.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: {
          type: "string",
          enum: [
            "list",
            "read",
            "toggle",
            "save",
            "deploy",
            "crystallize",
            "versions",
            "rollback",
            "trash",
            "restore_trash",
            "market_search",
            "market_preview",
            "market_install",
            "market_add_source",
            "market_toggle_source",
            "market_remove_source",
            "market_refresh",
            "evidence_list",
            "evidence_pin",
            "evidence_delete",
            "evidence_to_eval_case",
            "eval_list",
            "eval_upsert_case",
            "eval_delete_case",
            "eval_run_skill",
            "adopt_draft",
          ],
        },
        id: { type: "string" },
        slug: { type: "string" },
        skillSlug: { type: "string" },
        name: { type: "string" },
        description: { type: "string" },
        body: { type: "string" },
        enabled: { type: "boolean" },
        pinned: { type: "boolean" },
        spaceId: { type: "string" },
        versionId: { type: "string" },
        trashId: { type: "string" },
        draftId: { type: "string" },
        trajectoryId: { type: "string" },
        caseId: { type: "string" },
        title: { type: "string" },
        prompt: { type: "string" },
        context: { type: "string" },
        requiresImage: { type: "boolean" },
        checks: { type: "array", items: { type: "object" } },
        stepNumbers: { type: "array", items: { type: "number" } },
        limit: { type: "number" },
        category: { type: "string" },
        query: { type: "string" },
        stateFilter: { type: "string" },
        sortBy: { type: "string" },
        page: { type: "number" },
        pageSize: { type: "number" },
        location: { type: "string" },
        item: { type: "object" },
        targets: { type: "array", items: { type: "string" } },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_anti_rot",
    description:
      "Code-Grounded Anti-Rot 2.0 Engine: scan file anchors + #symbol + Git churn, list alerts, self-heal drifted paths, acknowledge churn, or record negative recall feedback.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: { type: "string", enum: ["scan", "list", "heal", "heal_all", "ack", "ack_all", "feedback"] },
        workspacePath: { type: "string" },
        spaceId: { type: "string" },
        recordKind: { type: "string", enum: ["fact", "note"] },
        id: { type: "string" },
        reason: { type: "string" },
      },
    },
  },
  {
    name: "memloom_skill_evolve",
    description:
      "Dual-Engine Procedural Skill Evolution & Eval Backtester: propose suggestions/drafts, auto-draft via Background LLM, define EvalCases, run Baseline-vs-Candidate backtests, and safely adopt non-regressing SKILL.md updates.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: { type: "string", enum: ["suggest", "draft", "auto_draft", "upsert_case", "backtest", "adopt", "market_search", "market_install"] },
        action: { type: "string", enum: ["create", "improve"] },
        skillSlug: { type: "string" },
        suggestionId: { type: "string" },
        draftId: { type: "string" },
        summary: { type: "string" },
        reason: { type: "string" },
        proposedMarkdown: { type: "string" },
        confidence: { type: "number" },
        title: { type: "string" },
        prompt: { type: "string" },
        checks: { type: "array", items: { type: "object" } },
        query: { type: "string" },
        item: { type: "object" },
        deployTargets: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "memloom_pack_action",
    description:
      "Switch Storage Scope (`auto`, `global-mnemon`, `global-memloom`, `workspace`, `workspaces`, `custom`), configure Remote Memory Providers, or export/import standard dsh-mnemon `.zip` Packs.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: {
          type: "string",
          enum: [
            "inspect_scope",
            "switch_scope",
            "export_pack",
            "import_pack",
            "update_provider",
            "backfill_embeddings",
            "history_sync",
            "history_search",
            "history_read",
            "history_stats",
          ],
        },
        query: { type: "string" },
        id: { type: "number" },
        sourceDir: { type: "string" },
        redactSecrets: { type: "boolean" },
        caseSensitive: { type: "boolean" },
        limit: { type: "number" },
        scope: {
          type: "string",
          enum: ["auto", "global-memloom", "global-mnemon", "workspace", "workspaces", "custom"],
        },
        customPath: { type: "string" },
        workspacePath: { type: "string" },
        packScope: { type: "string", enum: ["full", "runtime", "documents", "memory-spaces"] },
        zipPath: { type: "string" },
        providerId: { type: "string", enum: ["mem0", "openviking", "hindsight", "supermemory"] },
        endpoint: { type: "string" },
        apiKey: { type: "string" },
        enabled: { type: "boolean" },
      },
    },
  },
  {
    name: "memloom_app_privacy_redact_all",
    description: "Redact secrets across vault.",
    inputSchema: { type: "object", properties: { redactPrivateIps: { type: "boolean" } } },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_version_action",
    description:
      "Lifecycle Center: inspect versions, check updates, sync shared runtime & installed plugins, install/uninstall platform plugins, configure auto-update policy, and safely uninstall integrations without touching user memories.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: {
          type: "string",
          enum: [
            "status",
            "check_remote",
            "sync_all",
            "install_plugin",
            "uninstall_plugin",
            "update_policy",
            "skip_version",
            "clear_skipped",
            "run_auto_update",
            "uninstall_preview",
            "uninstall_execute",
          ],
        },
        platform: { type: "string" },
        connectAgent: { type: "boolean" },
        keepConfig: { type: "boolean" },
        autoCheck: { type: "boolean" },
        autoSyncRuntime: { type: "boolean" },
        checkIntervalHours: { type: "number" },
        channel: { type: "string", enum: ["stable", "next"] },
        version: { type: "string" },
        force: { type: "boolean" },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "memloom_app_extension_action",
    description: "Manage lightweight custom user extensions in extensions.json and rebuild Composition Board state.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        op: { type: "string", enum: ["list", "upsert", "toggle", "remove"] },
        id: { type: "string" },
        name: { type: "string" },
        kind: { type: "string", enum: ["provider", "market", "rule"] },
        endpointOrPath: { type: "string" },
        description: { type: "string" },
        enabled: { type: "boolean" },
      },
    },
    _meta: APP_ONLY_META,
  },
];

export function asText(value: unknown) {
  return {
    content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
  };
}

export function asStructured(summaryText: string, structured: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: summaryText }],
    structuredContent: structured,
  };
}

function verifyWorkbenchIntegrity(htmlPath: string, htmlContent: string): void {
  if (process.env.MEMLOOM_SKIP_INTEGRITY_CHECK === "1") return;
  const manifestPath = path.join(path.dirname(htmlPath), "integrity.json");
  if (!fs.existsSync(manifestPath)) return;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      files?: Record<string, { sha256?: string }>;
    };
    const expected = manifest.files?.[path.basename(htmlPath)]?.sha256;
    if (typeof expected !== "string" || !/^[0-9a-f]{64}$/i.test(expected)) return;
    const actual = sha256(Buffer.from(htmlContent, "utf8"));
    if (actual.toLowerCase() !== expected.toLowerCase()) {
      throw new Error(
        `Memloom Studio integrity verification failed for ${path.basename(htmlPath)}; rebuild or reinstall the package.`,
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("integrity verification failed")) {
      throw err;
    }
  }
}

export function loadWorkbenchHtml(): string {
  const override = process.env.MEMLOOM_APP_HTML?.trim();
  if (override && fs.existsSync(override)) {
    const content = fs.readFileSync(override, "utf8");
    verifyWorkbenchIntegrity(override, content);
    return content;
  }
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(__dirname, "..", "ui", "workbench.html"),
    path.resolve(__dirname, "ui", "workbench.html"),
    path.resolve(__dirname, "..", "..", "dist", "ui", "workbench.html"),
    path.resolve(__dirname, "..", "..", "..", "dist", "ui", "workbench.html"),
    path.resolve(__dirname, "workbench.html"),
    path.resolve(__dirname, "..", "assets", "workbench.html"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, "utf8");
      verifyWorkbenchIntegrity(p, content);
      return content;
    }
  }
  throw new Error("Workbench HTML bundle not found. Run 'npm run build' first.");
}

export type DashboardCacheBucket =
  | "agents"
  | "skills"
  | "versions"
  | "consolidate"
  | "composition"
  | "storageScope"
  | "graph"
  | "entities"
  | "backups"
  | "skillCandidates"
  | "tierStats"
  | "spaces"
  | "antiRot"
  | "auditBundle"
  | "skillLedgerBundle"
  | "projectionPreview"
  | "statusTimeline"
  | "storeSnapshot";

export interface DashboardSectionCache {
  getOrCompute<T>(bucket: DashboardCacheBucket, signature: string, ttlMs: number, compute: () => T, forceFresh?: boolean): T;
  invalidate(buckets?: DashboardCacheBucket[]): void;
  invalidateAll(): void;
  getEpoch(): number;
}

export function createDashboardCache(): DashboardSectionCache {
  const entries = new Map<DashboardCacheBucket, { ts: number; sig: string; value: unknown }>();
  let epoch = 1;
  return {
    getOrCompute<T>(bucket: DashboardCacheBucket, signature: string, ttlMs: number, compute: () => T, forceFresh?: boolean): T {
      const now = Date.now();
      if (!forceFresh) {
        const hit = entries.get(bucket);
        if (hit && hit.sig === signature && now - hit.ts < ttlMs) {
          return hit.value as T;
        }
      }
      const value = compute();
      entries.set(bucket, { ts: now, sig: signature, value });
      return value;
    },
    invalidate(buckets?: DashboardCacheBucket[]) {
      epoch++;
      if (!buckets || buckets.length === 0) {
        entries.clear();
        return;
      }
      for (const b of buckets) entries.delete(b);
      // Derived runtime/vault buckets always refresh when any related slice mutates.
      if (buckets.includes("consolidate")) {
        for (const dep of [
          "storeSnapshot",
          "tierStats",
          "spaces",
          "antiRot",
          "projectionPreview",
          "statusTimeline",
          "auditBundle",
        ] as DashboardCacheBucket[]) {
          entries.delete(dep);
        }
      }
      if (buckets.includes("skills")) {
        entries.delete("skillLedgerBundle");
        entries.delete("skillCandidates");
      }
      if (buckets.includes("agents")) {
        entries.delete("auditBundle");
      }
    },
    invalidateAll() {
      epoch++;
      entries.clear();
    },
    getEpoch() {
      return epoch;
    },
  };
}

function statSig(filePath: string): string {
  try {
    const st = fs.statSync(filePath);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return "0";
  }
}

function computeStoreStatSig(engine: MemloomEngine): string {
  const rec = engine.paths.recordsDir;
  const parts = [
    statSig(engine.paths.runtimeJsonPath),
    statSig(engine.paths.documentsIndexPath),
    statSig(engine.paths.settingsPath),
    statSig(engine.paths.spacesRegistryPath),
    statSig(path.join(rec, "facts")),
    statSig(path.join(rec, "notes")),
    statSig(path.join(rec, "tasks")),
    statSig(path.join(rec, "sessions")),
    statSig(path.join(rec, "inbox")),
    statSig(path.join(rec, "spaces")),
  ];
  try {
    const oplogFiles = fs.readdirSync(engine.repo.oplogDir).filter((f) => f.endsWith(".jsonl")).sort();
    for (const f of oplogFiles.slice(-3)) {
      parts.push(`${f}=${statSig(path.join(engine.repo.oplogDir, f))}`);
    }
  } catch {
    // ignore missing oplog dir
  }
  return parts.join("|");
}

export function computeDashboardVersion(
  engine: MemloomEngine,
  options: {
    project?: string;
    spaceId?: string;
    query?: string;
    includeClosedTasks?: boolean;
    epoch?: number;
  } = {},
): string {
  const parts: string[] = [
    String(options.epoch ?? 0),
    engine.paths.home,
    options.project || "",
    options.spaceId || "",
    options.query || "",
    options.includeClosedTasks ? "1" : "0",
    statSig(engine.paths.runtimeJsonPath),
    statSig(engine.paths.documentsIndexPath),
    statSig(engine.paths.settingsPath),
    statSig(engine.paths.turnAuditPath),
    statSig(engine.skills.ledger.ledgerPath),
    computeStoreStatSig(engine),
  ];
  try {
    const oplogFiles = fs.readdirSync(engine.repo.oplogDir).filter((f) => f.endsWith(".jsonl")).sort();
    for (const f of oplogFiles.slice(-3)) {
      parts.push(`${f}=${statSig(path.join(engine.repo.oplogDir, f))}`);
    }
  } catch {
    // ignore missing oplog dir
  }
  return sha256(parts.join("|")).slice(0, 16);
}

function computeStoreSnapshot(engine: MemloomEngine) {
  const allTasks = engine.tasks.list();
  const allDocs = engine.docs.list();
  const allFacts = engine.runtime.list({ includeInactive: true });
  const allSessions = engine.sessions.list();
  const inbox = engine.inbox.list({ status: "pending", limit: 50 });
  const dMap = new Map<
    string,
    { name: string; facts: number; notes: number; openTasks: number; sessions: number; lastUpdatedAt: string }
  >();
  const touch = (raw?: string, ts?: string) => {
    const name = raw || "personal";
    let entry = dMap.get(name);
    if (!entry) {
      entry = { name, facts: 0, notes: 0, openTasks: 0, sessions: 0, lastUpdatedAt: ts || "" };
      dMap.set(name, entry);
    }
    if (ts && ts > entry.lastUpdatedAt) entry.lastUpdatedAt = ts;
    return entry;
  };
  for (const f of allFacts) {
    if (f.validity !== "superseded") touch(f.project, f.updatedAt).facts++;
  }
  for (const d of allDocs) {
    if (d.status !== "archived") touch(d.project, d.updatedAt).notes++;
  }
  for (const tk of allTasks) {
    if (tk.status === "todo" || tk.status === "in_progress" || tk.status === "blocked") {
      touch(tk.project, tk.updatedAt).openTasks++;
    }
  }
  for (const s of allSessions) touch(s.project, s.updatedAt).sessions++;
  const domains = Array.from(dMap.values()).sort((a, b) => b.lastUpdatedAt.localeCompare(a.lastUpdatedAt));
  return { allTasks, allDocs, allFacts, allSessions, inbox, domains };
}

export function buildDashboardPayload(
  engine: MemloomEngine,
  options: {
    project?: string;
    spaceId?: string;
    workspacePath?: string;
    includeMutedSpaces?: boolean;
    query?: string;
    includeClosedTasks?: boolean;
    includeArchivedDocs?: boolean;
    includeSupersededFacts?: boolean;
    cache?: DashboardSectionCache;
    forceFresh?: boolean;
  } = {},
): Record<string, unknown> {
  const settings = engine.settings.get();
  const project = options.project?.trim() || undefined;
  const spaceFilter = options.spaceId?.trim() || undefined;
  const includeMuted = Boolean(options.includeMutedSpaces || spaceFilter);
  const query = options.query?.trim().toLowerCase() || "";
  const cache = options.cache;
  const forceFresh = Boolean(options.forceFresh);

  const allowSpace = (sp?: string): boolean => {
    if (spaceFilter) return (sp || "personal") === spaceFilter;
    if (includeMuted) return true;
    return engine.spaces.isRecallEnabled(sp || "personal");
  };

  // Single-pass snapshot cached on filesystem mtime/size signatures (>50x warm dashboard speedup)
  const storeSig = `${engine.paths.home}:${computeStoreStatSig(engine)}`;
  const storeSnapshot = cache
    ? cache.getOrCompute("storeSnapshot", storeSig, 10_000, () => computeStoreSnapshot(engine), forceFresh)
    : computeStoreSnapshot(engine);
  const { allTasks, allDocs, allFacts, allSessions, inbox, domains } = storeSnapshot;

  const baseVaultSig = `${storeSig}:${allFacts.length}:${allDocs.length}:${allTasks.length}:${allSessions.length}`;
  const statusTimeline = cache
    ? cache.getOrCompute(
        "statusTimeline",
        `${baseVaultSig}:${project || ""}`,
        8_000,
        () => ({ status: engine.getStatus(), timeline: engine.getTimeline({ project, limit: 60 }) }),
        forceFresh,
      )
    : { status: engine.getStatus(), timeline: engine.getTimeline({ project, limit: 60 }) };
  const status = statusTimeline.status;

  const targetProj = project ? normalizeProjectKey(project) : "";
  const targetSpace = spaceFilter ? normalizeProjectKey(spaceFilter) : "";

  let tasks = allTasks
    .filter((t) => {
      if (!options.includeClosedTasks && t.status !== "todo" && t.status !== "in_progress" && t.status !== "blocked") {
        return false;
      }
      if (targetProj) {
        const matchProj =
          normalizeProjectKey(t.project) === targetProj ||
          (t.workspacePath && normalizeProjectKey(t.workspacePath) === targetProj);
        if (!matchProj) return false;
      }
      return allowSpace(t.project);
    })
    .slice(0, 120);

  let docs = allDocs
    .filter((d) => {
      if (targetSpace && normalizeProjectKey(d.spaceId || d.domain) !== targetSpace) return false;
      if (targetProj) {
        const matchDoc =
          normalizeProjectKey(d.domain) === targetProj ||
          d.title.toLowerCase().includes(targetProj) ||
          d.tags.some((tg) => tg.toLowerCase() === targetProj) ||
          d.sourcePaths.some((p) => p.toLowerCase().includes(targetProj));
        if (!matchDoc) return false;
      }
      return allowSpace(d.spaceId || d.project);
    })
    .slice(0, 140);

  let facts = allFacts
    .filter((f) => {
      if (targetSpace && normalizeProjectKey(f.spaceId || f.domain) !== targetSpace) return false;
      if (targetProj) {
        const matchFact =
          f.domain === "personal" ||
          f.domain === targetProj ||
          f.content.toLowerCase().includes(targetProj) ||
          f.anchors.some((a) => a.toLowerCase().includes(targetProj));
        if (!matchFact) return false;
      }
      return allowSpace(f.spaceId || f.project);
    })
    .slice(0, 160);

  let sessions = allSessions
    .filter((s) => {
      if (targetProj) {
        const matchSess =
          normalizeProjectKey(s.project) === targetProj ||
          (s.workspacePath && normalizeProjectKey(s.workspacePath) === targetProj);
        if (!matchSess) return false;
      }
      return allowSpace(s.project);
    })
    .slice(0, 60);

  if (query) {
    const hits = engine.search.search(query, { project, limit: 80, recordHit: false });
    const byKind = {
      document: new Set(hits.filter((h) => h.kind === "document").map((h) => h.id)),
      runtime: new Set(hits.filter((h) => h.kind === "runtime").map((h) => h.id)),
      task: new Set(hits.filter((h) => h.kind === "task").map((h) => h.id)),
      session: new Set(hits.filter((h) => h.kind === "session").map((h) => h.id)),
    };
    tasks = tasks.filter(
      (t) => byKind.task.has(t.id) || t.title.toLowerCase().includes(query) || t.description.toLowerCase().includes(query),
    );
    docs = docs.filter(
      (d) => byKind.document.has(d.id) || d.title.toLowerCase().includes(query) || d.description.toLowerCase().includes(query),
    );
    facts = facts.filter((f) => byKind.runtime.has(f.id) || f.content.toLowerCase().includes(query));
    sessions = sessions.filter(
      (s) => byKind.session.has(s.id) || s.title.toLowerCase().includes(query) || s.summary.toLowerCase().includes(query),
    );
  }

  const timeline = statusTimeline.timeline;
  const lastAuditId = engine.audit.list(1)[0]?.id || "";
  const agentPair = cache
    ? cache.getOrCompute(
        "agents",
        `${engine.paths.home}:${lastAuditId}`,
        10_000,
        () => ({ agents: engine.detectAgents(), doctor: engine.getAgentEffectiveness() }),
        forceFresh,
      )
    : { agents: engine.detectAgents(), doctor: engine.getAgentEffectiveness() };
  const { agents, doctor } = agentPair;
  const graphSig = `${baseVaultSig}:${project || ""}`;
  const graph = cache
    ? cache.getOrCompute("graph", graphSig, 15_000, () => engine.buildGraph({ project, maxNodes: 110 }), forceFresh)
    : engine.buildGraph({ project, maxNodes: 110 });
  const credentialsPresence = engine.sync.credentials.getPresence();
  const embeddingApiKeyConfigured = engine.embeddings.hasConfiguredApiKey(settings.embedding);
  const llmStatus = engine.llm.getStatusView();
  const backgroundQueue = engine.queue.getStatus();
  const backups = cache
    ? cache.getOrCompute("backups", engine.paths.home, 15_000, () => engine.backup.listSnapshots().slice(0, 15), forceFresh)
    : engine.backup.listSnapshots().slice(0, 15);
  const vaultSig = `${engine.paths.home}:${allFacts.length}:${allDocs.length}:${allFacts[0]?.updatedAt || ""}:${allDocs[0]?.updatedAt || ""}`;
  const consolidatePreview = cache
    ? cache.getOrCompute("consolidate", vaultSig, 20_000, () => engine.consolidate({ dryRun: true }), forceFresh)
    : engine.consolidate({ dryRun: true });
  const tierStats = cache
    ? cache.getOrCompute("tierStats", `${baseVaultSig}:${project || ""}`, 10_000, () => engine.compiler.getTierStats(project), forceFresh)
    : engine.compiler.getTierStats(project);
  const spaces = cache
    ? cache.getOrCompute("spaces", baseVaultSig, 10_000, () => engine.spaces.listWithStats(), forceFresh)
    : engine.spaces.listWithStats();
  const entSig = `${vaultSig}:${spaceFilter || ""}:${project || ""}:${includeMuted ? 1 : 0}`;
  const entities = cache
    ? cache.getOrCompute(
        "entities",
        entSig,
        15_000,
        () => engine.extractEntities({ spaceId: spaceFilter || project, includeMutedSpaces: includeMuted, limit: 60 }),
        forceFresh,
      )
    : engine.extractEntities({ spaceId: spaceFilter || project, includeMutedSpaces: includeMuted, limit: 60 });
  const skills = cache
    ? cache.getOrCompute("skills", engine.paths.home, 10_000, () => engine.skills.listSkills(), forceFresh)
    : engine.skills.listSkills();
  const skillCandSig = `${vaultSig}:${spaces.length}`;
  const skillCandidates = cache
    ? cache.getOrCompute(
        "skillCandidates",
        skillCandSig,
        15_000,
        () => engine.skills.listEvolutionCandidates(engine.docs, engine.runtime, engine.spaces),
        forceFresh,
      )
    : engine.skills.listEvolutionCandidates(engine.docs, engine.runtime, engine.spaces);
  const vitality = Object.fromEntries(engine.search.getVitalityCounts());
  const storageScope = cache
    ? cache.getOrCompute("storageScope", engine.paths.home, 15_000, () => inspectStorageScope(), forceFresh)
    : inspectStorageScope();
  const antiRotAlerts = cache
    ? cache.getOrCompute(
        "antiRot",
        `${baseVaultSig}:${spaceFilter || project || ""}`,
        10_000,
        () => engine.antiRot.listAlerts(spaceFilter || project),
        forceFresh,
      )
    : engine.antiRot.listAlerts(spaceFilter || project);
  const auditBundle = cache
    ? cache.getOrCompute(
        "auditBundle",
        `${engine.paths.home}:${lastAuditId}:${spaceFilter || project || ""}`,
        5_000,
        () => ({
          turnAudit: engine.audit.list(80, spaceFilter || project),
          auditStats: engine.audit.summarize(spaceFilter || project),
        }),
        forceFresh,
      )
    : {
        turnAudit: engine.audit.list(80, spaceFilter || project),
        auditStats: engine.audit.summarize(spaceFilter || project),
      };
  const { turnAudit, auditStats } = auditBundle;
  const providers = engine.providers.listProviders();
  const skillLedgerBundle = cache
    ? cache.getOrCompute(
        "skillLedgerBundle",
        `${engine.paths.home}:${statSig(engine.skills.ledger.ledgerPath)}:${statSig(engine.paths.reviewLedgerPath)}:${statSig(engine.skills.market.registriesPath)}`,
        10_000,
        () => ({
          reviewPlans: engine.reviewLedger.listPlans(false),
          skillLedger: engine.skills.ledger.readLedger(),
          skillTrash: engine.skills.ledger.listTrash(),
          trajectoriesCount: engine.skills.ledger.listTrajectories().length,
          marketSources: engine.skills.market.listSources(),
        }),
        forceFresh,
      )
    : {
        reviewPlans: engine.reviewLedger.listPlans(false),
        skillLedger: engine.skills.ledger.readLedger(),
        skillTrash: engine.skills.ledger.listTrash(),
        trajectoriesCount: engine.skills.ledger.listTrajectories().length,
        marketSources: engine.skills.market.listSources(),
      };
  const { reviewPlans, skillLedger, skillTrash, trajectoriesCount, marketSources } = skillLedgerBundle;
  const versionSummary = cache
    ? cache.getOrCompute("versions", engine.paths.home, 20_000, () => summarizeVersionsFast(engine), forceFresh)
    : summarizeVersionsFast(engine);
  const compSig = `${engine.paths.home}:${options.workspacePath || ""}:${settings.mainStrategy || ""}:${settings.recallQuality?.policy || ""}:${skills.length}:${providers.length}`;
  const composition = cache
    ? cache.getOrCompute(
        "composition",
        compSig,
        10_000,
        () => buildCompositionSnapshot(engine, options.workspacePath),
        forceFresh,
      )
    : buildCompositionSnapshot(engine, options.workspacePath);
  const teamPackRaw = options.workspacePath ? loadWorkspaceTeamPack(options.workspacePath) : null;
  const teamPack = teamPackRaw
    ? {
        teamDir: teamPackRaw.teamDir,
        factsCount: teamPackRaw.facts.length,
        docsCount: teamPackRaw.docs.length,
        loadedFiles: teamPackRaw.loadedFiles,
      }
    : null;
  const projSig = `${baseVaultSig}:${project || ""}:${options.workspacePath || ""}:${query}:${settings.contextBudgetChars}`;
  const projectionPreview = cache
    ? cache.getOrCompute(
        "projectionPreview",
        projSig,
        10_000,
        () =>
          engine.compileView({
            project,
            workspacePath: options.workspacePath,
            query: query || undefined,
            charBudget: settings.contextBudgetChars,
          }),
        forceFresh,
      )
    : engine.compileView({
        project,
        workspacePath: options.workspacePath,
        query: query || undefined,
        charBudget: settings.contextBudgetChars,
      });

  const dashboardVersion = computeDashboardVersion(engine, {
    project,
    spaceId: spaceFilter,
    query: query || undefined,
    includeClosedTasks: Boolean(options.includeClosedTasks),
    epoch: cache?.getEpoch() ?? 0,
  });

  return {
    dashboardVersion,
    status,
    settings,
    storageScope,
    antiRotAlerts,
    turnAudit,
    auditStats,
    providers,
    reviewPlans,
    skillLedger,
    skillTrash,
    trajectoriesCount,
    marketSources,
    versionSummary,
    composition,
    embeddingApiKeyConfigured,
    llmStatus,
    backgroundQueue,
    teamPack,
    tierStats,
    spaces,
    entities,
    skills,
    skillCandidates,
    vitality,
    projectionPreview,
    credentialsPresence,
    project,
    spaceId: spaceFilter,
    query: query || undefined,
    graph,
    inbox,
    domains,
    facts,
    docs,
    tasks,
    sessions,
    timeline,
    agents,
    doctor,
    backups,
    consolidatePreview,
  };
}

export interface MemloomToolResult {
  isError?: boolean;
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
}

export interface MemloomToolDispatcher {
  getEngine(): MemloomEngine;
  setEngine(next: MemloomEngine): void;
  listTools(): Tool[];
  callTool(name: string, rawArgs?: Record<string, unknown>): Promise<MemloomToolResult>;
}

export function createMemloomDispatcher(options?: {
  engine?: MemloomEngine;
  vaultHome?: string;
  workspacePath?: string;
  getHostUiContext?: () => HostUiContext;
  defaultSourceAgent?: string;
  defaultChannel?: AuditChannel;
  getSourceAgent?: () => string | undefined;
  exposeAppOnlyTools?: boolean;
}): MemloomToolDispatcher {
  let engine = options?.engine ?? new MemloomEngine(options?.vaultHome, options?.workspacePath);
  const dashCache = createDashboardCache();
  const defaultChannel: AuditChannel = options?.defaultChannel ?? "mcp";

  const isAppOnlyTool = (tool: Tool): boolean => {
    const meta = (tool as { _meta?: { ui?: { visibility?: unknown } } })._meta;
    return Array.isArray(meta?.ui?.visibility) && meta.ui.visibility.includes("app");
  };

  const resolveCallSourceAgent = (args: Record<string, unknown>): string => {
    if (typeof args.sourceAgent === "string" && args.sourceAgent.trim()) {
      return normalizeSourceAgent(args.sourceAgent) || args.sourceAgent.trim();
    }
    const dynamicHost = normalizeSourceAgent(options?.getSourceAgent?.());
    if (dynamicHost) return dynamicHost;
    const defaultHost = normalizeSourceAgent(options?.defaultSourceAgent);
    if (defaultHost) return defaultHost;
    const clientName = normalizeSourceAgent(options?.getHostUiContext?.()?.clientInfo?.name);
    if (clientName) return clientName;
    const envHost = normalizeSourceAgent(process.env.MEMLOOM_SOURCE_AGENT);
    if (envHost) return envHost;
    return defaultChannel === "studio" ? "studio" : "mcp";
  };

  const recordToolAudit = (input: {
    operation: MemoryReceipt["operation"];
    targetSpace?: string;
    tier?: MemoryTier;
    recordId?: string;
    summary: string;
    redactedCount?: number;
    spilledCount?: number;
    hitCount?: number;
    hitIds?: string[];
    sourceAgent: string;
    toolName: string;
    startedAt: number;
    ok?: boolean;
  }): void => {
    try {
      engine.audit.record({
        operation: input.operation,
        targetSpace: normalizeProjectKey(input.targetSpace),
        tier: input.tier,
        recordId: input.recordId,
        summary: input.summary,
        redactedCount: input.redactedCount,
        spilledCount: input.spilledCount,
        hitCount: input.hitCount,
        hitIds: input.hitIds,
        sourceAgent: input.sourceAgent,
        toolName: input.toolName,
        channel: defaultChannel,
        durationMs: Math.max(0, Date.now() - input.startedAt),
        ok: input.ok ?? true,
      });
    } catch {
      // Audit logging is strictly non-blocking
    }
  };

  return {
    getEngine: () => engine,
    setEngine: (next: MemloomEngine) => {
      engine.queue.stop();
      engine = next;
      dashCache.invalidateAll();
    },
    listTools: () => {
      if (options?.exposeAppOnlyTools === true) return TOOLS;
      if (options?.exposeAppOnlyTools === false) {
        return TOOLS.filter((t) => !isAppOnlyTool(t));
      }
      if (options?.getHostUiContext) {
        const support = detectHostUiSupport(options.getHostUiContext());
        if (!support.supportsEmbeddedUi) {
          return TOOLS.filter((t) => !isAppOnlyTool(t));
        }
      }
      return TOOLS;
    },
    async callTool(name: string, rawArgs: Record<string, unknown> = {}): Promise<MemloomToolResult> {
      const args = rawArgs ?? {};
      const startedAt = Date.now();
      const sourceAgent = resolveCallSourceAgent(args);
      try {
        switch (name) {
          case "memloom_open_workbench": {
            const initialTab = normalizeStudioTab(typeof args.tab === "string" ? args.tab : undefined);
            const rawMode = args.mode;
            const mode = rawMode === "browser" || rawMode === "embedded" ? rawMode : "auto";
            const hostCtx = options?.getHostUiContext?.();
            const hostSupport = hostCtx ? detectHostUiSupport(hostCtx) : undefined;
            const shouldLaunchBrowser =
              mode === "browser" || (mode === "auto" && Boolean(hostSupport && !hostSupport.supportsEmbeddedUi));

            const studio = shouldLaunchBrowser
              ? await ensureStudioServer({
                  vaultHome: engine.paths.home,
                  workspacePath: options?.workspacePath,
                  tab: initialTab,
                  openBrowser: args.openBrowser !== false,
                })
              : undefined;

            recordToolAudit({
              operation: "open_workbench",
              targetSpace: typeof args.project === "string" ? args.project : undefined,
              summary: studio
                ? `Opened Web Studio (${initialTab || "default"}) at ${studio.targetUrl}`
                : `Opened embedded Studio (${initialTab || "default"})`,
              sourceAgent,
              toolName: name,
              startedAt,
            });

            const payload = buildDashboardPayload(engine, {
              project: typeof args.project === "string" ? args.project : undefined,
              workspacePath: options?.workspacePath,
              query: typeof args.query === "string" ? args.query : undefined,
              cache: dashCache,
              forceFresh: Boolean(args.forceFresh),
            });
            const st = payload.status as {
              pendingInbox: number;
              activeDocuments: number;
              runtimeMemories: number;
              openTasks: number;
              sessions: number;
            };

            if (studio) {
              const enriched: Record<string, unknown> = {
                ...payload,
                ...(initialTab ? { initialTab } : {}),
                studio: {
                  mode: "browser",
                  url: studio.url,
                  authenticatedUrl: studio.authenticatedUrl,
                  targetUrl: studio.targetUrl,
                  port: studio.port,
                  pid: studio.pid,
                  reused: studio.reused,
                  browserOpened: studio.browserOpened,
                  hostReason: hostSupport?.reason ?? "explicit-browser",
                },
              };
              const launchNote = studio.browserOpened
                ? "Opened in your default browser."
                : "Browser auto-open skipped or headless; open the URL directly or run `memloom studio`.";
              return asStructured(
                `Memloom Web Studio ready at: ${studio.targetUrl}\n${launchNote}\nSummary: ${st.pendingInbox} inbox, ${st.runtimeMemories} facts, ${st.activeDocuments} notes, ${st.openTasks} open tasks, ${st.sessions} sessions.`,
                enriched,
              );
            }

            const enriched: Record<string, unknown> = {
              ...payload,
              ...(initialTab ? { initialTab } : {}),
              studio: {
                mode: "embedded",
                hostReason: hostSupport?.reason ?? "direct-call",
              },
            };
            return asStructured(
              `Opened Memloom Studio v5.0: ${st.pendingInbox} inbox, ${st.runtimeMemories} facts, ${st.activeDocuments} notes, ${st.openTasks} open tasks, ${st.sessions} sessions.`,
              enriched,
            );
          }

          case "memloom_app_dashboard": {
            const dashOpts = {
              project: typeof args.project === "string" ? args.project : undefined,
              spaceId: typeof args.spaceId === "string" ? args.spaceId : undefined,
              workspacePath: options?.workspacePath,
              includeMutedSpaces: Boolean(args.includeMutedSpaces),
              query: typeof args.query === "string" ? args.query : undefined,
              includeClosedTasks: Boolean(args.includeClosedTasks),
              includeArchivedDocs: true,
              includeSupersededFacts: true,
              cache: dashCache,
              forceFresh: Boolean(args.forceFresh),
            };
            const currentVersion = computeDashboardVersion(engine, {
              project: dashOpts.project,
              spaceId: dashOpts.spaceId,
              query: dashOpts.query?.trim().toLowerCase() || undefined,
              includeClosedTasks: dashOpts.includeClosedTasks,
              epoch: dashCache.getEpoch(),
            });
            if (
              !dashOpts.forceFresh &&
              typeof args.ifNoneMatch === "string" &&
              args.ifNoneMatch &&
              args.ifNoneMatch === currentVersion
            ) {
              return asStructured("Dashboard unchanged.", {
                unchanged: true,
                dashboardVersion: currentVersion,
              });
            }
            const payload = buildDashboardPayload(engine, dashOpts);
            return asStructured("Dashboard v5.0 loaded.", payload);
          }

          case "memloom_bootstrap": {
            const rep = engine.bootstrapWorkspace(String(args.workspacePath || ""), {
              spaceId: typeof args.spaceId === "string" ? args.spaceId : undefined,
              force: Boolean(args.force),
            });
            dashCache.invalidate(["consolidate", "composition"]);
            return asStructured(
              `Bootstrapped workspace '${rep.spaceId}': ${rep.factsCreated} facts, ${rep.notesCreated} notes.`,
              rep as unknown as Record<string, unknown>,
            );
          }

          case "memloom_sleep":
          case "memloom_app_sleep": {
            const dryRun = Boolean(args.dryRun);
            const archiveStaleDays = typeof args.archiveStaleDays === "number" ? args.archiveStaleDays : undefined;
            if (!dryRun) {
              const rep = await engine.runSleepConsolidationAsync({ dryRun: false, archiveStaleDays });
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured(
                `Sleep consolidation (applied): spilled ${rep.spilledL1ToL2}, promoted ${rep.promotedL2ToL1}, digests ${rep.synthesizedDigestNotes.length}, contradiction plans ${rep.contradictionPlansCreated}.`,
                rep as unknown as Record<string, unknown>,
              );
            }
            const rep = engine.runSleepConsolidation({ dryRun: true, archiveStaleDays });
            return asStructured(
              `Sleep consolidation (preview): spilled ${rep.spilledL1ToL2}, promoted ${rep.promotedL2ToL1}, digests ${rep.synthesizedDigestNotes.length}.`,
              rep as unknown as Record<string, unknown>,
            );
          }

          case "memloom_skill_crystallize": {
            const res = engine.skills.crystallizeFromSpace(String(args.spaceId || ""), engine.docs, engine.runtime, {
              slug: typeof args.slug === "string" ? args.slug : undefined,
              deployTargets: Array.isArray(args.deployTargets)
                ? (args.deployTargets.map(String) as Array<Exclude<SkillEcosystem, "memloom">>)
                : undefined,
            });
            dashCache.invalidate(["skills", "composition"]);
            return asStructured(`Crystallized skill '${res.skill.slug}'`, {
              skill: res.skill,
              deployed: res.deployed,
            });
          }

          case "memloom_app_space_action": {
            const op = String(args.op || "");
            if (op === "upsert") {
              const sp = engine.spaces.upsert({
                id: typeof args.id === "string" ? args.id : undefined,
                name: String(args.name || args.id || "space"),
                description: typeof args.description === "string" ? args.description : undefined,
                kind: typeof args.kind === "string" ? (args.kind as MemorySpaceKind) : undefined,
                recallEnabled: typeof args.recallEnabled === "boolean" ? args.recallEnabled : undefined,
                writePolicy: typeof args.writePolicy === "string" ? (args.writePolicy as WriteGatePolicy) : undefined,
                workspacePath: typeof args.workspacePath === "string" ? args.workspacePath : undefined,
              });
              dashCache.invalidate(["composition"]);
              return asStructured("Space saved", { space: sp, spaces: engine.spaces.listWithStats() });
            }
            if (op === "toggle_recall") {
              const sp = engine.spaces.setRecall(String(args.id || ""), Boolean(args.recallEnabled));
              dashCache.invalidate(["composition"]);
              return asStructured("Recall switch updated", { space: sp, spaces: engine.spaces.listWithStats() });
            }
            if (op === "set_policy") {
              const sp = engine.spaces.setWritePolicy(String(args.id || ""), String(args.writePolicy) as WriteGatePolicy);
              dashCache.invalidate(["composition"]);
              return asStructured("Write policy updated", { space: sp, spaces: engine.spaces.listWithStats() });
            }
            if (op === "isolate_legacy") {
              const rep = engine.isolateLegacyData();
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured("Isolated legacy records", rep as unknown as Record<string, unknown>);
            }
            if (op === "cleanup_ephemeral") {
              const dryRun = Boolean(args.dryRun);
              const rep = engine.spaces.cleanupEphemeralSpaces({ dryRun });
              if (!dryRun && rep.cleanedSpaces.length > 0) {
                engine.search.rebuildIndex();
              }
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured("Cleaned ephemeral spaces", rep as unknown as Record<string, unknown>);
            }
            if (op === "bootstrap") {
              const rep = engine.bootstrapWorkspace(String(args.workspacePath || ""), {
                spaceId: typeof args.id === "string" ? args.id : undefined,
                force: Boolean(args.force),
              });
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured("Workspace bootstrapped", rep as unknown as Record<string, unknown>);
            }
            throw new Error(`Unknown space op: ${op}`);
          }

          case "memloom_app_inspector": {
            const op = String(args.op || "simulate");
            if (op === "diagnostics") {
              const limit = typeof args.limit === "number" && args.limit > 0 ? Math.min(200, Math.floor(args.limit)) : 80;
              const entries = engine.diagnostics.list(limit);
              return asStructured(`Loaded ${entries.length} diagnostic entry(s)`, { entries });
            }
            if (op === "detect_ollama") {
              const detected = await detectLocalEmbedding({
                endpoint: typeof args.endpoint === "string" ? args.endpoint : undefined,
              });
              return asStructured(detected.reason, detected as unknown as Record<string, unknown>);
            }
            if (op === "benchmark") {
              const rep = await runRecallBenchmark();
              return asStructured(
                `Benchmark: Precision@3=${rep.metrics.strictV1.precisionAt3}, MRR=${rep.metrics.strictV1.mrr}, NoiseReject=${rep.metrics.strictV1.noiseRejectionRate}`,
                rep as unknown as Record<string, unknown>,
              );
            }
            if (op === "test_llm") {
              const res = await engine.llm.testConnection();
              return asStructured(res.detail, res as unknown as Record<string, unknown>);
            }
            if (op === "scan_contradictions") {
              const spaceId = typeof args.spaceId === "string" && args.spaceId.trim() ? args.spaceId.trim() : undefined;
              const rep = await engine.detectContradictions(spaceId);
              return asStructured(
                `Contradiction scan: ${rep.conflicts.length} conflict(s) across ${rep.scannedCount} active facts`,
                rep as unknown as Record<string, unknown>,
              );
            }

            const project = typeof args.project === "string" && args.project.trim() ? args.project.trim() : undefined;
            const query = typeof args.query === "string" ? args.query.trim() : "";
            const charBudget =
              typeof args.charBudget === "number" ? args.charBudget : engine.settings.get().contextBudgetChars;
            const view = engine.compileView({
              project,
              workspacePath: options?.workspacePath,
              query: query || undefined,
              charBudget,
            });
            const searchHits = query
              ? engine.search.search(query, {
                  project,
                  workspacePath: options?.workspacePath,
                  limit: 12,
                  recordHit: false,
                })
              : [];
            return asStructured("Inspector projection compiled", {
              view,
              searchHits,
            });
          }

          case "memloom_app_skill_action": {
            const op = String(args.op || "");
            if (op === "list") {
              return asStructured("Skills listed", {
                skills: engine.skills.listSkills(),
                candidates: engine.skills.listEvolutionCandidates(engine.docs, engine.runtime, engine.spaces),
              });
            }
            if (op === "read") {
              const sk = engine.skills.readSkill(String(args.id || ""));
              if (!sk) return asText({ error: "Skill not found" });
              return asStructured(sk.name, sk as unknown as Record<string, unknown>);
            }
            if (op === "toggle") {
              const sk = engine.skills.toggleSkill(String(args.id || ""), Boolean(args.enabled));
              dashCache.invalidate(["skills", "composition"]);
              return asStructured("Skill toggled", { skill: sk, skills: engine.skills.listSkills() });
            }
            if (op === "save") {
              const sk = engine.skills.saveSkill({
                targetId: typeof args.id === "string" ? args.id : undefined,
                slug: typeof args.slug === "string" ? args.slug : undefined,
                name: String(args.name || "custom-skill"),
                description: String(args.description || ""),
                body: String(args.body || ""),
              });
              dashCache.invalidate(["skills", "composition"]);
              return asStructured("Skill saved", { skill: sk, skills: engine.skills.listSkills() });
            }
            if (op === "deploy") {
              const targets = Array.isArray(args.targets)
                ? (args.targets.map(String) as Array<Exclude<SkillEcosystem, "memloom">>)
                : ["antigravity" as const];
              const rep = engine.skills.deploySkill(String(args.id || args.slug || ""), targets);
              dashCache.invalidate(["skills", "composition"]);
              return asStructured("Skill deployed", rep as unknown as Record<string, unknown>);
            }
            if (op === "crystallize") {
              const targets = Array.isArray(args.targets)
                ? (args.targets.map(String) as Array<Exclude<SkillEcosystem, "memloom">>)
                : undefined;
              const res = engine.skills.crystallizeFromSpace(String(args.spaceId || ""), engine.docs, engine.runtime, {
                slug: typeof args.slug === "string" ? args.slug : undefined,
                deployTargets: targets,
              });
              dashCache.invalidate(["skills", "composition"]);
              return asStructured("Skill crystallized", {
                skill: res.skill,
                deployed: res.deployed,
                skills: engine.skills.listSkills(),
                candidates: engine.skills.listEvolutionCandidates(engine.docs, engine.runtime, engine.spaces),
              });
            }
            if (op === "versions") {
              const slug = String(args.slug || args.id || "").replace(/^[a-z]+:/, "");
              return asStructured("Skill versions", { versions: engine.skills.ledger.listVersions(slug) });
            }
            if (op === "rollback") {
              const sk = engine.skills.rollbackToVersion(String(args.id || args.slug || ""), String(args.versionId || ""));
              dashCache.invalidate(["skills", "composition"]);
              return asStructured(`Rolled back ${sk.slug}`, { skill: sk, skills: engine.skills.listSkills() });
            }
            if (op === "trash") {
              const tr = engine.skills.removeSkillToTrash(String(args.id || ""));
              dashCache.invalidate(["skills", "composition"]);
              return asStructured(`Moved ${tr.slug} to trash`, { trash: tr, skills: engine.skills.listSkills() });
            }
            if (op === "restore_trash") {
              const rs = engine.skills.restoreSkillFromTrash(String(args.trashId || ""), { overwrite: true });
              dashCache.invalidate(["skills", "composition"]);
              return asStructured("Restored skill from trash", { ...rs, skills: engine.skills.listSkills() });
            }
            if (op === "market_search") {
              const queryStr = String(args.query || "");
              const categoryStr = typeof args.category === "string" ? args.category : undefined;
              const page = typeof args.page === "number" && args.page > 0 ? Math.floor(args.page) : 1;
              const pageSize =
                typeof args.pageSize === "number" && args.pageSize > 0 ? Math.min(Math.floor(args.pageSize), 100) : 20;
              const stateFilter = typeof args.stateFilter === "string" ? args.stateFilter : "all";
              const sortBy = typeof args.sortBy === "string" ? args.sortBy : "";
              const installedMap = engine.skills.ledger.readLedger().installedFromMarket;
              const localSkills = dashCache.getOrCompute("skills", engine.paths.home, 10_000, () =>
                engine.skills.listSkills(),
              );

              if ((stateFilter && stateFilter !== "all") || sortBy) {
                const { items: rawAll, categoryCounts, sourceErrors } = await engine.skills.market.searchMarketAll(
                  queryStr,
                  { category: categoryStr },
                );
                let reconciled = reconcileInstallStates(rawAll, installedMap, localSkills);
                if (stateFilter === "available") {
                  reconciled = reconciled.filter((it) => it.installState === "available");
                } else if (stateFilter === "installed") {
                  reconciled = reconciled.filter((it) => it.installState === "installed");
                } else if (stateFilter === "update") {
                  reconciled = reconciled.filter(
                    (it) => it.installState === "update" || it.installState === "modified" || it.installState === "conflict",
                  );
                }
                if (sortBy === "popular") {
                  reconciled = [...reconciled].sort(
                    (a, b) => (b.installs ?? 0) - (a.installs ?? 0) || a.title.localeCompare(b.title),
                  );
                } else if (sortBy === "name") {
                  reconciled = [...reconciled].sort((a, b) => a.title.localeCompare(b.title));
                } else if (sortBy === "state") {
                  const rank = (st?: string) =>
                    st === "update" || st === "modified" || st === "conflict" ? 0 : st === "available" ? 1 : 2;
                  reconciled = [...reconciled].sort(
                    (a, b) => rank(a.installState) - rank(b.installState) || (b.installs ?? 0) - (a.installs ?? 0),
                  );
                }
                const total = reconciled.length;
                const totalPages = Math.max(1, Math.ceil(total / pageSize));
                const safePage = Math.min(page, totalPages);
                const offset = (safePage - 1) * pageSize;
                return asStructured(`Found ${total} market skills (page ${safePage}/${totalPages})`, {
                  items: reconciled.slice(offset, offset + pageSize),
                  total,
                  page: safePage,
                  pageSize,
                  totalPages,
                  categoryCounts,
                  sourceErrors,
                  sources: engine.skills.market.listSources(),
                  categories: MARKET_CATEGORIES,
                });
              }

              const result = await engine.skills.market.searchMarketPaged(queryStr, {
                category: categoryStr,
                page,
                pageSize,
              });
              const items = reconcileInstallStates(result.items, installedMap, localSkills);
              return asStructured(`Found ${result.total} market skills (page ${result.page}/${result.totalPages})`, {
                items,
                total: result.total,
                page: result.page,
                pageSize: result.pageSize,
                totalPages: result.totalPages,
                categoryCounts: result.categoryCounts,
                sourceErrors: result.sourceErrors,
                sources: engine.skills.market.listSources(),
                categories: MARKET_CATEGORIES,
              });
            }
            if (op === "market_preview") {
              const preview = await engine.skills.previewMarketSkill(args.item as never);
              return asStructured(`Previewed '${preview.item.slug}'`, { preview });
            }
            if (op === "market_add_source") {
              const src = engine.skills.market.addSource({ location: String(args.location || "") });
              return asStructured(`Added market source ${src.id}`, { source: src, sources: engine.skills.market.listSources() });
            }
            if (op === "market_toggle_source") {
              const sources = engine.skills.market.toggleSource(String(args.id || ""), Boolean(args.enabled));
              return asStructured("Updated market source", { sources });
            }
            if (op === "market_remove_source") {
              const removed = engine.skills.market.removeSource(String(args.id || ""));
              return asStructured("Removed market source", { removed, sources: engine.skills.market.listSources() });
            }
            if (op === "market_refresh") {
              const refreshed = await engine.skills.market.refreshSourcesAsync(
                typeof args.id === "string" ? args.id : undefined,
              );
              return asStructured("Refreshed market sources", { refreshed: true, ...refreshed });
            }
            if (op === "market_install") {
              const targets = Array.isArray(args.targets)
                ? (args.targets.map(String) as Array<Exclude<SkillEcosystem, "memloom">>)
                : ["antigravity" as const, "agents" as const];
              const res = await engine.skills.installFromMarket(args.item as never, { deployTargets: targets });
              dashCache.invalidate(["skills", "composition"]);
              return asStructured(`Installed '${res.skill.slug}'`, {
                skill: res.skill,
                deployed: res.deployed,
                verifiedSha256: res.verifiedSha256,
                extraFilesWritten: res.extraFilesWritten,
                skills: engine.skills.listSkills(),
              });
            }
            if (op === "evidence_list") {
              const trajectories = engine.skills.ledger.listTrajectories(
                typeof args.limit === "number" ? args.limit : 40,
              );
              return asStructured(`Loaded ${trajectories.length} evidence trajectories`, { trajectories });
            }
            if (op === "evidence_pin") {
              const trajectory = engine.skills.ledger.pinTrajectory(String(args.id || ""), Boolean(args.pinned));
              return asStructured("Updated evidence pin state", { trajectory });
            }
            if (op === "evidence_delete") {
              const deleted = engine.skills.ledger.deleteTrajectory(String(args.id || ""));
              return asStructured("Deleted evidence trajectory", { deleted });
            }
            if (op === "evidence_to_eval_case") {
              const evalCase = engine.skills.evidenceToEvalCase({
                trajectoryId: String(args.trajectoryId || ""),
                skillSlug: String(args.skillSlug || args.slug || ""),
                title: typeof args.title === "string" ? args.title : undefined,
                stepNumbers: Array.isArray(args.stepNumbers) ? args.stepNumbers.map(Number) : undefined,
              });
              return asStructured(`Created eval case '${evalCase.title}'`, { evalCase });
            }
            if (op === "eval_list") {
              const slug = String(args.skillSlug || args.slug || "");
              return asStructured("Loaded skill evals", {
                cases: engine.skills.evals.listCases(slug),
                runs: engine.skills.evals.listRuns(slug),
              });
            }
            if (op === "eval_upsert_case") {
              const evalCase = engine.skills.evals.upsertCase({
                id: typeof args.id === "string" ? args.id : undefined,
                skillSlug: String(args.skillSlug || args.slug || ""),
                title: String(args.title || "Eval case"),
                prompt: String(args.prompt || ""),
                context: typeof args.context === "string" ? args.context : undefined,
                requiresImage: Boolean(args.requiresImage),
                enabled: args.enabled !== false,
                checks: Array.isArray(args.checks) ? (args.checks as never) : [],
              });
              return asStructured(`Saved eval case '${evalCase.title}'`, { evalCase });
            }
            if (op === "eval_delete_case") {
              const deleted = engine.skills.evals.deleteCase(
                String(args.skillSlug || args.slug || ""),
                String(args.caseId || args.id || ""),
              );
              return asStructured("Deleted eval case", { deleted });
            }
            if (op === "eval_run_skill") {
              const run = engine.skills.runSkillEvals(
                String(args.skillSlug || args.slug || ""),
                typeof args.draftId === "string" ? args.draftId : undefined,
              );
              return asStructured(`Eval run ${run.baselineScore} -> ${run.candidateScore}`, { run });
            }
            if (op === "adopt_draft") {
              const targets = Array.isArray(args.targets)
                ? (args.targets.map(String) as Array<Exclude<SkillEcosystem, "memloom">>)
                : undefined;
              const res = engine.skills.adoptDraft(String(args.draftId || ""), { deployTargets: targets });
              dashCache.invalidate(["skills", "composition"]);
              return asStructured(`Adopted draft ${res.skill.slug}`, res as unknown as Record<string, unknown>);
            }
            throw new Error(`Unknown skill op: ${op}`);
          }

          case "memloom_app_graph": {
            const g = engine.buildGraph({
              project: typeof args.project === "string" ? args.project : undefined,
              maxNodes: typeof args.maxNodes === "number" ? args.maxNodes : 120,
            });
            return asStructured("Graph built", g as unknown as Record<string, unknown>);
          }

          case "memloom_app_fact_lineage": {
            const lineage = engine.getFactLineage(String(args.id || ""));
            return asStructured("Lineage loaded", { lineage });
          }

          case "memloom_app_agent_action": {
            const op = String(args.op || "");
            if (op === "connect" || op === "disconnect") {
              const res = engine.configureAgent(String(args.agentId) as SupportedAgentId, op);
              dashCache.invalidate(["agents", "versions", "composition"]);
              return asStructured(res.message, res as unknown as Record<string, unknown>);
            }
            if (op === "connect-all") {
              const targets = engine.detectAgents().filter((a) => a.detected && !a.installed);
              const results = targets.map((a) => {
                if (a.id === "antigravity") {
                  return installPlatformPlugin("antigravity", { vaultHome: engine.paths.home, connectAgent: true });
                }
                return engine.configureAgent(a.id as SupportedAgentId, "connect");
              });
              dashCache.invalidate(["agents", "versions", "composition"]);
              return asStructured(`Connected ${results.length} detected agent(s)`, {
                connectedCount: results.length,
                results,
                checks: engine.getAgentEffectiveness(),
              });
            }
            if (op === "repair-all") {
              const unhealthy = engine.getAgentEffectiveness().filter((c) => c.connected && !c.healthy);
              const results = unhealthy.map((c) => {
                if (c.agentId === "antigravity" || c.agentId === "orca" || c.agentId === "deepseek-harness") {
                  const plugId = c.agentId === "deepseek-harness" ? "dsh" : c.agentId;
                  try {
                    return installPlatformPlugin(plugId, { vaultHome: engine.paths.home, connectAgent: true });
                  } catch {
                    return engine.configureAgent(c.agentId, "connect");
                  }
                }
                return engine.configureAgent(c.agentId, "connect");
              });
              dashCache.invalidate(["agents", "versions", "composition"]);
              return asStructured(`Repaired ${results.length} agent(s)`, {
                repairedCount: results.length,
                results,
                checks: engine.getAgentEffectiveness(),
              });
            }
            if (op === "probe") {
              const targetId = typeof args.agentId === "string" && args.agentId.trim()
                ? (args.agentId.trim() as SupportedAgentId)
                : undefined;
              const probes = targetId
                ? [engine.probeAgent(targetId)]
                : engine.doctorAgents().filter((c) => c.connected).map((c) => engine.probeAgent(c.agentId));
              const okCount = probes.filter((p) => p.ok).length;
              return asStructured(`Probed ${probes.length} agent(s): ${okCount} healthy`, {
                probedCount: probes.length,
                okCount,
                probes,
              });
            }
            if (op === "smoke") {
              const targetId = typeof args.agentId === "string" && args.agentId.trim()
                ? (args.agentId.trim() as SupportedAgentId)
                : undefined;
              const mode = args.mode === "hook" || args.mode === "mcp" ? args.mode : "auto";
              const targets = targetId
                ? [targetId]
                : engine.doctorAgents().filter((c) => c.connected).map((c) => c.agentId);
              const results = [];
              for (const id of targets) {
                results.push(await engine.smokeTestAgent(id, { workspacePath: options?.workspacePath, mode }));
              }
              const okCount = results.filter((r) => r.ok).length;
              dashCache.invalidate(["agents", "composition"]);
              return asStructured(`Smoke tested ${results.length} agent(s): ${okCount} passed`, {
                smokedCount: results.length,
                okCount,
                results,
                checks: engine.getAgentEffectiveness(),
              });
            }
            if (op === "doctor") {
              dashCache.invalidate(["agents"]);
              return asStructured("Doctor complete", { checks: engine.getAgentEffectiveness() });
            }
            if (op === "import-claude") {
              const r = engine.importClaude();
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured("Imported Claude Code sessions", r as unknown as Record<string, unknown>);
            }
            if (op === "import-codex") {
              const r = engine.importCodex();
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured("Imported Codex sessions", r as unknown as Record<string, unknown>);
            }
            if (op === "import-dsh") {
              const r = engine.importDsh({ maxSessions: 30 });
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured("Imported DSH tasks & sessions", r as unknown as Record<string, unknown>);
            }
            if (op === "import-mnemon") {
              const r = engine.importMnemon();
              dashCache.invalidate(["consolidate", "composition", "skills"]);
              return asStructured("Imported mnemon vault", r as unknown as Record<string, unknown>);
            }
            throw new Error(`Unknown agent op: ${op}`);
          }

          case "memloom_app_version_action": {
            const op = String(args.op || "status");
            const requestedVersion =
              typeof args.version === "string" && args.version.trim() ? args.version.trim() : undefined;
            if (op === "sync_all") {
              const sync = await syncAndUpgradeAll(engine, {
                checkRemote: true,
                targetVersion: requestedVersion,
              });
              dashCache.invalidate(["versions", "agents"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              const summary =
                sync.syncErrors.length > 0
                  ? `Synced ${sync.syncedFiles.length} runtime file(s) & ${sync.updatedPlugins.length} plugin(s) with ${sync.syncErrors.length} error(s): ${sync.syncErrors.join("; ")}`
                  : sync.restartRequired
                    ? `Upgraded to v${sync.upgradedTo} (${sync.syncedFiles.length} runtime file(s), ${sync.updatedPlugins.length} plugin(s)); restart host to activate.`
                    : `Synced ${sync.syncedFiles.length} runtime file(s) & ${sync.updatedPlugins.length} plugin(s)`;
              return asStructured(summary, { sync, report });
            }
            if (op === "install_plugin") {
              const platform = normalizePluginPlatform(String(args.platform || ""));
              const result = await installPlatformPluginAsync(platform, {
                vaultHome: engine.paths.home,
                connectAgent: args.connectAgent !== false,
                remoteVersion: requestedVersion,
              });
              dashCache.invalidate(["versions", "agents"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              return asStructured(result.message, { result, report });
            }
            if (op === "uninstall_plugin") {
              const platform = normalizePluginPlatform(String(args.platform || ""));
              const result = uninstallPlatformPlugin(platform, {
                vaultHome: engine.paths.home,
                keepConfig: Boolean(args.keepConfig),
              });
              dashCache.invalidate(["versions", "agents"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              return asStructured(result.message, { result, report });
            }
            if (op === "update_policy") {
              const nextSettings = engine.settings.update({
                updates: {
                  ...(typeof args.autoCheck === "boolean" ? { autoCheck: args.autoCheck } : {}),
                  ...(typeof args.autoSyncRuntime === "boolean" ? { autoSyncRuntime: args.autoSyncRuntime } : {}),
                  ...(typeof args.checkIntervalHours === "number" ? { checkIntervalHours: args.checkIntervalHours } : {}),
                  ...(args.channel === "stable" || args.channel === "next" ? { channel: args.channel } : {}),
                },
              });
              dashCache.invalidate(["versions"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              return asStructured("Updated auto-update policy", { updatesConfig: nextSettings.updates, report });
            }
            if (op === "skip_version") {
              const v = String(args.version || "").trim();
              if (!v) throw new Error("Missing version to skip");
              engine.settings.update({ updates: { skippedVersion: v } });
              dashCache.invalidate(["versions"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              return asStructured(`Skipped release v${v}`, { report });
            }
            if (op === "clear_skipped") {
              engine.settings.update({ updates: { skippedVersion: "" } });
              dashCache.invalidate(["versions"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              return asStructured("Cleared skipped version", { report });
            }
            if (op === "run_auto_update") {
              const cycle = await runAutoUpdateCycle(engine, { force: Boolean(args.force ?? true) });
              dashCache.invalidate(["versions", "agents"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              return asStructured(cycle.detail, { cycle, report });
            }
            if (op === "uninstall_preview") {
              const plan = planFullUninstall(engine);
              return asStructured("Generated safe uninstall preview", { plan });
            }
            if (op === "uninstall_execute") {
              // 安全红线：UI 端卸载永远强制 purgeMemoryData: false，完整保留记忆库
              const result = executeFullUninstall(engine, { purgeMemoryData: false });
              dashCache.invalidate(["versions", "agents"]);
              const report = await inspectVersionStatus(engine, { checkRemote: false });
              return asStructured(result.message, { result, report });
            }
            const report = await inspectVersionStatus(engine, { checkRemote: op === "check_remote" });
            return asStructured(`Memloom v${report.currentVersion} (${report.installMode})`, { report });
          }

          case "memloom_app_extension_action": {
            const op = String(args.op || "list");
            if (op === "upsert") {
              const extensions = upsertCustomExtension(engine.paths.home, {
                id: typeof args.id === "string" ? args.id : undefined,
                name: String(args.name || "Custom Extension"),
                kind: args.kind === "market" || args.kind === "rule" ? args.kind : "provider",
                endpointOrPath: String(args.endpointOrPath || ""),
                enabled: args.enabled !== false,
                description: typeof args.description === "string" ? args.description : undefined,
              });
              dashCache.invalidate(["composition"]);
              return asStructured("Saved custom extension", {
                extensions,
                composition: buildCompositionSnapshot(engine, options?.workspacePath),
              });
            }
            if (op === "toggle") {
              const id = String(args.id || "");
              const enabled = Boolean(args.enabled);
              const next = loadCustomExtensions(engine.paths.home).map((e) => (e.id === id ? { ...e, enabled } : e));
              const extensions = saveCustomExtensions(engine.paths.home, next);
              dashCache.invalidate(["composition"]);
              return asStructured("Toggled custom extension", {
                extensions,
                composition: buildCompositionSnapshot(engine, options?.workspacePath),
              });
            }
            if (op === "remove") {
              const extensions = removeCustomExtension(engine.paths.home, String(args.id || ""));
              dashCache.invalidate(["composition"]);
              return asStructured("Removed custom extension", {
                extensions,
                composition: buildCompositionSnapshot(engine, options?.workspacePath),
              });
            }
            return asStructured("Loaded custom extensions", {
              extensions: loadCustomExtensions(engine.paths.home),
            });
          }

          case "memloom_app_sync_action": {
            const op = String(args.op || "");
            if (op === "save_credentials") {
              const creds = (args.credentials && typeof args.credentials === "object" ? args.credentials : {}) as Record<
                string,
                string
              >;
              const presence = engine.sync.credentials.update(creds);
              return asStructured("Credentials saved locally", { credentialsPresence: presence });
            }
            if (op === "test") {
              const res = await engine.sync.testConnection();
              return asStructured(res.detail, res as unknown as Record<string, unknown>);
            }
            if (op === "check_remote") {
              const diff = await engine.sync.checkRemoteDiff();
              return asStructured(
                `Remote diff: +${diff.remoteOnlyCount} remote, +${diff.localOnlyCount} local, ${diff.trueConflictsCount} 3-way conflicts`,
                diff as unknown as Record<string, unknown>,
              );
            }
            if (op === "review_plan_status") {
              const plan = engine.reviewLedger.setStatus(
                String(args.planId || ""),
                (args.status as "accepted" | "rejected" | "pending") || "pending",
              );
              return asStructured(`Plan ${plan.status}`, { plan, plans: engine.reviewLedger.listPlans(false) });
            }
            if (op === "review_plan_apply") {
              const indices = Array.isArray(args.selectedIndices) ? args.selectedIndices.map(Number) : [];
              const res = engine.reviewLedger.applyOperations(String(args.planId || ""), indices);
              return asStructured(`Applied ${res.appliedNow} operations`, {
                ...res,
                plans: engine.reviewLedger.listPlans(false),
              });
            }
            if (op === "sync") {
              const dir =
                args.direction === "push" || args.direction === "pull" ? args.direction : "both";
              const rep = await engine.sync.syncNow({ direction: dir });
              return asStructured(
                `Sync ok: pulled ${rep.pulled}, pushed ${rep.pushed}`,
                rep as unknown as Record<string, unknown>,
              );
            }
            throw new Error(`Unknown sync op: ${op}`);
          }

          case "memloom_distill": {
            const rep = await engine.distillToInbox(String(args.text || ""), {
              domain: typeof args.domain === "string" ? args.domain : undefined,
              sourceAgent,
            });
            const blockedCount = rep.blockedCount ?? 0;
            recordToolAudit({
              operation: "inbox_add",
              targetSpace: typeof args.domain === "string" ? args.domain : undefined,
              summary: `Distilled ${rep.queuedCount} candidate(s)${blockedCount > 0 ? `, blocked ${blockedCount} noisy` : ""} (${rep.modeUsed})`,
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asStructured(
              `Distilled ${rep.queuedCount} candidates${blockedCount > 0 ? `, blocked ${blockedCount} noisy` : ""} (${rep.modeUsed})`,
              {
                ...(rep as unknown as Record<string, unknown>),
                blockedCount,
                blocked: rep.blocked ?? [],
              },
            );
          }

          case "memloom_agent_connect": {
            const res = engine.configureAgent(
              String(args.agentId) as SupportedAgentId,
              args.action === "disconnect" ? "disconnect" : "connect",
            );
            dashCache.invalidate(["agents", "versions", "composition"]);
            return asStructured(res.message, res as unknown as Record<string, unknown>);
          }

          case "memloom_sync_run": {
            const dir = args.direction === "push" || args.direction === "pull" ? args.direction : "both";
            const rep = await engine.sync.syncNow({ direction: dir });
            dashCache.invalidate(["consolidate", "composition"]);
            recordToolAudit({
              operation: "sync",
              summary: `Cloud sync (${dir}): ${rep.ok ? `ok (pulled=${rep.pulled}, pushed=${rep.pushed})` : "failed"}`,
              sourceAgent,
              toolName: name,
              startedAt,
              ok: rep.ok,
            });
            return asStructured(JSON.stringify(rep, null, 2), rep as unknown as Record<string, unknown>);
          }

          case "memloom_app_doc_get": {
            const doc = engine.docs.get(String(args.id || ""));
            if (!doc) return asText({ error: `Note not found: ${String(args.id)}` });
            const backlinks = engine.docs.findBacklinks(doc.title);
            return asStructured(doc.title, {
              ...(doc as unknown as Record<string, unknown>),
              backlinks,
            });
          }

          case "memloom_app_doc_status": {
            const updated = engine.docs.setStatus(String(args.id || ""), String(args.status) as DocumentStatus);
            if (!updated) return asText({ error: "Note not found" });
            engine.search.rebuildIndex();
            dashCache.invalidate(["consolidate", "composition", "graph", "entities", "skillCandidates"]);
            return asStructured("Status updated", updated as unknown as Record<string, unknown>);
          }

          case "memloom_app_doc_delete": {
            const ok = engine.docs.remove(String(args.id || ""));
            if (ok) {
              engine.search.rebuildIndex();
              dashCache.invalidate(["consolidate", "composition", "graph", "entities", "skillCandidates"]);
            }
            return asStructured(ok ? "Deleted" : "Not found", { deleted: ok });
          }

          case "memloom_app_runtime_update": {
            const updated = engine.runtime.update(String(args.id || ""), {
              content: typeof args.content === "string" ? args.content : undefined,
              project: typeof args.project === "string" ? args.project : undefined,
              spaceId: typeof args.spaceId === "string" ? args.spaceId : undefined,
              tier: typeof args.tier === "string" ? (args.tier as MemoryTier) : undefined,
              kind: typeof args.kind === "string" ? (args.kind as FactKind) : undefined,
              validity: typeof args.validity === "string" ? (args.validity as FactValidity) : undefined,
              target: args.target === "user" || args.target === "memory" ? args.target : undefined,
              anchors: Array.isArray(args.anchors) ? args.anchors.map(String) : undefined,
              importance: typeof args.importance === "number" ? args.importance : undefined,
              pinned: typeof args.pinned === "boolean" ? args.pinned : undefined,
            });
            if (!updated) return asText({ error: "Fact not found" });
            engine.sleep.governTiers(false);
            engine.search.rebuildIndex();
            dashCache.invalidate(["consolidate", "composition", "graph", "entities", "skillCandidates"]);
            return asStructured("Updated fact", updated as unknown as Record<string, unknown>);
          }

          case "memloom_app_runtime_delete": {
            const ok = engine.runtime.remove(String(args.id || ""));
            if (ok) {
              engine.search.rebuildIndex();
              dashCache.invalidate(["consolidate", "composition", "graph", "entities", "skillCandidates"]);
            }
            return asStructured(ok ? "Deleted" : "Not found", { deleted: ok });
          }

          case "memloom_app_runtime_batch": {
            const ids = Array.isArray(args.ids) ? args.ids.map(String).filter(Boolean) : [];
            const op = String(args.op || "");
            const targetTier = typeof args.tier === "string" ? (args.tier as MemoryTier) : undefined;
            const processedIds: string[] = [];
            for (const id of ids) {
              if (op === "delete") {
                if (engine.runtime.remove(id)) processedIds.push(id);
              } else if (op === "pin" || op === "unpin") {
                if (engine.runtime.update(id, { pinned: op === "pin" })) processedIds.push(id);
              } else if (op === "tier" && targetTier) {
                if (engine.runtime.update(id, { tier: targetTier })) processedIds.push(id);
              }
            }
            if (processedIds.length > 0) {
              if (op === "tier") engine.sleep.governTiers(false);
              engine.search.rebuildIndex();
              dashCache.invalidate(["consolidate", "composition", "graph", "entities", "skillCandidates"]);
            }
            return asStructured(`Batch ${op} processed ${processedIds.length} fact(s)`, {
              processedCount: processedIds.length,
              op,
              ids: processedIds,
            });
          }

          case "memloom_fact_supersede":
          case "memloom_app_fact_supersede": {
            const res = engine.runtime.supersede(String(args.oldId || ""), String(args.newContent || ""), {
              reason: typeof args.reason === "string" ? args.reason : undefined,
              sourceAgent,
            });
            if (!res) return asText({ error: "Fact not found" });
            engine.search.rebuildIndex();
            dashCache.invalidate(["consolidate", "composition"]);
            recordToolAudit({
              operation: "supersede",
              targetSpace: res.current.spaceId || res.current.domain,
              tier: res.current.tier,
              recordId: res.current.id,
              summary: `Superseded fact ${res.previous.id} -> ${res.current.content.slice(0, 64)}`,
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asStructured("Fact superseded", res as unknown as Record<string, unknown>);
          }

          case "memloom_inbox_add": {
            const item = engine.inbox.addCandidate({
              kind: String(args.kind || "fact") as InboxItemKind,
              title: String(args.title || ""),
              content: String(args.content || ""),
              domain: typeof args.domain === "string" ? args.domain : undefined,
              factKind: typeof args.factKind === "string" ? (args.factKind as FactKind) : undefined,
              reason: typeof args.reason === "string" ? args.reason : undefined,
              confidence: typeof args.confidence === "number" ? args.confidence : undefined,
              sourceAgent,
            });
            recordToolAudit({
              operation: "inbox_add",
              targetSpace: item.domain,
              recordId: item.id,
              summary: `Queued inbox ${item.kind}: ${item.title.slice(0, 64)}`,
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asStructured("Queued in Inbox", item as unknown as Record<string, unknown>);
          }

          case "memloom_inbox_review":
          case "memloom_app_inbox_action": {
            const action = String(args.action || "accept");
            if (action === "accept_all" || action === "dismiss_all") {
              const targetIds = Array.isArray(args.ids)
                ? args.ids.map(String).filter(Boolean)
                : engine.inbox.list({ status: "pending", limit: 200 }).map((it) => it.id);
              const processedIds: string[] = [];
              for (const itemId of targetIds) {
                const res = action === "dismiss_all" ? engine.inbox.dismiss(itemId) : engine.inbox.accept(itemId);
                if (res) processedIds.push(itemId);
              }
              if (action === "accept_all" && processedIds.length > 0) {
                engine.search.rebuildIndex();
              }
              dashCache.invalidate(["consolidate", "composition"]);
              return asStructured(
                `${action === "accept_all" ? "Accepted" : "Dismissed"} ${processedIds.length} inbox item(s)`,
                { processedCount: processedIds.length, action, ids: processedIds },
              );
            }
            const id = String(args.id || "");
            if (action === "dismiss") {
              const res = engine.inbox.dismiss(id);
              return asStructured("Dismissed", (res ?? { error: "Not found" }) as unknown as Record<string, unknown>);
            }
            const res = engine.inbox.accept(id);
            if (res) {
              engine.search.rebuildIndex();
              dashCache.invalidate(["consolidate", "composition"]);
            }
            return asStructured("Accepted", (res ?? { error: "Not found" }) as unknown as Record<string, unknown>);
          }

          case "memloom_app_task_update": {
            const updated = engine.tasks.updateStatus(String(args.id || ""), {
              status: typeof args.status === "string" ? (args.status as TaskStatus) : undefined,
              priority: typeof args.priority === "string" ? (args.priority as TaskPriority) : undefined,
              nextStep: typeof args.nextStep === "string" ? args.nextStep : undefined,
            });
            if (!updated) return asText({ error: "Task not found" });
            engine.search.rebuildIndex();
            return asStructured("Updated task", updated as unknown as Record<string, unknown>);
          }

          case "memloom_app_session_get": {
            const snap = engine.sessions.get(String(args.id || ""));
            if (!snap) return asText({ error: "Session not found" });
            return asStructured(snap.title, snap as unknown as Record<string, unknown>);
          }

          case "memloom_app_settings_update": {
            const rawEmb = args.embedding && typeof args.embedding === "object" ? (args.embedding as Record<string, unknown>) : undefined;
            if (rawEmb && typeof rawEmb.apiKey === "string") {
              engine.embeddings.saveEmbeddingApiKey(rawEmb.apiKey.trim() || null);
            }
            const rawLlm = args.llmWorker && typeof args.llmWorker === "object" ? (args.llmWorker as Record<string, unknown>) : undefined;
            if (rawLlm && typeof rawLlm.apiKey === "string") {
              engine.sync.credentials.update({ llmApiKey: rawLlm.apiKey.trim() });
            }
            const rawRq = args.recallQuality && typeof args.recallQuality === "object" ? (args.recallQuality as Record<string, unknown>) : undefined;
            const rqPolicy = rawRq?.policy ?? rawRq?.preset;

            const updated = engine.settings.update({
              locale:
                args.locale === "auto" || args.locale === "zh-CN" || args.locale === "en" ? args.locale : undefined,
              strategy:
                args.strategy === "layered" || args.strategy === "compact" || args.strategy === "manual"
                  ? args.strategy
                  : undefined,
              mainStrategy:
                args.mainStrategy === "three-tier" || args.mainStrategy === "general" ? args.mainStrategy : undefined,
              enhancements:
                args.enhancements && typeof args.enhancements === "object"
                  ? (args.enhancements as Record<string, boolean>)
                  : undefined,
              writePolicy:
                args.writePolicy === "smart_gate" ||
                args.writePolicy === "confirm_all" ||
                args.writePolicy === "auto" ||
                args.writePolicy === "readonly"
                  ? args.writePolicy
                  : undefined,
              tiers:
                args.tiers && typeof args.tiers === "object"
                  ? (args.tiers as Record<string, unknown>)
                  : undefined,
              embedding: rawEmb
                ? {
                    ...(rawEmb.provider === "ollama" || rawEmb.provider === "openai-compatible" || rawEmb.provider === "none"
                      ? { provider: rawEmb.provider }
                      : rawEmb.provider === "disabled"
                        ? { provider: "none" }
                        : rawEmb.provider === "openai"
                          ? { provider: "openai-compatible" }
                          : {}),
                    ...(typeof rawEmb.endpoint === "string" ? { endpoint: rawEmb.endpoint } : {}),
                    ...(typeof rawEmb.model === "string" ? { model: rawEmb.model } : {}),
                    ...(typeof rawEmb.apiKeyEnvVar === "string" ? { apiKeyEnvVar: rawEmb.apiKeyEnvVar } : {}),
                  }
                : undefined,
              recallQuality: rawRq
                ? {
                    ...(rqPolicy === "strict-v1" || rqPolicy === "relaxed"
                      ? { policy: rqPolicy }
                      : rqPolicy === "balanced"
                        ? { policy: "relaxed" }
                        : {}),
                    ...(typeof rawRq.lowScoreThreshold === "number" ? { lowScoreThreshold: rawRq.lowScoreThreshold } : {}),
                    ...(typeof rawRq.highScoreThreshold === "number" ? { highScoreThreshold: rawRq.highScoreThreshold } : {}),
                    ...(typeof rawRq.maxMediumResults === "number" ? { maxMediumResults: rawRq.maxMediumResults } : {}),
                  }
                : undefined,
              skillsEvolution:
                args.skillsEvolution && typeof args.skillsEvolution === "object"
                  ? (args.skillsEvolution as Record<string, unknown>)
                  : undefined,
              excludedWorkspaces: Array.isArray(args.excludedWorkspaces)
                ? args.excludedWorkspaces.map(String)
                : undefined,
              contextBudgetChars: typeof args.contextBudgetChars === "number" ? args.contextBudgetChars : undefined,
              privacy:
                args.privacy && typeof args.privacy === "object"
                  ? (args.privacy as Record<string, boolean>)
                  : undefined,
              extractor:
                args.extractor && typeof args.extractor === "object"
                  ? (args.extractor as Record<string, unknown>)
                  : undefined,
              llmWorker: rawLlm
                ? {
                    ...(rawLlm.provider === "none" || rawLlm.provider === "ollama" || rawLlm.provider === "openai-compatible"
                      ? { provider: rawLlm.provider }
                      : {}),
                    ...(typeof rawLlm.endpoint === "string" ? { endpoint: rawLlm.endpoint } : {}),
                    ...(typeof rawLlm.model === "string" ? { model: rawLlm.model } : {}),
                    ...(typeof rawLlm.apiKeyEnvVar === "string" ? { apiKeyEnvVar: rawLlm.apiKeyEnvVar } : {}),
                    ...(typeof rawLlm.timeoutMs === "number" ? { timeoutMs: rawLlm.timeoutMs } : {}),
                    ...(rawLlm.features && typeof rawLlm.features === "object"
                      ? { features: rawLlm.features as Record<string, boolean> }
                      : {}),
                  }
                : undefined,
              sync:
                args.sync && typeof args.sync === "object"
                  ? (args.sync as Record<string, unknown>)
                  : undefined,
            });
            if (args.tiers && typeof args.tiers === "object") {
              engine.sleep.governTiers(false);
              engine.search.rebuildIndex();
            }
            engine.queue.startAutoSync();
            dashCache.invalidate(["composition", "versions", "consolidate"]);
            return asStructured("Settings saved", {
              ...(updated as unknown as Record<string, unknown>),
              embeddingApiKeyConfigured: engine.embeddings.hasConfiguredApiKey(updated.embedding),
              llmStatus: engine.llm.getStatusView(),
            });
          }

          case "memloom_app_backup_restore": {
            const res = engine.backup.restoreSnapshot(String(args.snapshotDir || ""));
            engine.search.rebuildIndex();
            dashCache.invalidateAll();
            return asStructured("Snapshot restored", res as unknown as Record<string, unknown>);
          }

          case "memloom_app_privacy_redact_all": {
            const redactPrivateIps = Boolean(args.redactPrivateIps);
            const snap = engine.backup.createSnapshot({ label: "pre-redact" });
            let factsTouched = 0;
            let notesTouched = 0;
            for (const f of engine.runtime.list()) {
              const red = redactText(f.content, { redactSecrets: true, redactPrivateIps });
              if (red.redactedCount > 0) {
                engine.runtime.update(f.id, { content: red.text });
                factsTouched++;
              }
            }
            for (const entry of engine.docs.list()) {
              const full = engine.docs.get(entry.id);
              if (!full) continue;
              const redBody = redactText(full.body, { redactSecrets: true, redactPrivateIps });
              const redTitle = redactText(full.title, { redactSecrets: true, redactPrivateIps });
              if (redBody.redactedCount + redTitle.redactedCount > 0) {
                engine.docs.upsert({
                  id: full.id,
                  title: redTitle.text,
                  body: redBody.text,
                  domain: full.domain,
                  tags: full.tags,
                  anchors: full.sourcePaths,
                });
                notesTouched++;
              }
            }
            if (factsTouched + notesTouched > 0) {
              engine.search.rebuildIndex();
              dashCache.invalidate(["consolidate", "composition"]);
            }
            return asStructured("Privacy redaction complete", {
              safetyBackupDir: snap.snapshotDir,
              factsTouched,
              notesTouched,
            });
          }

          case "memloom_app_consolidate":
          case "memloom_consolidate": {
            const report = engine.consolidate({
              dryRun: typeof args.dryRun === "boolean" ? args.dryRun : true,
              archiveStaleDays: typeof args.archiveStaleDays === "number" ? args.archiveStaleDays : undefined,
            });
            if (args.dryRun === false) dashCache.invalidate(["consolidate", "composition"]);
            return asStructured(JSON.stringify(report, null, 2), report as unknown as Record<string, unknown>);
          }

          case "memloom_status":
            return asText(engine.getStatus());

          case "memloom_agents_detect": {
            const agents = engine.detectAgents();
            const effectiveness = engine.getAgentEffectiveness();
            const detectedCount = effectiveness.filter((c) => c.detected).length;
            const connectedCount = effectiveness.filter((c) => c.connected).length;
            const activeCount = effectiveness.filter((c) => c.effectivenessState === "verified_active").length;
            const repairCount = effectiveness.filter((c) => c.effectivenessState === "needs_repair").length;
            const lines = [
              `Memloom Cross-Platform Status: ${detectedCount} detected · ${connectedCount} connected · ${activeCount} verified active · ${repairCount} needs repair`,
              ...effectiveness.map((c) => {
                const calls = c.totalCalls ?? 0;
                const issueTag = c.issues.length > 0 ? ` [${c.issues.length} issue(s): ${c.issues[0]}]` : "";
                return `- ${c.agentId}: ${c.effectivenessState} (connected=${c.connected}, hooks=${c.hooksConnected}/${c.hooksSupported}, calls=${calls})${issueTag}`;
              }),
            ];
            return asStructured(lines.join("\n"), {
              agents,
              doctor: effectiveness,
              effectiveness,
              summary: { detectedCount, connectedCount, activeCount, repairCount },
            });
          }

          case "memloom_compile_view": {
            const view = engine.compileView({
              project: typeof args.project === "string" ? args.project : undefined,
              workspacePath: typeof args.workspacePath === "string" ? args.workspacePath : options?.workspacePath,
              query: typeof args.query === "string" ? args.query : undefined,
              charBudget:
                typeof args.charBudget === "number" ? args.charBudget : engine.settings.get().contextBudgetChars,
            });
            recordToolAudit({
              operation: "compile_view",
              targetSpace: view.project,
              summary: `Compiled context (${view.runtimeFacts.length} facts, ${view.relevantDocs.length} notes, ${view.activeTasks.length} tasks)`,
              hitCount: view.runtimeFacts.length + view.relevantDocs.length,
              hitIds: [...view.runtimeFacts.map((f) => f.id), ...view.relevantDocs.map((d) => d.id)],
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asText(view.renderedMarkdown);
          }

          case "memloom_search": {
            const query = String(args.query || "");
            const hits = engine.search.search(query, {
              project: typeof args.project === "string" ? args.project : undefined,
              workspacePath: typeof args.workspacePath === "string" ? args.workspacePath : options?.workspacePath,
              kinds: Array.isArray(args.kinds) ? (args.kinds as SearchResultKind[]) : undefined,
              limit: typeof args.limit === "number" ? args.limit : 10,
            });
            recordToolAudit({
              operation: "search",
              targetSpace: typeof args.project === "string" ? args.project : undefined,
              summary: `Search "${query.slice(0, 56)}" -> ${hits.length} hit(s)`,
              hitCount: hits.length,
              hitIds: hits.map((h) => h.id),
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asText({ query, count: hits.length, hits });
          }

          case "memloom_read_doc": {
            const doc = engine.docs.get(String(args.id || ""));
            if (!doc) return asText({ error: `Note not found: ${String(args.id)}` });
            return asText({ ...doc, backlinks: engine.docs.findBacklinks(doc.title) });
          }

          case "memloom_save_doc": {
            const res = engine.docs.upsert({
              id: typeof args.id === "string" ? args.id : undefined,
              title: String(args.title || ""),
              description: typeof args.description === "string" ? args.description : undefined,
              body: String(args.body || ""),
              project: typeof args.project === "string" ? args.project : undefined,
              tags: Array.isArray(args.tags) ? args.tags.map(String) : undefined,
              sourcePaths: Array.isArray(args.sourcePaths) ? args.sourcePaths.map(String) : undefined,
              sourceAgent,
            });
            engine.search.rebuildIndex();
            dashCache.invalidate(["consolidate", "composition", "graph", "entities", "skillCandidates"]);
            recordToolAudit({
              operation: "save_doc",
              targetSpace: res.document.spaceId || res.document.project,
              recordId: res.document.id,
              summary: `${res.created ? "Created" : "Updated"} note: ${res.document.title.slice(0, 64)}`,
              redactedCount: res.redactedCount,
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asStructured("Note saved", {
              id: res.document.id,
              title: res.document.title,
              created: res.created,
              deduplicated: res.deduplicated,
              redactedCount: res.redactedCount,
            });
          }

          case "memloom_remember": {
            const gateRes = engine.smartWriteFact({
              content: String(args.content || ""),
              domain: typeof args.project === "string" ? args.project : undefined,
              spaceId: typeof args.spaceId === "string" ? args.spaceId : undefined,
              tier: typeof args.tier === "string" ? (args.tier as MemoryTier) : undefined,
              kind: typeof args.kind === "string" ? (args.kind as FactKind) : undefined,
              target: args.target === "user" ? "user" : undefined,
              pinned: typeof args.pinned === "boolean" ? args.pinned : undefined,
              anchors: Array.isArray(args.anchors) ? args.anchors.map(String) : undefined,
              tags: Array.isArray(args.tags) ? args.tags.map(String) : undefined,
              importance: typeof args.importance === "number" ? args.importance : 0.8,
              sourceAgent,
              channel: defaultChannel,
              toolName: name,
              durationMs: Math.max(0, Date.now() - startedAt),
            });
            if (gateRes.action !== "written") {
              recordToolAudit({
                operation: gateRes.action === "queued_inbox" ? "inbox_add" : "remember",
                targetSpace:
                  typeof args.spaceId === "string"
                    ? args.spaceId
                    : typeof args.project === "string"
                      ? args.project
                      : undefined,
                recordId: gateRes.inboxItem?.id,
                summary:
                  gateRes.action === "queued_inbox"
                    ? `Smart Gate queued (${gateRes.reason || "review"}): ${String(args.content || "").slice(0, 56)}`
                    : `Rejected readonly write: ${gateRes.reason || "readonly"}`,
                sourceAgent,
                toolName: name,
                startedAt,
                ok: gateRes.action !== "rejected_readonly",
              });
            }
            dashCache.invalidate(["consolidate", "composition", "graph", "entities", "skillCandidates"]);
            return asStructured(`Memory ${gateRes.action}`, gateRes as unknown as Record<string, unknown>);
          }

          case "memloom_task_list": {
            const openOnly = typeof args.openOnly === "boolean" ? args.openOnly : true;
            const tasks = engine.tasks.list({
              project: typeof args.project === "string" ? args.project : undefined,
              openOnly,
              limit: typeof args.limit === "number" ? args.limit : 25,
            });
            return asText({ count: tasks.length, tasks });
          }

          case "memloom_task_upsert": {
            const res = engine.tasks.upsert({
              id: typeof args.id === "string" ? args.id : undefined,
              title: String(args.title || ""),
              description: typeof args.description === "string" ? args.description : undefined,
              project: String(args.project || "personal"),
              workspacePath: typeof args.workspacePath === "string" ? args.workspacePath : undefined,
              status: typeof args.status === "string" ? (args.status as TaskStatus) : undefined,
              priority: typeof args.priority === "string" ? (args.priority as TaskPriority) : undefined,
              nextStep: typeof args.nextStep === "string" ? args.nextStep : undefined,
              blockers: Array.isArray(args.blockers) ? args.blockers.map(String) : undefined,
              sourceAgent,
            });
            engine.search.rebuildIndex();
            dashCache.invalidate(["graph"]);
            recordToolAudit({
              operation: "task_upsert",
              targetSpace: res.task.project,
              recordId: res.task.id,
              summary: `Task [${res.task.status}]: ${res.task.title.slice(0, 64)}`,
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asStructured("Task saved", res as unknown as Record<string, unknown>);
          }

          case "memloom_handoff_save": {
            const res = engine.sessions.save({
              id: typeof args.id === "string" ? args.id : undefined,
              title: String(args.title || ""),
              project: String(args.project || "personal"),
              workspacePath: typeof args.workspacePath === "string" ? args.workspacePath : undefined,
              summary: String(args.summary || ""),
              decisions: Array.isArray(args.decisions) ? args.decisions.map(String) : undefined,
              openItems: Array.isArray(args.openItems) ? args.openItems.map(String) : undefined,
              touchedFiles: Array.isArray(args.touchedFiles) ? args.touchedFiles.map(String) : undefined,
              sourceAgent,
            });
            engine.search.rebuildIndex();
            dashCache.invalidate(["graph"]);
            recordToolAudit({
              operation: "handoff_save",
              targetSpace: res.snapshot.project,
              recordId: res.snapshot.id,
              summary: `Saved handoff: ${res.snapshot.title.slice(0, 64)}`,
              sourceAgent,
              toolName: name,
              startedAt,
            });
            return asStructured("Handoff saved", res as unknown as Record<string, unknown>);
          }

          case "memloom_handoff_export": {
            const md = engine.generateProjectHandoff(
              String(args.project || "personal"),
              typeof args.writeToFile === "string" ? args.writeToFile : undefined,
            );
            return asText(md);
          }

          case "memloom_backup_create": {
            const res = engine.backup.createSnapshot({
              destinationRoot: typeof args.destinationRoot === "string" ? args.destinationRoot : undefined,
              label: typeof args.label === "string" ? args.label : "mcp",
              gitCommit: Boolean(args.gitCommit),
            });
            dashCache.invalidate(["backups"]);
            return asStructured(JSON.stringify(res, null, 2), res as unknown as Record<string, unknown>);
          }

          case "memloom_import_mnemon": {
            const report = engine.importMnemon(typeof args.sourceHome === "string" ? args.sourceHome : undefined);
            dashCache.invalidateAll();
            return asStructured(JSON.stringify(report, null, 2), report as unknown as Record<string, unknown>);
          }

          case "memloom_import_dsh": {
            const report = engine.importDsh({
              dshHome: typeof args.dshHome === "string" ? args.dshHome : undefined,
              projectFilter: typeof args.projectFilter === "string" ? args.projectFilter : undefined,
              maxSessions: typeof args.maxSessions === "number" ? args.maxSessions : 25,
            });
            dashCache.invalidateAll();
            return asStructured(JSON.stringify(report, null, 2), report as unknown as Record<string, unknown>);
          }

          case "memloom_anti_rot": {
            const op = String(args.op || "list");
            if (op === "scan") {
              const rep = engine.antiRot.scanWorkspace(String(args.workspacePath || options?.workspacePath || process.cwd()));
              dashCache.invalidate(["consolidate"]);
              recordToolAudit({
                operation: "anti_rot",
                targetSpace: typeof args.spaceId === "string" ? args.spaceId : undefined,
                summary: `Anti-Rot scan: ${rep.driftedCount} drifted, ${rep.missingCount} missing, ${rep.suspectStaleCount} suspect_stale`,
                sourceAgent,
                toolName: name,
                startedAt,
              });
              return asStructured(
                `Anti-Rot scan complete: ${rep.driftedCount} drifted, ${rep.missingCount} missing, ${rep.suspectStaleCount} suspect_stale`,
                rep as unknown as Record<string, unknown>,
              );
            }
            if (op === "heal_all") {
              const spaceScope = typeof args.spaceId === "string" && args.spaceId.trim() ? args.spaceId.trim() : undefined;
              const alerts = engine.antiRot.listAlerts(spaceScope);
              const healedIds: string[] = [];
              for (const alert of alerts) {
                if (Object.keys(alert.suggestedAnchors || {}).length > 0) {
                  engine.antiRot.healDrift(alert.recordKind, alert.id);
                  healedIds.push(alert.id);
                }
              }
              dashCache.invalidate(["consolidate"]);
              const remainingCount = engine.antiRot.listAlerts(spaceScope).length;
              recordToolAudit({
                operation: "anti_rot",
                targetSpace: spaceScope,
                summary: `Anti-Rot heal_all: healed ${healedIds.length}, remaining ${remainingCount}`,
                sourceAgent,
                toolName: name,
                startedAt,
              });
              return asStructured(
                `Self-healed ${healedIds.length} drifted anchor(s)`,
                { healedCount: healedIds.length, healedIds, remainingCount },
              );
            }
            if (op === "heal") {
              const res = engine.antiRot.healDrift(
                args.recordKind === "note" ? "note" : "fact",
                String(args.id || ""),
              );
              dashCache.invalidate(["consolidate"]);
              recordToolAudit({
                operation: "anti_rot",
                recordId: String(args.id || ""),
                summary: `Anti-Rot healed ${args.recordKind === "note" ? "note" : "fact"} ${String(args.id || "")}`,
                sourceAgent,
                toolName: name,
                startedAt,
              });
              return asStructured("Self-healed anchor drift", res as unknown as Record<string, unknown>);
            }
            if (op === "ack") {
              const res = engine.antiRot.acknowledgeFresh(
                args.recordKind === "note" ? "note" : "fact",
                String(args.id || ""),
              );
              dashCache.invalidate(["consolidate"]);
              return asStructured("Acknowledged memory freshness", res as unknown as Record<string, unknown>);
            }
            if (op === "ack_all") {
              const spaceScope = typeof args.spaceId === "string" && args.spaceId.trim() ? args.spaceId.trim() : undefined;
              const res = engine.antiRot.acknowledgeAllFresh(spaceScope);
              dashCache.invalidate(["consolidate"]);
              const remainingCount = engine.antiRot.listAlerts(spaceScope).length;
              recordToolAudit({
                operation: "anti_rot",
                targetSpace: spaceScope,
                summary: `Anti-Rot ack_all: acknowledged ${res.acknowledgedCount}, remaining ${remainingCount}`,
                sourceAgent,
                toolName: name,
                startedAt,
              });
              return asStructured(
                `Acknowledged ${res.acknowledgedCount} stale churn alert(s)`,
                { ...res, remainingCount },
              );
            }
            if (op === "feedback") {
              const res = engine.recordMemoryFeedback(
                args.recordKind === "note" ? "note" : "fact",
                String(args.id || ""),
                typeof args.reason === "string" ? args.reason : undefined,
              );
              dashCache.invalidate(["consolidate"]);
              return asStructured(
                `Recorded negative feedback (#${res.negativeCount})`,
                res as unknown as Record<string, unknown>,
              );
            }
            return asStructured("Active Anti-Rot alerts", { alerts: engine.antiRot.listAlerts() });
          }

          case "memloom_skill_evolve": {
            const op = String(args.op || "");
            if (op === "suggest") {
              const slug = String(args.skillSlug || "custom-skill");
              const cur = engine.skills.readSkill(slug);
              const sug = engine.skills.ledger.addOrUpdateSuggestion({
                action: args.action === "create" ? "create" : "improve",
                targetSkillSlug: slug,
                summary: String(args.summary || ""),
                reason: String(args.reason || ""),
                confidence: typeof args.confidence === "number" ? args.confidence : 0.85,
                baseHash: cur?.sha256,
                evidence: [],
              });
              return asStructured(`Recorded suggestion ${sug.id}`, { suggestion: sug });
            }
            if (op === "draft") {
              const slug = String(args.skillSlug || "custom-skill");
              const cur = engine.skills.readSkill(slug);
              const draft = engine.skills.ledger.saveDraft({
                suggestionId: typeof args.suggestionId === "string" ? args.suggestionId : undefined,
                action: args.action === "create" ? "create" : "improve",
                targetSkillSlug: slug,
                proposedMarkdown: String(args.proposedMarkdown || ""),
                rationale: String(args.reason || args.summary || "Proposed skill improvement"),
                baseHash: cur?.sha256,
              });
              return asStructured(`Saved skill draft ${draft.id}`, { draft });
            }
            if (op === "auto_draft") {
              const res = await engine.autoDraftSkillFromSuggestion(String(args.suggestionId || ""));
              return asStructured(
                `Auto-drafted skill '${res.draft.targetSkillSlug}' (llm=${res.usedLlm})`,
                res as unknown as Record<string, unknown>,
              );
            }
            if (op === "upsert_case") {
              const c = engine.skills.evals.upsertCase({
                skillSlug: String(args.skillSlug || ""),
                title: String(args.title || "Eval case"),
                prompt: String(args.prompt || ""),
                checks: Array.isArray(args.checks)
                  ? (args.checks as Array<{ id?: string; description: string; severity?: "must" | "should"; requiredTerms?: string[] }>)
                  : [],
              });
              return asStructured(`Saved eval case ${c.id}`, { evalCase: c });
            }
            if (op === "backtest") {
              const draftId = String(args.draftId || "");
              const draft = engine.skills.ledger.readLedger().drafts.find((d) => d.id === draftId);
              if (!draft) throw new Error(`Draft not found: ${draftId}`);
              const base = engine.skills.readSkill(draft.targetSkillSlug);
              const llmCfg = engine.llm.resolveEffectiveConfig();
              const run = engine.llm.isConfigured("skillBacktest")
                ? await engine.skills.evals.runBackgroundLlmBacktest({
                    skillSlug: draft.targetSkillSlug,
                    draftId: draft.id,
                    baselineMarkdown: base?.rawMarkdown ?? "",
                    candidateMarkdown: draft.proposedMarkdown,
                    endpoint: llmCfg.cfg.endpoint,
                    model: llmCfg.cfg.model,
                    apiKey: llmCfg.apiKey,
                  })
                : engine.skills.evals.recordBacktestRun({
                    skillSlug: draft.targetSkillSlug,
                    draftId: draft.id,
                    executedBy: "host-agent",
                    baselineMarkdown: base?.rawMarkdown ?? "",
                    candidateMarkdown: draft.proposedMarkdown,
                  });
              engine.skills.ledger.attachBacktestToDraft(draft.id, {
                runId: run.id,
                baselineScore: run.baselineScore,
                candidateScore: run.candidateScore,
                delta: run.delta,
                mustRegressed: run.mustRegressed,
                passed: run.passedGate,
              });
              return asStructured(`Backtest: ${run.baselineScore} -> ${run.candidateScore} (passed=${run.passedGate})`, { run });
            }
            if (op === "adopt") {
              const res = engine.skills.adoptDraft(String(args.draftId || ""), {
                deployTargets: Array.isArray(args.deployTargets)
                  ? (args.deployTargets.map(String) as Array<Exclude<SkillEcosystem, "memloom">>)
                  : undefined,
              });
              dashCache.invalidate(["skills", "composition"]);
              return asStructured(`Adopted draft into ${res.skill.slug}`, res as unknown as Record<string, unknown>);
            }
            if (op === "market_search") {
              const items = await engine.skills.market.searchMarket(String(args.query || ""));
              return asStructured(`Found ${items.length} market skills`, { items });
            }
            if (op === "market_install") {
              const res = await engine.skills.installFromMarket(args.item as never, {
                deployTargets: Array.isArray(args.deployTargets)
                  ? (args.deployTargets.map(String) as Array<Exclude<SkillEcosystem, "memloom">>)
                  : undefined,
              });
              dashCache.invalidate(["skills", "composition"]);
              return asStructured(`Installed '${res.skill.slug}'`, res as unknown as Record<string, unknown>);
            }
            throw new Error(`Unknown memloom_skill_evolve op: ${op}`);
          }

          case "memloom_pack_action": {
            const op = String(args.op || "inspect_scope");
            if (op === "inspect_scope") {
              const st = inspectStorageScope({
                workspacePath: typeof args.workspacePath === "string" ? args.workspacePath : undefined,
              });
              return asStructured("Storage scope status", st as unknown as Record<string, unknown>);
            }
            if (op === "switch_scope") {
              const st = switchStorageScope(String(args.scope || "auto") as StorageScopeKind, {
                customPath: typeof args.customPath === "string" ? args.customPath : undefined,
                workspacePath: typeof args.workspacePath === "string" ? args.workspacePath : undefined,
              });
              engine.queue.stop();
              engine = new MemloomEngine(st.effectiveRoot, options?.workspacePath);
              dashCache.invalidateAll();
              return asStructured(`Switched storage scope to ${st.configuredScope} (${st.effectiveRoot})`, st as unknown as Record<string, unknown>);
            }
            if (op === "export_pack") {
              const outPath =
                typeof args.zipPath === "string" && args.zipPath.trim()
                  ? path.resolve(args.zipPath.trim())
                  : path.join(engine.paths.exportsDir, `mnemonpack-${Date.now()}.zip`);
              const exp = engine.pack.exportPackZip((args.packScope as MnemonPackScope) || "full", outPath);
              return asStructured(`Exported Mnemon Pack to ${outPath}`, {
                zipPath: outPath,
                bytes: exp.zipBuffer.length,
                manifest: exp.manifest,
              });
            }
            if (op === "import_pack") {
              const rep = engine.pack.importPackZip(path.resolve(String(args.zipPath || "")));
              dashCache.invalidateAll();
              recordToolAudit({
                operation: "pack_import",
                summary: `Imported Mnemon Pack (${rep.runtimeMerged} facts, ${rep.docsMerged} notes)`,
                sourceAgent,
                toolName: name,
                startedAt,
              });
              return asStructured("Imported Mnemon Pack", rep as unknown as Record<string, unknown>);
            }
            if (op === "update_provider") {
              const view = engine.providers.updateProvider({
                providerId: String(args.providerId) as Exclude<RemoteProviderId, "memloom-native">,
                enabled: typeof args.enabled === "boolean" ? args.enabled : undefined,
                endpoint: typeof args.endpoint === "string" ? args.endpoint : undefined,
                apiKey: typeof args.apiKey === "string" ? args.apiKey : undefined,
              });
              dashCache.invalidate(["composition"]);
              return asStructured(`Updated provider ${view.providerId}`, { provider: view, providers: engine.providers.listProviders() });
            }
            if (op === "backfill_embeddings") {
              const bf = await engine.embeddings.backfill(
                engine.settings.get().embedding,
                engine.search.collectAllEmbeddableItems(),
              );
              return asStructured(`Backfilled ${bf.embedded} dense embeddings`, bf);
            }
            if (op === "history_sync") {
              const wsPath = typeof args.workspacePath === "string" && args.workspacePath.trim()
                ? args.workspacePath.trim()
                : options?.workspacePath || process.cwd();
              const rep = engine.originalHistory.syncWorkspace({
                workspacePath: wsPath,
                sourceDir: typeof args.sourceDir === "string" && args.sourceDir.trim() ? args.sourceDir.trim() : undefined,
                redactSecrets: typeof args.redactSecrets === "boolean" ? args.redactSecrets : true,
              });
              return asStructured(`Synced original history (+${rep.messagesAdded} messages)`, rep as unknown as Record<string, unknown>);
            }
            if (op === "history_search") {
              const wsPath = typeof args.workspacePath === "string" && args.workspacePath.trim()
                ? args.workspacePath.trim()
                : options?.workspacePath || process.cwd();
              const hits = engine.originalHistory.search({
                workspacePath: wsPath,
                query: String(args.query || ""),
                caseSensitive: args.caseSensitive === true,
                limit: typeof args.limit === "number" ? args.limit : 50,
              });
              return asStructured(`Found ${hits.length} original history matches`, { workspace: path.resolve(wsPath), hits });
            }
            if (op === "history_read") {
              const wsPath = typeof args.workspacePath === "string" && args.workspacePath.trim()
                ? args.workspacePath.trim()
                : options?.workspacePath || process.cwd();
              const idNum = Number(args.id);
              if (!Number.isInteger(idNum) || idNum <= 0) {
                throw new Error("history_read requires a positive integer 'id'");
              }
              const entry = engine.originalHistory.readVerbatim({ workspacePath: wsPath, id: idNum });
              return asStructured(`Read verified original history entry #${idNum}`, entry as unknown as Record<string, unknown>);
            }
            if (op === "history_stats") {
              const wsPath = typeof args.workspacePath === "string" && args.workspacePath.trim()
                ? args.workspacePath.trim()
                : undefined;
              const stats = engine.originalHistory.getStats(wsPath);
              return asStructured("Original history archive stats", stats as unknown as Record<string, unknown>);
            }
            throw new Error(`Unknown memloom_pack_action op: ${op}`);
          }

          default:
            return {
              isError: true,
              content: [{ type: "text", text: `Unknown tool: ${name}` }],
            };
        }
      } catch (error) {
        if (name !== "memloom_app_dashboard" && name !== "memloom_app_graph") {
          recordToolAudit({
            operation: "tool_call",
            targetSpace:
              typeof args.project === "string"
                ? args.project
                : typeof args.spaceId === "string"
                  ? args.spaceId
                  : undefined,
            summary: `${name} failed: ${String(error).slice(0, 140)}`,
            sourceAgent,
            toolName: name,
            startedAt,
            ok: false,
          });
        }
        return {
          isError: true,
          content: [{ type: "text", text: `Memloom error: ${String(error)}` }],
        };
      }
    },
  };
}
