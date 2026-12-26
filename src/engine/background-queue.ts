import { nowIso } from "../config.js";
import type { DiagnosticsLog } from "../store/diagnostics.js";
import { SearchEngine } from "../store/search.js";
import { SettingsStore } from "../store/settings.js";
import { TurnAuditStore } from "../store/turn-audit.js";
import { CloudSyncEngine } from "../sync/engine.js";
import { DenseEmbeddingEngine } from "./embedding-provider.js";

export interface BackgroundQueueStatus {
  backfillPending: boolean;
  autoSyncActive: boolean;
  autoSleepActive?: boolean;
  pausedDueToConflict: boolean;
  lastBackfillAt?: string;
  lastBackfillEmbedded?: number;
  lastAutoSyncAt?: string;
  lastAutoSyncResult?: string;
  lastAutoSleepAt?: string;
  lastAutoSleepResult?: string;
  lastAutoUpdateAt?: string;
  lastAutoUpdateResult?: string;
}

/**
 * Debounced Background Worker Queue (Memloom v4.0):
 * - Schedules zero-blocking dense embedding backfill after writes
 * - Executes periodic Cloud Sync ticks (`autoSyncMinutes`) that automatically PAUSE (never overwrite)
 *   whenever a 3-way true conflict is detected by `checkRemoteDiff()`
 * - Uses `.unref()` on all timers and cleans up cleanly on `stop()` so tests & CLI exit immediately
 */
export class BackgroundWorkerQueue {
  private backfillTimer: ReturnType<typeof setTimeout> | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private sleepInitTimer: ReturnType<typeof setTimeout> | null = null;
  private sleepTimer: ReturnType<typeof setInterval> | null = null;
  private updateInitTimer: ReturnType<typeof setTimeout> | null = null;
  private updateTimer: ReturnType<typeof setInterval> | null = null;
  private backfillRunning = false;
  private syncRunning = false;
  private sleepRunning = false;

  private status: BackgroundQueueStatus = {
    backfillPending: false,
    autoSyncActive: false,
    autoSleepActive: false,
    pausedDueToConflict: false,
  };

  constructor(
    private readonly settings: SettingsStore,
    private readonly embeddings: DenseEmbeddingEngine,
    private readonly search: SearchEngine,
    private readonly sync: CloudSyncEngine,
    private readonly audit: TurnAuditStore,
    private readonly diagnostics?: DiagnosticsLog,
  ) {}

  getStatus(): BackgroundQueueStatus {
    return { ...this.status };
  }

  scheduleEmbeddingBackfill(delayMs = 1500, fetcher?: typeof fetch): void {
    const cfg = this.settings.get().embedding;
    if (cfg.provider === "none") return;

    if (this.backfillTimer) {
      clearTimeout(this.backfillTimer);
      this.backfillTimer = null;
    }
    this.status.backfillPending = true;

    const timer = setTimeout(() => {
      this.backfillTimer = null;
      void this.runBackfillNow(fetcher);
    }, Math.max(10, delayMs));
    timer.unref?.();
    this.backfillTimer = timer;
  }

  async runBackfillNow(fetcher?: typeof fetch): Promise<{ embedded: number; skipped: number }> {
    const cfg = this.settings.get().embedding;
    this.status.backfillPending = false;
    if (cfg.provider === "none" || this.backfillRunning) {
      return { embedded: 0, skipped: 0 };
    }
    this.backfillRunning = true;
    try {
      const items = this.search.collectAllEmbeddableItems();
      const res = await this.embeddings.backfill(cfg, items, fetcher);
      this.status.lastBackfillAt = nowIso();
      this.status.lastBackfillEmbedded = res.embedded;
      return res;
    } catch (err) {
      this.diagnostics?.warn("queue", "embedding backfill failed", String(err));
      return { embedded: 0, skipped: 0 };
    } finally {
      this.backfillRunning = false;
    }
  }

  async runAutoSyncTick(fetcher?: typeof fetch): Promise<{
    ran: boolean;
    pausedConflict: boolean;
    pulled: number;
    pushed: number;
    detail: string;
  }> {
    const syncCfg = this.settings.get().sync;
    if (!syncCfg.enabled || syncCfg.provider === "none") {
      return { ran: false, pausedConflict: false, pulled: 0, pushed: 0, detail: "Auto-sync disabled" };
    }
    if (this.syncRunning) {
      return { ran: false, pausedConflict: this.status.pausedDueToConflict, pulled: 0, pushed: 0, detail: "Sync already in progress" };
    }

    this.syncRunning = true;
    try {
      const diff = await this.sync.checkRemoteDiff();
      if (diff.trueConflictsCount > 0) {
        this.status.pausedDueToConflict = true;
        this.status.lastAutoSyncAt = nowIso();
        this.status.lastAutoSyncResult = `paused_conflict (${diff.trueConflictsCount})`;
        this.audit.record({
          operation: "auto_sync",
          targetSpace: "personal",
          summary: `Auto-sync paused safely: ${diff.trueConflictsCount} true 3-way conflict(s) require manual review`,
          sourceAgent: "background-queue",
        });
        return {
          ran: false,
          pausedConflict: true,
          pulled: 0,
          pushed: 0,
          detail: `Paused due to ${diff.trueConflictsCount} 3-way conflict(s)`,
        };
      }

      this.status.pausedDueToConflict = false;
      const rep = await this.sync.syncNow({ direction: "both" });
      this.status.lastAutoSyncAt = nowIso();
      this.status.lastAutoSyncResult = `pulled:${rep.pulled},pushed:${rep.pushed}`;
      if (rep.pulled > 0 || rep.pushed > 0) {
        this.audit.record({
          operation: "auto_sync",
          targetSpace: "personal",
          summary: `Background auto-sync complete: pulled ${rep.pulled}, pushed ${rep.pushed}`,
          sourceAgent: "background-queue",
        });
      }
      return {
        ran: true,
        pausedConflict: false,
        pulled: rep.pulled,
        pushed: rep.pushed,
        detail: `Synced (pulled ${rep.pulled}, pushed ${rep.pushed})`,
      };
    } catch (err) {
      this.diagnostics?.warn("queue", "auto-sync tick failed", String(err));
      this.status.lastAutoSyncAt = nowIso();
      this.status.lastAutoSyncResult = `error:${String(err).slice(0, 60)}`;
      return {
        ran: false,
        pausedConflict: false,
        pulled: 0,
        pushed: 0,
        detail: String(err),
      };
    } finally {
      this.syncRunning = false;
      void fetcher;
    }
  }

