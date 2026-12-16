import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSharedHookBinary, resolveSharedMcpBinary } from "../agents/connector.js";
import { atomicWriteJsonSync, nowIso, readJsonSafe, sha256 } from "../config.js";
import type { MemloomEngine } from "../index.js";
import type { UpdatesSettingsConfig } from "../types.js";
import {
  inspectAllPlugins,
  installPlatformPlugin,
  type PluginInstallStatus,
} from "./lifecycle.js";

export type InstallMode = "npm" | "local-repo" | "plugin-bundle" | "unknown";

export interface ComponentVersionStatus {
  id: "core" | "antigravity-plugin" | "shared-runtime" | "connected-agents";
  current?: string;
  latest?: string;
  installMode?: InstallMode;
  outdated: boolean;
  offline?: boolean;
  location?: string;
  updateCommand?: string;
  details?: string;
  issues?: string[];
}

export interface VersionSummaryBadge {
  currentVersion: string;
  installMode: InstallMode;
  pluginDrift: boolean;
  sharedRuntimeDrift: boolean;
  unhealthyAgents: number;
  connectedAgents: number;
  driftedPlugins: number;
  installedPlugins: number;
  updateAvailable: boolean;
  remoteLatest?: string;
  autoCheck: boolean;
  autoSyncRuntime: boolean;
  hasAttention: boolean;
}

export interface VersionReport {
  checkedAt: string;
  offline: boolean;
  hasUpdatesOrDrift: boolean;
  updateAvailable: boolean;
  skippedVersion?: string;
  restartRecommended: boolean;
  installMode: InstallMode;
  currentVersion: string;
  remoteLatest?: string;
  updatesConfig: UpdatesSettingsConfig;
  plugins: PluginInstallStatus[];
  components: ComponentVersionStatus[];
  commands: {
    npmUpdate: string;
    cliSync: string;
    pluginInstall: string;
  };
}

export interface VersionSyncResult {
  syncedAt: string;
  syncedFiles: string[];
  pluginUpdatedDir?: string;
  updatedPlugins: string[];
  failedPlugins: Array<{ id: string; error: string }>;
  syncErrors: string[];
  connectedAgents: number;
  unhealthyAgents: number;
  issues: string[];
}

export interface AutoUpdateCycleResult {
  ran: boolean;
  skippedReason?: "disabled" | "throttled";
  checkedAt: string;
  offline: boolean;
  currentVersion: string;
  remoteLatest?: string;
  updateAvailable: boolean;
  syncedPlugins: string[];
  syncedFiles: string[];
  detail: string;
}

interface RemoteVersionCache {
  checkedAt: string;
  latest: string;
  channel?: "stable" | "next";
}

const REMOTE_CACHE_TTL_MS = 15 * 60 * 1000;

function moduleDir(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

/**
 * 读取当前 Memloom 运行包版本号。
 */
export function getCurrentPackageVersion(): string {
  const dir = moduleDir();
  for (let i = 0; i < 5; i += 1) {
    const candidate = path.resolve(dir, ...Array(i).fill(".."), "package.json");
    if (fs.existsSync(candidate)) {
      const pkg = readJsonSafe<{ name?: string; version?: string }>(candidate, {});
      if ((pkg.name === "memloom" || pkg.name === "@hongmaple0820/memloom") && pkg.version) return pkg.version;
    }
    const pluginJson = path.resolve(dir, ...Array(i).fill(".."), "plugin.json");
    if (fs.existsSync(pluginJson)) {
      const p = readJsonSafe<{ name?: string; version?: string }>(pluginJson, {});
      if (p.name === "memloom" && p.version) return p.version;
    }
  }
  return "5.0.0";
}

/**
 * 探测当前运行时的安装形态（npm 全局/本地包、源码仓库或独立插件包）。
 */
export function detectInstallMode(): InstallMode {
  const dir = moduleDir().replace(/\\/g, "/");
  if (dir.includes("/plugin-bundle") || dir.includes("/plugins/memloom")) {
    return "plugin-bundle";
  }
  if (dir.includes("/node_modules/")) {
    return "npm";
  }
  for (let i = 0; i < 4; i += 1) {
    const buildScript = path.resolve(moduleDir(), ...Array(i).fill(".."), "scripts", "build-plugin.mjs");
    if (fs.existsSync(buildScript)) return "local-repo";
  }
  return "unknown";
}

function fileHash(filePath: string): string | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  try {
    return sha256(fs.readFileSync(filePath));
  } catch {
    return undefined;
  }
}

