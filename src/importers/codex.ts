import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeProjectKey } from "../config.js";
import { SessionStore } from "../store/sessions.js";
import type { SessionTurn } from "../types.js";

export interface CodexImportReport {
  sourceDir: string;
  sessionsScanned: number;
  sessionsImported: number;
  sessionsUpdated: number;
  errors: string[];
}

function collectJsonlFiles(dir: string, out: Array<{ abs: string; mtimeMs: number }>): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) collectJsonlFiles(abs, out);
    else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      out.push({ abs, mtimeMs: fs.statSync(abs).mtimeMs });
    }
  }
}

/**
 * Non-destructive importer for OpenAI Codex CLI session transcripts (~/.codex/sessions/<year>/<file>.jsonl).
 */
export function importFromCodex(
  sessions: SessionStore,
  options?: { codexSessionsDir?: string; maxSessions?: number },
): CodexImportReport {
  const sourceDir = options?.codexSessionsDir ?? path.join(os.homedir(), ".codex", "sessions");
  const report: CodexImportReport = {
    sourceDir,
    sessionsScanned: 0,
    sessionsImported: 0,
    sessionsUpdated: 0,
    errors: [],
  };

  if (!fs.existsSync(sourceDir)) return report;

  const files: Array<{ abs: string; mtimeMs: number }> = [];
  collectJsonlFiles(sourceDir, files);
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const item of files.slice(0, options?.maxSessions ?? 25)) {
    report.sessionsScanned++;
    try {
      const lines = fs.readFileSync(item.abs, "utf8").split(/\r?\n/).filter(Boolean);
      const turns: SessionTurn[] = [];
      let cwd: string | undefined;
      let sessionId = path.basename(item.abs, ".jsonl");

      for (const l of lines) {
        let evt: Record<string, unknown>;
        try {
          evt = JSON.parse(l) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (typeof evt.id === "string" && !cwd) sessionId = evt.id;
        if (typeof evt.cwd === "string") cwd = evt.cwd;
        const payload = (evt.payload && typeof evt.payload === "object" ? evt.payload : evt) as Record<string, unknown>;
        if (typeof payload.cwd === "string") cwd = payload.cwd;

        const role = payload.role === "user" ? "user" : payload.role === "assistant" ? "assistant" : null;
        if (!role) continue;
        let text = "";
        if (typeof payload.content === "string") text = payload.content;
        else if (Array.isArray(payload.content)) {
          text = payload.content
            .map((c) => (c && typeof c === "object" && typeof (c as Record<string, unknown>).text === "string" ? String((c as Record<string, unknown>).text) : ""))
            .filter(Boolean)
            .join("\n");
        }
        if (text.trim()) {
          turns.push({ role, text: text.trim().slice(0, 1000) });
        }
      }

      if (turns.length === 0) continue;
      const project = normalizeProjectKey(cwd || "personal");
      const firstUser = turns.find((t) => t.role === "user")?.text ?? "";
      const lastAssistant = [...turns].reverse().find((t) => t.role === "assistant")?.text ?? "";
      const title = firstUser.split("\n")[0]?.slice(0, 76) || `Codex Session ${sessionId.slice(0, 8)}`;
      const summary = [
        firstUser ? `Goal: ${firstUser.replace(/\s+/g, " ").slice(0, 150)}` : "",
        lastAssistant ? `Latest: ${lastAssistant.replace(/\s+/g, " ").slice(0, 200)}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const res = sessions.save({
        externalSessionId: `codex:${sessionId}`,
        title,
        project,
        workspacePath: cwd,
        sourceAgent: "codex",
        summary,
        recentTurns: turns.slice(-12),
      });
      if (res.created) report.sessionsImported++;
      else report.sessionsUpdated++;
    } catch (err) {
      report.errors.push(`${path.basename(item.abs)}: ${String(err)}`);
    }
  }

  return report;
}
