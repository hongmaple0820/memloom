import fs from "node:fs";
import path from "node:path";
import { atomicWriteJsonSync, normalizeCrossOsPath, normalizeProjectKey, nowIso, readJsonSafe, sha256 } from "../config.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { SearchEngine } from "../store/search.js";
import { SessionStore } from "../store/sessions.js";
import { SettingsStore } from "../store/settings.js";
import { MemorySpaceStore } from "../store/spaces.js";
import { TaskStore } from "../store/tasks.js";
import { loadWorkspaceTeamPack } from "../store/team-pack.js";
import { DocumentVault } from "../store/vault.js";
import type {
  CompiledContextView,
  MainStrategyId,
  RuntimeMemoryEntry,
  TierWatermarkStats,
  VaultPaths,
} from "../types.js";
import { detectGitBranch } from "./git-branch.js";

export interface CompileViewOptions {
  project?: string;
  workspacePath?: string;
  sessionId?: string;
  gitBranch?: string;
  isSubagent?: boolean;
  mainStrategy?: MainStrategyId;
  query?: string;
  recallReason?: string;
  charBudget?: number;
  maxRuntime?: number;
  maxTasks?: number;
  maxDocs?: number;
  maxSessions?: number;
}

interface FrozenResidentSnapshot {
  version: 1;
  sessionId: string;
  project: string;
  gitBranch: string;
  pinnedGuardrailSignature: string;
  residentMarkdown: string;
  l0Ids: string[];
  l1Ids: string[];
  createdAt: string;
}

const PINNED_CHAR_RESERVATION = 1536;

/**
 * Composable Context Compiler & Cache-Stable Prompt Projection Engine (Memloom v3.0):
 * - Main Strategies: `three-tier` (Eager L0/L1 Resident Prefix + Routed L2 Cover) & `general` (Shared Dynamic Budget)
 * - Composable Enhancements:
 *   1. `snapshotFreeze`: Keeps static resident prefix byte-for-byte identical across turns in a session to protect LLM KV/Prompt Cache
 *   2. `branchVisibility`: Auto-filters L1 runtime memories by active Git branch
 *   3. `autoCapture`: Appends bounded Smart Gate proactive capture guidance
 *   4. `subagentIsolation`: Strips personal `USER.md` profile preferences for subagents/swarms while keeping hard Guardrails
 * - Anti-Rot Protection: Pauses drifted/missing code-anchored L1 memories from automatic resident injection
 */
export class ContextCompiler {
  constructor(
    private readonly docs: DocumentVault,
    private readonly runtime: RuntimeMemoryStore,
    private readonly tasks: TaskStore,
    private readonly sessions: SessionStore,
    private readonly search: SearchEngine,
    private readonly spaces?: MemorySpaceStore,
    private readonly settings?: SettingsStore,
    private readonly paths?: VaultPaths,
  ) {}

