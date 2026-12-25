import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { atomicWriteJsonSync, nowIso, readJsonSafe } from "../config.js";
import { redactText } from "../security/redactor.js";
import type { VaultPaths } from "../types.js";
import type { SettingsStore } from "./settings.js";
import type { MemorySpaceStore } from "./spaces.js";

export interface OriginalHistoryEntry {
  id: number;
  workspace: string;
  session: string;
  line: number;
  part: number;
  role: "user" | "assistant";
  body: string;
  sha256: string;
  redacted: boolean;
  archivedAt: string;
}

export interface OriginalHistorySearchHit {
  id: number;
  session: string;
  line: number;
  part: number;
  role: "user" | "assistant";
  snippet: string;
  sha256: string;
  redacted: boolean;
  archivedAt: string;
}

export interface OriginalHistorySyncResult {
  workspace: string;
  sourceDir: string;
  filesScanned: number;
  filesSkippedUnchanged: number;
  filesSkippedUnsupported: number;
  filesFailed: number;
  messagesAdded: number;
  totalMessages: number;
  redactedByDefault: boolean;
}

interface StampFile {
  version: 1;
  stamps: Record<string, string>;
  nextIds: Record<string, number>;
  workspaces: Record<string, string>;
}

const SKIPPED_PREFIXES = [
  "# AGENTS.md",
  "<environment_context",
  "<permissions",
  "<turn_aborted",
  "<skills",
  "<system",
  "<developer",
  "<collaboration_mode",
  "<subagent_notification",
];

const IGNORED_SOURCE_TAGS = ["guardian", "thread_spawn"];
const VALID_CONTENT_TYPES = new Set(["input_text", "output_text", "text"]);

function sha256Hex(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function normalizeCmpPath(raw: string): string {
  const resolved = path.resolve(raw);
  let real = resolved;
  try {
    if (fs.existsSync(resolved)) real = fs.realpathSync(resolved);
  } catch {
    real = resolved;
  }
  return process.platform === "win32" ? real.toLowerCase() : real;
}

function isWithinDir(target: string, dir: string): boolean {
  const normTarget = normalizeCmpPath(target);
  const normDir = normalizeCmpPath(dir).replace(/[\\/]+$/, "");
  if (!normDir) return false;
  return normTarget === normDir || normTarget.startsWith(normDir + path.sep);
}

function workspaceKey(workspacePath: string): string {
  return sha256Hex(normalizeCmpPath(workspacePath)).slice(0, 12);
}

function tryDecompressZstd(buf: Buffer): Buffer | null {
  const fn = (zlib as unknown as { zstdDecompressSync?: (data: Buffer) => Buffer }).zstdDecompressSync;
  if (typeof fn !== "function") return null;
  return fn(buf);
}

function collectRolloutFiles(root: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(root)) return out;
  const st = fs.lstatSync(root);
  if (st.isSymbolicLink() || !st.isDirectory()) return out;
  const stack = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (ent.isSymbolicLink()) continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (
        ent.isFile() &&
        ent.name.startsWith("rollout-") &&
        (ent.name.endsWith(".jsonl") || ent.name.endsWith(".jsonl.zst"))
      ) {
        out.push(full);
      }
    }
  }
  return out;
}

function parseRolloutMessages(
  rawText: string,
  fileName: string,
  targetWorkspace: string,
  redactSecrets: boolean,
): Array<Omit<OriginalHistoryEntry, "id" | "workspace" | "archivedAt">> {
  const lines = rawText.split(/\r?\n/);
  const firstNonEmpty = lines[0] ?? "";
  if (!firstNonEmpty.trim()) return [];
  const meta = JSON.parse(firstNonEmpty) as {
    type?: string;
    payload?: { cwd?: string; id?: string; source?: unknown };
  };
  const session = meta.payload ?? {};
  if (meta.type !== "session_meta" || !session.cwd || !path.isAbsolute(session.cwd)) return [];
  if (normalizeCmpPath(session.cwd) !== normalizeCmpPath(targetWorkspace)) return [];
  const sourceStr = typeof session.source === "string" ? session.source : JSON.stringify(session.source ?? "");
  if (IGNORED_SOURCE_TAGS.some((tag) => sourceStr.includes(tag))) return [];

  const sessionId = session.id || fileName.split(".jsonl")[0] || fileName;
  const extracted: Array<Omit<OriginalHistoryEntry, "id" | "workspace" | "archivedAt">> = [];

  for (let idx = 1; idx < lines.length; idx += 1) {
    const lineRaw = lines[idx]!;
    if (!lineRaw.trim()) continue;
    const event = JSON.parse(lineRaw) as {
      type?: string;
      payload?: {
        type?: string;
        role?: string;
        content?: Array<{ type?: string; text?: unknown }>;
      };
    };
    if (event.type === "session_meta") {
      throw new Error("Mixed sessions inside rollout file");
    }
    const msg = event.payload;
    if (event.type !== "response_item" || msg?.type !== "message") continue;
    if (msg.role !== "user" && msg.role !== "assistant") continue;
    const content = Array.isArray(msg.content) ? msg.content : [];
    for (let part = 0; part < content.length; part += 1) {
      const item = content[part];
      if (!item || !item.type || !VALID_CONTENT_TYPES.has(item.type)) continue;
      if (typeof item.text !== "string" || !item.text.trim()) continue;
      const trimmedLeft = item.text.trimStart();
      if (SKIPPED_PREFIXES.some((prefix) => trimmedLeft.startsWith(prefix))) continue;
      const finalBody = redactSecrets ? redactText(item.text).text : item.text;
      extracted.push({
        session: sessionId,
        line: idx + 1,
        part,
        role: msg.role,
        body: finalBody,
        sha256: sha256Hex(finalBody),
        redacted: redactSecrets,
      });
    }
  }
  return extracted;
}

