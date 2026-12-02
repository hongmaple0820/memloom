import fs from "node:fs";
import path from "node:path";
import {
  atomicWriteJsonSync,
  extractWikiLinks,
  normalizeProjectKey,
  nowIso,
  readJsonSafe,
  sha256,
} from "../config.js";
import type {
  FactRecord,
  InboxRecord,
  NoteRecord,
  SessionRecord,
  SessionSnapshot,
  SpaceRecord,
  TaskRecord,
  VaultPaths,
} from "../types.js";
import { parseFrontmatter } from "./frontmatter.js";
import { RecordRepository, type VaultMetaFile } from "./repository.js";
import { mnemonImportanceToNumber } from "./runtime.js";
import { ulid } from "./ulid.js";

export interface MigrationReport {
  migrated: boolean;
  fromVersion?: 1 | 2;
  factsMigrated: number;
  notesMigrated: number;
  tasksMigrated: number;
  sessionsMigrated: number;
  spacesMigrated?: number;
  backupDir?: string;
}

interface LegacyRuntimeFile {
  entries?: Array<{
    id?: string;
    content?: string;
    project?: string;
    tags?: string[];
    branches?: string[];
    importance?: number | string;
    pinned?: boolean;
    target?: "memory" | "user";
    sourceAgent?: string;
    createdAt?: string;
    created_at?: string;
    updatedAt?: string;
    updated_at?: string;
    contentHash?: string;
  }>;
}

interface LegacyDocIndex {
  documents?: Array<{
    id?: string;
    title?: string;
    description?: string;
    status?: "active" | "archived";
    filename?: string;
    relativePath?: string;
    project?: string;
    memoryBodyIds?: string[];
    tags?: string[];
    sourcePaths?: string[];
    sessionIds?: string[];
    sourceAgent?: string;
    createdAt?: string;
    updatedAt?: string;
    lastAccessedAt?: string;
    revision?: number;
    contentHash?: string;
  }>;
}

interface LegacyTasksFile {
  tasks?: Array<{
    id?: string;
    externalId?: string;
    title?: string;
    description?: string;
    status?: TaskRecord["status"];
    priority?: TaskRecord["priority"];
    project?: string;
    workspacePath?: string;
    sourceAgent?: string;
    nextStep?: string;
    blockers?: string[];
    linkedDocIds?: string[];
    linkedSessionIds?: string[];
    createdAt?: string;
    updatedAt?: string;
  }>;
}

interface LegacySessionsIndex {
  sessions?: Array<{ id?: string; filename?: string }>;
}

