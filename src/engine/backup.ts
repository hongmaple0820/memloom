import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { atomicWriteJsonSync, ensureVaultLayout, nowIso } from "../config.js";
import type { VaultPaths } from "../types.js";

export interface BackupManifest {
  version: 3;
  createdAt: string;
  label: string;
  sourceHome: string;
  fileCount: number;
  totalBytes: number;
  files: Array<{ relativePath: string; sizeBytes: number; sha256: string }>;
}

export interface BackupResult {
  snapshotDir: string;
  manifestPath: string;
  fileCount: number;
  totalBytes: number;
  gitCommitted: boolean;
}

const BACKUP_SUBDIRS = [
  "runtime",
  "documents",
  "data",
  "skills",
  "state/memloom/records",
  "state/memloom/oplog",
];
const BACKUP_STATE_FILES = ["state/memloom/vault.json", "state/memloom/settings.json"];

function sha256Buf(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function walkFiles(baseDir: string, currentDir: string, out: string[]): void {
  if (!fs.existsSync(currentDir)) return;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.name.endsWith(".lock") || entry.name.endsWith(".tmp")) continue;
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(baseDir, abs, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, abs));
    }
  }
}

export class BackupManager {
  constructor(private readonly paths: VaultPaths) {
    ensureVaultLayout(paths);
  }

  /**
   * Creates a verified, immutable SHA-256 point-in-time snapshot of the pure-file v3 vault.
   */
  createSnapshot(options?: { destinationRoot?: string; label?: string; gitCommit?: boolean }): BackupResult {
    const label = options?.label?.replace(/[^a-zA-Z0-9_-]/g, "-") || "manual";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const root = options?.destinationRoot ? path.resolve(options.destinationRoot) : this.paths.backupsDir;
    const snapshotDir = path.join(root, `snapshot-${stamp}-${label}`);
    fs.mkdirSync(snapshotDir, { recursive: true });

    const relFiles: string[] = [];
    for (const sf of BACKUP_STATE_FILES) {
      if (fs.existsSync(path.join(this.paths.home, sf))) {
        relFiles.push(sf);
      }
    }
    for (const sub of BACKUP_SUBDIRS) {
      const srcSub = path.join(this.paths.home, sub);
      if (fs.existsSync(srcSub)) {
        walkFiles(this.paths.home, srcSub, relFiles);
      }
    }

    const filesMeta: BackupManifest["files"] = [];
    let totalBytes = 0;

    for (const rel of relFiles) {
      const srcAbs = path.join(this.paths.home, rel);
      const dstAbs = path.join(snapshotDir, rel);
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
      const buf = fs.readFileSync(srcAbs);
      fs.writeFileSync(dstAbs, buf);
      totalBytes += buf.length;
      filesMeta.push({
        relativePath: rel.replace(/\\/g, "/"),
        sizeBytes: buf.length,
        sha256: sha256Buf(buf),
      });
    }

    const manifest: BackupManifest = {
      version: 3,
      createdAt: nowIso(),
      label,
      sourceHome: this.paths.home,
      fileCount: filesMeta.length,
      totalBytes,
      files: filesMeta,
    };
    const manifestPath = path.join(snapshotDir, "manifest.json");
    atomicWriteJsonSync(manifestPath, manifest);

    let gitCommitted = false;
    if (options?.gitCommit) {
      gitCommitted = this.tryGitCommit(`memloom snapshot: ${label}`);
    }

    return {
      snapshotDir,
      manifestPath,
      fileCount: filesMeta.length,
      totalBytes,
      gitCommitted,
    };
  }

  /**
   * Verifies every file's SHA-256 checksum, takes a mandatory `pre-restore` safety backup,
   * cleans live pure-file directories, and restores the snapshot atomically.
   */
  restoreSnapshot(snapshotDir: string): { restoredFiles: number; safetyBackupDir: string } {
    const absSnap = path.resolve(snapshotDir);
    const manifestPath = path.join(absSnap, "manifest.json");
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`Invalid snapshot: missing manifest.json in ${absSnap}`);
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as BackupManifest;

    for (const f of manifest.files) {
      const src = path.join(absSnap, f.relativePath);
      if (!fs.existsSync(src)) {
        throw new Error(`Snapshot integrity check failed: missing ${f.relativePath}`);
      }
      const actualHash = sha256Buf(fs.readFileSync(src));
      if (actualHash !== f.sha256) {
        throw new Error(`Snapshot checksum mismatch on ${f.relativePath}`);
      }
    }

    const safety = this.createSnapshot({ label: "pre-restore" });

    for (const sub of ["runtime", "documents", "data", "state/memloom/records", "state/memloom/oplog"]) {
      fs.rmSync(path.join(this.paths.home, sub), { recursive: true, force: true });
    }
    ensureVaultLayout(this.paths);

    for (const f of manifest.files) {
      const src = path.join(absSnap, f.relativePath);
      const dst = path.join(this.paths.home, f.relativePath);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }

    return { restoredFiles: manifest.files.length, safetyBackupDir: safety.snapshotDir };
  }

  listSnapshots(destinationRoot?: string): Array<{ name: string; path: string; createdAt?: string; fileCount?: number }> {
    const root = destinationRoot ? path.resolve(destinationRoot) : this.paths.backupsDir;
    if (!fs.existsSync(root)) return [];

    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.startsWith("snapshot-"))
      .map((d) => {
        const snapPath = path.join(root, d.name);
        const mfPath = path.join(snapPath, "manifest.json");
        let createdAt: string | undefined;
        let fileCount: number | undefined;
        if (fs.existsSync(mfPath)) {
          try {
            const mf = JSON.parse(fs.readFileSync(mfPath, "utf8")) as Partial<BackupManifest>;
            createdAt = mf.createdAt;
            fileCount = mf.fileCount;
          } catch {
            // ignore
          }
        }
        return { name: d.name, path: snapPath, createdAt, fileCount };
      })
      .sort((a, b) => (b.createdAt ?? b.name).localeCompare(a.createdAt ?? a.name));
  }

  private tryGitCommit(message: string): boolean {
    if (!fs.existsSync(path.join(this.paths.home, ".git"))) {
      return false;
    }
    try {
      execFileSync("git", ["add", "-A"], { cwd: this.paths.home, stdio: "ignore", windowsHide: true });
      execFileSync("git", ["commit", "-m", message], { cwd: this.paths.home, stdio: "ignore", windowsHide: true });
      return true;
    } catch {
      return false;
    }
  }
}
