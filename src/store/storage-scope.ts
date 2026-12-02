import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type StorageScopeKind =
  | "auto"
  | "global-memloom"
  | "global-mnemon"
  | "workspace"
  | "workspaces"
  | "custom";

export interface StorageRootPointer {
  version: 1;
  scope: StorageScopeKind;
  customPath?: string;
  updatedAt: string;
}

export interface StorageScopeStatus {
  configuredScope: StorageScopeKind;
  effectiveRoot: string;
  autoDetectedSource?: "mnemon" | "memloom";
  customPath?: string;
  candidates: Array<{
    scope: Exclude<StorageScopeKind, "auto">;
    label: string;
    path: string;
    exists: boolean;
    active: boolean;
  }>;
}

function expandTildeLocal(input: string, home = os.homedir()): string {
  if (input === "~") return home;
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return path.join(home, input.slice(2));
  }
  return input;
}

export function workspaceStorageHash(workspaceRoot: string): string {
  const canonical = path.resolve(workspaceRoot).replace(/\\/g, "/").toLowerCase();
  const base = path
    .basename(canonical)
    .replace(/[^a-z0-9._-]+/gi, "-")
    .slice(0, 32) || "workspace";
  const digest = crypto.createHash("sha256").update(canonical, "utf8").digest("hex").slice(0, 12);
  return `${base}-${digest}`;
}

export function hasExistingMnemonData(dir: string): boolean {
  if (!fs.existsSync(dir)) return false;
  return (
    fs.existsSync(path.join(dir, "runtime")) ||
    fs.existsSync(path.join(dir, "documents")) ||
    fs.existsSync(path.join(dir, "data")) ||
    fs.existsSync(path.join(dir, "skills"))
  );
}

export function getPointerFilePath(homeDir = os.homedir()): string {
  const envPointer = process.env.MEMLOOM_ROOT_POINTER?.trim();
  if (envPointer) return path.resolve(expandTildeLocal(envPointer, homeDir));
  return path.join(homeDir, ".memloom-root.json");
}