  startAutoSync(): void {
    this.stopAutoSync();
    const syncCfg = this.settings.get().sync;
    const mins = syncCfg.autoSyncMinutes ?? 0;
    if (!syncCfg.enabled || syncCfg.provider === "none" || mins <= 0) return;

    const intervalMs = Math.max(60_000, mins * 60_000);
    const timer = setInterval(() => {
      void this.runAutoSyncTick();
    }, intervalMs);
    timer.unref?.();
    this.syncTimer = timer;
    this.status.autoSyncActive = true;
  }

  stopAutoSync(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    this.status.autoSyncActive = false;
  }

  startAutoUpdate(
    runner: () => Promise<{ detail: string }>,
    initialDelayMs = 8000,
    intervalMs = 60 * 60 * 1000,
  ): void {
    this.stopAutoUpdate();
    const runOnce = async () => {
      try {
        const res = await runner();
        this.status.lastAutoUpdateAt = nowIso();
        this.status.lastAutoUpdateResult = res.detail;
      } catch (err) {
        this.status.lastAutoUpdateAt = nowIso();
        this.status.lastAutoUpdateResult = `error:${String(err).slice(0, 60)}`;
      }
    };
    this.updateInitTimer = setTimeout(() => {
      this.updateInitTimer = null;
      void runOnce();
    }, Math.max(50, initialDelayMs));
    this.updateInitTimer.unref?.();

    this.updateTimer = setInterval(() => {
      void runOnce();
    }, Math.max(60_000, intervalMs));
    this.updateTimer.unref?.();
  }

  stopAutoUpdate(): void {
    if (this.updateInitTimer) {
      clearTimeout(this.updateInitTimer);
      this.updateInitTimer = null;
    }
    if (this.updateTimer) {
      clearInterval(this.updateTimer);
      this.updateTimer = null;
    }
  }

  startAutoSleep(
    runner: () => Promise<{ detail?: string } | void> | { detail?: string } | void,
    initialDelayMs = 60_000,
    intervalMs = 30 * 60 * 1000,
    cooldownMs = 6 * 60 * 60 * 1000,
  ): void {
    this.stopAutoSleep();
    const runOnce = async () => {
      if (this.sleepRunning) return;
      const cfg = this.settings.get();
      if (cfg.tiers.autoSleepConsolidate === false) return;
      const lastMs = cfg.lastSleepAt ? Date.parse(cfg.lastSleepAt) : 0;
      if (Number.isFinite(lastMs) && lastMs > 0 && Date.now() - lastMs < cooldownMs) return;

      this.sleepRunning = true;
      try {
        const res = await runner();
        this.status.lastAutoSleepAt = nowIso();
        this.status.lastAutoSleepResult = res && "detail" in res && res.detail ? res.detail : "ok";
      } catch (err) {
        this.diagnostics?.warn("queue", "auto-sleep tick failed", String(err));
        this.status.lastAutoSleepAt = nowIso();
        this.status.lastAutoSleepResult = `error:${String(err).slice(0, 60)}`;
      } finally {
        this.sleepRunning = false;
      }
    };

    this.sleepInitTimer = setTimeout(() => {
      this.sleepInitTimer = null;
      void runOnce();
    }, Math.max(20, initialDelayMs));
    this.sleepInitTimer.unref?.();

    this.sleepTimer = setInterval(() => {
      void runOnce();
    }, Math.max(100, intervalMs));
    this.sleepTimer.unref?.();
    this.status.autoSleepActive = true;
  }

  stopAutoSleep(): void {
    if (this.sleepInitTimer) {
      clearTimeout(this.sleepInitTimer);
      this.sleepInitTimer = null;
    }
    if (this.sleepTimer) {
      clearInterval(this.sleepTimer);
      this.sleepTimer = null;
    }
    this.status.autoSleepActive = false;
  }

  stop(): void {
    if (this.backfillTimer) {
      clearTimeout(this.backfillTimer);
      this.backfillTimer = null;
    }
    this.status.backfillPending = false;
    this.stopAutoSync();
    this.stopAutoSleep();
    this.stopAutoUpdate();
  }
}
