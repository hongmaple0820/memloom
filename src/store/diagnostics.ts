import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync, nowIso } from "../config.js";
import { redactText } from "../security/redactor.js";
import type { VaultPaths } from "../types.js";

export type DiagnosticLevel = "info" | "warn" | "error";

export interface DiagnosticEntry {
  ts: string;
  level: DiagnosticLevel;
  module: string;
  message: string;
  detail?: string;
}

const MAX_LOG_BYTES = 512 * 1024;
const KEEP_LINES_ON_ROLL = 200;

/**
 * Rolling, secret-redacted JSONL diagnostic log (`state/memloom/diagnostics.log`).
 * Surfaces hook/queue/storage errors without breaking caller control flow.
 */
export class DiagnosticsLog {
  readonly logPath: string;

  constructor(paths: Pick<VaultPaths, "memloomStateDir">) {
    this.logPath = path.join(paths.memloomStateDir, "diagnostics.log");
  }

  log(level: DiagnosticLevel, module: string, message: string, detail?: string): void {
    try {
      const safeMsg = redactText(String(message || "").slice(0, 400), {
        redactSecrets: true,
        redactPrivateIps: false,
      }).text;
      const safeDetail = detail
        ? redactText(String(detail).slice(0, 600), {
            redactSecrets: true,
            redactPrivateIps: false,
          }).text
        : undefined;
      const entry: DiagnosticEntry = {
        ts: nowIso(),
        level,
        module: String(module || "core").slice(0, 48),
        message: safeMsg,
        ...(safeDetail ? { detail: safeDetail } : {}),
      };
      fs.mkdirSync(path.dirname(this.logPath), { recursive: true });
      fs.appendFileSync(this.logPath, `${JSON.stringify(entry)}\n`, "utf8");

      const stat = fs.statSync(this.logPath);
      if (stat.size > MAX_LOG_BYTES) {
        this.roll();
      }
    } catch {
      // Diagnostic logging must never crash the host process.
    }
  }

  info(module: string, message: string, detail?: string): void {
    this.log("info", module, message, detail);
  }

  warn(module: string, message: string, detail?: string): void {
    this.log("warn", module, message, detail);
  }

  error(module: string, message: string, detail?: string): void {
    this.log("error", module, message, detail);
  }

  list(limit = 80): DiagnosticEntry[] {
    if (!fs.existsSync(this.logPath)) return [];
    try {
      const lines = fs.readFileSync(this.logPath, "utf8").split(/\r?\n/).filter(Boolean);
      const out: DiagnosticEntry[] = [];
      for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
        try {
          out.push(JSON.parse(lines[i]!) as DiagnosticEntry);
        } catch {
          // skip partial line
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  private roll(): void {
    try {
      const lines = fs.readFileSync(this.logPath, "utf8").split(/\r?\n/).filter(Boolean);
      const kept = lines.slice(-KEEP_LINES_ON_ROLL);
      atomicWriteFileSync(this.logPath, `${kept.join("\n")}\n`);
    } catch {
      // ignore roll race
    }
  }
}