function copyDirRecursiveSync(src: string, dst: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursiveSync(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

/**
 * Non-destructive automatic v1 / v2 -> v3 pure-file vault migration (Zero SQLite).
 * - Preserves safety backups of any legacy v2 `records/` and `index/search.sqlite` under `state/memloom/backups/pre-v3-migration`
 * - Removes legacy SQLite artifacts from active vault paths
 * - Leaves vault ready to flush 100% dsh-mnemon-compatible `runtime/`, `documents/`, and `data/` files
 */
export function migrateV1ToV2IfNeeded(
  paths: VaultPaths,
  repo: RecordRepository,
  meta: VaultMetaFile,
): MigrationReport {
  if (meta.migratedFromVersion === 1 || meta.migratedFromVersion === 2 || meta.migratedFromVersion === 3) {
    return { migrated: false, factsMigrated: 0, notesMigrated: 0, tasksMigrated: 0, sessionsMigrated: 0 };
  }

  // Case A: Existing Memloom v2 vault (`<home>/records/{facts,notes,...}`)
  const hasV2Records =
    fs.existsSync(paths.legacyRecordsDir) &&
    ["facts", "notes", "tasks", "sessions", "inbox", "spaces"].some((c) => {
      const p = path.join(paths.legacyRecordsDir, c);
      return fs.existsSync(p) && fs.readdirSync(p).some((f) => f.endsWith(".json"));
    });

  if (hasV2Records) {
    const backupDir = path.join(paths.backupsDir, `pre-v3-migration-${Date.now()}`);
    fs.mkdirSync(backupDir, { recursive: true });
    copyDirRecursiveSync(paths.legacyRecordsDir, path.join(backupDir, "records"));
    if (fs.existsSync(paths.legacyOplogDir)) {
      copyDirRecursiveSync(paths.legacyOplogDir, path.join(backupDir, "oplog"));
      copyDirRecursiveSync(paths.legacyOplogDir, paths.oplogDir);
    }
    if (fs.existsSync(paths.legacySqlitePath)) {
      fs.copyFileSync(paths.legacySqlitePath, path.join(backupDir, "search.sqlite.bak"));
    }

    let factsMigrated = 0;
    let notesMigrated = 0;
    let tasksMigrated = 0;
    let sessionsMigrated = 0;
    let spacesMigrated = 0;

    const copyCol = <T extends FactRecord | NoteRecord | TaskRecord | SessionRecord | InboxRecord | SpaceRecord>(
      col: "facts" | "notes" | "tasks" | "sessions" | "inbox" | "spaces",
      onCount?: () => void,
    ) => {
      const srcDir = path.join(paths.legacyRecordsDir, col);
      if (!fs.existsSync(srcDir)) return;
      for (const f of fs.readdirSync(srcDir)) {
        if (!f.endsWith(".json")) continue;
        const rec = readJsonSafe<T | null>(path.join(srcDir, f), null);
        if (!rec?.id) continue;
        if (!repo.get(col, rec.id, true)) {
          atomicWriteJsonSync(repo.recordPath(col, rec.id), rec);
          onCount?.();
        }
      }
    };

    copyCol<FactRecord>("facts", () => factsMigrated++);
    copyCol<NoteRecord>("notes", () => notesMigrated++);
    copyCol<TaskRecord>("tasks", () => tasksMigrated++);
    copyCol<SessionRecord>("sessions", () => sessionsMigrated++);
    copyCol<InboxRecord>("inbox");
    copyCol<SpaceRecord>("spaces", () => spacesMigrated++);

    // Clean top-level v2 folders + SQLite db now that safety backup & state/memloom/records are persisted
    fs.rmSync(paths.legacyRecordsDir, { recursive: true, force: true });
    fs.rmSync(paths.legacyOplogDir, { recursive: true, force: true });
    fs.rmSync(path.join(paths.home, "index"), { recursive: true, force: true });

    meta.migratedFromVersion = 2;
    meta.updatedAt = nowIso();
    atomicWriteJsonSync(paths.vaultMetaPath, meta);

    return {
      migrated: true,
      fromVersion: 2,
      factsMigrated,
      notesMigrated,
      tasksMigrated,
      sessionsMigrated,
      spacesMigrated,
      backupDir,
    };
  }

  // Case B: Legacy v1 or pre-existing dsh-mnemon directory (`runtime/memories.json`, `documents/index.json`, `tasks/tasks.json`)
  const alreadyHasSidecarData =
    repo.list("facts").length > 0 || repo.list("notes").length > 0 || repo.list("tasks").length > 0;

  const hasLegacy =
    !alreadyHasSidecarData &&
    (fs.existsSync(paths.runtimeJsonPath) ||
      fs.existsSync(paths.documentsIndexPath) ||
      fs.existsSync(paths.tasksJsonPath) ||
      fs.existsSync(paths.sessionsIndexPath));

  if (!hasLegacy) {
    return { migrated: false, factsMigrated: 0, notesMigrated: 0, tasksMigrated: 0, sessionsMigrated: 0 };
  }

  const report: MigrationReport = {
    migrated: true,
    fromVersion: 1,
    factsMigrated: 0,
    notesMigrated: 0,
    tasksMigrated: 0,
    sessionsMigrated: 0,
  };

  // 1. Migrate runtime/memories.json -> sidecar facts
  const legacyRuntime = readJsonSafe<LegacyRuntimeFile>(paths.runtimeJsonPath, {});
  for (const e of legacyRuntime.entries ?? []) {
    const content = e.content?.trim();
    if (!content) continue;
    const id = e.id || ulid();
    if (repo.get<FactRecord>("facts", id, true)) continue;
    const now = nowIso();
    const createdAt = e.createdAt || e.created_at || now;
    const updatedAt = e.updatedAt || e.updated_at || createdAt;
    const rec: FactRecord = {
      id,
      collection: "facts",
      rev: 1,
      createdAt,
      updatedAt,
      updatedByDevice: repo.deviceId,
      content,
      domain: normalizeProjectKey(e.project),
      spaceId: normalizeProjectKey(e.project),
      tier: e.target === "user" ? "L0" : "L1",
      kind: e.target === "user" ? "preference" : "fact",
      validity: "active",
      validFrom: createdAt,
      anchors: [],
      branches: Array.isArray(e.branches) ? e.branches.map(String) : undefined,
      tags: Array.isArray(e.tags) ? e.tags : [],
      importance: mnemonImportanceToNumber(e.importance),
      pinned: Boolean(e.pinned),
      target: e.target === "user" ? "user" : "memory",
      sourceAgent: e.sourceAgent || "dsh-mnemon",
      contentHash: e.contentHash || sha256(content),
    };
    repo.put("facts", rec, "migrate-v1-fact");
    report.factsMigrated++;
  }

  // 2. Migrate documents/index.json + *.md -> sidecar notes
  const legacyDocs = readJsonSafe<LegacyDocIndex>(paths.documentsIndexPath, {});
  for (const d of legacyDocs.documents ?? []) {
    if (!d.title || !d.relativePath) continue;
    const abs = path.join(paths.home, d.relativePath);
    if (!fs.existsSync(abs)) continue;
    const id = d.id || ulid();
    if (repo.get<NoteRecord>("notes", id, true)) continue;

    const raw = fs.readFileSync(abs, "utf8");
    const parsed = parseFrontmatter(raw);
    const body = parsed.body.trim() || d.description || d.title;
    const now = nowIso();
    const domain = normalizeProjectKey(d.project || d.memoryBodyIds?.[0]);
    const rec: NoteRecord = {
      id,
      collection: "notes",
      rev: d.revision || 1,
      createdAt: d.createdAt || now,
      updatedAt: d.updatedAt || now,
      updatedByDevice: repo.deviceId,
      title: d.title,
      description: d.description || d.title,
      body,
      status: d.status === "archived" ? "archived" : "active",
      domain,
      spaceId: domain,
      filename: d.filename || path.basename(abs),
      tags: Array.isArray(d.tags) ? d.tags : [],
      links: extractWikiLinks(body),
      anchors: Array.isArray(d.sourcePaths) ? d.sourcePaths : [],
      sessionIds: Array.isArray(d.sessionIds) ? d.sessionIds : [],
      sourceAgent: d.sourceAgent || "dsh-mnemon",
      contentHash: d.contentHash || sha256(`${d.title}\n${body}`),
      lastAccessedAt: d.lastAccessedAt || now,
    };
    repo.put("notes", rec, "migrate-v1-note");
    report.notesMigrated++;
  }

  // 3. Migrate tasks/tasks.json -> sidecar tasks
  const legacyTasks = readJsonSafe<LegacyTasksFile>(paths.tasksJsonPath, {});
  for (const t of legacyTasks.tasks ?? []) {
    if (!t.title) continue;
    const id = t.id || ulid();
    if (repo.get<TaskRecord>("tasks", id, true)) continue;
    const now = nowIso();
    const rec: TaskRecord = {
      id,
      collection: "tasks",
      rev: 1,
      createdAt: t.createdAt || now,
      updatedAt: t.updatedAt || now,
      updatedByDevice: repo.deviceId,
      externalId: t.externalId,
      title: t.title,
      description: t.description || "",
      status: t.status || "todo",
      priority: t.priority || "p1",
      domain: normalizeProjectKey(t.project || t.workspacePath),
      workspacePath: t.workspacePath,
      sourceAgent: t.sourceAgent || "memloom-v1",
      nextStep: t.nextStep,
      blockers: Array.isArray(t.blockers) ? t.blockers : [],
      linkedDocIds: Array.isArray(t.linkedDocIds) ? t.linkedDocIds : [],
      linkedSessionIds: Array.isArray(t.linkedSessionIds) ? t.linkedSessionIds : [],
    };
    repo.put("tasks", rec, "migrate-v1-task");
    report.tasksMigrated++;
  }

  // 4. Migrate sessions/snapshots/*.json -> sidecar sessions
  const legacySessIdx = readJsonSafe<LegacySessionsIndex>(paths.sessionsIndexPath, {});
  const snapFiles = new Set<string>();
  for (const s of legacySessIdx.sessions ?? []) {
    if (s.filename) snapFiles.add(path.join(paths.sessionSnapshotsDir, s.filename));
  }
  if (fs.existsSync(paths.sessionSnapshotsDir)) {
    for (const f of fs.readdirSync(paths.sessionSnapshotsDir)) {
      if (f.endsWith(".json")) snapFiles.add(path.join(paths.sessionSnapshotsDir, f));
    }
  }
  for (const snapPath of snapFiles) {
    const snap = readJsonSafe<Partial<SessionSnapshot> | null>(snapPath, null);
    if (!snap || !snap.title) continue;
    const id = snap.id || ulid();
    if (repo.get<SessionRecord>("sessions", id, true)) continue;
    const now = nowIso();
    const rec: SessionRecord = {
      id,
      collection: "sessions",
      rev: 1,
      createdAt: snap.createdAt || now,
      updatedAt: snap.updatedAt || now,
      updatedByDevice: repo.deviceId,
      externalSessionId: snap.externalSessionId,
      title: snap.title,
      domain: normalizeProjectKey(snap.project || snap.workspacePath),
      workspacePath: snap.workspacePath,
      sourceAgent: snap.sourceAgent || "memloom-v1",
      summary: snap.summary || "",
      decisions: Array.isArray(snap.decisions) ? snap.decisions : [],
      openItems: Array.isArray(snap.openItems) ? snap.openItems : [],
      touchedFiles: Array.isArray(snap.touchedFiles) ? snap.touchedFiles : [],
      recentTurns: Array.isArray(snap.recentTurns) ? snap.recentTurns : [],
    };
    repo.put("sessions", rec, "migrate-v1-session");
    report.sessionsMigrated++;
  }

  meta.migratedFromVersion = 1;
  meta.updatedAt = nowIso();
  atomicWriteJsonSync(paths.vaultMetaPath, meta);

  return report;
}
