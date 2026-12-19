import fs from "node:fs";
import { atomicWriteFileSync, nowIso } from "../config.js";
import type { AuditChannel, AuditHostSummary, AuditStatsSummary, MemoryReceipt, VaultPaths } from "../types.js";
import { ulid } from "./ulid.js";

const MAX_AUDIT_ENTRIES = 200;
const READ_OPERATIONS = new Set<MemoryReceipt["operation"]>(["compile_view", "search", "open_workbench"]);

/**
 * Bounded Ring-Buffer Audit Trail (`state/memloom/turn-audit.jsonl`) for Live Turn Receipts.
 * Powers cross-agent transparency ("what was read and written in every turn") in Memloom Studio.
 */
export class TurnAuditStore {
  constructor(private readonly paths: VaultPaths) {}

  record(input: Omit<MemoryReceipt, "id" | "timestamp">): MemoryReceipt {
    const entry: MemoryReceipt = {
      id: ulid(),
      timestamp: nowIso(),
      ...input,
    };

    const existing = this.list(MAX_AUDIT_ENTRIES - 1);
    const lines = [entry, ...existing]
      .slice(0, MAX_AUDIT_ENTRIES)
      .reverse()
      .map((x) => JSON.stringify(x));

    atomicWriteFileSync(this.paths.turnAuditPath, `${lines.join("\n")}\n`);
    return entry;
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
   * 按宿主（sourceAgent）与调用通道（channel）聚合审计统计，驱动 Studio Inspector 四端活跃度视图。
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