function findFirstExisting(pathsList: string[]): string | undefined {
  return pathsList.find((p) => fs.existsSync(p));
}

function resolveSourceArtifacts(): {
  mcp?: string;
  hook?: string;
  ui?: string;
  pluginBundleDir?: string;
} {
  const dir = moduleDir();
  const pluginBundleDir = findFirstExisting([
    path.resolve(dir, "..", "..", "dist", "plugin-bundle"),
    path.resolve(dir, "..", "..", "..", "dist", "plugin-bundle"),
  ]);
  return {
    mcp: findFirstExisting([
      path.resolve(dir, "memloom-mcp.mjs"),
      path.resolve(dir, "..", "bin", "memloom-mcp.mjs"),
      ...(pluginBundleDir ? [path.join(pluginBundleDir, "bin", "memloom-mcp.mjs")] : []),
    ]),
    hook: findFirstExisting([
      path.resolve(dir, "memloom-hook.mjs"),
      path.resolve(dir, "..", "bin", "memloom-hook.mjs"),
      ...(pluginBundleDir ? [path.join(pluginBundleDir, "bin", "memloom-hook.mjs")] : []),
    ]),
    ui: findFirstExisting([
      path.resolve(dir, "..", "ui", "workbench.html"),
      path.resolve(dir, "..", "..", "dist", "ui", "workbench.html"),
      path.resolve(dir, "..", "..", "..", "dist", "ui", "workbench.html"),
      ...(pluginBundleDir ? [path.join(pluginBundleDir, "ui", "workbench.html")] : []),
    ]),
    pluginBundleDir,
  };
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split("-")[0]!.split(".").map((n) => Number(n) || 0);
  const pb = b.replace(/^v/, "").split("-")[0]!.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function computeLocalDriftState(engine: MemloomEngine, homeDir: string): {
  pluginInstalled: boolean;
  pluginVersion?: string;
  pluginDrift: boolean;
  pluginDir: string;
  sharedRuntimeDrift: boolean;
  nonAgyConnected: number;
  connectedAgents: number;
  hooksConnected: number;
  unhealthyAgents: number;
  agentIssues: string[];
  runtimeIssues: string[];
  plugins: PluginInstallStatus[];
  driftedPlugins: number;
  installedPlugins: number;
} {
  const src = resolveSourceArtifacts();
  const plugins = inspectAllPlugins(homeDir);
  const agy = plugins.find((p) => p.id === "antigravity");
  const pluginDir = agy?.installDir ?? path.join(homeDir, ".gemini", "config", "plugins", "memloom");
  const pluginInstalled = Boolean(agy?.installed);
  const pluginVersion = agy?.installedVersion;
  const pluginDrift = Boolean(agy?.drifted);

  const checks = engine.doctorAgents(homeDir);
  const connected = checks.filter((c) => c.connected);
  const nonAgyConnected = connected.filter((c) => c.agentId !== "antigravity").length;
  const hooksConnected = checks.filter((c) => c.hooksConnected).length;
  const unhealthy = checks.filter((c) => !c.healthy);
  const agentIssues = unhealthy.flatMap((c) => c.issues.map((iss) => `${c.name}: ${iss}`));

  const vaultMcp = path.join(engine.paths.home, "bin", "memloom-mcp.mjs");
  const vaultHook = path.join(engine.paths.home, "bin", "memloom-hook.mjs");
  const vaultUi = path.join(engine.paths.home, "ui", "workbench.html");
  const runtimeIssues: string[] = [];
  let sharedRuntimeDrift = false;

  const checkRuntimeFile = (label: string, targetPath: string, sourcePath?: string, requiredWhenConnected = false) => {
    const targetHash = fileHash(targetPath);
    if (!targetHash) {
      if (requiredWhenConnected && nonAgyConnected > 0) {
        sharedRuntimeDrift = true;
        runtimeIssues.push(`Missing ${label} at ${targetPath}`);
      }
      return;
    }
    const sourceHash = sourcePath ? fileHash(sourcePath) : undefined;
    if (sourceHash && targetHash !== sourceHash) {
      sharedRuntimeDrift = true;
      runtimeIssues.push(`Outdated ${label} (hash mismatch with current runtime)`);
    }
  };

  checkRuntimeFile("memloom-mcp.mjs", vaultMcp, src.mcp, true);
  checkRuntimeFile("memloom-hook.mjs", vaultHook, src.hook, false);
  checkRuntimeFile("ui/workbench.html", vaultUi, src.ui, true);

  const installedPlugins = plugins.filter((p) => p.installed).length;
  const driftedPlugins = plugins.filter((p) => p.installed && p.drifted).length;

  return {
    pluginInstalled,
    pluginVersion,
    pluginDrift,
    pluginDir,
    sharedRuntimeDrift,
    nonAgyConnected,
    connectedAgents: connected.length,
    hooksConnected,
    unhealthyAgents: unhealthy.length,
    agentIssues,
    runtimeIssues,
    plugins,
    driftedPlugins,
    installedPlugins,
  };
}

/**
 * 同步生成供工作台顶栏显示的轻量版本角标摘要（零网络开销）。
 */
export function summarizeVersionsFast(engine: MemloomEngine, homeDir = os.homedir()): VersionSummaryBadge {
  const currentVersion = getCurrentPackageVersion();
  const installMode = detectInstallMode();
  const drift = computeLocalDriftState(engine, homeDir);
  const updatesCfg = engine.settings.get().updates;
  const cachePath = path.join(engine.paths.memloomStateDir, "version-check.json");
  const cached = readJsonSafe<Partial<RemoteVersionCache>>(cachePath, {});
  const remoteLatest =
    typeof cached.latest === "string" && (!cached.channel || cached.channel === updatesCfg.channel)
      ? cached.latest
      : undefined;
  const updateAvailable = Boolean(
    remoteLatest &&
      compareSemver(remoteLatest, currentVersion) > 0 &&
      remoteLatest !== updatesCfg.skippedVersion,
  );

  return {
    currentVersion,
    installMode,
    pluginDrift: drift.pluginDrift,
    sharedRuntimeDrift: drift.sharedRuntimeDrift,
    unhealthyAgents: drift.unhealthyAgents,
    connectedAgents: drift.connectedAgents,
    driftedPlugins: drift.driftedPlugins,
    installedPlugins: drift.installedPlugins,
    updateAvailable,
    remoteLatest,
    autoCheck: updatesCfg.autoCheck,
    autoSyncRuntime: updatesCfg.autoSyncRuntime,
    hasAttention:
      drift.pluginDrift ||
      drift.sharedRuntimeDrift ||
      drift.unhealthyAgents > 0 ||
      drift.driftedPlugins > 0 ||
      updateAvailable,
  };
}

async function fetchRemoteLatestVersion(
  cachePath: string,
  forceRemote: boolean,
  channel: "stable" | "next",
  fetcher: typeof fetch,
): Promise<{ latest?: string; offline: boolean }> {
  const cached = readJsonSafe<Partial<RemoteVersionCache>>(cachePath, {});
  const sameChannel = !cached.channel || cached.channel === channel;
  const cacheFresh =
    sameChannel &&
    typeof cached.checkedAt === "string" &&
    typeof cached.latest === "string" &&
    Date.now() - Date.parse(cached.checkedAt) < REMOTE_CACHE_TTL_MS;

  if (!forceRemote) {
    return { latest: cacheFresh ? cached.latest : sameChannel ? cached.latest : undefined, offline: false };
  }

  const distTag = channel === "next" ? "next" : "latest";
  try {
    const res = await fetcher(`https://registry.npmjs.org/@hongmaple0820%2Fmemloom/${distTag}`, {
      headers: { Accept: "application/json", "User-Agent": "memloom-version-check" },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = (await res.json()) as { version?: string };
      if (typeof data.version === "string" && data.version.trim()) {
        const latest = data.version.trim();
        atomicWriteJsonSync(cachePath, { checkedAt: nowIso(), latest, channel } satisfies RemoteVersionCache);
        return { latest, offline: false };
      }
    }
  } catch {
    // Fall through to GitHub Releases check
  }

  // Fallback to GitHub Releases (e.g. before npm publish or when npm registry is unreachable)
  const ghUrl =
    channel === "next"
      ? "https://api.github.com/repos/hongmaple0820/memloom/releases?per_page=1"
      : "https://api.github.com/repos/hongmaple0820/memloom/releases/latest";
  try {
    const ghRes = await fetcher(ghUrl, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "memloom-version-check" },
      signal: AbortSignal.timeout(5000),
    });
    if (ghRes.ok) {
      const raw = (await ghRes.json()) as { tag_name?: string } | Array<{ tag_name?: string }>;
      const tagName = Array.isArray(raw) ? raw[0]?.tag_name : raw?.tag_name;
      if (typeof tagName === "string" && tagName.trim()) {
        const latest = tagName.trim().replace(/^v/, "");
        atomicWriteJsonSync(cachePath, { checkedAt: nowIso(), latest, channel } satisfies RemoteVersionCache);
        return { latest, offline: false };
      }
    }
  } catch {
    // Offline or unreachable
  }

  return { latest: sameChannel ? cached.latest : undefined, offline: true };
}