/**
 * Zero-SQLite, cross-platform local verbatim archive for Codex rollout conversations.
 * Stored as append-only JSONL under `state/memloom/original-history/` with SHA-256 verification.
 * Never injected into automatic recall; opt-in lookup only.
 */
export class OriginalHistoryStore {
  public readonly baseDir: string;
  private readonly stampsPath: string;

  constructor(
    paths: VaultPaths,
    private readonly settings: SettingsStore,
    private readonly spaces: MemorySpaceStore,
  ) {
    this.baseDir = path.join(paths.memloomStateDir, "original-history");
    this.stampsPath = path.join(this.baseDir, "stamps.json");
  }

  private archivePath(workspacePath: string): string {
    return path.join(this.baseDir, `${workspaceKey(workspacePath)}.jsonl`);
  }

  private readStamps(): StampFile {
    const raw = readJsonSafe<Partial<StampFile>>(this.stampsPath, {});
    return {
      version: 1,
      stamps: raw.stamps && typeof raw.stamps === "object" ? { ...raw.stamps } : {},
      nextIds: raw.nextIds && typeof raw.nextIds === "object" ? { ...raw.nextIds } : {},
      workspaces: raw.workspaces && typeof raw.workspaces === "object" ? { ...raw.workspaces } : {},
    };
  }

  private readEntries(workspacePath: string): OriginalHistoryEntry[] {
    const file = this.archivePath(workspacePath);
    if (!fs.existsSync(file)) return [];
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    const out: OriginalHistoryEntry[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      out.push(JSON.parse(line) as OriginalHistoryEntry);
    }
    return out;
  }

  /** Enforces `excludedWorkspaces` and disabled (`recallEnabled === false`) space boundaries. */
  isWorkspacePermitted(workspacePath: string): boolean {
    const cfg = this.settings.get();
    const blocked: string[] = Array.isArray(cfg.excludedWorkspaces) ? [...cfg.excludedWorkspaces] : [];
    for (const sp of this.spaces.listWithStats()) {
      if (sp.recallEnabled === false && sp.workspacePath) {
        blocked.push(sp.workspacePath);
      }
    }
    for (const dir of blocked) {
      if (dir && isWithinDir(workspacePath, dir)) return false;
    }
    return true;
  }

