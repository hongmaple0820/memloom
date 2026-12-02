import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { normalizeProjectKey, readJsonSafe, resolveDshHome } from "../config.js";
import { SessionStore } from "../store/sessions.js";
import { TaskStore } from "../store/tasks.js";
import type { SessionTurn, TaskStatus } from "../types.js";

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

export interface DshImportOptions {
  dshHome?: string;
  projectFilter?: string;
  maxSessions?: number;
  importTasks?: boolean;
  importSessions?: boolean;
}

export interface DshImportReport {
  sourceHome: string;
  tasksImported: number;
  tasksUpdated: number;
  sessionsImported: number;
  sessionsUpdated: number;
  sessionsScanned: number;
  errors: string[];
}

interface RawDshTaskLedger {
  schemaVersion?: number;
  tasks?: Array<{
    id?: string;
    title?: string;
    description?: string;
    prompt?: string;
    status?: string;
    workspaceId?: string;
    cwd?: string;
  }>;
}

/**
 * Decompresses concatenated multi-frame Zstandard JSONL files (used by DeepSeek Harness v4 sessions)
 * using Node 22's native zlib.zstdDecompressSync with zero native addons.
 */
export function decompressMultiFrameZstd(buf: Buffer): string[] {
  const offsets: number[] = [];
  let idx = 0;
  while ((idx = buf.indexOf(ZSTD_MAGIC, idx)) !== -1) {
    offsets.push(idx);
    idx += 4;
  }

  if (offsets.length === 0) {
    // Plain text JSONL fallback
    return buf.toString("utf8").split(/\r?\n/).filter(Boolean);
  }

  const lines: string[] = [];
  const zstdDecompress = (zlib as unknown as { zstdDecompressSync?: (b: Buffer) => Buffer }).zstdDecompressSync;
  if (!zstdDecompress) {
    throw new Error("Node >= 22.15.0 with native zlib.zstdDecompressSync is required to parse .zstd sessions");
  }

  // Merge frames when a false magic match appears inside compressed payload by trying progressive end boundaries
  let i = 0;
  while (i < offsets.length) {
    const start = offsets[i];
    let decoded: string | null = null;
    let nextIdx = i + 1;

    while (nextIdx <= offsets.length) {
      const end = nextIdx < offsets.length ? offsets[nextIdx] : buf.length;
      try {
        decoded = zstdDecompress(buf.subarray(start, end)).toString("utf8");
        break;
      } catch {
        nextIdx++;
      }
    }

    if (decoded) {
      for (const line of decoded.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) lines.push(trimmed);
      }
      i = nextIdx;
    } else {
      i++;
    }
  }
  return lines;
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (typeof block === "string") {
        parts.push(block);
      } else if (block && typeof block === "object") {
        const obj = block as Record<string, unknown>;
        if (typeof obj.text === "string") parts.push(obj.text);
        else if (typeof obj.content === "string") parts.push(obj.content);
      }
    }
    return parts.join("\n").trim();
  }
  if (content && typeof content === "object") {
    const obj = content as Record<string, unknown>;
    if (typeof obj.text === "string") return obj.text.trim();
    if (obj.content !== undefined) return extractTextFromContent(obj.content);
  }
  return "";
}

function mapDshTaskStatus(raw?: string): TaskStatus {
  const s = (raw || "").toLowerCase();
  if (s === "done" || s === "completed" || s === "succeeded" || s === "finished") return "done";
  if (s === "running" || s === "in_progress" || s === "active" || s === "executing") return "in_progress";
  if (s === "blocked" || s === "failed" || s === "waiting_approval") return "blocked";
  if (s === "cancelled" || s === "canceled" || s === "aborted") return "cancelled";
  return "todo";
}

export interface ParsedDshSession {
  externalSessionId: string;
  title: string;
  cwd?: string;
  project: string;
  createdAt?: string;
  turns: SessionTurn[];
  summary: string;
}

export function parseDshSessionFile(filePath: string, fallbackFolderName?: string): ParsedDshSession | null {
  const buf = fs.readFileSync(filePath);
  const lines = decompressMultiFrameZstd(buf);
  if (lines.length === 0) return null;

  let externalSessionId = path.basename(path.dirname(filePath));
  let cwd: string | undefined;
  let createdAt: string | undefined;
  let title = "";
  const turns: SessionTurn[] = [];

  for (const line of lines) {
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    const type = String(evt.type || "");
    if (type === "session") {
      if (typeof evt.id === "string") externalSessionId = evt.id;
      if (typeof evt.cwd === "string") cwd = evt.cwd;
      if (typeof evt.createdAt === "string") createdAt = evt.createdAt;
      continue;
    }

    const data = evt.data as Record<string, unknown> | undefined;
    if (type === "session/title" && data && typeof data.title === "string" && data.title.trim()) {
      title = data.title.trim();
      continue;
    }

    if (type === "user/message" && data) {
      const text = extractTextFromContent(data.content);
      if (text) {
        turns.push({
          role: "user",
          text: text.slice(0, 1200),
          timestamp: typeof evt.time === "string" ? evt.time : undefined,
        });
      }
      continue;
    }

    if (type === "assistant/message" && data) {
      const msgObj = data.message as Record<string, unknown> | undefined;
      let text = msgObj ? extractTextFromContent(msgObj.content) : "";
      if (!text && Array.isArray(data.stream)) {
        const chunks: string[] = [];
        for (const s of data.stream) {
          if (s && typeof s === "object") {
            const item = s as Record<string, unknown>;
            if (typeof item.chunk === "string" && (!item.type || item.type === "text" || item.type === "content")) {
              chunks.push(item.chunk);
            }
          }
        }
        text = chunks.join("").trim();
      }
      if (text) {
        turns.push({
          role: "assistant",
          text: text.slice(0, 1200),
          timestamp: typeof evt.time === "string" ? evt.time : undefined,
        });
      }
    }
  }

  const project = normalizeProjectKey(cwd || fallbackFolderName);
  const firstUser = turns.find((t) => t.role === "user")?.text ?? "";
  const lastAssistant = [...turns].reverse().find((t) => t.role === "assistant")?.text ?? "";
  const finalTitle = title || firstUser.split("\n")[0]?.slice(0, 80) || `DSH Session ${externalSessionId.slice(0, 8)}`;

  const summaryParts: string[] = [];
  if (firstUser) summaryParts.push(`Goal: ${firstUser.replace(/\s+/g, " ").slice(0, 160)}`);
  if (lastAssistant) summaryParts.push(`Latest: ${lastAssistant.replace(/\s+/g, " ").slice(0, 220)}`);
  const summary = summaryParts.join(" | ") || `Imported DSH session (${turns.length} turns).`;

  return {
    externalSessionId,
    title: finalTitle,
    cwd,
    project,
    createdAt,
    turns: turns.slice(-12),
    summary,
  };
}

