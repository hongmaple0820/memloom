import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  configureAgent,
  copyDirectoryInPlaceSafe,
  doctorAgents,
  DSH_PLUGIN_PACKAGE_NAME,
  getAgentCapability,
  getDshProfileBundleDir,
  MAGPIE_PLUGIN_NPM_SPEC,
  OPENCODE_PLUGIN_NPM_SPEC,
  patchDshDesktopProfile,
  patchMagpiePluginsJson,
  patchOrcaPluginMcp,
  resolveSharedMcpBinary,
  resolveStableNodeBinary,
  type AgentUiSurfaceMode,
  type SupportedAgentId,
} from "../agents/connector.js";
import { atomicWriteJsonSync, nowIso, readJsonSafe, sha256 } from "../config.js";
import type { MemloomEngine } from "../index.js";
import { buildMagpieDashboardPayload, buildMagpieLiveSnapshot, writeMagpieLiveFile } from "../opencode-magpie/magpie-hooks.js";
import { decodeZipArchive } from "../sync/mnemon-pack.js";
import { clearStudioSession, getStudioSessionPath } from "../web/studio-launcher.js";
import {
  downloadVerifiedReleaseAsset,
  fetchReleaseChecksums,
  fetchReleaseManifest,
  type ReleaseManifest,
} from "./remote-release.js";
import { compareSemver, resolveCurrentVersion } from "./version-info.js";

export type PluginPlatformId =
  | "antigravity"
  | "zcode"
  | "claude-code"
  | "codex"
  | "codebuddy"
  | "workbuddy"
  | "dsh"
  | "opencode"
  | "magpie"
  | "orca";

export interface PluginInstallStatus {
  id: PluginPlatformId;
  agentId: SupportedAgentId;
  name: string;
  uiMode: AgentUiSurfaceMode;
  installed: boolean;
  drifted: boolean;
  sourceBuilt: boolean;
  canInstallOnline?: boolean;
  installedVersion?: string;
  availableVersion: string;
  installDir: string;
  sourceDir?: string;
  restartRequired: boolean;
}

export interface PluginInstallResult {
  platform: PluginPlatformId;
  agentId: SupportedAgentId;
  installed: boolean;
  pluginDir: string;
  version: string;
  agentConnected: boolean;
  restartRequired: boolean;
  message: string;
}

export interface PluginUninstallResult {
  platform: PluginPlatformId;
  agentId: SupportedAgentId;
  removedDir?: string;
  wasInstalled: boolean;
  agentDisconnected: boolean;
  memoryPreserved: true;
  message: string;
}

export interface FullUninstallPlan {
  vaultHome: string;
  connectedAgents: Array<{ agentId: SupportedAgentId; name: string; configPath: string }>;
  installedPlugins: Array<{ id: PluginPlatformId; name: string; installDir: string }>;
  sharedRuntimePaths: string[];
  preservedMemoryPaths: string[];
}

export interface FullUninstallResult {
  dryRun: boolean;
  disconnectedAgents: string[];
  removedPlugins: string[];
  removedRuntimePaths: string[];
  preservedMemoryPaths: string[];
  memoryPreserved: boolean;
  message: string;
}

interface PluginSpec {
  id: PluginPlatformId;
  agentId: SupportedAgentId;
  name: string;
  bundleDirName: string;
  assetPrefix: string;
  agentHomeSubdir: string;
  defaultInstallDir: (homeDir: string) => string;
  manifestRelPath: string;
  driftCheckFiles: string[];
  restartRequired: boolean;
}

