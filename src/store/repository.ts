import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { atomicWriteJsonSync, nowIso, readJsonSafe } from "../config.js";
import { withFileLockSync } from "./file-lock.js";

export type RecordCollection = "facts" | "notes" | "tasks" | "sessions" | "inbox" | "spaces";

export interface SyncRecordBase {
  id: string;
  collection: RecordCollection;
  rev: number;
  createdAt: string;
  updatedAt: string;
  updatedByDevice: string;
  deletedAt?: string;
}

export interface OplogEvent {
  ts: string;
  deviceId: string;
  op: "put" | "delete";
  collection: RecordCollection;
  id: string;
  rev: number;
  summary?: string;
}

export interface VaultMetaFile {
  schemaVersion: 3;
  deviceId: string;
  deviceLabel: string;
  createdAt: string;
  updatedAt: string;
  migratedFromVersion?: number;
}

export interface MachineIdentityFile {
  id: string;
  label: string;
  labelSource: "hostname" | "custom";
  createdAt: string;
}

export function getOrCreateVaultMeta(home: string): VaultMetaFile {
  const memloomStateDir = path.join(home, "state", "memloom");
  const metaPath = path.join(memloomStateDir, "vault.json");
  const legacyRootMeta = path.join(home, "vault.json");
  const machinePath = path.join(home, "state", "machine.json");

  const existing = readJsonSafe<Partial<VaultMetaFile> & { schemaVersion?: number }>(
    fs.existsSync(metaPath) ? metaPath : legacyRootMeta,
    {},
  );
  const existingMachine = readJsonSafe<Partial<MachineIdentityFile>>(machinePath, {});

  if (existing.schemaVersion === 3 && existing.deviceId) {
    return existing as VaultMetaFile;
  }

  const now = nowIso();
  const host = os.hostname().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20) || "host";
  const deviceId =
    existing.deviceId ||
    existingMachine.id ||
    `${host.toLowerCase()}-${crypto.randomBytes(4).toString("hex")}`;
  const deviceLabel = existing.deviceLabel || existingMachine.label || `${os.hostname()} (${process.platform})`;

  const meta: VaultMetaFile = {
    schemaVersion: 3,
    deviceId,
    deviceLabel,
    createdAt: existing.createdAt || existingMachine.createdAt || now,
    updatedAt: now,
    migratedFromVersion: existing.migratedFromVersion,
  };
  atomicWriteJsonSync(metaPath, meta);

  // Also keep dsh-mnemon compatible state/machine.json (0600) in sync
  if (!fs.existsSync(machinePath)) {
    const machine: MachineIdentityFile = {
      id: deviceId,
      label: deviceLabel,
      labelSource: "hostname",
      createdAt: meta.createdAt,
    };
    atomicWriteJsonSync(machinePath, machine, 0o600);
  }

  return meta;
}

/**
 * Storage v3 Pure-File Sidecar Repository (`state/memloom/records/<collection>/<id>.json` + `oplog/`).
 * Works alongside authoritative dsh-mnemon root files (`runtime/`, `documents/`, `data/`, `skills/`)
 * without polluting `<storageRoot>` or requiring SQLite.
 */
export class RecordRepository {
  readonly recordsRoot: string;
  readonly oplogDir: string;
  readonly lockPath: string;
  readonly deviceId: string;

  constructor(private readonly home: string, deviceId: string) {
    const stateMemloom = path.join(home, "state", "memloom");
    this.recordsRoot = path.join(stateMemloom, "records");
    this.oplogDir = path.join(stateMemloom, "oplog");
    this.lockPath = path.join(stateMemloom, ".repo.lock");
    this.deviceId = deviceId;

    for (const col of ["facts", "notes", "tasks", "sessions", "inbox", "spaces"] as const) {
      fs.mkdirSync(path.join(this.recordsRoot, col), { recursive: true });
    }
    fs.mkdirSync(this.oplogDir, { recursive: true });
  }

  collectionDir(collection: RecordCollection): string {
    return path.join(this.recordsRoot, collection);
  }

  recordPath(collection: RecordCollection, id: string): string {
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(this.collectionDir(collection), `${safeId}.json`);
  }

