import fs from "node:fs";
import path from "node:path";
import { atomicWriteJsonSync, normalizeProjectKey, nowIso, readJsonSafe } from "../config.js";
import type {
  FactRecord,
  MemorySpaceKind,
  NoteRecord,
  SessionRecord,
  SpaceRecord,
  TaskRecord,
  VaultPaths,
  WriteGatePolicy,
} from "../types.js";
import { isEphemeralSpaceId } from "../engine/bootstrap.js";
import { RecordRepository } from "./repository.js";

export type SpaceEdgeType = "temporal" | "semantic" | "causal" | "entity";

export interface SpaceGraphEdge {
  sourceId: string;
  targetId: string;
  type: SpaceEdgeType;
  label?: string;
  weight?: number;
  createdAt: string;
}

export interface MnemonCompatSpaceEntry {
  id: string;
  name: string;
  description: string;
  active: boolean;
  provider?: { id: string; location?: string };
  createdAt: string;
  updatedAt: string;
}

export interface UpsertSpaceInput {
  id?: string;
  name: string;
  description?: string;
  kind?: MemorySpaceKind;
  recallEnabled?: boolean;
  writePolicy?: WriteGatePolicy;
  providerId?: string;
  providerConfig?: Record<string, string | number | boolean>;
  workspacePath?: string;
  tags?: string[];
  autoSeededAt?: string;
}

export interface SpaceSummary extends SpaceRecord {
  stats: {
    l0Facts: number;
    l1Facts: number;
    l2Facts: number;
    l2Notes: number;
    l3Archived: number;
    tasks: number;
    sessions: number;
    edges: number;
    totalBytes: number;
  };
}

export interface LegacyIsolationReport {
  spaceId: string;
  factsMoved: number;
  notesMoved: number;
  tasksMoved: number;
  sessionsMoved: number;
}

export interface EphemeralCleanupReport {
  dryRun: boolean;
  targetSpaceId: string;
  cleanedSpaces: string[];
  factsMoved: number;
  notesMoved: number;
  tasksMoved: number;
  sessionsMoved: number;
}

/**
 * Pure-File Memory Spaces Store (Zero SQLite).
 * - Synchronizes `data/.dsh-memory-bodies.json` for compatibility with dsh-mnemon's registry
 * - Stores 4-type semantic graph edges in `data/<spaceId>/edges.json` (`temporal | semantic | causal | entity`)
 * - Supports optional remote Memory Space Provider binding (`memloom-native`, `mem0`, `openviking`, `hindsight`, `supermemory`)
 */
export class MemorySpaceStore {
  constructor(
    private readonly repo: RecordRepository,
    private readonly paths?: VaultPaths,
  ) {
    this.syncFromExternalRegistryIfNeeded();
  }

  private syncFromExternalRegistryIfNeeded(): void {
    if (!this.paths || !fs.existsSync(this.paths.spacesRegistryPath)) return;
    try {
      const raw = readJsonSafe<{ bodies?: Array<Record<string, unknown>>; spaces?: Array<Record<string, unknown>> }>(
        this.paths.spacesRegistryPath,
        {},
      );
      const list = Array.isArray(raw.spaces) ? raw.spaces : Array.isArray(raw.bodies) ? raw.bodies : [];
      for (const item of list) {
        const id = typeof item.id === "string" ? normalizeProjectKey(item.id) : "";
        if (!id || this.repo.get<SpaceRecord>("spaces", id)) continue;
        const now = nowIso();
        const providerObj = item.provider && typeof item.provider === "object" ? (item.provider as Record<string, unknown>) : undefined;
        this.repo.put<SpaceRecord>(
          "spaces",
          {
            id,
            collection: "spaces",
            rev: 1,
            createdAt: typeof item.createdAt === "string" ? item.createdAt : now,
            updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : now,
            updatedByDevice: this.repo.deviceId,
            name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : id,
            description: typeof item.description === "string" ? item.description : "",
            kind: "project",
            recallEnabled: item.active !== false,
            writePolicy: "smart_gate",
            providerId: typeof providerObj?.id === "string" ? providerObj.id : "memloom-native",
            tags: [],
          },
          "external-space-sync",
        );
      }
    } catch {
      // non-blocking
    }
  }