const PLUGIN_SPECS: PluginSpec[] = [
  {
    id: "antigravity",
    agentId: "antigravity",
    name: "Google Antigravity",
    bundleDirName: "plugin-bundle",
    assetPrefix: "memloom-antigravity",
    agentHomeSubdir: ".gemini",
    defaultInstallDir: (h) => path.join(h, ".gemini", "config", "plugins", "memloom"),
    manifestRelPath: "plugin.json",
    driftCheckFiles: ["bin/memloom-mcp.mjs", "bin/memloom-hook.mjs", "ui/workbench.html"],
    restartRequired: false,
  },
  {
    id: "zcode",
    agentId: "zcode",
    name: "ZCode (Z.ai)",
    bundleDirName: "zcode-plugin",
    assetPrefix: "memloom-zcode",
    agentHomeSubdir: ".zcode",
    defaultInstallDir: (h) => path.join(h, ".zcode", "plugins", "memloom"),
    manifestRelPath: ".zcode-plugin/plugin.json",
    driftCheckFiles: ["bin/memloom-mcp.mjs", "ui/workbench.html", ".zcode-plugin/plugin.json"],
    restartRequired: true,
  },
  {
    id: "dsh",
    agentId: "deepseek-harness",
    name: "DeepSeek Harness (Cordis Shell)",
    bundleDirName: "dsh-plugin",
    assetPrefix: "memloom-dsh",
    agentHomeSubdir: ".dsh",
    defaultInstallDir: (h) => path.join(h, ".dsh", "plugins", "dsh-memloom-bridge"),
    manifestRelPath: "package.json",
    driftCheckFiles: ["lib/index.js", "lib/client.js", "ui/workbench.html"],
    restartRequired: true,
  },
  {
    id: "magpie",
    agentId: "magpie",
    name: "Magpie (Page & Tools)",
    bundleDirName: "magpie-plugin",
    assetPrefix: "memloom-magpie",
    agentHomeSubdir: path.join(".config", "magpie"),
    defaultInstallDir: (h) => path.join(h, ".config", "magpie", "memloom-plugin"),
    manifestRelPath: "package.json",
    driftCheckFiles: ["index.mjs", "memloom.hooks.mjs", "page/index.html", "page/style.css", "page/app.js", "ui/workbench.html"],
    restartRequired: false,
  },
  {
    id: "orca",
    agentId: "orca",
    name: "Orca (Agent IDE)",
    bundleDirName: "orca-plugin",
    assetPrefix: "memloom-orca",
    agentHomeSubdir: ".orca",
    defaultInstallDir: (h) => path.join(h, ".orca", "plugins", "memloom"),
    manifestRelPath: "orca-plugin.json",
    driftCheckFiles: ["worker/main.mjs", "panel/index.html", "panel/style.css", "panel/app.js"],
    restartRequired: true,
  },
  {
    id: "claude-code",
    agentId: "claude-code",
    name: "Claude Code",
    bundleDirName: "claude-plugin",
    assetPrefix: "memloom-claude-code",
    agentHomeSubdir: ".claude",
    defaultInstallDir: (h) => path.join(h, ".claude", "plugins", "memloom"),
    manifestRelPath: ".claude-plugin/plugin.json",
    driftCheckFiles: ["bin/memloom-mcp.mjs", "bin/memloom-hook.mjs", ".claude-plugin/plugin.json"],
    restartRequired: false,
  },
  {
    id: "codex",
    agentId: "codex",
    name: "OpenAI Codex",
    bundleDirName: "codex-plugin",
    assetPrefix: "memloom-codex",
    agentHomeSubdir: ".codex",
    defaultInstallDir: (h) => path.join(h, ".codex", "plugins", "memloom"),
    manifestRelPath: "plugin.json",
    driftCheckFiles: ["bin/memloom-mcp.mjs", "ui/workbench.html", "plugin.json"],
    restartRequired: true,
  },
  {
    id: "opencode",
    agentId: "opencode",
    name: "OpenCode",
    bundleDirName: "opencode-plugin",
    assetPrefix: "memloom-opencode",
    agentHomeSubdir: path.join(".config", "opencode"),
    defaultInstallDir: (h) => path.join(h, ".config", "opencode", "plugins", "memloom"),
    manifestRelPath: "package.json",
    driftCheckFiles: ["index.mjs", "bin/memloom-mcp.mjs", "ui/workbench.html"],
    restartRequired: true,
  },
  {
    id: "codebuddy",
    agentId: "codebuddy",
    name: "CodeBuddy",
    bundleDirName: "codebuddy-plugin",
    assetPrefix: "memloom-codebuddy",
    agentHomeSubdir: ".codebuddy",
    defaultInstallDir: (h) => path.join(h, ".codebuddy", "plugins", "memloom"),
    manifestRelPath: ".codebuddy-plugin/plugin.json",
    driftCheckFiles: ["bin/memloom-mcp.mjs", "bin/memloom-hook.mjs", ".codebuddy-plugin/plugin.json"],
    restartRequired: true,
  },
  {
    id: "workbuddy",
    agentId: "workbuddy",
    name: "WorkBuddy",
    bundleDirName: "codebuddy-plugin",
    assetPrefix: "memloom-codebuddy",
    agentHomeSubdir: ".workbuddy",
    defaultInstallDir: (h) => path.join(h, ".workbuddy", "plugins", "memloom"),
    manifestRelPath: ".codebuddy-plugin/plugin.json",
    driftCheckFiles: ["bin/memloom-mcp.mjs", "bin/memloom-hook.mjs", ".codebuddy-plugin/plugin.json"],
    restartRequired: true,
  },
];