/**
 * 全面检查核心版本、多端插件安装与漂移态、跨端共享运行时与已接入 Agent 健康状况。
 */
export async function inspectVersionStatus(
  engine: MemloomEngine,
  options?: { checkRemote?: boolean; homeDir?: string; fetcher?: typeof fetch; channel?: "stable" | "next" },
): Promise<VersionReport> {
  const homeDir = options?.homeDir ?? os.homedir();
  const currentVersion = getCurrentPackageVersion();
  const installMode = detectInstallMode();
  const updatesConfig = engine.settings.get().updates;
  const channel = options?.channel ?? updatesConfig.channel;
  const cachePath = path.join(engine.paths.memloomStateDir, "version-check.json");
  const remote = await fetchRemoteLatestVersion(
    cachePath,
    Boolean(options?.checkRemote),
    channel,
    options?.fetcher ?? fetch,
  );
  const drift = computeLocalDriftState(engine, homeDir);

  const newerRemoteExists = Boolean(remote.latest && compareSemver(remote.latest, currentVersion) > 0);
  const skipped = Boolean(newerRemoteExists && updatesConfig.skippedVersion === remote.latest);
  const coreOutdated = Boolean(newerRemoteExists && !skipped);
  const commands = {
    npmUpdate: channel === "next" ? "npm install -g @hongmaple0820/memloom@next" : "npm install -g @hongmaple0820/memloom@latest",
    cliSync: "memloom update",
    pluginInstall:
      installMode === "local-repo"
        ? "npm run build && node dist/cli.js install-antigravity"
        : "memloom install-antigravity",
  };

  const components: ComponentVersionStatus[] = [
    {
      id: "core",
      current: currentVersion,
      latest: remote.latest,
      installMode,
      outdated: coreOutdated,
      offline: remote.offline,
      updateCommand: installMode === "local-repo" ? commands.cliSync : commands.npmUpdate,
      details: skipped ? `Skipped v${updatesConfig.skippedVersion}` : undefined,
    },
    {
      id: "antigravity-plugin",
      current: drift.pluginInstalled ? drift.pluginVersion || currentVersion : undefined,
      latest: currentVersion,
      outdated: drift.pluginDrift,
      location: drift.pluginDir,
      updateCommand: commands.pluginInstall,
      details: drift.pluginInstalled ? undefined : "Not installed",
    },
    {
      id: "shared-runtime",
      current: drift.sharedRuntimeDrift ? "drifted" : currentVersion,
      latest: currentVersion,
      outdated: drift.sharedRuntimeDrift,
      location: path.join(engine.paths.home, "bin"),
      updateCommand: commands.cliSync,
      issues: drift.runtimeIssues,
    },
    {
      id: "connected-agents",
      current: `${drift.connectedAgents} connected / ${drift.hooksConnected} hooks`,
      outdated: drift.unhealthyAgents > 0,
      issues: drift.agentIssues,
    },
  ];

  const hasUpdatesOrDrift = components.some((c) => c.outdated) || drift.driftedPlugins > 0;
  const restartRecommended = drift.plugins.some((p) => p.installed && p.drifted && p.restartRequired);

  return {
    checkedAt: nowIso(),
    offline: remote.offline,
    hasUpdatesOrDrift,
    updateAvailable: coreOutdated,
    skippedVersion: updatesConfig.skippedVersion,
    restartRecommended,
    installMode,
    currentVersion,
    remoteLatest: remote.latest,
    updatesConfig,
    plugins: drift.plugins,
    components,
    commands,
  };
}