  get<T extends SyncRecordBase>(collection: RecordCollection, id: string, includeDeleted = false): T | null {
    const exactPath = this.recordPath(collection, id);
    if (fs.existsSync(exactPath)) {
      const rec = readJsonSafe<T | null>(exactPath, null);
      if (rec && (includeDeleted || !rec.deletedAt)) return rec;
      return null;
    }

    const dir = this.collectionDir(collection);
    if (!fs.existsSync(dir)) return null;
    const prefix = id.toLowerCase();
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      if (file.toLowerCase().startsWith(prefix)) {
        const rec = readJsonSafe<T | null>(path.join(dir, file), null);
        if (rec && (includeDeleted || !rec.deletedAt)) return rec;
      }
    }
    return null;
  }

  list<T extends SyncRecordBase>(collection: RecordCollection, options?: { includeDeleted?: boolean }): T[] {
    const dir = this.collectionDir(collection);
    if (!fs.existsSync(dir)) return [];
    const out: T[] = [];
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const rec = readJsonSafe<T | null>(path.join(dir, file), null);
      if (!rec?.id) continue;
      if (!options?.includeDeleted && rec.deletedAt) continue;
      out.push(rec);
    }
    return out;
  }

  put<T extends SyncRecordBase>(
    collection: RecordCollection,
    record: T,
    opSummary?: string,
    options?: { preserveUpdatedAt?: boolean },
  ): T {
    return withFileLockSync(this.lockPath, () => {
      const filePath = this.recordPath(collection, record.id);
      const existing = fs.existsSync(filePath) ? readJsonSafe<T | null>(filePath, null) : null;
      const next: T = {
        ...record,
        collection,
        rev: existing ? Math.max(existing.rev + 1, record.rev || 1) : Math.max(1, record.rev || 1),
        createdAt: existing?.createdAt || record.createdAt || nowIso(),
        updatedAt:
          options?.preserveUpdatedAt && existing?.updatedAt
            ? existing.updatedAt
            : record.updatedAt && !existing
              ? record.updatedAt
              : nowIso(),
        updatedByDevice: this.deviceId,
      };
      atomicWriteJsonSync(filePath, next);
      this.appendOplog({
        ts: next.updatedAt,
        deviceId: this.deviceId,
        op: next.deletedAt ? "delete" : "put",
        collection,
        id: next.id,
        rev: next.rev,
        summary: opSummary,
      });
      return next;
    });
  }

  softDelete<T extends SyncRecordBase>(collection: RecordCollection, id: string, opSummary?: string): boolean {
    return withFileLockSync(this.lockPath, () => {
      const existing = this.get<T>(collection, id, false);
      if (!existing) return false;
      const now = nowIso();
      const tombstone: T = {
        ...existing,
        deletedAt: now,
        updatedAt: now,
        rev: existing.rev + 1,
        updatedByDevice: this.deviceId,
      };
      atomicWriteJsonSync(this.recordPath(collection, existing.id), tombstone);
      this.appendOplog({
        ts: now,
        deviceId: this.deviceId,
        op: "delete",
        collection,
        id: existing.id,
        rev: tombstone.rev,
        summary: opSummary,
      });
      return true;
    });
  }

  mergeRemoteRecord<T extends SyncRecordBase>(remote: T): "applied" | "kept_local" | "conflict" {
    return withFileLockSync(this.lockPath, () => {
      const local = this.get<T>(remote.collection, remote.id, true);
      if (!local) {
        atomicWriteJsonSync(this.recordPath(remote.collection, remote.id), remote);
        return "applied";
      }
      if (remote.rev > local.rev) {
        atomicWriteJsonSync(this.recordPath(remote.collection, remote.id), remote);
        return "applied";
      }
      if (remote.rev === local.rev && remote.updatedByDevice !== local.updatedByDevice) {
        if (remote.updatedAt > local.updatedAt) {
          atomicWriteJsonSync(this.recordPath(remote.collection, remote.id), remote);
          return "conflict";
        }
        return "conflict";
      }
      return "kept_local";
    });
  }

  appendOplog(evt: OplogEvent): void {
    const logPath = path.join(this.oplogDir, `${this.deviceId}.jsonl`);
    fs.appendFileSync(logPath, `${JSON.stringify(evt)}\n`, "utf8");
  }

  getOplogStats(): { totalEvents: number; deviceFiles: number } {
    if (!fs.existsSync(this.oplogDir)) return { totalEvents: 0, deviceFiles: 0 };
    const files = fs.readdirSync(this.oplogDir).filter((f) => f.endsWith(".jsonl"));
    let totalEvents = 0;
    for (const f of files) {
      const raw = fs.readFileSync(path.join(this.oplogDir, f), "utf8");
      totalEvents += raw.split(/\r?\n/).filter(Boolean).length;
    }
    return { totalEvents, deviceFiles: files.length };
  }
}
