import fs from "node:fs";
import { atomicWriteFileSync, nowIso } from "../config.js";
import type { MemoryReceipt, VaultPaths } from "../types.js";
import { ulid } from "./ulid.js";

const MAX_AUDIT_ENTRIES = 200;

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
}