  getTierStats(projectInput?: string): TierWatermarkStats {
    const project = projectInput ? normalizeProjectKey(projectInput) : undefined;
    const cfg = this.settings?.get().tiers ?? {
      l0BudgetBytes: 8192,
      l1BudgetBytes: 16384,
      l2BudgetBytes: 10 * 1024 * 1024,
      autoSleepConsolidate: true,
    };

    const allFacts = this.runtime.list({ includeInactive: true });
    const allDocs = this.docs.readIndex().documents;

    let l0UsedBytes = 0;
    let l0Count = 0;
    let l0PinnedCount = 0;
    let l1UsedBytes = 0;
    let l1Count = 0;
    let l1PinnedCount = 0;
    let l2UsedBytes = 0;
    let l2NoteCount = 0;
    let l2FactCount = 0;
    let l2DigestCount = 0;
    let l3Count = 0;
    let l3FactCount = 0;
    let l3DocCount = 0;
    let l3Bytes = 0;
    const l1BytesBySpace = new Map<string, number>();

    for (const f of allFacts) {
      const sp = normalizeProjectKey(f.spaceId || f.domain || "personal");
      if (this.spaces && !this.spaces.isRecallEnabled(sp)) continue;
      if (project && f.tier !== "L0" && normalizeProjectKey(f.domain) !== project && f.domain !== "personal") {
        continue;
      }
      const bytes = Buffer.byteLength(f.content, "utf8");
      if (f.tier === "L3" || f.validity !== "active") {
        l3Count++;
        l3FactCount++;
        l3Bytes += bytes;
      } else if (f.tier === "L0") {
        l0Count++;
        l0UsedBytes += bytes;
        if (f.pinned) l0PinnedCount++;
      } else if (f.tier === "L1") {
        l1Count++;
        l1UsedBytes += bytes;
        l1BytesBySpace.set(sp, (l1BytesBySpace.get(sp) ?? 0) + bytes);
        if (f.pinned) l1PinnedCount++;
      } else {
        l2FactCount++;
        l2UsedBytes += bytes;
      }
    }

    for (const d of allDocs) {
      const sp = d.spaceId || d.project || "personal";
      if (this.spaces && !this.spaces.isRecallEnabled(sp)) continue;
      if (project && normalizeProjectKey(d.project) !== project && d.project !== "personal") continue;
      if (d.status === "archived") {
        l3Count++;
        l3DocCount++;
        l3Bytes += d.sizeBytes;
      } else {
        l2NoteCount++;
        l2UsedBytes += d.sizeBytes;
        if (d.tags?.includes("sleep-digest")) l2DigestCount++;
      }
    }

    let l1PeakSpaceId: string | undefined;
    let l1PeakSpaceBytes = 0;
    for (const [sp, bytes] of l1BytesBySpace) {
      if (bytes > l1PeakSpaceBytes) {
        l1PeakSpaceBytes = bytes;
        l1PeakSpaceId = sp;
      }
    }
    const l1ActiveSpaces = Math.max(1, l1BytesBySpace.size);
    const l1EffectiveBudgetBytes = project ? cfg.l1BudgetBytes : cfg.l1BudgetBytes * l1ActiveSpaces;
    const l0AllPinnedOverflow = l0Count > 0 && l0UsedBytes > cfg.l0BudgetBytes && l0PinnedCount >= l0Count;

    return {
      l0UsedBytes,
      l0BudgetBytes: cfg.l0BudgetBytes,
      l0Count,
      l0PinnedCount,
      l0AllPinnedOverflow,
      l1UsedBytes,
      l1BudgetBytes: cfg.l1BudgetBytes,
      l1EffectiveBudgetBytes,
      l1ActiveSpaces,
      l1PeakSpaceId,
      l1PeakSpaceBytes,
      l1Count,
      l1PinnedCount,
      l2UsedBytes,
      l2BudgetBytes: cfg.l2BudgetBytes,
      l2NoteCount,
      l2FactCount,
      l2DigestCount,
      l3Count,
      l3FactCount,
      l3DocCount,
      l3Bytes,
    };
  }

  private isWorkspaceExcluded(workspacePath?: string): boolean {
    if (!workspacePath || !this.settings) return false;
    const excluded = this.settings.get().excludedWorkspaces;
    if (excluded.length === 0) return false;
    const target = normalizeCrossOsPath(workspacePath);
    if (!target) return false;
    return excluded.some((w) => normalizeCrossOsPath(w) === target);
  }