export function readStoragePointer(homeDir = os.homedir()): StorageRootPointer {
  const p = getPointerFilePath(homeDir);
  if (!fs.existsSync(p)) {
    return { version: 1, scope: "auto", updatedAt: new Date(0).toISOString() };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as Partial<StorageRootPointer>;
    const validScopes: StorageScopeKind[] = [
      "auto",
      "global-memloom",
      "global-mnemon",
      "workspace",
      "workspaces",
      "custom",
    ];
    const scope = validScopes.includes(parsed.scope as StorageScopeKind) ? (parsed.scope as StorageScopeKind) : "auto";
    return {
      version: 1,
      scope,
      customPath: typeof parsed.customPath === "string" ? parsed.customPath : undefined,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return { version: 1, scope: "auto", updatedAt: new Date(0).toISOString() };
  }
}

/**
 * Updates the active storage scope pointer without deleting, moving, or mutating any existing data directory.
 */
export function switchStorageScope(
  scope: StorageScopeKind,
  options?: { customPath?: string; workspacePath?: string; homeDir?: string },
): StorageScopeStatus {
  const homeDir = options?.homeDir || os.homedir();
  if (scope === "custom") {
    const cp = options?.customPath?.trim();
    if (!cp) {
      throw new Error("customPath is required when switching storage scope to 'custom'");
    }
  }
  const pointer: StorageRootPointer = {
    version: 1,
    scope,
    customPath: scope === "custom" ? path.resolve(expandTildeLocal(options!.customPath!.trim(), homeDir)) : undefined,
    updatedAt: new Date().toISOString(),
  };
  const pointerFile = getPointerFilePath(homeDir);
  fs.mkdirSync(path.dirname(pointerFile), { recursive: true });
  const tmp = `${pointerFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(pointer, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, pointerFile);

  return inspectStorageScope({ workspacePath: options?.workspacePath, homeDir });
}

/**
 * Resolves the effective storage root directory:
 * 1. Explicit `explicitHome` argument or `MEMLOOM_HOME` / `MNEMON_DATA_DIR` env override
 * 2. Saved scope in `~/.memloom-root.json`
 * 3. `auto` smart detection: mounts `~/.mnemon` if it already exists on disk, else `~/.memloom`
 */
export function resolveEffectiveStorageRoot(options?: {
  explicitHome?: string;
  workspacePath?: string;
  homeDir?: string;
}): { root: string; scope: StorageScopeKind; autoDetectedSource?: "mnemon" | "memloom" } {
  const homeDir = options?.homeDir || os.homedir();
  const explicit =
    options?.explicitHome?.trim() ||
    process.env.MEMLOOM_HOME?.trim() ||
    process.env.MNEMON_DATA_DIR?.trim();

  if (explicit) {
    return {
      root: path.resolve(expandTildeLocal(explicit, homeDir)),
      scope: "custom",
    };
  }

  const pointer = readStoragePointer(homeDir);
  const globalMnemon = path.join(homeDir, ".mnemon");
  const globalMemloom = path.join(homeDir, ".memloom");
  const wsBase = options?.workspacePath ? path.resolve(options.workspacePath) : process.cwd();

  switch (pointer.scope) {
    case "global-mnemon":
      return { root: globalMnemon, scope: "global-mnemon" };
    case "global-memloom":
      return { root: globalMemloom, scope: "global-memloom" };
    case "workspace":
      return { root: path.join(wsBase, ".mnemon"), scope: "workspace" };
    case "workspaces": {
      const baseGlobal = hasExistingMnemonData(globalMnemon) ? globalMnemon : globalMemloom;
      return {
        root: path.join(baseGlobal, "workspaces", workspaceStorageHash(wsBase)),
        scope: "workspaces",
      };
    }
    case "custom":
      if (pointer.customPath?.trim()) {
        return { root: path.resolve(expandTildeLocal(pointer.customPath, homeDir)), scope: "custom" };
      }
      break;
    case "auto":
    default:
      break;
  }

  // Smart auto-detection: prefer ~/.mnemon if already initialized on the host, otherwise ~/.memloom
  if (hasExistingMnemonData(globalMnemon)) {
    return { root: globalMnemon, scope: "auto", autoDetectedSource: "mnemon" };
  }
  return { root: globalMemloom, scope: "auto", autoDetectedSource: "memloom" };
}

export function inspectStorageScope(options?: { workspacePath?: string; homeDir?: string }): StorageScopeStatus {
  const homeDir = options?.homeDir || os.homedir();
  const pointer = readStoragePointer(homeDir);
  const resolved = resolveEffectiveStorageRoot({ workspacePath: options?.workspacePath, homeDir });
  const wsBase = options?.workspacePath ? path.resolve(options.workspacePath) : process.cwd();
  const globalMnemon = path.join(homeDir, ".mnemon");
  const globalMemloom = path.join(homeDir, ".memloom");
  const baseGlobal = hasExistingMnemonData(globalMnemon) ? globalMnemon : globalMemloom;
  const wsScopedPath = path.join(wsBase, ".mnemon");
  const centralizedWsPath = path.join(baseGlobal, "workspaces", workspaceStorageHash(wsBase));
  const customPath = pointer.customPath || resolved.root;

  const rawCandidates: Array<{ scope: Exclude<StorageScopeKind, "auto">; label: string; path: string }> = [
    { scope: "global-mnemon", label: "Global Mnemon (~/.mnemon)", path: globalMnemon },
    { scope: "global-memloom", label: "Global Memloom (~/.memloom)", path: globalMemloom },
    { scope: "workspace", label: "Workspace Local (.mnemon)", path: wsScopedPath },
    { scope: "workspaces", label: "Centralized Workspaces", path: centralizedWsPath },
    { scope: "custom", label: "Custom Directory", path: customPath },
  ];

  return {
    configuredScope: pointer.scope,
    effectiveRoot: resolved.root,
    autoDetectedSource: resolved.autoDetectedSource,
    customPath: pointer.customPath,
    candidates: rawCandidates.map((c) => ({
      ...c,
      exists: fs.existsSync(c.path),
      active: path.resolve(c.path) === path.resolve(resolved.root),
    })),
  };
}
