import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync, atomicWriteJsonSync, nowIso, readJsonSafe } from "../config.js";
import { redactText } from "../security/redactor.js";
import type { AuditChannel, AuditHostSummary, AuditStatsSummary, MemoryReceipt, VaultPaths } from "../types.js";
import { withFileLockSync } from "./file-lock.js";
import { ulid } from "./ulid.js";

const MAX_AUDIT_ENTRIES = 200;
const READ_OPERATIONS = new Set<MemoryReceipt["operation"]>(["compile_view", "search", "open_workbench"]);

interface PersistentHostTelemetry {
  totalCalls: number;
  readCalls: number;
  writeCalls: number;
  errorCalls: number;
  lastActiveAt: string;
  channels: AuditChannel[];
  lastOperation: string;
}

interface TelemetryFile {
  version: 1;
  byHost: Record<string, PersistentHostTelemetry>;
}

function redactSafe(input: string): string {
  return redactText(input, { redactSecrets: true, redactPrivateIps: false }).text;
}

/**
 * Bounded Ring-Buffer Audit Trail (`state/memloom/turn-audit.jsonl`) for Live Turn Receipts
 * paired with cumulative file-locked `agent-telemetry.json` so active agents never disappear
 * once the 200-entry receipt window rolls over.
 */
export class TurnAuditStore {
  private readonly lockPath: string;
  private readonly telemetryPath: string;

  constructor(private readonly paths: VaultPaths) {
    this.lockPath = path.join(paths.memloomStateDir, ".turn-audit.lock");
    this.telemetryPath = path.join(paths.memloomStateDir, "agent-telemetry.json");
  }

  record(input: Omit<MemoryReceipt, "id" | "timestamp">): MemoryReceipt {
    const safeSamples = Array.isArray(input.blockedSamples)
      ? input.blockedSamples.map((s) => ({ reason: s.reason, preview: redactSafe(s.preview) }))
      : undefined;
    const entry: MemoryReceipt = {
      id: ulid(),
      timestamp: nowIso(),
      ...input,
      summary: redactSafe(input.summary),
      ...(safeSamples ? { blockedSamples: safeSamples } : {}),
    };

    const writeUnlocked = () => {
      const existing = this.list(MAX_AUDIT_ENTRIES - 1);
      const lines = [entry, ...existing]
        .slice(0, MAX_AUDIT_ENTRIES)
        .reverse()
        .map((x) => JSON.stringify(x));
      atomicWriteFileSync(this.paths.turnAuditPath, `${lines.join("\n")}\n`);
      this.updateTelemetryUnlocked(entry);
    };

    try {
      withFileLockSync(this.lockPath, writeUnlocked, { timeoutMs: 2500 });
    } catch {
      writeUnlocked();
    }
    return entry;
  }

  private updateTelemetryUnlocked(entry: MemoryReceipt): void {
    try {
      const data = readJsonSafe<Partial<TelemetryFile>>(this.telemetryPath, {});
      const byHost: Record<string, PersistentHostTelemetry> =
        data.byHost && typeof data.byHost === "object" ? { ...data.byHost } : {};
      const host = (entry.sourceAgent || "unknown").trim() || "unknown";
      const channel: AuditChannel = entry.channel ?? "internal";
      const isRead = READ_OPERATIONS.has(entry.operation);
      const isGuard = entry.operation === "noise_blocked";
      const isError = !isGuard && entry.ok === false;

      const prev = byHost[host];
      if (!prev) {
        byHost[host] = {
          totalCalls: 1,
          readCalls: isRead ? 1 : 0,
          writeCalls: !isRead && !isGuard ? 1 : 0,
          errorCalls: isError ? 1 : 0,
          lastActiveAt: entry.timestamp,
          channels: [channel],
          lastOperation: entry.operation,
        };
      } else {
        const channels = Array.from(new Set([...(prev.channels || []), channel]));
        const newer = entry.timestamp >= prev.lastActiveAt;
        byHost[host] = {
          totalCalls: (prev.totalCalls || 0) + 1,
          readCalls: (prev.readCalls || 0) + (isRead ? 1 : 0),
          writeCalls: (prev.writeCalls || 0) + (!isRead && !isGuard ? 1 : 0),
          errorCalls: (prev.errorCalls || 0) + (isError ? 1 : 0),
          lastActiveAt: newer ? entry.timestamp : prev.lastActiveAt,
          channels,
          lastOperation: newer ? entry.operation : prev.lastOperation,
        };
      }
      atomicWriteJsonSync(this.telemetryPath, { version: 1, byHost });
    } catch {
      // Telemetry failure must not break receipt recording
    }
  }

