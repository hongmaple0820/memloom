import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveEffectiveStorageRoot } from "./store/storage-scope.js";
import type { VaultPaths } from "./types.js";

export function resolveMemloomHome(explicitHome?: string, workspacePath?: string): string {
  return resolveEffectiveStorageRoot({ explicitHome, workspacePath }).root;
}

export function resolveMnemonHome(explicitHome?: string): string {
  const raw = explicitHome?.trim() || process.env.MNEMON_HOME?.trim() || process.env.MNEMON_DATA_DIR?.trim();
  if (raw) {
    return path.resolve(expandTilde(raw));
  }
  return path.join(os.homedir(), ".mnemon");
}

export function resolveDshHome(explicitHome?: string): string {
  const raw = explicitHome?.trim() || process.env.DSH_HOME?.trim();
  if (raw) {
    return path.resolve(expandTilde(raw));
  }
  return path.join(os.homedir(), ".dsh");
}

export function expandTilde(input: string): string {
  if (input === "~") return os.homedir();
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return path.join(os.homedir(), input.slice(2));
  }
  return input;
}

export function getVaultPaths(homeInput?: string, workspacePath?: string): VaultPaths {
  const resolved = resolveEffectiveStorageRoot({ explicitHome: homeInput, workspacePath });
  const home = resolved.root;
  const stateDir = path.join(home, "state");
  const memloomStateDir = path.join(stateDir, "memloom");
  const runtimeDir = path.join(home, "runtime");
  const documentsDir = path.join(home, "documents");
  const dataDir = path.join(home, "data");
  const skillsDir = path.join(home, "skills");
  const recordsDir = path.join(memloomStateDir, "records");
  const oplogDir = path.join(memloomStateDir, "oplog");
  const backupsDir = path.join(memloomStateDir, "backups");
  const exportsDir = path.join(memloomStateDir, "exports");
  const indexDir = path.join(memloomStateDir, "index");

  // Legacy v1/v2 locations kept strictly for automatic non-destructive migration
  const tasksDir = path.join(home, "tasks");
  const sessionsDir = path.join(home, "sessions");

  return {
    home,
    storageScope: resolved.scope,
    stateDir,
    memloomStateDir,
    vaultMetaPath: path.join(memloomStateDir, "vault.json"),
    settingsPath: path.join(memloomStateDir, "settings.json"),
    metaExtPath: path.join(memloomStateDir, "meta-ext.json"),
    searchCachePath: path.join(memloomStateDir, "search-cache.json"),
    embeddingsDir: path.join(memloomStateDir, "embeddings"),
    turnAuditPath: path.join(memloomStateDir, "turn-audit.jsonl"),
    sessionSnapshotsStateDir: path.join(memloomStateDir, "session-snapshots"),
    machinePath: path.join(stateDir, "machine.json"),
    tombstonesPath: path.join(stateDir, "tombstones.json"),
    runtimeIndexPath: path.join(stateDir, "runtime-index.json"),
    reviewLedgerPath: path.join(stateDir, "review-ledger.json"),
    providersConfigPath: path.join(stateDir, "memory-providers.json"),
    syncBasePath: path.join(stateDir, "sync", "base.json"),
    recordsDir,
    oplogDir,
    exportsDir,
    indexDir,
    backupsDir,
    runtimeDir,
    runtimeJsonPath: path.join(runtimeDir, "memories.json"),
    runtimeLockPath: path.join(runtimeDir, ".memories.lock"),
    runtimeArchivedDir: path.join(runtimeDir, "archived"),
    runtimeMdPath: path.join(runtimeDir, "MEMORY.md"),
    userMdPath: path.join(runtimeDir, "USER.md"),
    documentsDir,
    documentsLockPath: path.join(documentsDir, ".index.lock"),
    activeDocsDir: path.join(documentsDir, "active"),
    archivedDocsDir: path.join(documentsDir, "archived"),
    documentsIndexPath: path.join(documentsDir, "index.json"),
    dataDir,
    spacesRegistryPath: path.join(dataDir, ".dsh-memory-bodies.json"),
    skillsDir,
    legacyRecordsDir: path.join(home, "records"),
    legacyOplogDir: path.join(home, "oplog"),
    legacySqlitePath: path.join(home, "index", "search.sqlite"),
    sqlitePath: path.join(memloomStateDir, "search-cache.json"),
    tasksDir,
    tasksJsonPath: path.join(tasksDir, "tasks.json"),
    tasksMdPath: path.join(tasksDir, "TASKS.md"),
    sessionsDir,
    sessionSnapshotsDir: path.join(sessionsDir, "snapshots"),
    sessionsIndexPath: path.join(sessionsDir, "index.json"),
  };
}