/**
 * 一键同步所有跨端共享运行时文件（memloom-mcp.mjs、memloom-hook.mjs、ui/workbench.html）并刷新全部已安装插件包。
 */
export function syncAllRuntimes(
  engine: MemloomEngine,
  options?: { homeDir?: string; installPluginFn?: (targetDir?: string) => string },
): VersionSyncResult {
  const homeDir = options?.homeDir ?? os.homedir();
  const syncedFiles: string[] = [];
  const updatedPlugins: string[] = [];
  const failedPlugins: Array<{ id: string; error: string }> = [];
  const syncErrors: string[] = [];

  try {
    const mcpRes = resolveSharedMcpBinary(engine.paths.home);
    syncedFiles.push(mcpRes.mcpScript);
    const sharedUi = path.join(engine.paths.home, "ui", "workbench.html");
    if (fs.existsSync(sharedUi)) syncedFiles.push(sharedUi);
  } catch (err) {
    const msg = `Shared MCP/UI sync failed: ${err instanceof Error ? err.message : String(err)}`;
    syncErrors.push(msg);
  }

  try {
    const hookRes = resolveSharedHookBinary(engine.paths.home);
    syncedFiles.push(hookRes.hookScript);
  } catch (err) {
    const msg = `Shared Hook sync failed: ${err instanceof Error ? err.message : String(err)}`;
    syncErrors.push(msg);
  }

  let pluginUpdatedDir: string | undefined;
  const plugins = inspectAllPlugins(homeDir);
  for (const p of plugins) {
    if (!p.installed) continue;
    if (p.id === "antigravity" && options?.installPluginFn) {
      try {
        pluginUpdatedDir = options.installPluginFn(p.installDir);
        updatedPlugins.push(p.id);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        failedPlugins.push({ id: p.id, error: reason });
        syncErrors.push(`${p.name}: ${reason}`);
      }
      continue;
    }
    if (p.sourceBuilt && (p.drifted || p.id === "antigravity")) {
      try {
        const res = installPlatformPlugin(p.id, {
          homeDir,
          targetDir: p.installDir,
          vaultHome: engine.paths.home,
          connectAgent: false,
        });
        if (p.id === "antigravity") pluginUpdatedDir = res.pluginDir;
        updatedPlugins.push(p.id);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        failedPlugins.push({ id: p.id, error: reason });
        syncErrors.push(`${p.name}: ${reason}`);
      }
    }
  }

  const checks = engine.doctorAgents(homeDir);
  const connected = checks.filter((c) => c.connected);
  const unhealthy = checks.filter((c) => !c.healthy);

  return {
    syncedAt: nowIso(),
    syncedFiles,
    pluginUpdatedDir,
    updatedPlugins,
    failedPlugins,
    syncErrors,
    connectedAgents: connected.length,
    unhealthyAgents: unhealthy.length,
    issues: [
      ...unhealthy.flatMap((c) => c.issues.map((i) => `${c.name}: ${i}`)),
      ...syncErrors,
    ],
  };
}