function moduleDir(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

function readPackageVersionSafe(): string {
  return resolveCurrentVersion();
}

export function getPluginAssetPrefix(platform: PluginPlatformId): string {
  const spec = PLUGIN_SPECS.find((s) => s.id === platform);
  if (!spec) throw new Error(`Unknown plugin platform: ${platform}`);
  return spec.assetPrefix;
}

function findSourceBundleDir(bundleDirName: string): string | undefined {
  const dir = moduleDir();
  const candidates = [
    path.resolve(dir, "..", "..", "dist", bundleDirName),
    path.resolve(dir, "..", "..", "..", "dist", bundleDirName),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function extractZipToTempDir(zipPath: string): string {
  const buf = fs.readFileSync(zipPath);
  const entries = decodeZipArchive(buf);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-zip-"));
  const prefix = tmpDir.endsWith(path.sep) ? tmpDir : `${tmpDir}${path.sep}`;
  try {
    for (const [rawRel, content] of Object.entries(entries)) {
      const rel = rawRel.replace(/\\/g, "/");
      if (!rel || rel.startsWith("/") || rel.includes("..") || /^[a-zA-Z]:/.test(rel)) {
        throw new Error(`Unsafe ZIP entry path: ${rawRel}`);
      }
      const dest = path.resolve(tmpDir, rel);
      if (!dest.startsWith(prefix)) {
        throw new Error(`ZIP entry escapes staging dir: ${rawRel}`);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, content);
    }
    return tmpDir;
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

function findOfflineZipForSpec(offlineDir: string, assetPrefix: string): string | undefined {
  if (!fs.existsSync(offlineDir)) return undefined;
  const escaped = assetPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}(-v[\\d.a-zA-Z-]+)?\\.zip$`, "i");
  const matches = fs
    .readdirSync(offlineDir)
    .filter((name) => pattern.test(name))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: "base" }));
  return matches.length > 0 ? path.join(offlineDir, matches[0]) : undefined;
}

function safeFileHash(filePath: string): string | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  try {
    return sha256(fs.readFileSync(filePath));
  } catch {
    return undefined;
  }
}

function assertSafeTargetDir(targetDir: string, homeDir: string): string {
  const resolved = path.resolve(targetDir);
  const root = path.parse(resolved).root;
  if (!resolved || resolved === root || resolved === path.resolve(homeDir)) {
    throw new Error(`Refusing unsafe directory operation: ${resolved}`);
  }
  return resolved;
}

function safeDeleteDirectory(targetDir: string, homeDir: string): void {
  const resolved = assertSafeTargetDir(targetDir, homeDir);
  if (fs.existsSync(resolved)) {
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}

/**
 * 规范化多端插件平台标识。
 */
export function normalizePluginPlatform(raw?: string): PluginPlatformId {
  const clean = (raw || "").trim().toLowerCase();
  if (clean === "antigravity" || clean === "agy") return "antigravity";
  if (clean === "zcode") return "zcode";
  if (clean === "claude" || clean === "claude-code") return "claude-code";
  if (clean === "codex") return "codex";
  if (clean === "codebuddy") return "codebuddy";
  if (clean === "workbuddy") return "workbuddy";
  if (clean === "dsh" || clean === "deepseek-harness") return "dsh";
  if (clean === "opencode") return "opencode";
  if (clean === "magpie") return "magpie";
  if (clean === "orca") return "orca";
  throw new Error(
    `Unsupported plugin platform '${raw}'. Choose one of: antigravity, zcode, claude-code, codex, codebuddy, workbuddy, dsh, opencode, magpie, orca.`,
  );
}

/**
 * 盘点全部受支持平台的插件安装态、版本号、可更新状态与哈希漂移状况。
 */
export function inspectAllPlugins(
  homeDir = os.homedir(),
  options?: { targetVersion?: string },
): PluginInstallStatus[] {
  const availableVersion = readPackageVersionSafe();
  const effectiveAvailable = options?.targetVersion?.trim().replace(/^v/i, "") || availableVersion;
  return PLUGIN_SPECS.map((spec) => {
    const defaultDir = spec.defaultInstallDir(homeDir);
    const dshProfileDir = spec.id === "dsh" ? getDshProfileBundleDir(homeDir) : undefined;
    const hasDshProfileBundle = Boolean(dshProfileDir && fs.existsSync(path.join(dshProfileDir, spec.manifestRelPath)));
    const installDir = hasDshProfileBundle && dshProfileDir ? dshProfileDir : defaultDir;
    const sourceDir = findSourceBundleDir(spec.bundleDirName);
    const manifestPath = path.join(installDir, spec.manifestRelPath);
    const installed = fs.existsSync(manifestPath);

    let installedVersion: string | undefined;
    if (installed) {
      const marker = readJsonSafe<{ version?: string }>(path.join(installDir, ".memloom-install.json"), {});
      const fallbackMarker =
        !marker.version && installDir !== defaultDir
          ? readJsonSafe<{ version?: string }>(path.join(defaultDir, ".memloom-install.json"), {})
          : {};
      const manifest = readJsonSafe<{ version?: string }>(manifestPath, {});
      installedVersion = marker.version || manifest.version || fallbackMarker.version || availableVersion;
    }

    let drifted = false;
    if (installed) {
      if (installedVersion && compareSemver(effectiveAvailable, installedVersion) > 0) {
        drifted = true;
      }
      if (!drifted && sourceDir) {
        if (installedVersion && installedVersion !== availableVersion) {
          drifted = true;
        }
        if (!drifted) {
          for (const rel of spec.driftCheckFiles) {
            const sHash = safeFileHash(path.join(sourceDir, rel));
            const dHash = safeFileHash(path.join(installDir, rel));
            if (sHash && (!dHash || sHash !== dHash)) {
              drifted = true;
              break;
            }
          }
        }
      }
    }

    return {
      id: spec.id,
      agentId: spec.agentId,
      name: spec.name,
      uiMode: getAgentCapability(spec.agentId).uiMode,
      installed,
      drifted,
      sourceBuilt: Boolean(sourceDir),
      canInstallOnline: true,
      installedVersion,
      availableVersion: effectiveAvailable,
      installDir,
      sourceDir,
      restartRequired: spec.restartRequired,
    };
  });
}

/**
 * 标准一键安装或覆盖升级指定平台的自包含插件包，并按需联动接入配置。
 */
export function installPlatformPlugin(
  platform: PluginPlatformId,
  options?: {
    homeDir?: string;
    targetDir?: string;
    vaultHome?: string;
    connectAgent?: boolean;
    withHooks?: boolean;
    fromZip?: string;
    offlineDir?: string;
    overrideVersion?: string;
  },
): PluginInstallResult {
  const homeDir = options?.homeDir ?? os.homedir();
  const spec = PLUGIN_SPECS.find((s) => s.id === platform);
  if (!spec) {
    throw new Error(`Unknown plugin platform: ${platform}`);
  }

  let tempStageDir: string | undefined;
  let effectiveSrcDir: string | undefined;
  let installerSource: string | undefined;

  if (options?.fromZip) {
    const zipPath = path.resolve(options.fromZip);
    if (!fs.existsSync(zipPath)) {
      throw new Error(`Offline plugin ZIP not found: ${zipPath}`);
    }
    tempStageDir = extractZipToTempDir(zipPath);
    effectiveSrcDir = tempStageDir;
    installerSource = "offline-zip";
  } else if (options?.offlineDir) {
    const offlineDir = path.resolve(options.offlineDir);
    const matchedZip = findOfflineZipForSpec(offlineDir, spec.assetPrefix);
    if (!matchedZip) {
      throw new Error(`No offline ZIP matching '${spec.assetPrefix}*.zip' found in ${offlineDir}`);
    }
    tempStageDir = extractZipToTempDir(matchedZip);
    effectiveSrcDir = tempStageDir;
    installerSource = "offline-zip";
  } else {
    effectiveSrcDir = findSourceBundleDir(spec.bundleDirName);
    if (!effectiveSrcDir) {
      throw new Error(`Plugin bundle for '${platform}' not built yet. Run 'npm run build' first.`);
    }
  }

  const destDir = assertSafeTargetDir(
    options?.targetDir ? path.resolve(options.targetDir) : spec.defaultInstallDir(homeDir),
    homeDir,
  );
  const isOfflineInstall = Boolean(options?.fromZip || options?.offlineDir || options?.targetDir);

  try {
    copyDirectoryInPlaceSafe(effectiveSrcDir, destDir);

    if (platform === "antigravity") {
      const nodeBin = resolveStableNodeBinary();
      atomicWriteJsonSync(path.join(destDir, "mcp_config.json"), {
        mcpServers: {
          memloom: {
            command: nodeBin,
            args: ["${PLUGIN_ROOT}/bin/memloom-mcp.mjs", "--agent", "antigravity"],
            env: {
              MEMLOOM_SOURCE_AGENT: "antigravity",
            },
          },
        },
      });
      atomicWriteJsonSync(path.join(destDir, "hooks.json"), {
        "memloom-lifecycle": {
          enabled: options?.withHooks !== false,
          SessionStart: [
            {
              type: "command",
              command: `"${nodeBin}" ./bin/memloom-hook.mjs SessionStart`,
              timeout: 15,
            },
          ],
          Stop: [
            {
              type: "command",
              command: `"${nodeBin}" ./bin/memloom-hook.mjs Stop`,
              timeout: 15,
            },
          ],
        },
      });
    }

    const manifestVer =
      options?.fromZip || options?.offlineDir
        ? readJsonSafe<{ version?: string }>(path.join(destDir, spec.manifestRelPath), {}).version
        : undefined;
    const version = options?.overrideVersion || manifestVer || readPackageVersionSafe();
    let agentConnected = platform === "antigravity";
    if (platform !== "antigravity" && options?.connectAgent !== false) {
      const conn = configureAgent(spec.agentId, "connect", {
        homeDir,
        vaultHome: options?.vaultHome,
        withHooks: options?.withHooks,
        skipPluginCopy: platform === "zcode" || platform === "dsh" || platform === "orca",
        ...(platform === "opencode"
          ? { pluginSpec: isOfflineInstall ? path.resolve(destDir) : OPENCODE_PLUGIN_NPM_SPEC }
          : {}),
      });
      agentConnected = conn.ok;
    }

    if (platform === "orca") {
      if (options?.connectAgent !== false) {
        const { nodeBin, mcpScript } = resolveSharedMcpBinary(options?.vaultHome);
        patchOrcaPluginMcp(destDir, nodeBin, mcpScript);
      } else {
        const { nodeBin, mcpScript } = resolveSharedMcpBinary(options?.vaultHome, { sync: false });
        if (fs.existsSync(mcpScript)) {
          patchOrcaPluginMcp(destDir, nodeBin, mcpScript);
        }
      }
    }

    if (platform === "dsh") {
      const profileBundleDir = getDshProfileBundleDir(homeDir);
      if (options?.connectAgent !== false) {
        patchDshDesktopProfile(homeDir, "connect", {
          sourceBundleDir: effectiveSrcDir,
          dependencySpec: isOfflineInstall ? `file:${destDir.replace(/\\/g, "/")}` : version,
        });
      } else if (
        fs.existsSync(profileBundleDir) &&
        path.resolve(profileBundleDir) !== path.resolve(destDir)
      ) {
        copyDirectoryInPlaceSafe(effectiveSrcDir, profileBundleDir, new Set());
      }
    }

    if (platform === "magpie") {
      if (options?.connectAgent !== false) {
        const magpieSpec = isOfflineInstall ? path.resolve(destDir) : MAGPIE_PLUGIN_NPM_SPEC;
        patchMagpiePluginsJson(homeDir, "connect", magpieSpec, destDir);
      }
      try {
        writeMagpieLiveFile(path.join(destDir, "page"), buildMagpieLiveSnapshot(options?.vaultHome), {
          dashboard: buildMagpieDashboardPayload(options?.vaultHome),
          studio: null,
        });
      } catch {
        // Ignore snapshot seeding failures if vault path is unavailable at install time
      }
    }

    atomicWriteJsonSync(path.join(destDir, ".memloom-install.json"), {
      platform,
      version,
      installedAt: nowIso(),
      sourceBundle: spec.bundleDirName,
      ...(installerSource ? { installer: installerSource } : {}),
    });

    return {
      platform,
      agentId: spec.agentId,
      installed: true,
      pluginDir: destDir,
      version,
      agentConnected,
      restartRequired: spec.restartRequired,
      message: `${spec.name} plugin v${version} installed at ${destDir}${
        agentConnected && platform !== "antigravity" ? " & connected" : ""
      }`,
    };
  } finally {
    if (tempStageDir) {
      fs.rmSync(tempStageDir, { recursive: true, force: true });
    }
  }
}

/**
 * 异步安装或在线升级指定平台插件：本地存在构建产物/离线包时直接安装，否则从 GitHub Release 拉取经过 SHA-256 校验的离线包。
 */
export async function installPlatformPluginAsync(
  platform: PluginPlatformId,
  options?: Parameters<typeof installPlatformPlugin>[1] & {
    remoteVersion?: string;
    forceRemote?: boolean;
    fetcher?: typeof fetch;
    manifest?: ReleaseManifest | null;
    checksums?: Map<string, string>;
  },
): Promise<PluginInstallResult> {
  const spec = PLUGIN_SPECS.find((s) => s.id === platform);
  if (!spec) {
    throw new Error(`Unknown plugin platform: ${platform}`);
  }
  if (
    options?.fromZip ||
    options?.offlineDir ||
    (!options?.forceRemote && findSourceBundleDir(spec.bundleDirName))
  ) {
    return installPlatformPlugin(platform, options);
  }

  const targetVersion = (options?.remoteVersion || readPackageVersionSafe()).replace(/^v/i, "");
  const tag = `v${targetVersion}`;
  const manifest =
    options?.manifest !== undefined
      ? options.manifest
      : await fetchReleaseManifest(tag, { fetcher: options?.fetcher });
  const checksums =
    options?.checksums !== undefined
      ? options.checksums
      : !manifest
        ? await fetchReleaseChecksums(tag, { fetcher: options?.fetcher })
        : undefined;

  const tmpDl = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-dl-"));
  try {
    const downloaded = await downloadVerifiedReleaseAsset({
      version: targetVersion,
      assetPrefix: spec.assetPrefix,
      destDir: tmpDl,
      manifest,
      checksums,
      fetcher: options?.fetcher,
    });
    return installPlatformPlugin(platform, {
      ...options,
      fromZip: downloaded.zipPath,
      overrideVersion: targetVersion,
    });
  } finally {
    fs.rmSync(tmpDl, { recursive: true, force: true });
  }
}

/**
 * 自动探测本机已安装宿主的平台并批量安装插件（未探测到任何宿主时默认安装 Antigravity）。
 */
export function installAllDetectedPlugins(options?: {
  homeDir?: string;
  vaultHome?: string;
  connectAgent?: boolean;
  withHooks?: boolean;
  offlineDir?: string;
  allPlatforms?: boolean;
}): PluginInstallResult[] {
  const homeDir = options?.homeDir ?? os.homedir();
  const detected = options?.allPlatforms
    ? PLUGIN_SPECS.map((s) => s.id)
    : PLUGIN_SPECS.filter((s) => fs.existsSync(path.join(homeDir, s.agentHomeSubdir))).map((s) => s.id);
  const targets: PluginPlatformId[] = detected.length > 0 ? detected : ["antigravity"];
  return targets.map((p) =>
    installPlatformPlugin(p, {
      homeDir,
      vaultHome: options?.vaultHome,
      connectAgent: options?.connectAgent,
      withHooks: options?.withHooks,
      offlineDir: options?.offlineDir,
    }),
  );
}

/**
 * 标准安全卸载单个平台插件：移除插件目录并可选无损断开接入，始终保留用户记忆数据。
 */
export function uninstallPlatformPlugin(
  platform: PluginPlatformId,
  options?: {
    homeDir?: string;
    targetDir?: string;
    vaultHome?: string;
    keepConfig?: boolean;
  },
): PluginUninstallResult {
  const homeDir = options?.homeDir ?? os.homedir();
  const spec = PLUGIN_SPECS.find((s) => s.id === platform);
  if (!spec) {
    throw new Error(`Unknown plugin platform: ${platform}`);
  }

  const destDir = options?.targetDir ? path.resolve(options.targetDir) : spec.defaultInstallDir(homeDir);
  const dshProfileBundleDir = platform === "dsh" ? getDshProfileBundleDir(homeDir) : undefined;
  const dshProfilePkgPath =
    platform === "dsh" ? path.join(homeDir, ".dsh", "profiles", "desktop", "package.json") : undefined;
  const hasDshProfileEntry = Boolean(
    dshProfileBundleDir &&
      (fs.existsSync(dshProfileBundleDir) ||
        (dshProfilePkgPath &&
          fs.existsSync(dshProfilePkgPath) &&
          fs.readFileSync(dshProfilePkgPath, "utf8").includes(DSH_PLUGIN_PACKAGE_NAME))),
  );
  const wasInstalled = fs.existsSync(destDir) || hasDshProfileEntry;
  if (fs.existsSync(destDir)) {
    safeDeleteDirectory(destDir, homeDir);
  }

  let agentDisconnected = false;
  if (platform !== "antigravity" && options?.keepConfig !== true) {
    const disc = configureAgent(spec.agentId, "disconnect", {
      homeDir,
      vaultHome: options?.vaultHome,
      pluginSpec: destDir,
    });
    agentDisconnected = disc.ok;
  }
  if (platform === "magpie" && options?.keepConfig !== true) {
    patchMagpiePluginsJson(homeDir, "disconnect", MAGPIE_PLUGIN_NPM_SPEC, destDir);
  }
  if (platform === "dsh" && options?.keepConfig !== true) {
    patchDshDesktopProfile(homeDir, "disconnect");
  }

  return {
    platform,
    agentId: spec.agentId,
    ...(wasInstalled ? { removedDir: destDir } : {}),
    wasInstalled,
    agentDisconnected,
    memoryPreserved: true,
    message: wasInstalled
      ? `${spec.name} plugin uninstalled from ${destDir} (memory data preserved)`
      : `${spec.name} plugin is not installed${agentDisconnected ? "; config disconnected" : ""}`,
  };
}

/**
 * 生成整套 Memloom 插件与接入口的安全卸载预览清单，明确标出「将被清理的集成项」与「被严格保留的记忆数据」。
 */
export function planFullUninstall(
  engine: MemloomEngine,
  options?: { homeDir?: string },
): FullUninstallPlan {
  const homeDir = options?.homeDir ?? os.homedir();
  const doctor = doctorAgents({ homeDir, vaultHome: engine.paths.home });
  const connectedAgents = doctor
    .filter((c) => c.connected && c.agentId !== "antigravity")
    .map((c) => ({ agentId: c.agentId, name: c.name, configPath: c.configPath }));

  const installedPlugins = inspectAllPlugins(homeDir)
    .filter((p) => p.installed)
    .map((p) => ({ id: p.id, name: p.name, installDir: p.installDir }));

  const candidateRuntimePaths = [
    path.join(engine.paths.home, "bin"),
    path.join(engine.paths.home, "ui"),
    getStudioSessionPath(engine.paths.home),
  ];
  const sharedRuntimePaths = candidateRuntimePaths.filter((p) => fs.existsSync(p));

  const candidateMemoryPaths = [
    engine.paths.runtimeDir,
    engine.paths.documentsDir,
    engine.paths.dataDir,
    engine.paths.skillsDir,
    engine.paths.backupsDir,
    engine.paths.settingsPath,
  ];
  const preservedMemoryPaths = candidateMemoryPaths.filter((p) => fs.existsSync(p));

  return {
    vaultHome: engine.paths.home,
    connectedAgents,
    installedPlugins,
    sharedRuntimePaths,
    preservedMemoryPaths,
  };
}

/**
 * 执行标准整套卸载：默认仅移除各 Agent 接入配置、Hooks、插件包与共享运行时，完整保留记忆库。
 */
export function executeFullUninstall(
  engine: MemloomEngine,
  options?: { homeDir?: string; purgeMemoryData?: boolean; dryRun?: boolean },
): FullUninstallResult {
  const homeDir = options?.homeDir ?? os.homedir();
  const plan = planFullUninstall(engine, { homeDir });
  if (options?.dryRun) {
    return {
      dryRun: true,
      disconnectedAgents: plan.connectedAgents.map((a) => a.agentId),
      removedPlugins: plan.installedPlugins.map((p) => p.installDir),
      removedRuntimePaths: plan.sharedRuntimePaths,
      preservedMemoryPaths: plan.preservedMemoryPaths,
      memoryPreserved: !options.purgeMemoryData,
      message: "Dry-run preview complete; no files modified.",
    };
  }

  const disconnectedAgents: string[] = [];
  for (const ag of plan.connectedAgents) {
    configureAgent(ag.agentId, "disconnect", { homeDir, vaultHome: engine.paths.home });
    disconnectedAgents.push(ag.agentId);
  }

  const removedPlugins: string[] = [];
  for (const pl of plan.installedPlugins) {
    const res = uninstallPlatformPlugin(pl.id, {
      homeDir,
      vaultHome: engine.paths.home,
      keepConfig: true,
    });
    if (res.removedDir) removedPlugins.push(res.removedDir);
  }

  const removedRuntimePaths: string[] = [];
  clearStudioSession(engine.paths.home);
  for (const rp of [path.join(engine.paths.home, "bin"), path.join(engine.paths.home, "ui")]) {
    if (fs.existsSync(rp)) {
      safeDeleteDirectory(rp, homeDir);
      removedRuntimePaths.push(rp);
    }
  }

  let memoryPreserved = true;
  if (options?.purgeMemoryData === true) {
    engine.queue.stop();
    safeDeleteDirectory(engine.paths.home, homeDir);
    memoryPreserved = false;
  }

  return {
    dryRun: false,
    disconnectedAgents,
    removedPlugins,
    removedRuntimePaths,
    preservedMemoryPaths: memoryPreserved ? plan.preservedMemoryPaths : [],
    memoryPreserved,
    message: memoryPreserved
      ? `Uninstalled ${removedPlugins.length} plugin(s) & disconnected ${disconnectedAgents.length} agent(s); all memory files preserved at ${engine.paths.home}.`
      : `Uninstalled integrations and purged vault directory ${engine.paths.home}.`,
  };
}
