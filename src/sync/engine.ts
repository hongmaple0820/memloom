import path from "node:path";
import { atomicWriteJsonSync, nowIso, readJsonSafe, sha256 } from "../config.js";
import { InboxStore } from "../store/inbox.js";
import { RecordRepository, type RecordCollection, type SyncRecordBase } from "../store/repository.js";
import { SearchEngine } from "../store/search.js";
import { SettingsStore } from "../store/settings.js";
import { CredentialsStore } from "./credentials.js";
import { decryptOrPassThrough, encryptPayload } from "./crypto.js";
import { createSyncDriver, type SyncRemoteDriver } from "./drivers.js";
import { MnemonPackManager } from "./mnemon-pack.js";
import { ReviewLedgerStore } from "./review-ledger.js";

export interface RemoteRecordMeta {
  collection: RecordCollection;
  id: string;
  rev: number;
  updatedAt: string;
  updatedByDevice: string;
  deleted?: boolean;
  hash: string;
}

export interface RemoteSyncManifest {
  schemaVersion: 3;
  updatedAt: string;
  encrypted: boolean;
  records: Record<string, RemoteRecordMeta>;
}

export interface SyncBaseStateFile {
  version: 1;
  updatedAt: string;
  agreedRecords: Record<string, { rev: number; hash: string }>;
}

export interface RemoteDiffPreview {
  ok: boolean;
  provider: string;
  remoteOnlyCount: number;
  localOnlyCount: number;
  trueConflictsCount: number;
  pendingTombstonesCount: number;
  conflicts: Array<{ key: string; collection: RecordCollection; id: string; localRev: number; remoteRev: number }>;
}

export interface SyncRunReport {
  ok: boolean;
  provider: string;
  direction: "both" | "push" | "pull";
  encrypted: boolean;
  pulled: number;
  pushed: number;
  conflictsQueuedInInbox: number;
  syncedAt: string;
  durationMs: number;
}

const COLLECTIONS: RecordCollection[] = ["facts", "notes", "tasks", "sessions", "inbox", "spaces"];

/**
 * Base-Ancestor 3-Way Merge Cloud Sync Engine (`state/sync/base.json` + Multi-Protocol E2EE):
 * - Prevents silent overwrites even when one device edits multiple times (`rev=5`) while another edits once (`rev=3`) offline!
 * - Supports Read-Only `checkRemoteDiff()` preview ("检查远端")
 * - Queues true 3-way divergences into both Inbox and `ReviewLedgerStore` for checkbox-based resolution
 * - Publishes human-readable `mnemon/` Pack payload on unencrypted Git sync while preserving AES-256-GCM E2EE on S3/WebDAV/Folder/Git
 */
export class CloudSyncEngine {
  readonly credentials: CredentialsStore;
  readonly baseStatePath: string;

  constructor(
    private readonly vaultHome: string,
    private readonly repo: RecordRepository,
    private readonly settings: SettingsStore,
    private readonly inbox: InboxStore,
    private readonly search: SearchEngine,
    private readonly reviewLedger?: ReviewLedgerStore,
    private readonly packManager?: MnemonPackManager,
  ) {
    this.credentials = new CredentialsStore(vaultHome);
    this.baseStatePath = path.join(vaultHome, "state", "sync", "base.json");
  }

  private readBaseState(): SyncBaseStateFile {
    const raw = readJsonSafe<Partial<SyncBaseStateFile>>(this.baseStatePath, {});
    return {
      version: 1,
      updatedAt: raw.updatedAt || nowIso(),
      agreedRecords: raw.agreedRecords && typeof raw.agreedRecords === "object" ? raw.agreedRecords : {},
    };
  }

  private writeBaseState(base: SyncBaseStateFile): void {
    base.updatedAt = nowIso();
    atomicWriteJsonSync(this.baseStatePath, base);
  }

  private localRecordHash(rec: SyncRecordBase): string {
    return sha256(`${JSON.stringify(rec, null, 2)}\n`);
  }