  compile(options: CompileViewOptions = {}): CompiledContextView {
    const settingsCfg = this.settings?.get();
    const charBudget = Math.max(800, options.charBudget ?? settingsCfg?.contextBudgetChars ?? 6500);
    const mainStrategy: MainStrategyId = options.mainStrategy ?? settingsCfg?.mainStrategy ?? "three-tier";
    const enh = settingsCfg?.enhancements ?? {
      snapshotFreeze: true,
      branchVisibility: true,
      autoCapture: true,
      subagentIsolation: true,
    };

    const project = options.project
      ? normalizeProjectKey(options.project)
      : options.workspacePath
        ? normalizeProjectKey(options.workspacePath)
        : undefined;

    if (this.isWorkspaceExcluded(options.workspacePath)) {
      return {
        project,
        workspacePath: options.workspacePath,
        recallReason: options.recallReason,
        mainStrategy,
        snapshotFrozen: false,
        driftedExcludedCount: 0,
        generatedAt: nowIso(),
        charBudget,
        l0Facts: [],
        l1Facts: [],
        runtimeFacts: [],
        activeTasks: [],
        relevantDocs: [],
        latestSessions: [],
        renderedMarkdown: "",
      };
    }

    const gitBranch = enh.branchVisibility
      ? options.gitBranch ?? detectGitBranch(options.workspacePath)
      : undefined;

    const l0ByteCap = settingsCfg?.tiers.l0BudgetBytes ?? 8192;
    const l1ByteCap = settingsCfg?.tiers.l1BudgetBytes ?? 16384;

    let excludedBySpaceCount = 0;
    const isAllowedSpace = (sp?: string): boolean => {
      if (!this.spaces) return true;
      const ok = this.spaces.isRecallEnabled(sp);
      if (!ok) excludedBySpaceCount++;
      return ok;
    };

    // Count drifted/missing/symbol-broken L1 memories excluded by Anti-Rot
    const allProjectL1 = this.runtime.list({ tier: "L1", project, validity: "active", gitBranch });
    const isPausedByRot = (f: RuntimeMemoryEntry): boolean =>
      f.rotStatus === "drifted" ||
      f.rotStatus === "missing" ||
      (f.rotStatus === "suspect_stale" && Boolean(f.brokenSymbols?.length));

    const driftedExcludedCount = allProjectL1.filter(isPausedByRot).length;

    // 1. L0 Core Persona & Guardrails (with Subagent Privacy Isolation when enabled)
    let rawL0 = this.runtime
      .list({ tier: "L0", validity: "active", excludeDrifted: true })
      .filter((f) => isAllowedSpace(f.spaceId || f.domain));

    if (options.isSubagent && enh.subagentIsolation) {
      // Subagents keep hard safety guardrails, but never inherit personal USER profile preferences
      rawL0 = rawL0.filter((f) => f.kind === "guardrail");
    }

    const l0Facts: RuntimeMemoryEntry[] = [];
    let l0AccBytes = 0;
    for (const f of rawL0) {
      const b = Buffer.byteLength(f.content, "utf8");
      if (l0AccBytes + b > l0ByteCap && l0Facts.length > 0 && !f.pinned && f.kind !== "guardrail") continue;
      l0Facts.push(f);
      l0AccBytes += b;
      if (l0Facts.length >= (options.maxRuntime ?? 8)) break;
    }

    // 2. L1 Hot Working Memory (Branch-filtered & Anti-Rot protected; block foreign-repo personal decisions from bleeding across repos)
    const isSpecificProject = Boolean(project && project !== "personal");
    const foreignRepoRefRe =
      /(?:[A-Za-z]:[\\/]project[\\/][^\\/\s]+[\\/]([A-Za-z0-9_.-]+)|\bmaple\/([A-Za-z0-9_.-]+))/i;
    const rawL1 = allProjectL1
      .filter((f) => !isPausedByRot(f))
      .filter((f) => isAllowedSpace(f.spaceId || f.domain))
      .filter((f) => {
        if (!isSpecificProject || f.domain !== "personal") return true;
        if (f.pinned || f.kind === "guardrail" || f.kind === "preference") return true;
        const m = f.content.match(foreignRepoRefRe);
        if (!m) return true;
        const refRepo = normalizeProjectKey(m[1] || m[2] || "");
        return !refRepo || refRepo === project;
      });

    const l1Facts: RuntimeMemoryEntry[] = [];
    let l1AccBytes = 0;
    let pinnedChars = 0;
    for (const f of rawL1) {
      const b = Buffer.byteLength(f.content, "utf8");
      if (f.pinned && pinnedChars + f.content.length <= PINNED_CHAR_RESERVATION) {
        l1Facts.push(f);
        l1AccBytes += b;
        pinnedChars += f.content.length;
        continue;
      }
      if (l1AccBytes + b > l1ByteCap && l1Facts.length > 0) continue;
      l1Facts.push(f);
      l1AccBytes += b;
      if (l1Facts.length >= (options.maxRuntime ?? 10)) break;
    }

    const runtimeFacts = [...l0Facts, ...l1Facts];

    // Active Tasks
    const activeTasks = this.tasks
      .list({ project, openOnly: true, limit: (options.maxTasks ?? 8) * 2 })
      .filter((t) => isAllowedSpace(t.project))
      .slice(0, options.maxTasks ?? 8);

    // 3. L2 Warm Knowledge Vault (Routed Cover in `three-tier`, Dynamic Shared Excerpts in `general`)
    const maxDocs = options.maxDocs ?? 5;
    const relevantDocs: CompiledContextView["relevantDocs"] = [];
    const seenDocIds = new Set<string>();

    if (options.query?.trim()) {
      const hits = this.search.search(options.query, {
        project,
        kinds: ["document"],
        limit: maxDocs,
        recordHit: false,
      });
      for (const h of hits) {
        const doc = this.docs.get(h.id);
        if (!doc || seenDocIds.has(doc.id)) continue;
        if (doc.rotStatus === "drifted" || doc.rotStatus === "missing") continue;
        if (!isAllowedSpace(doc.spaceId || doc.project)) continue;
        seenDocIds.add(doc.id);
        relevantDocs.push({
          id: doc.id,
          title: doc.title,
          description: doc.description,
          project: doc.project,
          excerpt: mainStrategy === "three-tier" ? doc.description.slice(0, 140) : h.snippet,
          updatedAt: doc.updatedAt,
        });
      }
    }

    if (relevantDocs.length < maxDocs) {
      const fallback = this.docs.list({
        status: "active",
        project,
        excludeDrifted: true,
        limit: maxDocs * 3,
      });
      for (const d of fallback) {
        if (relevantDocs.length >= maxDocs) break;
        if (seenDocIds.has(d.id)) continue;
        if (!isAllowedSpace(d.spaceId || d.project)) continue;
        seenDocIds.add(d.id);
        relevantDocs.push({
          id: d.id,
          title: d.title,
          description: d.description,
          project: d.project,
          excerpt: d.description.slice(0, mainStrategy === "three-tier" ? 140 : 220),
          updatedAt: d.updatedAt,
        });
      }
    }

    const latestSessions = this.sessions
      .list({ project, limit: (options.maxSessions ?? 3) * 3 })
      .filter((s) => isAllowedSpace(s.project))
      .slice(0, options.maxSessions ?? 3);

    const tierStats = this.getTierStats(project);

    // Check / persist Frozen Resident Prefix when `snapshotFreeze` + `sessionId` are active
    const { residentPrefix, snapshotFrozen } = this.resolveResidentPrefix({
      sessionId: options.sessionId,
      project: project ?? "personal",
      gitBranch: gitBranch ?? "",
      freezeEnabled: enh.snapshotFreeze && Boolean(options.sessionId),
      l0Facts,
      l1Facts,
    });

    const teamPack = options.workspacePath ? loadWorkspaceTeamPack(options.workspacePath) : null;
    const teamFacts = teamPack?.facts ?? [];
    const teamDocs = teamPack?.docs ?? [];

    const renderedMarkdown = this.renderComposableMarkdown(
      {
        project,
        gitBranch,
        mainStrategy,
        autoCapture: enh.autoCapture && !options.isSubagent,
        driftedExcludedCount,
        residentPrefix,
        activeTasks,
        relevantDocs,
        latestSessions,
        teamFacts,
        teamDocs,
      },
      charBudget,
    );

    return {
      project,
      workspacePath: options.workspacePath,
      gitBranch,
      recallReason: options.recallReason,
      mainStrategy,
      snapshotFrozen,
      driftedExcludedCount,
      teamFactsCount: teamFacts.length,
      teamDocsCount: teamDocs.length,
      generatedAt: nowIso(),
      charBudget,
      l0Facts,
      l1Facts,
      tierStats,
      excludedBySpaceCount,
      runtimeFacts,
      activeTasks,
      relevantDocs,
      latestSessions,
      renderedMarkdown,
    };
  }

