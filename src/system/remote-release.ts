import fs from "node:fs";
import path from "node:path";
import { sha256 } from "../config.js";
import { fetchGitHubWithMirrors } from "../skills/proxy-fetch.js";
import { decodeZipArchive } from "../sync/mnemon-pack.js";

export const GITHUB_RELEASE_BASE = "https://github.com/hongmaple0820/memloom/releases/download";

export interface ReleaseManifestArtifact {
  platform: string;
  fileName: string;
  size: number;
  sha256: string;
}

export interface ReleaseManifest {
  schemaVersion?: number;
  package?: string;
  version: string;
  tag: string;
  artifacts: ReleaseManifestArtifact[];
}

async function fetchUrl(
  url: string,
  options?: { fetcher?: typeof fetch; timeoutMs?: number },
): Promise<Response> {
  const timeoutMs = options?.timeoutMs ?? 15000;
  if (options?.fetcher) {
    return options.fetcher(url, {
      headers: { "User-Agent": "memloom-updater" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  }
  return fetchGitHubWithMirrors(url, {
    headers: { "User-Agent": "memloom-updater" },
    timeout: timeoutMs,
  });
}

/**
 * 从 GitHub Release 获取指定 tag 的 `manifest.json` 产物清单；不可用时返回 `null`。
 */
export async function fetchReleaseManifest(
  tag: string,
  options?: { fetcher?: typeof fetch },
): Promise<ReleaseManifest | null> {
  const cleanTag = tag.startsWith("v") ? tag : `v${tag}`;
  try {
    const res = await fetchUrl(`${GITHUB_RELEASE_BASE}/${cleanTag}/manifest.json`, {
      fetcher: options?.fetcher,
      timeoutMs: 8000,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ReleaseManifest>;
    if (!data || !Array.isArray(data.artifacts)) return null;
    return {
      schemaVersion: data.schemaVersion,
      package: data.package,
      version: String(data.version || cleanTag.replace(/^v/i, "")),
      tag: String(data.tag || cleanTag),
      artifacts: data.artifacts,
    };
  } catch {
    return null;
  }
}

/**
 * 从 GitHub Release 获取指定 tag 的 `SHA256SUMS.txt` 校验映射（供旧版回退）。
 */
export async function fetchReleaseChecksums(
  tag: string,
  options?: { fetcher?: typeof fetch },
): Promise<Map<string, string>> {
  const cleanTag = tag.startsWith("v") ? tag : `v${tag}`;
  const map = new Map<string, string>();
  try {
    const res = await fetchUrl(`${GITHUB_RELEASE_BASE}/${cleanTag}/SHA256SUMS.txt`, {
      fetcher: options?.fetcher,
      timeoutMs: 8000,
    });
    if (!res.ok) return map;
    const text = await res.text();
    for (const line of text.split(/\r?\n/)) {
      const m = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line.trim());
      if (m) {
        map.set(m[2].trim(), m[1].toLowerCase());
      }
    }
    return map;
  } catch {
    return map;
  }
}

/**
 * 下载并严格校验目标平台离线 ZIP：强制对照 `manifest.json`（size + SHA-256）或 `SHA256SUMS.txt`（SHA-256），
 * 缺失校验元数据或校验不通过时立即 fail-closed 拒绝落盘。
 */
export async function downloadVerifiedReleaseAsset(options: {
  version: string;
  assetPrefix: string;
  destDir: string;
  manifest?: ReleaseManifest | null;
  checksums?: Map<string, string>;
  fetcher?: typeof fetch;
}): Promise<{
  zipPath: string;
  fileName: string;
  sha256: string;
  size: number;
  verifiedBy: "manifest" | "sha256sums";
}> {
  const cleanVer = options.version.trim().replace(/^v/i, "");
  const tag = `v${cleanVer}`;
  const fileName = `${options.assetPrefix}-${tag}.zip`;

  const manifestEntry = options.manifest?.artifacts?.find((a) => a.fileName === fileName);
  const checksumHash = options.checksums?.get(fileName);
  if (!manifestEntry && !checksumHash) {
    throw new Error(`Release integrity metadata missing for ${fileName} in ${tag} (refusing unverified archive)`);
  }

  const url = `${GITHUB_RELEASE_BASE}/${tag}/${fileName}`;
  const res = await fetchUrl(url, { fetcher: options.fetcher, timeoutMs: 30000 });
  if (!res.ok) {
    throw new Error(`Failed to download ${fileName} from ${url}: HTTP ${res.status}`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  const actualHash = sha256(buf).toLowerCase();

  let verifiedBy: "manifest" | "sha256sums";
  if (manifestEntry) {
    if (buf.length !== manifestEntry.size) {
      throw new Error(
        `Archive size mismatch for ${fileName}: expected ${manifestEntry.size} bytes, got ${buf.length} bytes`,
      );
    }
    if (actualHash !== manifestEntry.sha256.toLowerCase()) {
      throw new Error(
        `Archive SHA-256 mismatch for ${fileName}: expected ${manifestEntry.sha256}, got ${actualHash}`,
      );
    }
    verifiedBy = "manifest";
  } else {
    if (actualHash !== checksumHash!.toLowerCase()) {
      throw new Error(
        `Archive SHA-256 mismatch for ${fileName}: expected ${checksumHash}, got ${actualHash}`,
      );
    }
    verifiedBy = "sha256sums";
  }

  fs.mkdirSync(options.destDir, { recursive: true });
  const zipPath = path.join(options.destDir, fileName);
  fs.writeFileSync(zipPath, buf);

  return {
    zipPath,
    fileName,
    sha256: actualHash,
    size: buf.length,
    verifiedBy,
  };
}

/**
 * 从已验证的离线 ZIP 中提取跨端共享运行时（`memloom-mcp.mjs`、`memloom-hook.mjs`、`ui/workbench.html`）写入 Vault 目录。
 */
export function extractSharedRuntimeFromZip(zipPath: string, vaultHome: string): string[] {
  const buf = fs.readFileSync(zipPath);
  const entries = decodeZipArchive(buf);
  const resolvedVault = path.resolve(vaultHome);
  const prefix = resolvedVault.endsWith(path.sep) ? resolvedVault : `${resolvedVault}${path.sep}`;

  const targets: Array<{ zipKey: string; destPath: string }> = [
    { zipKey: "bin/memloom-mcp.mjs", destPath: path.join(resolvedVault, "bin", "memloom-mcp.mjs") },
    { zipKey: "bin/memloom-hook.mjs", destPath: path.join(resolvedVault, "bin", "memloom-hook.mjs") },
    { zipKey: "ui/workbench.html", destPath: path.join(resolvedVault, "ui", "workbench.html") },
  ];

  const written: string[] = [];
  for (const { zipKey, destPath } of targets) {
    const content = entries[zipKey];
    if (!content) continue;
    const resolvedDest = path.resolve(destPath);
    if (!resolvedDest.startsWith(prefix)) {
      throw new Error(`Unsafe target path outside vault: ${resolvedDest}`);
    }
    fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });
    fs.writeFileSync(resolvedDest, content);
    written.push(resolvedDest);
  }
  return written;
}