export function ensureVaultLayout(paths: VaultPaths): void {
  const dirs = [
    paths.home,
    paths.runtimeDir,
    paths.documentsDir,
    paths.activeDocsDir,
    paths.archivedDocsDir,
    paths.dataDir,
    paths.skillsDir,
    paths.stateDir,
    paths.memloomStateDir,
    paths.recordsDir,
    path.join(paths.recordsDir, "facts"),
    path.join(paths.recordsDir, "notes"),
    path.join(paths.recordsDir, "tasks"),
    path.join(paths.recordsDir, "sessions"),
    path.join(paths.recordsDir, "inbox"),
    path.join(paths.recordsDir, "spaces"),
    paths.oplogDir,
    paths.embeddingsDir,
    paths.sessionSnapshotsStateDir,
    paths.backupsDir,
    paths.exportsDir,
  ];
  for (const d of dirs) {
    fs.mkdirSync(d, { recursive: true });
  }
}

const RENAME_RETRY_DELAYS_MS = [15, 45, 90];
const TRANSIENT_RENAME_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

function sleepSyncMs(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(1, ms));
}

export function atomicWriteFileSync(filePath: string, content: string, mode?: number): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, content, mode !== undefined ? { encoding: "utf8", mode } : "utf8");
  for (let attempt = 0; attempt <= RENAME_RETRY_DELAYS_MS.length; attempt++) {
    try {
      fs.renameSync(tmpPath, filePath);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code || "";
      if (attempt < RENAME_RETRY_DELAYS_MS.length && TRANSIENT_RENAME_CODES.has(code)) {
        sleepSyncMs(RENAME_RETRY_DELAYS_MS[attempt]!);
        continue;
      }
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {
        // best-effort temp cleanup before rethrow
      }
      throw err;
    }
  }
}

export function atomicWriteJsonSync(filePath: string, value: unknown, mode?: number): void {
  atomicWriteFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, mode);
}

export function readJsonSafe<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function sha256(text: string | Buffer | Uint8Array): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

export function slugify(input: string, maxLen = 48): string {
  const ascii = input
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/g, "");
  return ascii || "note";
}

/**
 * Normalizes Windows, POSIX, WSL (`/mnt/<drive>/...`), and UNC WSL (`\\wsl$\<distro>\mnt\<drive>\...`)
 * paths into a canonical form for cross-OS equality and workspace matching.
 */
export function normalizeCrossOsPath(input: string): string {
  let clean = (input || "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  if (!clean) return "";
  const wslUnc = clean.match(/^\/\/(?:wsl\$|wsl\.localhost)\/[^/]+\/mnt\/([a-zA-Z])(?:\/(.*))?$/i);
  if (wslUnc) {
    clean = `${wslUnc[1]!.toLowerCase()}:/${wslUnc[2] || ""}`.replace(/\/+$/, "");
  } else {
    const wslMnt = clean.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/);
    if (wslMnt) {
      clean = `${wslMnt[1]!.toLowerCase()}:/${wslMnt[2] || ""}`.replace(/\/+$/, "");
    }
  }
  if (/^[a-zA-Z]:/.test(clean)) {
    return `${clean[0]!.toLowerCase()}${clean.slice(1)}`.toLowerCase();
  }
  return clean;
}

export function normalizeProjectKey(workspaceOrProject?: string): string {
  if (!workspaceOrProject) return "personal";
  const trimmed = workspaceOrProject.trim();
  if (!trimmed || trimmed.toLowerCase() === "global") return "personal";

  // Handle DSH encoded workspace folder names like --F-project-my-app--
  if (trimmed.startsWith("--") && trimmed.endsWith("--") && trimmed.length > 4) {
    const inner = trimmed.slice(2, -2);
    const parts = inner.split("-").filter(Boolean);
    if (parts.length >= 2) {
      return parts.slice(-2).join("-").toLowerCase();
    }
    return inner.toLowerCase();
  }

  // If it looks like a file path (including Windows, POSIX, WSL, or UNC WSL), take basename
  if (trimmed.includes("/") || trimmed.includes("\\") || /^[a-zA-Z]:/.test(trimmed)) {
    const cleaned = normalizeCrossOsPath(trimmed);
    if (!cleaned || /^[a-zA-Z]:$/.test(cleaned)) return "personal";
    const base = path.posix.basename(cleaned);
    return (base || "personal").toLowerCase();
  }

  return trimmed.toLowerCase();
}

export function extractWikiLinks(markdown: string): string[] {
  const links = new Set<string>();
  const re = /\[\[([^\[\]|#]+)(?:[#|][^\[\]]*)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown)) !== null) {
    const target = m[1]?.trim();
    if (target) links.add(target);
  }
  return Array.from(links);
}

export function nowIso(): string {
  return new Date().toISOString();
}