  list(limit = 50, spaceFilter?: string): MemoryReceipt[] {
    if (!fs.existsSync(this.paths.turnAuditPath)) return [];
    try {
      const raw = fs.readFileSync(this.paths.turnAuditPath, "utf8");
      const parsed = raw
        .split(/\r?\n/)
        .filter(Boolean)
        .map((l) => JSON.parse(l) as MemoryReceipt)
        .reverse();
      const filtered = spaceFilter
        ? parsed.filter((r) => r.targetSpace === spaceFilter || r.targetSpace === "personal")
        : parsed;
      return filtered.slice(0, limit);
    } catch {
      return [];
    }
  }

  /**
   * 按宿主（sourceAgent）与调用通道（channel）聚合审计统计；
   * 未指定空间筛选时合并持久化 `agent-telemetry.json`，避免 200 条滚动窗口冲掉历史活跃宿主。
   */
  summarize(spaceFilter?: string): AuditStatsSummary {
    const entries = this.list(MAX_AUDIT_ENTRIES, spaceFilter);
    const byHostMap = new Map<
      string,
      {
        sourceAgent: string;
        totalCalls: number;
        readCalls: number;
        writeCalls: number;
        errorCalls: number;
        lastActiveAt: string;
        channels: Set<AuditChannel>;
        lastOperation: string;
      }
    >();
    const byChannel: Record<string, number> = {};
    let errorCount = 0;
    let blockedCount = 0;

    for (const item of entries) {
      const host = (item.sourceAgent || "unknown").trim() || "unknown";
      const channel: AuditChannel = item.channel ?? "internal";
      const isRead = READ_OPERATIONS.has(item.operation);
      const isGuard = item.operation === "noise_blocked";
      const isError = !isGuard && item.ok === false;

      if (isGuard) blockedCount += item.blockedCount ?? 1;
      if (isError) errorCount += 1;
      byChannel[channel] = (byChannel[channel] ?? 0) + 1;

      const existing = byHostMap.get(host);
      if (!existing) {
        byHostMap.set(host, {
          sourceAgent: host,
          totalCalls: 1,
          readCalls: isRead ? 1 : 0,
          writeCalls: !isRead && !isGuard ? 1 : 0,
          errorCalls: isError ? 1 : 0,
          lastActiveAt: item.timestamp,
          channels: new Set([channel]),
          lastOperation: item.operation,
        });
      } else {
        existing.totalCalls += 1;
        if (isRead) existing.readCalls += 1;
        else if (!isGuard) existing.writeCalls += 1;
        if (isError) existing.errorCalls += 1;
        existing.channels.add(channel);
        if (item.timestamp > existing.lastActiveAt) {
          existing.lastActiveAt = item.timestamp;
          existing.lastOperation = item.operation;
        }
      }
    }

    if (!spaceFilter && fs.existsSync(this.telemetryPath)) {
      const tel = readJsonSafe<Partial<TelemetryFile>>(this.telemetryPath, {});
      for (const [host, rec] of Object.entries(tel.byHost ?? {})) {
        if (!rec || typeof rec !== "object") continue;
        const existing = byHostMap.get(host);
        if (!existing) {
          byHostMap.set(host, {
            sourceAgent: host,
            totalCalls: rec.totalCalls || 0,
            readCalls: rec.readCalls || 0,
            writeCalls: rec.writeCalls || 0,
            errorCalls: rec.errorCalls || 0,
            lastActiveAt: rec.lastActiveAt || "",
            channels: new Set(rec.channels || []),
            lastOperation: rec.lastOperation || "",
          });
        } else {
          existing.totalCalls = Math.max(existing.totalCalls, rec.totalCalls || 0);
          existing.readCalls = Math.max(existing.readCalls, rec.readCalls || 0);
          existing.writeCalls = Math.max(existing.writeCalls, rec.writeCalls || 0);
          existing.errorCalls = Math.max(existing.errorCalls, rec.errorCalls || 0);
          for (const ch of rec.channels || []) existing.channels.add(ch);
          if ((rec.lastActiveAt || "") > existing.lastActiveAt) {
            existing.lastActiveAt = rec.lastActiveAt;
            existing.lastOperation = rec.lastOperation || existing.lastOperation;
          }
        }
      }
    }

    const byHost: AuditHostSummary[] = Array.from(byHostMap.values())
      .map((h) => ({
        sourceAgent: h.sourceAgent,
        totalCalls: h.totalCalls,
        readCalls: h.readCalls,
        writeCalls: h.writeCalls,
        errorCalls: h.errorCalls,
        lastActiveAt: h.lastActiveAt,
        channels: Array.from(h.channels),
        lastOperation: h.lastOperation,
      }))
      .sort((a, b) => b.totalCalls - a.totalCalls || b.lastActiveAt.localeCompare(a.lastActiveAt));

    return {
      totalReceipts: entries.length,
      uniqueHosts: byHost.length,
      errorCount,
      blockedCount,
      byHost,
      byChannel,
    };
  }
}