  private buildResidentPrefixString(
    project: string | undefined,
    gitBranch: string | undefined,
    l0Facts: RuntimeMemoryEntry[],
    l1Facts: RuntimeMemoryEntry[],
  ): string {
    const blocks: string[] = [];
    const headerSuffix = [project, gitBranch ? `branch:${gitBranch}` : ""].filter(Boolean).join(" · ");
    blocks.push(
      `# Memloom Tiered Context${headerSuffix ? ` (${headerSuffix})` : ""}`,
      `> Layered memory projection (L0 Core -> L1 Working -> L2 Routed Cover). Current instructions win; call \`memloom_search\` or \`memloom_read_doc\` on demand.`,
    );

    if (l0Facts.length > 0) {
      const lines = ["## [L0] Core Persona & Guardrail Rules"];
      for (const f of l0Facts) {
        const tag = f.kind === "guardrail" ? "[GUARDRAIL] " : f.pinned ? "[PIN] " : "";
        const compact = f.content.replace(/\s+/g, " ").slice(0, 280);
        lines.push(`- ${tag}${compact}${f.content.length > 280 ? "..." : ""}`);
      }
      blocks.push(lines.join("\n"));
    }

    if (l1Facts.length > 0) {
      const lines = ["## [L1] Active Working Memory"];
      for (const f of l1Facts) {
        const verifyTag = f.rotStatus === "suspect_stale" ? "[VERIFY: code changed] " : "";
        const pinTag = f.pinned ? "[PIN] " : f.importance >= 0.85 ? "[CRITICAL] " : "";
        const compact = f.content.replace(/\s+/g, " ").slice(0, 300);
        lines.push(`- ${verifyTag}${pinTag}[${f.kind.toUpperCase()}] ${compact}${f.content.length > 300 ? "..." : ""}`);
      }
      blocks.push(lines.join("\n"));
    }

    return blocks.join("\n\n");
  }

