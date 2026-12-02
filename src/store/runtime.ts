import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { atomicWriteFileSync, atomicWriteJsonSync, normalizeProjectKey, nowIso, readJsonSafe, sha256 } from "../config.js";
import { redactText } from "../security/redactor.js";
import type { FactKind, FactRecord, FactValidity, MemoryTier, RuntimeMemoryEntry, VaultPaths } from "../types.js";
import { RevisionConflictError, withFileLockSync } from "./file-lock.js";
import { RecordRepository } from "./repository.js";
import { SettingsStore } from "./settings.js";
import { ulid } from "./ulid.js";

export type MnemonImportanceLevel = "critical" | "normal" | "low";

export interface MnemonCompatRuntimeEntry {
  content: string;
  created_at: string;
  updated_at: string;
  target: "memory" | "user";
  importance: MnemonImportanceLevel;
  pinned?: boolean;
  branches?: string[];
  origin?: {
    machine: string;
    label: string;
    at: string;
  };
}

export interface MnemonCompatRuntimeFile {
  version: 1;
  entries: MnemonCompatRuntimeEntry[];
}

export interface SpaceInsightLine {
  id: string;
  content: string;
  category: FactKind;
  importance: number;
  tags: string[];
  anchors: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface AddRuntimeMemoryInput {
  id?: string;
  content: string;
  project?: string;
  domain?: string;
  spaceId?: string;
  tier?: MemoryTier;
  kind?: FactKind;
  anchors?: string[];
  branches?: string[];
  tags?: string[];
  importance?: number;
  pinned?: boolean;
  target?: "memory" | "user";
  sourceAgent?: string;
  expectedRevision?: string;
}

export interface UpdateRuntimeMemoryPatch {
  content?: string;
  project?: string;
  domain?: string;
  spaceId?: string;
  tier?: MemoryTier;
  kind?: FactKind;
  validity?: FactValidity;
  anchors?: string[];
  branches?: string[];
  tags?: string[];
  importance?: number;
  pinned?: boolean;
  target?: "memory" | "user";
  rotStatus?: FactRecord["rotStatus"];
  suggestedAnchors?: Record<string, string>;
  rotReason?: string;
  rotGitChurn?: FactRecord["rotGitChurn"];
  brokenSymbols?: string[];
  touchUpdatedAt?: boolean;
}

const RUNTIME_ENTRY_DELIMITER = "\n§\n";
const VALID_BRANCH_RE = /^[A-Za-z0-9._/-]{1,128}$/;

export function numberToMnemonImportance(val: number): MnemonImportanceLevel {
  if (val >= 0.85) return "critical";
  if (val <= 0.45) return "low";
  return "normal";
}

export function mnemonImportanceToNumber(level?: string | number): number {
  if (typeof level === "number" && Number.isFinite(level)) {
    return Math.max(0, Math.min(1, level));
  }
  if (level === "critical") return 0.92;
  if (level === "low") return 0.4;
  return 0.75;
}

export function sanitizeRuntimeContent(raw: string): string {
  // Replace reserved dsh-mnemon § delimiter & collapse multi-line runtime whitespace safely
  return raw.replace(/§/g, "S.").trim();
}

export function normalizeBranches(branches?: string[], target: "memory" | "user" = "memory"): string[] | undefined {
  if (target === "user" || !Array.isArray(branches) || branches.length === 0) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const b of branches) {
    const clean = String(b || "").trim();
    if (!clean || !VALID_BRANCH_RE.test(clean) || clean.includes("..") || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out.length > 0 ? out : undefined;
}

export function inferFactTier(rec: Pick<FactRecord, "tier" | "validity" | "target" | "kind">): MemoryTier {
  if (rec.validity === "superseded" || rec.validity === "stale") return "L3";
  if (rec.tier === "L0" || rec.tier === "L1" || rec.tier === "L2" || rec.tier === "L3") return rec.tier;
  if (rec.target === "user" || rec.kind === "preference" || rec.kind === "guardrail") return "L0";
  return "L1";
}

function toEntry(rec: FactRecord): RuntimeMemoryEntry {
  return {
    id: rec.id,
    content: rec.content,
    project: rec.domain,
    domain: rec.domain,
    spaceId: rec.spaceId || rec.domain,
    tier: inferFactTier(rec),
    kind: rec.kind,
    validity: rec.validity,
    validFrom: rec.validFrom,
    validUntil: rec.validUntil,
    supersededBy: rec.supersededBy,
    anchors: rec.anchors,
    branches: rec.branches,
    tags: rec.tags,
    importance: rec.importance,
    pinned: rec.pinned,
    target: rec.target,
    sourceAgent: rec.sourceAgent,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    contentHash: rec.contentHash,
    rev: rec.rev,
    rotStatus: rec.rotStatus,
    suggestedAnchors: rec.suggestedAnchors,
    rotReason: rec.rotReason,
    rotGitChurn: rec.rotGitChurn,
    brokenSymbols: rec.brokenSymbols,
  };
}

/**
 * Pure-File Bi-Temporal Fact & Runtime Memory Store (Zero SQLite).
 * - Maintains 100% dsh-mnemon-compatible `runtime/memories.json`, `runtime/USER.md`, `runtime/MEMORY.md`
 *   protected by `.memories.lock`
 * - Persists L2/L3 space facts into readable `data/<spaceId>/insights.jsonl`
 * - Preserves full bi-temporal lineage, anchors, and metadata in `state/memloom/records/facts/`
 * - Bi-directionally ingests any external edits made directly to `runtime/memories.json` by dsh-mnemon!
 */
export class RuntimeMemoryStore {
  private lastExternalMtimeMs = -1;

  constructor(
    private readonly paths: VaultPaths,
    private readonly repo: RecordRepository,
    private readonly settings: SettingsStore,
  ) {}

  getRuntimeRevision(): string {
    if (!fs.existsSync(this.paths.runtimeJsonPath)) return sha256("");
    return sha256(fs.readFileSync(this.paths.runtimeJsonPath));
  }

  /**
   * Synchronizes external entries written directly into `runtime/memories.json` (e.g. by dsh-mnemon)
   * into Memloom's sidecar store without duplicating existing entries.
   */
  syncFromExternalIfNeeded(): void {
    if (!fs.existsSync(this.paths.runtimeJsonPath)) return;
    try {
      const stat = fs.statSync(this.paths.runtimeJsonPath);
      if (stat.mtimeMs === this.lastExternalMtimeMs) return;
      this.lastExternalMtimeMs = stat.mtimeMs;

      const raw = readJsonSafe<{ version?: number; entries?: Array<Record<string, unknown>> }>(
        this.paths.runtimeJsonPath,
        {},
      );
      if (!Array.isArray(raw.entries) || raw.entries.length === 0) return;

      const existingHashes = new Set(
        this.repo
          .list<FactRecord>("facts")
          .filter((f) => f.validity !== "superseded")
          .map((f) => f.contentHash),
      );

      for (const item of raw.entries) {
        if (typeof item.content !== "string" || !item.content.trim()) continue;
        const clean = sanitizeRuntimeContent(item.content);
        const h = sha256(clean);
        if (existingHashes.has(h)) continue;
        existingHashes.add(h);

        const target = item.target === "user" ? "user" : "memory";
        const now = nowIso();
        const createdAt = typeof item.created_at === "string" ? item.created_at : now;
        const updatedAt = typeof item.updated_at === "string" ? item.updated_at : createdAt;
        const branches = normalizeBranches(
          Array.isArray(item.branches) ? item.branches.map(String) : undefined,
          target,
        );
        const rec: FactRecord = {
          id: ulid(),
          collection: "facts",
          rev: 1,
          createdAt,
          updatedAt,
          updatedByDevice: this.repo.deviceId,
          content: clean,
          domain: "personal",
          spaceId: "personal",
          tier: target === "user" ? "L0" : "L1",
          kind: target === "user" ? "preference" : "fact",
          validity: "active",
          validFrom: createdAt,
          anchors: [],
          branches,
          tags: [],
          importance: mnemonImportanceToNumber(item.importance as string | number | undefined),
          pinned: Boolean(item.pinned),
          target,
          sourceAgent: "dsh-mnemon",
          contentHash: h,
        };
        this.repo.put("facts", rec, "external-runtime-sync");
      }
    } catch {
      // Ignore transient external write race
    }
  }

  /**
   * Flushes active L0/L1 entries to dsh-mnemon compatible `runtime/memories.json` + `USER.md` + `MEMORY.md`,
   * and L2/L3 entries to `data/<spaceId>/insights.jsonl`.
   */
  flushCompatFiles(expectedRevision?: string): void {
    withFileLockSync(this.paths.runtimeLockPath, () => {
      if (expectedRevision !== undefined) {
        const currentRev = this.getRuntimeRevision();
        if (currentRev !== expectedRevision) {
          throw new RevisionConflictError(
            "runtime/memories.json changed concurrently; reload before retrying.",
            expectedRevision,
            currentRev,
          );
        }
      }

      const allRecords = this.sortRecords(this.repo.list<FactRecord>("facts"));
      const activeResident = allRecords.filter((r) => {
        const t = inferFactTier(r);
        return r.validity === "active" && (t === "L0" || t === "L1");
      });

      const hostLabel = os.hostname();
      const compatEntries: MnemonCompatRuntimeEntry[] = activeResident.map((r) => {
        const singleLine = sanitizeRuntimeContent(r.content).replace(/\r?\n+/g, " ");
        const branches = normalizeBranches(r.branches, r.target);
        return {
          content: singleLine,
          created_at: r.createdAt,
          updated_at: r.updatedAt,
          target: r.target,
          importance: numberToMnemonImportance(r.importance),
          ...(r.pinned ? { pinned: true } : {}),
          ...(branches ? { branches } : {}),
          origin: {
            machine: r.updatedByDevice || this.repo.deviceId,
            label: hostLabel,
            at: r.updatedAt,
          },
        };
      });

      const compatFile: MnemonCompatRuntimeFile = {
        version: 1,
        entries: compatEntries,
      };
      atomicWriteJsonSync(this.paths.runtimeJsonPath, compatFile);

      const userLines = compatEntries.filter((e) => e.target === "user").map((e) => e.content);
      const memLines = compatEntries.filter((e) => e.target === "memory").map((e) => e.content);

      atomicWriteFileSync(
        this.paths.userMdPath,
        userLines.length > 0 ? `${userLines.join(RUNTIME_ENTRY_DELIMITER)}\n` : "",
      );
      atomicWriteFileSync(
        this.paths.runtimeMdPath,
        memLines.length > 0 ? `${memLines.join(RUNTIME_ENTRY_DELIMITER)}\n` : "",
      );

      // Flush L2/L3 space insights into pure-text `data/<spaceId>/insights.jsonl` (zero SQLite!)
      const bySpace = new Map<string, SpaceInsightLine[]>();
      for (const r of allRecords) {
        const tier = inferFactTier(r);
        if (tier !== "L2" && tier !== "L3" && r.validity === "active") continue;
        const sp = normalizeProjectKey(r.spaceId || r.domain || "default");
        const list = bySpace.get(sp) ?? [];
        list.push({
          id: r.id,
          content: r.content,
          category: r.kind,
          importance: r.importance,
          tags: r.tags,
          anchors: r.anchors,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          ...(r.validity !== "active" ? { deletedAt: r.validUntil || r.updatedAt } : {}),
        });
        bySpace.set(sp, list);
      }

      for (const [sp, items] of bySpace.entries()) {
        const spDir = path.join(this.paths.dataDir, sp);
        fs.mkdirSync(spDir, { recursive: true });
        const jsonl = items.map((x) => JSON.stringify(x)).join("\n");
        atomicWriteFileSync(path.join(spDir, "insights.jsonl"), jsonl ? `${jsonl}\n` : "");
      }

      try {
        this.lastExternalMtimeMs = fs.statSync(this.paths.runtimeJsonPath).mtimeMs;
      } catch {
        // ignore
      }
    });
  }

  readFile(): { version: 3; updatedAt: string; entries: RuntimeMemoryEntry[] } {
    this.syncFromExternalIfNeeded();
    return {
      version: 3,
      updatedAt: nowIso(),
      entries: this.list({ includeInactive: true }),
    };
  }

  private sortRecords(records: FactRecord[]): FactRecord[] {
    return [...records].sort(
      (a, b) =>
        (a.validity === "active" ? 0 : 1) - (b.validity === "active" ? 0 : 1) ||
        Number(b.pinned) - Number(a.pinned) ||
        b.importance - a.importance ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        a.id.localeCompare(b.id),
    );
  }

  list(filter?: {
    project?: string;
    spaceId?: string;
    tier?: MemoryTier;
    target?: "memory" | "user";
    kind?: FactKind;
    validity?: FactValidity;
    gitBranch?: string;
    excludeDrifted?: boolean;
    includeInactive?: boolean;
    limit?: number;
  }): RuntimeMemoryEntry[] {
    this.syncFromExternalIfNeeded();
    let records = this.repo.list<FactRecord>("facts");
    if (filter?.validity) {
      records = records.filter((r) => r.validity === filter.validity);
    } else if (!filter?.includeInactive) {
      records = records.filter((r) => r.validity !== "superseded");
    }
    if (filter?.excludeDrifted) {
      records = records.filter((r) => r.rotStatus !== "drifted" && r.rotStatus !== "missing");
    }
    if (filter?.tier) {
      records = records.filter((r) => inferFactTier(r) === filter.tier);
    }
    if (filter?.spaceId) {
      const targetSpace = normalizeProjectKey(filter.spaceId);
      records = records.filter((r) => normalizeProjectKey(r.spaceId || r.domain) === targetSpace);
    }
    if (filter?.target) {
      records = records.filter((r) => r.target === filter.target);
    }
    if (filter?.kind) {
      records = records.filter((r) => r.kind === filter.kind);
    }
    if (filter?.gitBranch) {
      const br = filter.gitBranch.trim();
      if (br) {
        records = records.filter(
          (r) => r.target === "user" || !r.branches || r.branches.length === 0 || r.branches.includes(br),
        );
      }
    }
    if (filter?.project) {
      const target = normalizeProjectKey(filter.project);
      records = records.filter((r) => {
        if (r.domain === "personal" || r.domain === target) return true;
        if (r.content.toLowerCase().includes(target)) return true;
        return r.anchors.some((a) => a.toLowerCase().includes(target));
      });
    }
    records = this.sortRecords(records);
    if (filter?.limit && filter.limit > 0) {
      records = records.slice(0, filter.limit);
    }
    return records.map(toEntry);
  }

  get(id: string): RuntimeMemoryEntry | null {
    this.syncFromExternalIfNeeded();
    const rec = this.repo.get<FactRecord>("facts", id);
    return rec ? toEntry(rec) : null;
  }

  add(input: AddRuntimeMemoryInput): { entry: RuntimeMemoryEntry; created: boolean; redactedCount: number } {
    this.syncFromExternalIfNeeded();
    const rawContent = sanitizeRuntimeContent(input.content);
    if (!rawContent) {
      throw new Error("Fact content cannot be empty");
    }
    const privacy = this.settings.get().privacy;
    const red = redactText(rawContent, privacy);
    const content = red.text;
    const contentHash = sha256(content);

    const existing = this.repo
      .list<FactRecord>("facts")
      .find((e) => e.contentHash === contentHash && e.validity !== "superseded");

    if (existing) {
      const target = existing.kind === "guardrail" ? existing.target : (input.target ?? existing.target);
      const merged: FactRecord = {
        ...existing,
        importance: input.importance !== undefined ? Math.max(existing.importance, input.importance) : existing.importance,
        pinned: input.pinned !== undefined ? input.pinned : existing.pinned,
        target,
        kind: existing.kind === "guardrail" ? "guardrail" : (input.kind ?? existing.kind),
        branches: normalizeBranches(input.branches ?? existing.branches, target),
        tags: Array.from(new Set([...existing.tags, ...(input.tags ?? [])].filter(Boolean))),
        anchors: Array.from(new Set([...existing.anchors, ...(input.anchors ?? [])].filter(Boolean))),
        domain: existing.tier === "L0" ? existing.domain : (input.domain || input.project ? normalizeProjectKey(input.domain || input.project) : existing.domain),
        spaceId: existing.tier === "L0" ? existing.spaceId : (input.spaceId ? normalizeProjectKey(input.spaceId) : existing.spaceId),
        tier: existing.tier === "L0" ? "L0" : (input.tier ?? existing.tier),
      };
      const saved = this.repo.put("facts", merged, "fact-merge");
      this.flushCompatFiles(input.expectedRevision);
      return { entry: toEntry(saved), created: false, redactedCount: red.redactedCount };
    }

    const now = nowIso();
    const target = input.target ?? (input.kind === "preference" || input.kind === "guardrail" ? "user" : "memory");
    const kind: FactKind = input.kind ?? (target === "user" ? "preference" : "fact");
    const domain = normalizeProjectKey(input.domain || input.project);
    const defaultTier: MemoryTier =
      input.tier ?? (target === "user" || kind === "preference" || kind === "guardrail" ? "L0" : "L1");
    const record: FactRecord = {
      id: input.id || ulid(),
      collection: "facts",
      rev: 1,
      createdAt: now,
      updatedAt: now,
      updatedByDevice: this.repo.deviceId,
      content,
      domain,
      spaceId: input.spaceId ? normalizeProjectKey(input.spaceId) : domain,
      tier: defaultTier,
      kind,
      validity: "active",
      validFrom: now,
      anchors: Array.from(new Set((input.anchors ?? []).filter(Boolean))),
      branches: normalizeBranches(input.branches, target),
      tags: Array.from(new Set((input.tags ?? []).filter(Boolean))),
      importance: input.importance ?? 0.75,
      pinned: Boolean(input.pinned),
      target,
      sourceAgent: input.sourceAgent ?? "memloom",
      contentHash,
    };

    const saved = this.repo.put("facts", record, `fact:${kind}`);
    this.flushCompatFiles(input.expectedRevision);
    return { entry: toEntry(saved), created: true, redactedCount: red.redactedCount };
  }

  supersede(
    oldId: string,
    newContent: string,
    options?: { sourceAgent?: string; reason?: string },
  ): { previous: RuntimeMemoryEntry; current: RuntimeMemoryEntry } | null {
    this.syncFromExternalIfNeeded();
    const oldRec = this.repo.get<FactRecord>("facts", oldId);
    if (!oldRec) return null;

    const added = this.add({
      content: newContent,
      domain: oldRec.domain,
      spaceId: oldRec.spaceId || oldRec.domain,
      tier: inferFactTier(oldRec) === "L3" ? "L1" : inferFactTier(oldRec),
      kind: oldRec.kind,
      anchors: oldRec.anchors,
      branches: oldRec.branches,
      tags: oldRec.tags,
      importance: oldRec.importance,
      pinned: oldRec.pinned,
      target: oldRec.target,
      sourceAgent: options?.sourceAgent || oldRec.sourceAgent,
    });

    const now = nowIso();
    const updatedOld = this.repo.put<FactRecord>(
      "facts",
      {
        ...oldRec,
        validity: "superseded",
        validUntil: now,
        supersededBy: added.entry.id,
        pinned: false,
      },
      `fact-supersede:${options?.reason || "updated"}`,
    );
    this.flushCompatFiles();

    return { previous: toEntry(updatedOld), current: added.entry };
  }

  update(id: string, patch: UpdateRuntimeMemoryPatch): RuntimeMemoryEntry | null {
    this.syncFromExternalIfNeeded();
    const existing = this.repo.get<FactRecord>("facts", id);
    if (!existing) return null;

    let content = existing.content;
    let contentHash = existing.contentHash;
    if (patch.content !== undefined) {
      const cleaned = sanitizeRuntimeContent(patch.content);
      if (!cleaned) throw new Error("Fact content cannot be empty");
      const red = redactText(cleaned, this.settings.get().privacy);
      content = red.text;
      contentHash = sha256(content);
    }

    const target = patch.target ?? existing.target;
    const updated: FactRecord = {
      ...existing,
      content,
      contentHash,
      domain:
        patch.domain !== undefined || patch.project !== undefined
          ? normalizeProjectKey(patch.domain ?? patch.project)
          : existing.domain,
      spaceId: patch.spaceId !== undefined ? normalizeProjectKey(patch.spaceId) : existing.spaceId,
      tier: patch.tier ?? existing.tier,
      kind: patch.kind ?? existing.kind,
      validity:
        patch.validity ??
        (patch.tier === "L3" ? "stale" : existing.validity === "stale" && patch.tier ? "active" : existing.validity),
      anchors: patch.anchors !== undefined ? Array.from(new Set(patch.anchors.filter(Boolean))) : existing.anchors,
      branches: patch.branches !== undefined ? normalizeBranches(patch.branches, target) : existing.branches,
      tags: patch.tags !== undefined ? Array.from(new Set(patch.tags.filter(Boolean))) : existing.tags,
      importance: patch.importance !== undefined ? Math.max(0, Math.min(1, patch.importance)) : existing.importance,
      pinned: patch.pinned !== undefined ? patch.pinned : existing.pinned,
      target,
      rotStatus: patch.rotStatus !== undefined ? patch.rotStatus : existing.rotStatus,
      suggestedAnchors:
        patch.rotStatus === "healthy"
          ? undefined
          : patch.suggestedAnchors !== undefined
            ? patch.suggestedAnchors
            : existing.suggestedAnchors,
      rotReason:
        patch.rotStatus === "healthy"
          ? undefined
          : patch.rotReason !== undefined
            ? patch.rotReason
            : existing.rotReason,
      rotGitChurn:
        patch.rotStatus === "healthy"
          ? undefined
          : patch.rotGitChurn !== undefined
            ? patch.rotGitChurn
            : existing.rotGitChurn,
      brokenSymbols:
        patch.rotStatus === "healthy"
          ? undefined
          : patch.brokenSymbols !== undefined
            ? patch.brokenSymbols
            : existing.brokenSymbols,
      ...(patch.touchUpdatedAt ? { updatedAt: nowIso() } : {}),
    };

    const preserveUpdatedAt = Boolean(
      patch.rotStatus !== undefined && patch.content === undefined && !patch.touchUpdatedAt,
    );
    const saved = this.repo.put("facts", updated, "fact-update", { preserveUpdatedAt });
    this.flushCompatFiles();
    return toEntry(saved);
  }

  setTier(id: string, tier: MemoryTier): RuntimeMemoryEntry | null {
    return this.update(id, {
      tier,
      target: tier === "L0" ? "user" : undefined,
      validity: tier === "L3" ? "stale" : "active",
    });
  }

  remove(id: string): boolean {
    const ok = this.repo.softDelete<FactRecord>("facts", id, "fact-delete");
    if (ok) {
      this.flushCompatFiles();
    }
    return ok;
  }
}
