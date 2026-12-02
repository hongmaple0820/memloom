import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeProjectKey } from "../config.js";
import { SessionStore } from "../store/sessions.js";
import type { SessionTurn } from "../types.js";

export interface ClaudeImportReport {
  sourceDir: string;
  sessionsScanned: number;
  sessionsImported: number;
  sessionsUpdated: number;
  errors: string[];
}

function extractText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          if (typeof obj.text === "string") return obj.text;
        }
        return "";
      })
      .filter(Boolean)
      .join("\n")
      .trim();
  }
  return "";
}

/**
 * Non-destructive importer for Claude Code local conversation transcripts (~/.claude/projects/<slug>/<file>.jsonl).
 */
export function importFromClaudeCode(
  sessions: SessionStore,
  options?: { claudeProjectsDir?: string; maxSessions?: number },
): ClaudeImportReport {
  const sourceDir = options?.claudeProjectsDir ?? path.join(os.homedir(), ".claude", "projects");
  const report: ClaudeImportReport = {
    sourceDir,
    sessionsScanned: 0,
    sessionsImported: 0,
    sessionsUpdated: 0,
    errors: [],
  };

  if (!fs.existsSync(sourceDir)) return report;

  const files: Array<{ abs: string; folder: string; mtimeMs: number }> = [];
  for (const dirEntry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    if (!dirEntry.isDirectory()) continue;
    const sub = path.join(sourceDir, dirEntry.name);
    for (const f of fs.readdirSync(sub)) {
      if (!f.endsWith(".jsonl")) continue;
      const abs = path.join(sub, f);
      const st = fs.statSync(abs);
      if (st.isFile()) files.push({ abs, folder: dirEntry.name, mtimeMs: st.mtimeMs });
    }
  }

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
        if (typeof evt.sessionId === "string") sessionId = evt.sessionId;
        if (typeof evt.cwd === "string") cwd = evt.cwd;

        const msg = (evt.message && typeof evt.message === "object" ? evt.message : evt) as Record<string, unknown>;
        const role = msg.role === "user" || evt.type === "user" ? "user" : msg.role === "assistant" || evt.type === "assistant" ? "assistant" : null;
        if (!role) continue;
        const text = extractText(msg.content ?? evt.content);
        if (text) {
          turns.push({
            role,
            text: text.slice(0, 1000),
            timestamp: typeof evt.timestamp === "string" ? evt.timestamp : undefined,
          });
        }
      }

      if (turns.length === 0) continue;
      const project = normalizeProjectKey(cwd || item.folder.replace(/^-+/, ""));
      const firstUser = turns.find((t) => t.role === "user")?.text ?? "";
      const lastAssistant = [...turns].reverse().find((t) => t.role === "assistant")?.text ?? "";
      const title = firstUser.split("\n")[0]?.slice(0, 76) || `Claude Session ${sessionId.slice(0, 8)}`;
      const summary = [
        firstUser ? `Goal: ${firstUser.replace(/\s+/g, " ").slice(0, 150)}` : "",
        lastAssistant ? `Latest: ${lastAssistant.replace(/\s+/g, " ").slice(0, 200)}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const res = sessions.save({
        externalSessionId: `claude:${sessionId}`,
        title,
        project,
        workspacePath: cwd,
        sourceAgent: "claude-code",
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