  private resolveResidentPrefix(params: {
    sessionId?: string;
    project: string;
    gitBranch: string;
    freezeEnabled: boolean;
    l0Facts: RuntimeMemoryEntry[];
    l1Facts: RuntimeMemoryEntry[];
  }): { residentPrefix: string; snapshotFrozen: boolean } {
    const freshPrefix = this.buildResidentPrefixString(
      params.project === "personal" ? undefined : params.project,
      params.gitBranch || undefined,
      params.l0Facts,
      params.l1Facts,
    );

    if (!params.freezeEnabled || !params.sessionId || !this.paths) {
      return { residentPrefix: freshPrefix, snapshotFrozen: false };
    }

    // Checkpoints invalidate freeze ONLY when pinned or guardrail facts change/supersede, or branch/project switches
    const criticalItems = [...params.l0Facts, ...params.l1Facts]
      .filter((f) => f.pinned || f.kind === "guardrail")
      .map((f) => `${f.id}:${f.contentHash}`)
      .sort()
      .join("|");
    const sig = sha256(`${params.project}|${params.gitBranch}|${criticalItems}`);
    const snapFile = path.join(
      this.paths.sessionSnapshotsStateDir,
      `${sha256(params.sessionId).slice(0, 16)}.json`,
    );

    if (fs.existsSync(snapFile)) {
      const existing = readJsonSafe<FrozenResidentSnapshot | null>(snapFile, null);
      if (
        existing &&
        existing.project === params.project &&
        existing.gitBranch === params.gitBranch &&
        existing.pinnedGuardrailSignature === sig &&
        existing.residentMarkdown
      ) {
        return { residentPrefix: existing.residentMarkdown, snapshotFrozen: true };
      }
    }

    const toSave: FrozenResidentSnapshot = {
      version: 1,
      sessionId: params.sessionId,
      project: params.project,
      gitBranch: params.gitBranch,
      pinnedGuardrailSignature: sig,
      residentMarkdown: freshPrefix,
      l0Ids: params.l0Facts.map((f) => f.id),
      l1Ids: params.l1Facts.map((f) => f.id),
      createdAt: nowIso(),
    };
    atomicWriteJsonSync(snapFile, toSave);
    return { residentPrefix: freshPrefix, snapshotFrozen: false };
  }

  private assembleBudgetedSections(
    charBudget: number,
    residentPrefix: string,
    optionalBlocks: Array<{ header?: string; lines: string[] }>,
  ): string {
    const suffix = `\n\n...(trimmed to ${charBudget} chars budget)`;
    const parts: string[] = [];
    let used = 0;
    let omitted = false;

    const pushWhole = (block: string): boolean => {
      const sep = parts.length > 0 ? 2 : 0;
      if (used + sep + block.length + suffix.length > charBudget) return false;
      parts.push(block);
      used += sep + block.length;
      return true;
    };

    if (residentPrefix.length + suffix.length > charBudget) {
      const lines = residentPrefix.split("\n");
      const kept: string[] = [];
      let len = 0;
      for (const line of lines) {
        const sep = kept.length > 0 ? 1 : 0;
        if (len + sep + line.length + suffix.length > charBudget) break;
        kept.push(line);
        len += sep + line.length;
      }
      const head = kept.length > 0 ? kept.join("\n") : residentPrefix.slice(0, Math.max(0, charBudget - suffix.length));
      return `${head}${suffix}`;
    }
    pushWhole(residentPrefix);

    for (const block of optionalBlocks) {
      if (block.lines.length === 0) continue;
      const fullText = block.header ? [block.header, ...block.lines].join("\n") : block.lines.join("\n");
      if (pushWhole(fullText)) continue;
      omitted = true;
      if (!block.header) continue;
      const keptLines: string[] = [block.header];
      let blockLen = block.header.length;
      const sep = parts.length > 0 ? 2 : 0;
      for (const line of block.lines) {
        if (used + sep + blockLen + 1 + line.length + suffix.length > charBudget) break;
        keptLines.push(line);
        blockLen += 1 + line.length;
      }
      if (keptLines.length > 1) {
        const partial = keptLines.join("\n");
        parts.push(partial);
        used += sep + partial.length;
      }
    }

    return omitted ? `${parts.join("\n\n")}${suffix}` : parts.join("\n\n");
  }

