import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonSafe } from "../config.js";

declare const __MEMLOOM_BUILD_VERSION__: string | undefined;

export const OFFICIAL_PACKAGE_NAMES = new Set([
  "memloom",
  "@hongmaple0820/memloom",
  "@hongmaple0820/dsh-memloom",
  "@hongmaple0820/opencode-memloom",
  "@hongmaple0820/magpie-memloom",
  "dsh-memloom-bridge",
]);

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function normalizeValidVersion(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const clean = raw.trim().replace(/^v/i, "");
  return SEMVER_RE.test(clean) ? clean : undefined;
}

/**
 * 读取编译期通过 esbuild `define` 内联注入的版本号（单文件打包产物在脱离 package.json 后仍可准确识别自身版本）。
 */
export function getEmbeddedBuildVersion(): string | undefined {
  try {
    return typeof __MEMLOOM_BUILD_VERSION__ === "string"
      ? normalizeValidVersion(__MEMLOOM_BUILD_VERSION__)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 从指定目录向上最多遍历 `maxLevels` 层，依次识别核心包、各宿主独立插件清单及安装标记文件。
 */
export function resolveVersionFromDirectory(startDir: string, maxLevels = 6): string | undefined {
  for (let i = 0; i < maxLevels; i += 1) {
    const base = path.resolve(startDir, ...Array<string>(i).fill(".."));

    const pkgPath = path.join(base, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = readJsonSafe<{ name?: string; version?: string }>(pkgPath, {});
      if (pkg.name && OFFICIAL_PACKAGE_NAMES.has(pkg.name)) {
        const ver = normalizeValidVersion(pkg.version);
        if (ver) return ver;
      }
    }

    const pluginJsonPath = path.join(base, "plugin.json");
    if (fs.existsSync(pluginJsonPath)) {
      const p = readJsonSafe<{ name?: string; id?: string; version?: string }>(pluginJsonPath, {});
      if (p.name === "memloom" || p.id === "memloom") {
        const ver = normalizeValidVersion(p.version);
        if (ver) return ver;
      }
    }

    const orcaManifestPath = path.join(base, "orca-plugin.json");
    if (fs.existsSync(orcaManifestPath)) {
      const p = readJsonSafe<{ id?: string; version?: string }>(orcaManifestPath, {});
      if (p.id === "memloom") {
        const ver = normalizeValidVersion(p.version);
        if (ver) return ver;
      }
    }

    for (const rel of [
      path.join(".zcode-plugin", "plugin.json"),
      path.join(".claude-plugin", "plugin.json"),
      path.join(".codebuddy-plugin", "plugin.json"),
    ]) {
      const subPath = path.join(base, rel);
      if (fs.existsSync(subPath)) {
        const p = readJsonSafe<{ name?: string; version?: string }>(subPath, {});
        if (p.name === "memloom") {
          const ver = normalizeValidVersion(p.version);
          if (ver) return ver;
        }
      }
    }

    const installMarkerPath = path.join(base, ".memloom-install.json");
    if (fs.existsSync(installMarkerPath)) {
      const m = readJsonSafe<{ version?: string }>(installMarkerPath, {});
      const ver = normalizeValidVersion(m.version);
      if (ver) return ver;
    }
  }
  return undefined;
}

/**
 * 解析当前 Memloom 运行时版本号：优先使用编译期注入常量，其次沿目录向上识别全平台清单，最后回落兜底值。
 */
export function resolveCurrentVersion(options?: { startDir?: string; ignoreBuildVersion?: boolean }): string {
  if (!options?.ignoreBuildVersion) {
    const embedded = getEmbeddedBuildVersion();
    if (embedded) return embedded;
  }
  const startDir = options?.startDir ?? path.dirname(fileURLToPath(import.meta.url));
  return resolveVersionFromDirectory(startDir) ?? "5.0.0";
}

/**
 * 比较两个 semver 主版本（`major.minor.patch`），返回 `1`、`0` 或 `-1`。
 */
export function compareSemver(a: string, b: string): number {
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
