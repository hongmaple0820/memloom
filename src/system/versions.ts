import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSharedHookBinary, resolveSharedMcpBinary } from "../agents/connector.js";
import { atomicWriteJsonSync, nowIso, readJsonSafe, sha256 } from "../config.js";
import type { MemloomEngine } from "../index.js";
import type { UpdatesSettingsConfig } from "../types.js";
import {
  getPluginAssetPrefix,
  inspectAllPlugins,
  installPlatformPlugin,
  type PluginInstallStatus,
} from "./lifecycle.js";
import {
  downloadVerifiedReleaseAsset,
  extractSharedRuntimeFromZip,
  fetchReleaseChecksums,
  fetchReleaseManifest,
} from "./remote-release.js";
import { compareSemver, resolveCurrentVersion } from "./version-info.js";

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
  stagedVersion?: string;
  restartRequiredToApply?: boolean;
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
  return resolveCurrentVersion();
}

/**
 * 探测当前运行时的安装形态（npm 全局/本地包、源码仓库或独立插件包）。
 */
export function detectInstallMode(): InstallMode {
  const dir = moduleDir().replace(/\\/g, "/");
  if (
    dir.includes("/plugin-bundle") ||
    dir.includes("/plugins/memloom") ||
    dir.includes("/.mnemon/bin") ||
    dir.includes("/.memloom/bin") ||
    dir.includes("/memloom-plugin") ||
    dir.includes("/.dsh/profiles/")
  ) {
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

const SHARED_RUNTIME_MARKER = ".memloom-runtime.json";

function writeSharedRuntimeMarker(vaultHome: string, version: string, source: "local-sync" | "remote-release"): void {
  const binDir = path.join(vaultHome, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  atomicWriteJsonSync(path.join(binDir, SHARED_RUNTIME_MARKER), {
    version,
    syncedAt: nowIso(),
    source,
  });
}

function readStagedRuntimeVersion(vaultHome: string): string | undefined {
  const markerPath = path.join(vaultHome, "bin", SHARED_RUNTIME_MARKER);
  const data = readJsonSafe<{ version?: string }>(markerPath, {});
  return typeof data.version === "string" && data.version.trim() ? data.version.trim() : undefined;
}

function computeLocalDriftState(
  engine: MemloomEngine,
  homeDir: string,
  targetVersion?: string,
): {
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
  const plugins = inspectAllPlugins(homeDir, targetVersion ? { targetVersion } : undefined);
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
  const targetVersion =
    remote.latest && compareSemver(remote.latest, currentVersion) > 0 ? remote.latest : currentVersion;
  const drift = computeLocalDriftState(engine, homeDir, targetVersion);

  const newerRemoteExists = Boolean(remote.latest && compareSemver(remote.latest, currentVersion) > 0);
  const skipped = Boolean(newerRemoteExists && updatesConfig.skippedVersion === remote.latest);
  const coreOutdated = Boolean(newerRemoteExists && !skipped);
  const stagedVersion = readStagedRuntimeVersion(engine.paths.home);
  const restartRequiredToApply = Boolean(stagedVersion && compareSemver(stagedVersion, currentVersion) > 0);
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
  const restartRecommended =
    restartRequiredToApply || drift.plugins.some((p) => p.installed && p.drifted && p.restartRequired);

  return {
    checkedAt: nowIso(),
    offline: remote.offline,
    hasUpdatesOrDrift,
    updateAvailable: coreOutdated,
    skippedVersion: updatesConfig.skippedVersion,
    restartRecommended,
    ...(stagedVersion ? { stagedVersion } : {}),
    ...(restartRequiredToApply ? { restartRequiredToApply: true } : {}),
    installMode,
    currentVersion,
    remoteLatest: remote.latest,
    updatesConfig,
    plugins: drift.plugins,
    components,
    commands,
  };
}

function isIsolatedTempVault(vaultHome: string, homeDir: string): boolean {
  try {
    const tmp = path.resolve(os.tmpdir()).replace(/\\/g, "/").toLowerCase();
    const tmpPrefix = tmp.endsWith("/") ? tmp : `${tmp}/`;
    const vaultNorm = path.resolve(vaultHome).replace(/\\/g, "/").toLowerCase();
    const homeNorm = path.resolve(homeDir).replace(/\\/g, "/").toLowerCase();
    return vaultNorm.startsWith(tmpPrefix) && !homeNorm.startsWith(tmpPrefix);
  } catch {
    return false;
  }
}

/**
 * 一键同步所有跨端共享运行时文件（memloom-mcp.mjs、memloom-hook.mjs、ui/workbench.html）并刷新全部已安装插件包。
 */
export function syncAllRuntimes(
  engine: MemloomEngine,
  options?: { homeDir?: string; installPluginFn?: (targetDir?: string) => string },
): VersionSyncResult {
  const homeDir = options?.homeDir ?? os.homedir();
  const skipHomePluginWrites =
    process.env.MEMLOOM_DISABLE_AUTO_SYNC === "1" ||
    (!options?.homeDir && isIsolatedTempVault(engine.paths.home, homeDir));
  const syncedFiles: string[] = [];
  const updatedPlugins: string[] = [];
  const failedPlugins: Array<{ id: string; error: string }> = [];
  const syncErrors: string[] = [];

  if (skipHomePluginWrites && process.env.MEMLOOM_DISABLE_AUTO_SYNC === "1") {
    const checks = engine.doctorAgents(homeDir);
    const connected = checks.filter((c) => c.connected);
    const unhealthy = checks.filter((c) => !c.healthy);
    return {
      syncedAt: nowIso(),
      syncedFiles,
      updatedPlugins,
      failedPlugins,
      syncErrors,
      connectedAgents: connected.length,
      unhealthyAgents: unhealthy.length,
      issues: unhealthy.flatMap((c) => c.issues.map((i) => `${c.name}: ${i}`)),
    };
  }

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

  if (syncedFiles.length > 0) {
    try {
      writeSharedRuntimeMarker(engine.paths.home, getCurrentPackageVersion(), "local-sync");
    } catch {
      // Ignore marker write failures when vault bin directory is read-only
    }
  }

  let pluginUpdatedDir: string | undefined;
  const plugins = skipHomePluginWrites ? [] : inspectAllPlugins(homeDir);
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

export interface VersionUpgradeResult extends VersionSyncResult {
  mode: "local-sync" | "remote-upgrade" | "remote-heal";
  upgradedFrom: string;
  upgradedTo: string;
  restartRequired: boolean;
}

/**
 * 面板与 CLI 统一的升级与跨端自愈入口：
 * - 若发现线上新版本或本机缺少 `dist/` 构建源码，则从 GitHub Release 拉取经过 SHA-256 校验的离线包更新共享运行时与全部已装插件；
 * - 否则回落执行本地 `syncAllRuntimes()`。
 */
export async function syncAndUpgradeAll(
  engine: MemloomEngine,
  options?: {
    homeDir?: string;
    checkRemote?: boolean;
    forceRemote?: boolean;
    targetVersion?: string;
    fetcher?: typeof fetch;
    installPluginFn?: (targetDir?: string) => string;
  },
): Promise<VersionUpgradeResult> {
  const homeDir = options?.homeDir ?? os.homedir();
  const currentVersion = getCurrentPackageVersion();
  const updatesCfg = engine.settings.get().updates;
  const cachePath = path.join(engine.paths.memloomStateDir, "version-check.json");

  let targetVersion = options?.targetVersion?.trim().replace(/^v/i, "");
  if (!targetVersion) {
    const remote = await fetchRemoteLatestVersion(
      cachePath,
      Boolean(options?.checkRemote ?? true),
      updatesCfg.channel,
      options?.fetcher ?? fetch,
    );
    targetVersion =
      remote.latest && compareSemver(remote.latest, currentVersion) > 0 ? remote.latest : currentVersion;
  }

  const remoteNewer = compareSemver(targetVersion, currentVersion) > 0;
  const plugins = inspectAllPlugins(homeDir, { targetVersion });
  const installedPlugins = plugins.filter((p) => p.installed);
  const missingLocalSource = installedPlugins.some((p) => !p.sourceBuilt);
  const needsRemoteDownload = Boolean(options?.forceRemote || remoteNewer || missingLocalSource);

  if (!needsRemoteDownload) {
    const sync = syncAllRuntimes(engine, { homeDir, installPluginFn: options?.installPluginFn });
    return {
      ...sync,
      mode: "local-sync",
      upgradedFrom: currentVersion,
      upgradedTo: currentVersion,
      restartRequired: false,
    };
  }

  const mode: "remote-upgrade" | "remote-heal" = remoteNewer ? "remote-upgrade" : "remote-heal";
  const tag = `v${targetVersion}`;
  const fetcher = options?.fetcher;
  const manifest = await fetchReleaseManifest(tag, { fetcher });
  const checksums = !manifest ? await fetchReleaseChecksums(tag, { fetcher }) : new Map<string, string>();

  if (!manifest && checksums.size === 0) {
    const fallback = syncAllRuntimes(engine, { homeDir, installPluginFn: options?.installPluginFn });
    const msg = `Remote release ${tag} manifest/checksums unavailable (offline or not yet published on GitHub Releases); synced local files only.`;
    fallback.syncErrors.push(msg);
    fallback.issues.push(msg);
    return {
      ...fallback,
      mode,
      upgradedFrom: currentVersion,
      upgradedTo: currentVersion,
      restartRequired: false,
    };
  }

  const syncedFiles: string[] = [];
  const updatedPlugins: string[] = [];
  const failedPlugins: Array<{ id: string; error: string }> = [];
  const syncErrors: string[] = [];
  let pluginUpdatedDir: string | undefined;

  const tmpDl = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-upgrade-"));
  const zipCache = new Map<string, string>();
  const getVerifiedZip = async (assetPrefix: string): Promise<string> => {
    const existing = zipCache.get(assetPrefix);
    if (existing) return existing;
    const dl = await downloadVerifiedReleaseAsset({
      version: targetVersion,
      assetPrefix,
      destDir: tmpDl,
      manifest,
      checksums,
      fetcher,
    });
    zipCache.set(assetPrefix, dl.zipPath);
    return dl.zipPath;
  };

  try {
    try {
      const runtimeZip = await getVerifiedZip(getPluginAssetPrefix("antigravity"));
      const written = extractSharedRuntimeFromZip(runtimeZip, engine.paths.home);
      syncedFiles.push(...written);
      if (written.length > 0) {
        writeSharedRuntimeMarker(engine.paths.home, targetVersion, "remote-release");
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      syncErrors.push(`Shared runtime remote upgrade failed: ${reason}`);
    }

    for (const p of installedPlugins) {
      try {
        const zipPath = await getVerifiedZip(getPluginAssetPrefix(p.id));
        const res = installPlatformPlugin(p.id, {
          homeDir,
          targetDir: p.installDir,
          vaultHome: engine.paths.home,
          fromZip: zipPath,
          connectAgent: false,
          overrideVersion: targetVersion,
        });
        if (p.id === "antigravity") pluginUpdatedDir = res.pluginDir;
        updatedPlugins.push(p.id);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        failedPlugins.push({ id: p.id, error: reason });
        syncErrors.push(`${p.name}: ${reason}`);
      }
    }
  } finally {
    fs.rmSync(tmpDl, { recursive: true, force: true });
  }

  const checks = engine.doctorAgents(homeDir);
  const connected = checks.filter((c) => c.connected);
  const unhealthy = checks.filter((c) => !c.healthy);

  if (syncedFiles.length > 0 || updatedPlugins.length > 0) {
    engine.audit.record({
      operation: "auto_update",
      targetSpace: "personal",
      summary: `Synced ${syncedFiles.length} runtime file(s) and ${updatedPlugins.length} plugin(s) to v${targetVersion} (${mode})`,
      sourceAgent: "auto-updater",
    });
  }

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
    mode,
    upgradedFrom: currentVersion,
    upgradedTo: targetVersion,
    restartRequired: remoteNewer || updatedPlugins.length > 0,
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

  if (!options?.force && (process.env.MEMLOOM_DISABLE_AUTO_SYNC === "1" || !cfg.autoCheck)) {
    return {
      ran: false,
      skippedReason: "disabled",
      checkedAt: nowIso(),
      offline: false,
      currentVersion,
      updateAvailable: false,
      syncedPlugins: [],
      syncedFiles: [],
      detail:
        process.env.MEMLOOM_DISABLE_AUTO_SYNC === "1"
          ? "Auto-update disabled via MEMLOOM_DISABLE_AUTO_SYNC."
          : "Auto-update checks disabled in settings.",
    };
  }

  if (!options?.force && !options?.homeDir && isIsolatedTempVault(engine.paths.home, homeDir)) {
    return {
      ran: false,
      skippedReason: "disabled",
      checkedAt: nowIso(),
      offline: false,
      currentVersion,
      updateAvailable: false,
      syncedPlugins: [],
      syncedFiles: [],
      detail: "Auto-update skipped for isolated temp vault.",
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