  async testConnection(customDriver?: SyncRemoteDriver): Promise<{ ok: boolean; detail: string }> {
    try {
      const driver = customDriver ?? createSyncDriver(this.vaultHome, this.settings.get().sync, this.credentials.get());
      return await driver.testConnection();
    } catch (err) {
      return { ok: false, detail: String(err) };
    }
  }

  /**
   * Read-Only Dry-Run Remote Diff Preview ("检查远端"):
   * Classifies remote-only, local-only, pending tombstones, and true 3-way ancestor conflicts without mutating local files.
   */
  async checkRemoteDiff(options?: { driver?: SyncRemoteDriver }): Promise<RemoteDiffPreview> {
    const cfg = this.settings.get().sync;
    const creds = this.credentials.get();
    const driver = options?.driver ?? createSyncDriver(this.vaultHome, cfg, creds);
    const passphrase = creds.e2eePassphrase;

    let manifest: RemoteSyncManifest = { schemaVersion: 3, updatedAt: nowIso(), encrypted: Boolean(cfg.e2eeEnabled), records: {} };
    const rawManifest = await driver.getObject("remote-manifest.json");
    if (rawManifest) {
      const decoded = decryptOrPassThrough(rawManifest, passphrase);
      manifest = JSON.parse(decoded) as RemoteSyncManifest;
    }

    const base = this.readBaseState();
    const localMap = new Map<string, { rec: SyncRecordBase; hash: string }>();
    for (const col of COLLECTIONS) {
      for (const rec of this.repo.list<SyncRecordBase>(col, { includeDeleted: true })) {
        localMap.set(`${col}/${rec.id}`, { rec, hash: this.localRecordHash(rec) });
      }
    }

    let remoteOnlyCount = 0;
    let localOnlyCount = 0;
    let pendingTombstonesCount = 0;
    const conflicts: RemoteDiffPreview["conflicts"] = [];

    for (const [key, rMeta] of Object.entries(manifest.records)) {
      const localEntry = localMap.get(key);
      if (!localEntry) {
        if (!rMeta.deleted) remoteOnlyCount++;
        continue;
      }
      if (rMeta.deleted && !localEntry.rec.deletedAt) {
        pendingTombstonesCount++;
        continue;
      }
      if (localEntry.hash === rMeta.hash) continue;

      const agreed = base.agreedRecords[key];
      const localChangedSinceBase = !agreed || localEntry.hash !== agreed.hash;
      const remoteChangedSinceBase = !agreed || rMeta.hash !== agreed.hash;

      if (
        localChangedSinceBase &&
        remoteChangedSinceBase &&
        localEntry.rec.updatedByDevice !== rMeta.updatedByDevice
      ) {
        conflicts.push({
          key,
          collection: rMeta.collection,
          id: rMeta.id,
          localRev: localEntry.rec.rev,
          remoteRev: rMeta.rev,
        });
      }
    }

    for (const [key, localEntry] of localMap.entries()) {
      if (!manifest.records[key] && !localEntry.rec.deletedAt) {
        localOnlyCount++;
      }
    }

    return {
      ok: true,
      provider: driver.provider,
      remoteOnlyCount,
      localOnlyCount,
      trueConflictsCount: conflicts.length,
      pendingTombstonesCount,
      conflicts,
    };
  }