  private renderComposableMarkdown(
    data: {
      project?: string;
      gitBranch?: string;
      mainStrategy: MainStrategyId;
      autoCapture: boolean;
      driftedExcludedCount: number;
      residentPrefix: string;
      activeTasks: CompiledContextView["activeTasks"];
      relevantDocs: CompiledContextView["relevantDocs"];
      latestSessions: CompiledContextView["latestSessions"];
      teamFacts?: RuntimeMemoryEntry[];
      teamDocs?: Array<{ id: string; title: string; description: string }>;
    },
    charBudget: number,
  ): string {
    const optionalBlocks: Array<{ header?: string; lines: string[] }> = [];

    if ((data.teamFacts && data.teamFacts.length > 0) || (data.teamDocs && data.teamDocs.length > 0)) {
      const teamLines: string[] = [];
      for (const tf of (data.teamFacts ?? []).slice(0, 8)) {
        const tag = tf.kind === "guardrail" ? "[GUARDRAIL] " : "";
        teamLines.push(`- ${tag}${tf.content.slice(0, 260)}`);
      }
      for (const td of (data.teamDocs ?? []).slice(0, 4)) {
        teamLines.push(`- [TEAM-DOC] **${td.title}**: ${td.description.slice(0, 140)}`);
      }
      optionalBlocks.push({ header: "## [TEAM] Repository Shared Memory (Read-Only)", lines: teamLines });
    }

    if (data.activeTasks.length > 0) {
      const taskLines = data.activeTasks.map((t) => {
        const next = t.nextStep ? ` — Next: ${t.nextStep}` : "";
        const blockers = t.blockers?.length ? ` [Blocked: ${t.blockers.join("; ")}]` : "";
        return `- [TASK ${t.status}/${t.priority}] **${t.title}** (\`${t.id.slice(0, 8)}\`)${next}${blockers}`;
      });
      optionalBlocks.push({ header: "## [L1-Tasks] Open Tasks", lines: taskLines });
    }

    if (data.relevantDocs.length > 0 || data.latestSessions.length > 0) {
      const heading =
        data.mainStrategy === "three-tier"
          ? "## [L2] Routed Knowledge Cover & Handoffs"
          : "## [L2] Warm Knowledge Vault & Session Handoffs";
      const l2Lines: string[] = [];
      for (const d of data.relevantDocs) {
        l2Lines.push(`- [NOTE] **${d.title}** (id:\`${d.id.slice(0, 8)}\`): ${d.excerpt}`);
      }
      for (const s of data.latestSessions) {
        l2Lines.push(
          `- [HANDOFF] **${s.title}** (${s.sourceAgent}, ${s.updatedAt.slice(0, 10)}, id:\`${s.id.slice(0, 8)}\`): ${s.summary}`,
        );
      }
      optionalBlocks.push({ header: heading, lines: l2Lines });
    }

    if (data.driftedExcludedCount > 0) {
      optionalBlocks.push({
        lines: [
          `> [Anti-Rot Notice] ${data.driftedExcludedCount} code-anchored memory item(s) paused due to file move/deletion. Run \`memloom_open_workbench\` to review or self-heal anchors.`,
        ],
      });
    }

    if (data.autoCapture) {
      optionalBlocks.push({
        lines: [
          `> [Auto-Capture Guidance] Record verified pitfalls, architectural decisions, or durable user preferences via \`memloom_remember\`; evolve outdated facts via \`memloom_fact_supersede\`.`,
        ],
      });
    }

    const fullSections = [
      data.residentPrefix,
      ...optionalBlocks.map((b) => (b.header ? [b.header, ...b.lines].join("\n") : b.lines.join("\n"))),
    ].filter(Boolean);
    const joined = fullSections.join("\n\n");
    if (joined.length <= charBudget) return joined;
    return this.assembleBudgetedSections(charBudget, data.residentPrefix, optionalBlocks);
  }
}