/**
 * 执行自动更新检查与局部运行时/插件自愈周期（按 `updates.checkIntervalHours` 节流，失败静默降级）。
 */
export async function runAutoUpdateCycle(
  engine: MemloomEngine,
  options?: { force?: boolean; homeDir?: string; fetcher?: typeof fetch },
): Promise<AutoUpdateCycleResult> {
  const homeDir = options?.homeDir ?? os.homedir();
  const cfg = engine.settings.get().updates;
  const currentVersion = getCurrentPackageVersion();

  if (!options?.force && !cfg.autoCheck) {
    return {
      ran: false,
      skippedReason: "disabled",
      checkedAt: nowIso(),
      offline: false,
      currentVersion,
      updateAvailable: false,
      syncedPlugins: [],
      syncedFiles: [],
      detail: "Auto-update checks disabled in settings.",
    };
  }

  if (!options?.force && cfg.lastCheckedAt) {
    const elapsedMs = Date.now() - Date.parse(cfg.lastCheckedAt);
    const minIntervalMs = Math.max(1, cfg.checkIntervalHours) * 60 * 60 * 1000;
    if (Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs < minIntervalMs) {
      return {
        ran: false,
        skippedReason: "throttled",
        checkedAt: cfg.lastCheckedAt,
        offline: false,
        currentVersion,
        updateAvailable: false,
        syncedPlugins: [],
        syncedFiles: [],
        detail: `Next auto-check scheduled after ${cfg.checkIntervalHours}h interval.`,
      };
    }
  }

  const report = await inspectVersionStatus(engine, {
    checkRemote: true,
    homeDir,
    fetcher: options?.fetcher,
    channel: cfg.channel,
  });

  const checkedAt = nowIso();
  const driftedPluginsCount = report.plugins.filter((p) => p.installed && p.drifted).length;
  const hasRuntimeDrift = report.components.some((c) => c.id === "shared-runtime" && c.outdated);
  const syncedPlugins: string[] = [];
  const syncedFiles: string[] = [];

  if (cfg.autoSyncRuntime && (hasRuntimeDrift || driftedPluginsCount > 0)) {
    const sync = syncAllRuntimes(engine, { homeDir });
    syncedPlugins.push(...sync.updatedPlugins);
    syncedFiles.push(...sync.syncedFiles);
    engine.settings.update({
      updates: {
        lastCheckedAt: checkedAt,
        lastAutoUpdatedAt: checkedAt,
      },
    });
    engine.audit.record({
      operation: "auto_update",
      targetSpace: "personal",
      summary: `Auto-synced ${syncedFiles.length} runtime file(s) and ${syncedPlugins.length} plugin(s)`,
      sourceAgent: "auto-updater",
    });
  } else {
    engine.settings.update({
      updates: {
        lastCheckedAt: checkedAt,
      },
    });
  }

  return {
    ran: true,
    checkedAt,
    offline: report.offline,
    currentVersion: report.currentVersion,
    remoteLatest: report.remoteLatest,
    updateAvailable: report.updateAvailable,
    syncedPlugins,
    syncedFiles,
    detail: syncedPlugins.length
      ? `Synced ${syncedPlugins.length} plugin(s)`
      : report.updateAvailable && report.remoteLatest
        ? `New release v${report.remoteLatest} available`
        : "Up to date",
  };
}