  async syncNow(
    options?: { direction?: "both" | "push" | "pull"; driver?: SyncRemoteDriver },
  ): Promise<SyncRunReport> {
    const startMs = Date.now();
    const cfg = this.settings.get().sync;
    const creds = this.credentials.get();
    const direction = options?.direction ?? "both";
    const driver = options?.driver ?? createSyncDriver(this.vaultHome, cfg, creds);
    const e2ee = Boolean(cfg.e2eeEnabled);
    const passphrase = creds.e2eePassphrase;

    if (e2ee && !passphrase) {
      throw new Error("E2EE is enabled in Sync Settings, please save an E2EE passphrase first.");
    }

    let manifest: RemoteSyncManifest = {
      schemaVersion: 3,
      updatedAt: nowIso(),
      encrypted: e2ee,
      records: {},
    };

    const rawManifest = await driver.getObject("remote-manifest.json");
    if (rawManifest) {
      const decoded = decryptOrPassThrough(rawManifest, passphrase);
      manifest = JSON.parse(decoded) as RemoteSyncManifest;
    }

    const base = this.readBaseState();
    let pulled = 0;
    let pushed = 0;
    let conflictsQueuedInInbox = 0;
    const ledgerOps: Array<{
      kind: "replace_fact" | "add_fact";
      targetId?: string;
      spaceId: string;
      proposedContent?: string;
      reason: string;
    }> = [];

    // 1. Pull remote changes using Base-Ancestor 3-Way Merge!
    if (direction === "both" || direction === "pull") {
      for (const [key, rMeta] of Object.entries(manifest.records)) {
        const local = this.repo.get<SyncRecordBase>(rMeta.collection, rMeta.id, true);
        const localHash = local ? this.localRecordHash(local) : "";
        if (local && localHash === rMeta.hash) {
          base.agreedRecords[key] = { rev: rMeta.rev, hash: rMeta.hash };
          continue;
        }

        const agreed = base.agreedRecords[key];
        const localChangedSinceBase = local ? (!agreed || localHash !== agreed.hash) : false;
        const remoteChangedSinceBase = !agreed || rMeta.hash !== agreed.hash;

        if (!remoteChangedSinceBase && localChangedSinceBase) {
          // Only local changed since agreed base -> keep local and push later!
          continue;
        }

        const rawObj = await driver.getObject(`records/${key}.json`);
        if (!rawObj) continue;
        const plainJson = decryptOrPassThrough(rawObj, passphrase);
        const remoteRecord = JSON.parse(plainJson) as SyncRecordBase & Record<string, unknown>;

        // True 3-Way Divergence: BOTH devices modified this record since `base` (regardless of rev numbers!)
        if (
          local &&
          localChangedSinceBase &&
          remoteChangedSinceBase &&
          local.updatedByDevice !== remoteRecord.updatedByDevice &&
          rMeta.collection !== "inbox"
        ) {
          const localText = String(
            (local as unknown as Record<string, unknown>).content ||
              (local as unknown as Record<string, unknown>).body ||
              (local as unknown as Record<string, unknown>).title ||
              JSON.stringify(local),
          ).slice(0, 1200);
          const remoteText = String(remoteRecord.content || remoteRecord.body || remoteRecord.title || "").slice(0, 1200);
          const domain = String((local as unknown as Record<string, unknown>).domain || "personal");

          // Decide winner deterministically (higher rev, then newer timestamp), and NEVER lose the other version!
          const remoteWins =
            remoteRecord.rev > local.rev ||
            (remoteRecord.rev === local.rev && remoteRecord.updatedAt > local.updatedAt);
          const preservedCopyText = remoteWins ? localText : remoteText;

          this.inbox.addCandidate({
            kind: rMeta.collection === "notes" ? "note" : rMeta.collection === "tasks" ? "task" : "fact",
            title: `3-Way Sync Conflict Copy (${rMeta.collection}/${rMeta.id.slice(0, 8)})`,
            content: preservedCopyText,
            domain,
            reason: `Divergent edits since base between ${local.updatedByDevice} (rev ${local.rev}) and ${remoteRecord.updatedByDevice} (rev ${remoteRecord.rev})`,
            confidence: 0.92,
            sourceAgent: "memloom-sync",
          });

          if (rMeta.collection === "facts") {
            ledgerOps.push({
              kind: "replace_fact",
              targetId: rMeta.id,
              spaceId: domain,
              proposedContent: preservedCopyText,
              reason: `Alternative wording from ${remoteWins ? local.updatedByDevice : remoteRecord.updatedByDevice}`,
            });
          }
          conflictsQueuedInInbox++;

          if (remoteWins) {
            const bumpedRev = Math.max(local.rev, remoteRecord.rev) + 1;
            const mergedWinner = { ...remoteRecord, rev: bumpedRev };
            atomicWriteJsonSync(this.repo.recordPath(rMeta.collection, rMeta.id), mergedWinner);
            base.agreedRecords[key] = { rev: bumpedRev, hash: this.localRecordHash(mergedWinner) };
          } else {
            const bumpedLocal = this.repo.put(rMeta.collection, { ...local, rev: Math.max(local.rev, remoteRecord.rev) }, "3way-keep-local");
            base.agreedRecords[key] = { rev: bumpedLocal.rev, hash: this.localRecordHash(bumpedLocal) };
          }
          pulled++;
          continue;
        }

        // Fast-forward apply remote
        atomicWriteJsonSync(this.repo.recordPath(rMeta.collection, rMeta.id), remoteRecord);
        base.agreedRecords[key] = { rev: remoteRecord.rev, hash: this.localRecordHash(remoteRecord) };
        pulled++;
      }

      if (ledgerOps.length > 0 && this.reviewLedger) {
        this.reviewLedger.createPlan({
          title: `Sync Conflict Resolution (${ledgerOps.length} divergent item(s))`,
          operations: ledgerOps,
        });
      }
    }

    // 2. Push local changes (including soft-delete tombstones)
    if (direction === "both" || direction === "push") {
      for (const col of COLLECTIONS) {
        for (const rec of this.repo.list<SyncRecordBase>(col, { includeDeleted: true })) {
          const key = `${col}/${rec.id}`;
          const serialized = `${JSON.stringify(rec, null, 2)}\n`;
          const hash = sha256(serialized);
          const remoteMeta = manifest.records[key];

          if (remoteMeta && remoteMeta.hash === hash) {
            base.agreedRecords[key] = { rev: rec.rev, hash };
            continue;
          }

          const isNewerThanRemote =
            !remoteMeta ||
            rec.rev > remoteMeta.rev ||
            (rec.rev === remoteMeta.rev && rec.updatedAt >= remoteMeta.updatedAt);

          if (!isNewerThanRemote) continue;

          const wirePayload = e2ee ? encryptPayload(serialized, passphrase!) : serialized;
          await driver.putObject(`records/${key}.json`, wirePayload);
          manifest.records[key] = {
            collection: col,
            id: rec.id,
            rev: rec.rev,
            updatedAt: rec.updatedAt,
            updatedByDevice: rec.updatedByDevice,
            deleted: Boolean(rec.deletedAt),
            hash,
          };
          base.agreedRecords[key] = { rev: rec.rev, hash };
          pushed++;
        }
      }

      // When Git sync runs with E2EE OFF, also publish standard readable `mnemon/` Pack payload tree!
      if (!e2ee && driver.provider === "git" && this.packManager && pushed > 0) {
        const subdir = (cfg.remoteSubdir || "mnemon").replace(/^\/+|\/+$/g, "");
        const { files } = this.packManager.collectPackFiles("full");
        for (const [rel, buf] of Object.entries(files)) {
          await driver.putObject(`${subdir}/${rel}`, buf.toString("utf8"));
        }
      }

      if (pushed > 0 || !rawManifest) {
        manifest.updatedAt = nowIso();
        manifest.encrypted = e2ee;
        const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
        const wireManifest = e2ee ? encryptPayload(manifestText, passphrase!) : manifestText;
        await driver.putObject("remote-manifest.json", wireManifest);
        if (driver.finalizePush) {
          await driver.finalizePush(`memloom sync: +${pushed} records (${this.repo.deviceId})`);
        }
      }
    }

    this.writeBaseState(base);

    if (pulled > 0) {
      this.packManager?.flushAllCompatFiles();
      this.search.rebuildIndex();
    }

    const syncedAt = nowIso();
    if (!options?.driver) {
      this.settings.update({
        sync: { lastSyncedAt: syncedAt },
      });
    }

    return {
      ok: true,
      provider: driver.provider,
      direction,
      encrypted: e2ee,
      pulled,
      pushed,
      conflictsQueuedInInbox,
      syncedAt,
      durationMs: Date.now() - startMs,
    };
  }
}