  syncWorkspace(options: {
    workspacePath: string;
    sourceDir?: string;
    redactSecrets?: boolean;
  }): OriginalHistorySyncResult {
    const workspace = path.resolve(options.workspacePath);
    if (!this.isWorkspacePermitted(workspace)) {
      throw new Error(`Workspace excluded from original history archive: ${workspace}`);
    }
    const sourceDir = path.resolve(options.sourceDir || path.join(os.homedir(), ".codex"));
    const redactSecrets = options.redactSecrets !== false;
    const key = workspaceKey(workspace);
    const stampData = this.readStamps();
    const existing = this.readEntries(workspace);
    const seen = new Set(existing.map((e) => `${e.session}:${e.line}:${e.part}:${e.role}:${e.sha256}`));
    let nextId = Math.max(stampData.nextIds[key] || 1, existing.reduce((m, e) => Math.max(m, e.id), 0) + 1);

    let filesScanned = 0;
    let filesSkippedUnchanged = 0;
    let filesSkippedUnsupported = 0;
    let filesFailed = 0;
    const appended: OriginalHistoryEntry[] = [];

    for (const folder of ["sessions", "archived_sessions"]) {
      const root = path.join(sourceDir, folder);
      if (!fs.existsSync(root)) continue;
      let realRoot: string;
      try {
        realRoot = fs.realpathSync(root);
      } catch {
        continue;
      }
      for (const file of collectRolloutFiles(root)) {
        let resolved: string;
        try {
          resolved = fs.realpathSync(file);
        } catch {
          filesFailed += 1;
          continue;
        }
        if (!isWithinDir(resolved, realRoot)) continue;

        const stat = fs.statSync(resolved);
        const stampKey = `${key}::${resolved}`;
        const mark = `${stat.mtimeMs}:${stat.size}:${redactSecrets ? 1 : 0}`;
        if (stampData.stamps[stampKey] === mark) {
          filesSkippedUnchanged += 1;
          continue;
        }

        filesScanned += 1;
        try {
          const buf = fs.readFileSync(resolved);
          let text: string;
          if (resolved.endsWith(".zst")) {
            const decompressed = tryDecompressZstd(buf);
            if (!decompressed) {
              filesSkippedUnsupported += 1;
              continue;
            }
            text = decompressed.toString("utf8");
          } else {
            text = buf.toString("utf8");
          }
          const rows = parseRolloutMessages(text, path.basename(resolved), workspace, redactSecrets);
          const now = nowIso();
          for (const row of rows) {
            const dedupKey = `${row.session}:${row.line}:${row.part}:${row.role}:${row.sha256}`;
            if (seen.has(dedupKey)) continue;
            seen.add(dedupKey);
            appended.push({ ...row, id: nextId++, workspace, archivedAt: now });
          }
          stampData.stamps[stampKey] = mark;
        } catch {
          // Do not advance stamp on partial/malformed file so next sync retries cleanly.
          filesFailed += 1;
        }
      }
    }

    fs.mkdirSync(this.baseDir, { recursive: true });
    if (appended.length > 0) {
      const chunk = appended.map((e) => JSON.stringify(e)).join("\n") + "\n";
      fs.appendFileSync(this.archivePath(workspace), chunk, "utf8");
    }
    stampData.nextIds[key] = nextId;
    stampData.workspaces[key] = workspace;
    atomicWriteJsonSync(this.stampsPath, stampData);

    return {
      workspace,
      sourceDir,
      filesScanned,
      filesSkippedUnchanged,
      filesSkippedUnsupported,
      filesFailed,
      messagesAdded: appended.length,
      totalMessages: existing.length + appended.length,
      redactedByDefault: redactSecrets,
    };
  }

  search(options: {
    workspacePath: string;
    query: string;
    caseSensitive?: boolean;
    limit?: number;
  }): OriginalHistorySearchHit[] {
    const workspace = path.resolve(options.workspacePath);
    if (!this.isWorkspacePermitted(workspace)) {
      throw new Error(`Workspace excluded from original history archive: ${workspace}`);
    }
    const q = options.query || "";
    const limit = Math.max(1, Math.min(200, options.limit ?? 50));
    const needle = options.caseSensitive ? q : q.toLowerCase();
    const hits: OriginalHistorySearchHit[] = [];

    for (const entry of this.readEntries(workspace)) {
      const hay = options.caseSensitive ? entry.body : entry.body.toLowerCase();
      if (needle && !hay.includes(needle)) continue;
      const idx = needle ? hay.indexOf(needle) : 0;
      const start = Math.max(0, idx - 48);
      const end = Math.min(entry.body.length, start + 180);
      hits.push({
        id: entry.id,
        session: entry.session,
        line: entry.line,
        part: entry.part,
        role: entry.role,
        snippet: entry.body.slice(start, end),
        sha256: entry.sha256,
        redacted: entry.redacted,
        archivedAt: entry.archivedAt,
      });
      if (hits.length >= limit) break;
    }
    return hits;
  }

  /** Reads verbatim text for a given entry ID after verifying SHA-256 integrity. */
  readVerbatim(options: { workspacePath: string; id: number }): OriginalHistoryEntry {
    const workspace = path.resolve(options.workspacePath);
    if (!this.isWorkspacePermitted(workspace)) {
      throw new Error(`Workspace excluded from original history archive: ${workspace}`);
    }
    const hit = this.readEntries(workspace).find((e) => e.id === options.id);
    if (!hit) {
      throw new Error(`Original history entry #${options.id} not found for workspace ${workspace}`);
    }
    const actualHash = sha256Hex(hit.body);
    if (actualHash !== hit.sha256) {
      throw new Error(`Original history integrity mismatch for entry #${options.id}`);
    }
    return hit;
  }

  getStats(workspacePath?: string): {
    totalMessages: number;
    workspaceCount: number;
    workspaces: Array<{ workspace: string; count: number; bytes: number }>;
  } {
    const stamps = this.readStamps();
    const keys = workspacePath ? [workspaceKey(path.resolve(workspacePath))] : Object.keys(stamps.workspaces);
    const workspaces: Array<{ workspace: string; count: number; bytes: number }> = [];
    let totalMessages = 0;

    for (const k of keys) {
      const ws = stamps.workspaces[k] || (workspacePath ? path.resolve(workspacePath) : k);
      const file = path.join(this.baseDir, `${k}.jsonl`);
      if (!fs.existsSync(file)) continue;
      const bytes = fs.statSync(file).size;
      const count = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim().length > 0).length;
      totalMessages += count;
      workspaces.push({ workspace: ws, count, bytes });
    }
    return { totalMessages, workspaceCount: workspaces.length, workspaces };
  }
}