  flushCompatRegistry(): void {
    if (!this.paths) return;
    fs.mkdirSync(this.paths.dataDir, { recursive: true });
    const stored = this.repo.list<SpaceRecord>("spaces");
    const bodies: MnemonCompatSpaceEntry[] = stored.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      active: s.recallEnabled,
      provider: {
        id: s.providerId || "memloom-native",
        location: path.join(this.paths!.dataDir, s.id),
      },
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));

    // Preserve any unknown fields in existing .dsh-memory-bodies.json if present
    const existing = readJsonSafe<Record<string, unknown>>(this.paths.spacesRegistryPath, {});
    atomicWriteJsonSync(this.paths.spacesRegistryPath, {
      ...existing,
      version: 1,
      bodies,
      spaces: bodies,
    });
  }

  listEdges(spaceIdInput: string): SpaceGraphEdge[] {
    if (!this.paths) return [];
    const sp = normalizeProjectKey(spaceIdInput);
    const p = path.join(this.paths.dataDir, sp, "edges.json");
    const raw = readJsonSafe<{ edges?: SpaceGraphEdge[] }>(p, {});
    return Array.isArray(raw.edges) ? raw.edges : [];
  }

  addEdge(spaceIdInput: string, edge: Omit<SpaceGraphEdge, "createdAt">): SpaceGraphEdge {
    if (!this.paths) {
      return { ...edge, createdAt: nowIso() };
    }
    const sp = normalizeProjectKey(spaceIdInput);
    const spDir = path.join(this.paths.dataDir, sp);
    fs.mkdirSync(spDir, { recursive: true });
    const edges = this.listEdges(sp);
    const created: SpaceGraphEdge = { ...edge, createdAt: nowIso() };
    const filtered = edges.filter(
      (e) => !(e.sourceId === edge.sourceId && e.targetId === edge.targetId && e.type === edge.type),
    );
    filtered.push(created);
    atomicWriteJsonSync(path.join(spDir, "edges.json"), { version: 1, edges: filtered });
    return created;
  }

  private defaultPersonaSpace(): SpaceRecord {
    const now = nowIso();
    return {
      id: "personal",
      collection: "spaces",
      rev: 1,
      createdAt: now,
      updatedAt: now,
      updatedByDevice: this.repo.deviceId,
      name: "Core Persona & Guardrails",
      description: "Global personal preferences, collaboration habits, and cross-project redlines (L0/L1).",
      kind: "persona",
      recallEnabled: true,
      writePolicy: "smart_gate",
      providerId: "memloom-native",
      tags: ["core", "persona"],
    };
  }

  get(idInput: string): SpaceRecord | null {
    const id = normalizeProjectKey(idInput);
    const found = this.repo.get<SpaceRecord>("spaces", id);
    if (found) return found;
    if (id === "personal") return this.defaultPersonaSpace();
    return null;
  }

  upsert(input: UpsertSpaceInput): SpaceRecord {
    const id = normalizeProjectKey(input.id || input.name);
    const existing = this.repo.get<SpaceRecord>("spaces", id);
    const now = nowIso();
    const record: SpaceRecord = {
      id,
      collection: "spaces",
      rev: existing ? existing.rev + 1 : 1,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      updatedByDevice: this.repo.deviceId,
      name: input.name.trim() || existing?.name || id,
      description: input.description?.trim() ?? existing?.description ?? "",
      kind: input.kind ?? existing?.kind ?? "project",
      recallEnabled: input.recallEnabled ?? existing?.recallEnabled ?? true,
      writePolicy: input.writePolicy ?? existing?.writePolicy ?? "smart_gate",
      providerId: input.providerId ?? existing?.providerId ?? "memloom-native",
      providerConfig: input.providerConfig ?? existing?.providerConfig,
      workspacePath: input.workspacePath ?? existing?.workspacePath,
      tags: Array.from(new Set([...(existing?.tags ?? []), ...(input.tags ?? [])].filter(Boolean))),
      autoSeededAt: input.autoSeededAt ?? existing?.autoSeededAt,
    };
    const saved = this.repo.put("spaces", record, `space-upsert:${id}`);
    this.flushCompatRegistry();
    return saved;
  }

  setRecall(idInput: string, recallEnabled: boolean): SpaceRecord {
    const id = normalizeProjectKey(idInput);
    const existing = this.get(id);
    if (!existing) {
      return this.upsert({ id, name: id, recallEnabled });
    }
    const saved = this.repo.put("spaces", { ...existing, recallEnabled }, `space-recall:${id}=${recallEnabled}`);
    this.flushCompatRegistry();
    return saved;
  }

  setWritePolicy(idInput: string, writePolicy: WriteGatePolicy): SpaceRecord {
    const id = normalizeProjectKey(idInput);
    const existing = this.get(id);
    if (!existing) {
      return this.upsert({ id, name: id, writePolicy });
    }
    const saved = this.repo.put("spaces", { ...existing, writePolicy }, `space-policy:${id}=${writePolicy}`);
    this.flushCompatRegistry();
    return saved;
  }

  remove(idInput: string): boolean {
    const id = normalizeProjectKey(idInput);
    if (id === "personal") return false;
    const ok = this.repo.softDelete<SpaceRecord>("spaces", id, `space-delete:${id}`);
    if (ok) this.flushCompatRegistry();
    return ok;
  }

  isRecallEnabled(spaceIdOrDomain?: string): boolean {
    if (!spaceIdOrDomain) return true;
    const key = normalizeProjectKey(spaceIdOrDomain);
    const rec = this.repo.get<SpaceRecord>("spaces", key);
    if (!rec) return true;
    return rec.recallEnabled !== false;
  }

  listWithStats(): SpaceSummary[] {
    const stored = new Map<string, SpaceRecord>();
    for (const s of this.repo.list<SpaceRecord>("spaces")) {
      stored.set(normalizeProjectKey(s.id), s);
    }

    const facts = this.repo.list<FactRecord>("facts");
    const notes = this.repo.list<NoteRecord>("notes");
    const tasks = this.repo.list<TaskRecord>("tasks");
    const sessions = this.repo.list<SessionRecord>("sessions");

    const allKeys = new Set<string>(["personal", ...stored.keys()]);
    for (const f of facts) allKeys.add(normalizeProjectKey(f.spaceId || f.domain));
    for (const n of notes) allKeys.add(normalizeProjectKey(n.spaceId || n.domain));
    for (const t of tasks) allKeys.add(normalizeProjectKey(t.domain));
    for (const s of sessions) allKeys.add(normalizeProjectKey(s.domain));

    const summaries: SpaceSummary[] = [];
    const now = nowIso();

    for (const key of allKeys) {
      if (!key) continue;
      const base: SpaceRecord = stored.get(key) ?? {
        id: key,
        collection: "spaces",
        rev: 1,
        createdAt: now,
        updatedAt: now,
        updatedByDevice: this.repo.deviceId,
        name: key === "personal" ? "Core Persona & Guardrails" : key,
        description:
          key === "legacy-dsh"
            ? "Isolated historical records imported from DeepSeek Harness / Mnemon."
            : `Project / domain memory space (${key}).`,
        kind: key === "personal" ? "persona" : key.startsWith("legacy") ? "legacy" : "project",
        recallEnabled: !key.startsWith("legacy"),
        writePolicy: key.startsWith("legacy") ? "readonly" : "smart_gate",
        providerId: "memloom-native",
        tags: [],
      };

      const spFacts = facts.filter((f) => normalizeProjectKey(f.spaceId || f.domain) === key);
      const spNotes = notes.filter((n) => normalizeProjectKey(n.spaceId || n.domain) === key);
      const spTasks = tasks.filter((t) => normalizeProjectKey(t.domain) === key);
      const spSessions = sessions.filter((s) => normalizeProjectKey(s.domain) === key);
      const edgeCount = this.listEdges(key).length;

      let l0Facts = 0;
      let l1Facts = 0;
      let l2Facts = 0;
      let l3Archived = 0;
      let totalBytes = 0;

      for (const f of spFacts) {
        totalBytes += Buffer.byteLength(f.content, "utf8");
        if (f.validity === "superseded" || f.validity === "stale" || f.tier === "L3") {
          l3Archived++;
        } else if (f.tier === "L0" || (!f.tier && (f.target === "user" || f.kind === "preference" || f.kind === "guardrail"))) {
          l0Facts++;
        } else if (f.tier === "L2") {
          l2Facts++;
        } else {
          l1Facts++;
        }
      }

      let l2Notes = 0;
      for (const n of spNotes) {
        totalBytes += Buffer.byteLength(n.body, "utf8");
        if (n.status === "archived") l3Archived++;
        else l2Notes++;
      }

      summaries.push({
        ...base,
        stats: {
          l0Facts,
          l1Facts,
          l2Facts,
          l2Notes,
          l3Archived,
          tasks: spTasks.length,
          sessions: spSessions.length,
          edges: edgeCount,
          totalBytes,
        },
      });
    }

    return summaries.sort((a, b) => {
      if (a.kind === "persona" && b.kind !== "persona") return -1;
      if (b.kind === "persona" && a.kind !== "persona") return 1;
      if (a.recallEnabled !== b.recallEnabled) return a.recallEnabled ? -1 : 1;
      return b.stats.totalBytes - a.stats.totalBytes;
    });
  }

  isolateLegacyImports(): LegacyIsolationReport {
    const legacySpaceId = "legacy-dsh";
    let factsMoved = 0;
    let notesMoved = 0;
    let tasksMoved = 0;
    let sessionsMoved = 0;

    for (const f of this.repo.list<FactRecord>("facts")) {
      const isLegacy =
        f.sourceAgent === "dsh-mnemon" ||
        f.sourceAgent === "deepseek-harness" ||
        f.tags.some((t) => t.startsWith("imported:"));
      if (isLegacy && f.spaceId !== legacySpaceId) {
        this.repo.put<FactRecord>("facts", { ...f, spaceId: legacySpaceId, tier: "L2" }, "isolate-legacy-fact");
        factsMoved++;
      }
    }

    for (const n of this.repo.list<NoteRecord>("notes")) {
      const isLegacy =
        n.sourceAgent === "dsh-mnemon" ||
        n.sourceAgent === "deepseek-harness" ||
        n.tags.some((t) => t.startsWith("imported:"));
      if (isLegacy && n.spaceId !== legacySpaceId) {
        this.repo.put<NoteRecord>("notes", { ...n, spaceId: legacySpaceId }, "isolate-legacy-note");
        notesMoved++;
      }
    }

    for (const t of this.repo.list<TaskRecord>("tasks")) {
      if ((t.sourceAgent === "dsh-mnemon" || t.sourceAgent === "deepseek-harness") && t.domain !== legacySpaceId) {
        this.repo.put<TaskRecord>("tasks", { ...t, domain: legacySpaceId }, "isolate-legacy-task");
        tasksMoved++;
      }
    }

    for (const s of this.repo.list<SessionRecord>("sessions")) {
      if ((s.sourceAgent === "dsh-mnemon" || s.sourceAgent === "deepseek-harness") && s.domain !== legacySpaceId) {
        this.repo.put<SessionRecord>("sessions", { ...s, domain: legacySpaceId }, "isolate-legacy-session");
        sessionsMoved++;
      }
    }

    this.upsert({
      id: legacySpaceId,
      name: "Legacy Imported Archive (Muted)",
      description:
        "Historical memories imported from DeepSeek Harness / Mnemon. Muted from active prompt injection & recall by default.",
      kind: "legacy",
      recallEnabled: false,
      writePolicy: "readonly",
      tags: ["legacy", "isolated"],
    });

    return { spaceId: legacySpaceId, factsMoved, notesMoved, tasksMoved, sessionsMoved };
  }

  /**
   * Safely cleans empty and ephemeral (timestamp/tmp/worktree) spaces by migrating any existing
   * records into muted `legacy-ephemeral` (zero data loss) and soft-deleting the ephemeral space record.
   */
  cleanupEphemeralSpaces(options?: { dryRun?: boolean }): EphemeralCleanupReport {
    const dryRun = Boolean(options?.dryRun);
    const targetSpaceId = "legacy-ephemeral";
    const summaries = this.listWithStats();
    const candidates = summaries.filter((sp) => {
      if (sp.id === "personal" || sp.id.startsWith("legacy")) return false;
      const totalItems =
        sp.stats.l0Facts +
        sp.stats.l1Facts +
        sp.stats.l2Facts +
        sp.stats.l2Notes +
        sp.stats.l3Archived +
        sp.stats.tasks +
        sp.stats.sessions;
      const isEmptyUnseeded = totalItems === 0 && !sp.autoSeededAt;
      return isEphemeralSpaceId(sp.id) || isEmptyUnseeded;
    });

    const cleanedSpaces = candidates.map((c) => c.id);
    const targetSet = new Set(cleanedSpaces.map((id) => normalizeProjectKey(id)));
    if (cleanedSpaces.length === 0) {
      return { dryRun, targetSpaceId, cleanedSpaces: [], factsMoved: 0, notesMoved: 0, tasksMoved: 0, sessionsMoved: 0 };
    }

    const factsToMove = this.repo.list<FactRecord>("facts").filter((f) => targetSet.has(normalizeProjectKey(f.spaceId || f.domain)));
    const notesToMove = this.repo.list<NoteRecord>("notes").filter((n) => targetSet.has(normalizeProjectKey(n.spaceId || n.domain)));
    const tasksToMove = this.repo.list<TaskRecord>("tasks").filter((t) => targetSet.has(normalizeProjectKey(t.domain)));
    const sessionsToMove = this.repo.list<SessionRecord>("sessions").filter((s) => targetSet.has(normalizeProjectKey(s.domain)));

    if (!dryRun) {
      for (const f of factsToMove) {
        this.repo.put<FactRecord>("facts", { ...f, spaceId: targetSpaceId, domain: targetSpaceId, tier: "L2" }, "cleanup-ephemeral-fact");
      }
      for (const n of notesToMove) {
        this.repo.put<NoteRecord>("notes", { ...n, spaceId: targetSpaceId, domain: targetSpaceId }, "cleanup-ephemeral-note");
      }
      for (const t of tasksToMove) {
        this.repo.put<TaskRecord>("tasks", { ...t, domain: targetSpaceId }, "cleanup-ephemeral-task");
      }
      for (const s of sessionsToMove) {
        this.repo.put<SessionRecord>("sessions", { ...s, domain: targetSpaceId }, "cleanup-ephemeral-session");
      }
      if (factsToMove.length + notesToMove.length + tasksToMove.length + sessionsToMove.length > 0) {
        this.upsert({
          id: targetSpaceId,
          name: "Ephemeral & Temp Archive (Muted)",
          description: "Records safely migrated from temporary, timestamped, or worktree spaces. Muted from active recall.",
          kind: "legacy",
          recallEnabled: false,
          writePolicy: "readonly",
          tags: ["legacy", "ephemeral"],
        });
      }
      for (const spId of cleanedSpaces) {
        if (this.repo.get<SpaceRecord>("spaces", spId)) {
          this.repo.softDelete<SpaceRecord>("spaces", spId, `cleanup-ephemeral-space:${spId}`);
        }
      }
      this.flushCompatRegistry();
    }

    return {
      dryRun,
      targetSpaceId,
      cleanedSpaces,
      factsMoved: factsToMove.length,
      notesMoved: notesToMove.length,
      tasksMoved: tasksToMove.length,
      sessionsMoved: sessionsToMove.length,
    };
  }
}