/**
 * Non-destructive, idempotent importer from DeepSeek Harness (~/.dsh):
 * - Imports task-board/ledger-v2.json into Memloom TaskStore
 * - Imports recent multi-frame zstd sessions into Memloom SessionStore
 */
export function importFromDsh(
  tasks: TaskStore,
  sessions: SessionStore,
  options: DshImportOptions = {},
): DshImportReport {
  const sourceHome = resolveDshHome(options.dshHome);
  const report: DshImportReport = {
    sourceHome,
    tasksImported: 0,
    tasksUpdated: 0,
    sessionsImported: 0,
    sessionsUpdated: 0,
    sessionsScanned: 0,
    errors: [],
  };

  if (!fs.existsSync(sourceHome)) {
    report.errors.push(`DSH directory not found: ${sourceHome}`);
    return report;
  }

  const projectFilter = options.projectFilter ? normalizeProjectKey(options.projectFilter) : undefined;

  // 1. Import task-board/ledger-v2.json
  if (options.importTasks !== false) {
    const ledgerPath = path.join(sourceHome, "task-board", "ledger-v2.json");
    if (fs.existsSync(ledgerPath)) {
      const ledger = readJsonSafe<RawDshTaskLedger>(ledgerPath, {});
      for (const rawTask of ledger.tasks ?? []) {
        if (!rawTask.title && !rawTask.prompt) continue;
        const proj = normalizeProjectKey(rawTask.cwd || rawTask.workspaceId || "global");
        if (projectFilter && proj !== projectFilter) continue;
        try {
          const res = tasks.upsert({
            externalId: rawTask.id ? `dsh:${rawTask.id}` : undefined,
            title: rawTask.title?.trim() || rawTask.prompt!.trim().slice(0, 80),
            description: [rawTask.description, rawTask.prompt].filter(Boolean).join("\n\n"),
            status: mapDshTaskStatus(rawTask.status),
            project: proj,
            workspacePath: rawTask.cwd,
            sourceAgent: "deepseek-harness",
          });
          if (res.created) report.tasksImported++;
          else report.tasksUpdated++;
        } catch (err) {
          report.errors.push(`Task ${rawTask.id}: ${String(err)}`);
        }
      }
    }
  }

  // 2. Import recent DSH sessions
  if (options.importSessions !== false) {
    const sessionsRoot = path.join(sourceHome, "sessions");
    if (fs.existsSync(sessionsRoot)) {
      const candidates: Array<{ file: string; folder: string; mtimeMs: number }> = [];
      for (const projDir of fs.readdirSync(sessionsRoot, { withFileTypes: true })) {
        if (!projDir.isDirectory()) continue;
        if (projectFilter && !projDir.name.toLowerCase().includes(projectFilter)) {
          continue;
        }
        const projAbs = path.join(sessionsRoot, projDir.name);
        for (const sessDir of fs.readdirSync(projAbs, { withFileTypes: true })) {
          if (!sessDir.isDirectory()) continue;
          const sessFile = path.join(projAbs, sessDir.name, "session.v4.jsonl.zstd");
          if (!fs.existsSync(sessFile)) continue;
          const st = fs.statSync(sessFile);
          candidates.push({ file: sessFile, folder: projDir.name, mtimeMs: st.mtimeMs });
        }
      }

      candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
      const maxSessions = options.maxSessions ?? 25;
      for (const item of candidates.slice(0, maxSessions)) {
        report.sessionsScanned++;
        try {
          const parsed = parseDshSessionFile(item.file, item.folder);
          if (!parsed || parsed.turns.length === 0) continue;
          if (projectFilter && parsed.project !== projectFilter) continue;

          const res = sessions.save({
            externalSessionId: `dsh:${parsed.externalSessionId}`,
            title: parsed.title,
            project: parsed.project,
            workspacePath: parsed.cwd,
            sourceAgent: "deepseek-harness",
            summary: parsed.summary,
            recentTurns: parsed.turns,
            createdAt: parsed.createdAt,
          });
          if (res.created) report.sessionsImported++;
          else report.sessionsUpdated++;
        } catch (err) {
          report.errors.push(`Session ${path.basename(path.dirname(item.file))}: ${String(err)}`);
        }
      }
    }
  }

  return report;
}
